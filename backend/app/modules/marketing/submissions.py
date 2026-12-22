"""Marketing module - Submissions APIs (all under /marketing).

Who can do what:
- Bench Sales Marketer: sees, adds and updates ONLY their own submissions.
- Manager / Super Admin: sees and manages every submission, and can record one for a marketer.
- Other roles (e.g. Recruiter): no access.
"""

import json
import logging
from datetime import date, datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import column, func, or_, select, table
from sqlalchemy.orm import Session, aliased

from app.db.session import engine
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.schemas import UserProfile
from app.modules.lookups.models import Skill as ConsultantSkill  # recruiting list, for consultant profiles
from app.modules.recruiting.models import Consultant
from app.modules.marketing.models import (
    Client,
    ImplementationPartner,
    MarketingSkill,
    PrimeVendor,
    Submission,
    SubmissionHistory,
    Vendor,
)
from app.modules.marketing.schemas import (
    ConsultantOut,
    HistoryOut,
    PersonOut,
    RefOut,
    StatusUpdate,
    SubmissionCreate,
    SubmissionDetailOut,
    SubmissionDetailsUpdate,
    SubmissionOut,
    SubmissionPage,
)
from app.modules.marketing.workflow import (
    CLOSED_STATUSES,
    INITIAL_STATUS,
    STATUSES,
    SubmissionStatus,
    status_catalog,
)

logger = logging.getLogger("uvicorn.error")

router = APIRouter(tags=["Marketing - Submissions"])

CurrentUser = Annotated[UserProfile, Depends(get_current_user)]

MANAGEMENT = {"Super Admin", "Manager"}
MARKETER = "Bench Sales Marketer"


def get_db():
    with Session(engine) as db:
        yield db


Database = Annotated[Session, Depends(get_db)]

users_table = table("Users", column("user_id"), column("full_name"), column("is_active"), schema="dbo")
user_roles_table = table("UserRoles", column("user_id"), column("role_id"), schema="dbo")
roles_table = table("Roles", column("role_id"), column("role_name"), schema="dbo")

marketer_user = users_table.alias("marketer_user")
updater_user = users_table.alias("updater_user")
changer_user = users_table.alias("changer_user")

REQUIRED_DETAIL_FIELDS = ("skill_id", "vendor_id", "client_id", "submitted_on")

VendorCo = aliased(Vendor, name="vendor_co")
PrimeVendorCo = aliased(PrimeVendor, name="prime_vendor_co")
PartnerCo = aliased(ImplementationPartner, name="partner_co")


# ---------- access helpers ----------


def is_management(user: UserProfile) -> bool:
    return bool(MANAGEMENT.intersection(user.roles))


def require_access(user: UserProfile) -> None:
    if not is_management(user) and MARKETER not in user.roles:
        raise HTTPException(403, "You do not have access to submissions")


def require_management(user: UserProfile) -> None:
    if not is_management(user):
        raise HTTPException(403, "Manager or Super Admin access required")


def scope(statement, user: UserProfile):
    """Marketers only ever see their own submissions."""
    if is_management(user):
        return statement
    return statement.where(Submission.marketer_id == user.user_id)


def is_active_marketer(db: Session, user_id: int) -> bool:
    statement = (
        select(func.count())
        .select_from(
            users_table.join(user_roles_table, users_table.c.user_id == user_roles_table.c.user_id)
            .join(roles_table, user_roles_table.c.role_id == roles_table.c.role_id)
        )
        .where(users_table.c.user_id == user_id)
        .where(users_table.c.is_active == 1)
        .where(roles_table.c.role_name == MARKETER)
    )
    return db.scalar(statement) > 0


def find_submission(db: Session, user: UserProfile, submission_id: int, for_update: bool = False) -> Submission:
    statement = scope(select(Submission).where(Submission.submission_id == submission_id), user)
    if for_update:
        # Lock the row until commit so two people can't overwrite each other's update.
        statement = statement.with_hint(Submission, "WITH (UPDLOCK, ROWLOCK)", "mssql")
    submission = db.scalars(statement).one_or_none()
    if submission is None:
        # Same answer whether it doesn't exist or belongs to another marketer.
        raise HTTPException(404, "Submission not found")
    return submission


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def check_not_future(value: date, field: str) -> None:
    if value > date.today():
        raise HTTPException(422, f"{field} cannot be in the future")


def check_ids_exist(db: Session, **ids) -> None:
    """422 if a skill / vendor / client id doesn't exist."""
    models = {
        "skill_id": MarketingSkill,
        "vendor_id": Vendor,
        "prime_vendor_id": PrimeVendor,
        "implementation_partner_id": ImplementationPartner,
        "client_id": Client,
    }
    for field, value in ids.items():
        if value is not None and db.get(models[field], value) is None:
            raise HTTPException(422, f"Unknown {field}: {value}")


# ---------- reading ----------


def submission_query():
    return (
        select(
            Submission,
            Consultant.first_name,
            Consultant.last_name,
            Consultant.email,
            Consultant.primary_contact_number,
            marketer_user.c.full_name.label("marketer_name"),
            updater_user.c.full_name.label("updater_name"),
            MarketingSkill.name.label("skill_name"),
            VendorCo.name.label("vendor_name"),
            PrimeVendorCo.name.label("prime_vendor_name"),
            PartnerCo.name.label("partner_name"),
            Client.name.label("client_name"),
        )
        .join(Consultant, Consultant.consultant_id == Submission.consultant_id)
        .join(marketer_user, marketer_user.c.user_id == Submission.marketer_id)
        .outerjoin(updater_user, updater_user.c.user_id == Submission.updated_by)
        .outerjoin(MarketingSkill, MarketingSkill.id == Submission.skill_id)
        .outerjoin(VendorCo, VendorCo.id == Submission.vendor_id)
        .outerjoin(PrimeVendorCo, PrimeVendorCo.id == Submission.prime_vendor_id)
        .outerjoin(PartnerCo, PartnerCo.id == Submission.implementation_partner_id)
        .outerjoin(Client, Client.id == Submission.client_id)
    )


def ref(id_, name):
    return RefOut(id=id_, name=name) if id_ is not None else None


def to_out(row) -> SubmissionOut:
    s = row[0]
    info = STATUSES.get(s.status)
    return SubmissionOut(
        submission_id=s.submission_id,
        consultant=ConsultantOut(
            id=s.consultant_id,
            name=f"{row.first_name} {row.last_name}",
            email=row.email,
            phone=row.primary_contact_number,
        ),
        marketer=RefOut(id=s.marketer_id, name=row.marketer_name),
        skill=ref(s.skill_id, row.skill_name),
        rate=s.rate,
        vendor=ref(s.vendor_id, row.vendor_name),
        prime_vendor=ref(s.prime_vendor_id, row.prime_vendor_name),
        implementation_partner=ref(s.implementation_partner_id, row.partner_name),
        client=ref(s.client_id, row.client_name),
        status=s.status,
        stage=info.stage if info else "unknown",
        outcome=info.outcome if info else "unknown",
        rejection_reason=s.rejection_reason,
        notes=s.notes,
        submitted_on=s.submitted_on,
        client_submitted_on=s.client_submitted_on,
        counts_as_submission=s.client_submitted_on is not None,
        created_at=s.created_at,
        updated_at=s.updated_at,
        updated_by=RefOut(id=s.updated_by, name=row.updater_name) if row.updater_name else None,
    )


def load_history(db: Session, submission_id: int) -> list[HistoryOut]:
    statement = (
        select(SubmissionHistory, changer_user.c.full_name.label("changer_name"))
        .join(changer_user, changer_user.c.user_id == SubmissionHistory.changed_by)
        .where(SubmissionHistory.submission_id == submission_id)
        .order_by(SubmissionHistory.changed_at.desc(), SubmissionHistory.history_id.desc())
    )
    return [
        HistoryOut(
            history_id=h.history_id,
            action=h.action,
            from_status=h.from_status,
            to_status=h.to_status,
            reason=h.reason,
            notes=h.notes,
            effective_date=h.effective_date,
            changed_by=PersonOut(id=h.changed_by, name=row.changer_name),
            changed_at=h.changed_at,
        )
        for row in db.execute(statement)
        for h in [row[0]]
    ]


def load_detail(db: Session, submission_id: int) -> SubmissionDetailOut:
    row = db.execute(submission_query().where(Submission.submission_id == submission_id)).one()
    return SubmissionDetailOut(**to_out(row).model_dump(), history=load_history(db, submission_id))


def add_history(db: Session, submission: Submission, user: UserProfile, *, action: str,
                from_status: str | None, reason: str | None = None, notes: str | None = None,
                effective_date: date | None = None) -> None:
    db.add(
        SubmissionHistory(
            submission_id=submission.submission_id,
            action=action,
            from_status=from_status,
            to_status=submission.status,
            reason=reason,
            notes=notes,
            effective_date=effective_date or date.today(),
            changed_by=user.user_id,
        )
    )


# ---------- reference data ----------


@router.get("/GetSubmissionStatuses", operation_id="GetSubmissionStatuses", summary="GetSubmissionStatuses")
def get_statuses(user: CurrentUser):
    """All statuses with their stage and rules, for dropdowns and badges."""
    require_access(user)
    return status_catalog()


@router.get("/GetMarketers", response_model=list[PersonOut], operation_id="GetMarketers", summary="GetMarketers")
def get_marketers(user: CurrentUser, db: Database):
    """Active marketers, for filters and 'submit on behalf of'. Managers / Super Admins only."""
    require_management(user)
    statement = (
        select(users_table.c.user_id, users_table.c.full_name)
        .select_from(
            users_table.join(user_roles_table, users_table.c.user_id == user_roles_table.c.user_id)
            .join(roles_table, user_roles_table.c.role_id == roles_table.c.role_id)
        )
        .where(roles_table.c.role_name == MARKETER)
        .where(users_table.c.is_active == 1)
        .order_by(users_table.c.full_name)
    )
    return [PersonOut(id=row.user_id, name=row.full_name) for row in db.execute(statement)]


@router.get("/SearchHotlist", operation_id="SearchHotlist", summary="SearchHotlist")
def search_hotlist(
    user: CurrentUser,
    db: Database,
    search: str = Query("", max_length=150),
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    """Hotlisted consultants (ready for marketing) for marketers to pick from. Read-only."""
    require_access(user)

    statement = select(Consultant).where(Consultant.is_hotlisted == True)  # noqa: E712
    if search:
        statement = statement.where(
            or_(
                Consultant.first_name.contains(search, autoescape=True),
                Consultant.last_name.contains(search, autoescape=True),
                Consultant.email.contains(search, autoescape=True),
            )
        )
    total = db.scalar(select(func.count()).select_from(statement.subquery()))
    consultants = db.scalars(
        statement.order_by(Consultant.first_name, Consultant.last_name).offset(offset).limit(limit)
    ).all()

    skills = {s.id: s.name for s in db.scalars(select(ConsultantSkill))}  # profile skill
    items = []
    for c in consultants:
        try:
            profile = json.loads(c.profile_json or "{}")
        except ValueError:
            profile = {}
        items.append(
            {
                "consultant_id": c.consultant_id,
                "name": f"{c.first_name} {c.last_name}",
                "email": c.email,
                "phone": c.primary_contact_number,
                "skill": skills.get(profile.get("skill_id")),
                "work_authorization_id": profile.get("work_authorization_id"),
                "preferred_states": profile.get("preferred_states", []),
                "open_to_relocate": profile.get("open_to_relocate"),
            }
        )
    return {"items": items, "total": total, "offset": offset, "limit": limit}


# ---------- submissions ----------


@router.post("/AddSubmission", response_model=SubmissionDetailOut, status_code=201, operation_id="AddSubmission", summary="AddSubmission")
def add_submission(body: SubmissionCreate, user: CurrentUser, db: Database):
    """Ids come from /marketing/GetSkills, GetVendors, GetPrimeVendors,
    GetImplementationPartners and GetClients."""
    require_access(user)

    # Who the submission belongs to.
    if is_management(user):
        marketer_id = body.marketer_id or user.user_id
        if body.marketer_id and not is_active_marketer(db, body.marketer_id):
            raise HTTPException(422, "marketer_id is not an active Bench Sales Marketer")
    else:
        if body.marketer_id not in (None, user.user_id):
            raise HTTPException(403, "Marketers can only add their own submissions")
        marketer_id = user.user_id

    consultant = db.get(Consultant, body.consultant_id)
    if consultant is None:
        raise HTTPException(422, "Unknown consultant_id")
    if not consultant.is_hotlisted:
        raise HTTPException(422, "Only hotlisted consultants can be submitted")

    check_ids_exist(
        db,
        skill_id=body.skill_id,
        vendor_id=body.vendor_id,
        prime_vendor_id=body.prime_vendor_id,
        implementation_partner_id=body.implementation_partner_id,
        client_id=body.client_id,
    )

    submitted_on = body.submitted_on or date.today()
    check_not_future(submitted_on, "submitted_on")

    # Don't send the same consultant to the same end client twice while one is still open
    # (a duplicate reaching the client through two vendors causes conflicts).
    duplicate = db.execute(
        select(Submission.submission_id, VendorCo.name)
        .join(VendorCo, VendorCo.id == Submission.vendor_id)
        .where(Submission.consultant_id == body.consultant_id)
        .where(Submission.client_id == body.client_id)
        .where(Submission.status.not_in(CLOSED_STATUSES))
    ).first()
    if duplicate:
        raise HTTPException(
            409,
            f"This consultant already has an open submission (#{duplicate[0]}) "
            f"to this client through {duplicate[1]}.",
        )

    submission = Submission(
        **body.model_dump(exclude={"marketer_id", "submitted_on"}),
        marketer_id=marketer_id,
        submitted_on=submitted_on,
        status=INITIAL_STATUS,
        created_by=user.user_id,
        updated_by=user.user_id,
        updated_at=utc_now(),
    )
    db.add(submission)
    db.flush()  # get the new submission_id
    add_history(db, submission, user, action="created", from_status=None,
                notes=body.notes, effective_date=submitted_on)
    db.commit()
    return load_detail(db, submission.submission_id)


@router.get("/GetSubmissions", response_model=SubmissionPage, operation_id="GetSubmissions", summary="GetSubmissions")
def list_submissions(
    user: CurrentUser,
    db: Database,
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    search: str = Query("", max_length=150, description="Consultant, skill, vendor, PV, IP or client name"),
    status: list[SubmissionStatus] | None = Query(None, description="Repeat to filter by several statuses"),
    stage: Literal["vendor", "prime_vendor", "implementation_partner", "client", "closed"] | None = None,
    outcome: Literal["in_progress", "rejected", "approved", "withdrawn"] | None = None,
    counted: bool | None = Query(None, description="true = reached the end client"),
    marketer_id: int | None = Query(None, description="Managers / Super Admins only"),
    consultant_id: int | None = None,
    skill_id: int | None = None,
    client_id: int | None = None,
    vendor_id: int | None = None,
    prime_vendor_id: int | None = None,
    implementation_partner_id: int | None = None,
    submitted_from: date | None = None,
    submitted_to: date | None = None,
    client_from: date | None = Query(None, description="Reached client on or after"),
    client_to: date | None = Query(None, description="Reached client on or before"),
    sort: Literal["recently_updated", "newest", "oldest"] = "recently_updated",
):
    require_access(user)

    statement = scope(submission_query(), user)
    if marketer_id is not None:
        if not is_management(user) and marketer_id != user.user_id:
            raise HTTPException(403, "Marketers can only see their own submissions")
        statement = statement.where(Submission.marketer_id == marketer_id)
    if consultant_id is not None:
        statement = statement.where(Submission.consultant_id == consultant_id)
    if skill_id is not None:
        statement = statement.where(Submission.skill_id == skill_id)
    if client_id is not None:
        statement = statement.where(Submission.client_id == client_id)
    if vendor_id is not None:
        statement = statement.where(Submission.vendor_id == vendor_id)
    if prime_vendor_id is not None:
        statement = statement.where(Submission.prime_vendor_id == prime_vendor_id)
    if implementation_partner_id is not None:
        statement = statement.where(Submission.implementation_partner_id == implementation_partner_id)
    if status:
        statement = statement.where(Submission.status.in_(status))
    if stage:
        statement = statement.where(Submission.status.in_([n for n, i in STATUSES.items() if i.stage == stage]))
    if outcome:
        statement = statement.where(Submission.status.in_([n for n, i in STATUSES.items() if i.outcome == outcome]))
    if counted is not None:
        statement = statement.where(
            Submission.client_submitted_on.is_not(None) if counted else Submission.client_submitted_on.is_(None)
        )
    if submitted_from:
        statement = statement.where(Submission.submitted_on >= submitted_from)
    if submitted_to:
        statement = statement.where(Submission.submitted_on <= submitted_to)
    if client_from:
        statement = statement.where(Submission.client_submitted_on >= client_from)
    if client_to:
        statement = statement.where(Submission.client_submitted_on <= client_to)
    if search:
        like = lambda col: col.contains(search, autoescape=True)  # noqa: E731
        statement = statement.where(
            or_(
                like(Consultant.first_name), like(Consultant.last_name), like(Consultant.email),
                like(MarketingSkill.name), like(VendorCo.name), like(PrimeVendorCo.name),
                like(PartnerCo.name), like(Client.name),
            )
        )

    total = db.scalar(select(func.count()).select_from(statement.with_only_columns(Submission.submission_id).subquery()))

    order = {
        "recently_updated": (Submission.updated_at.desc(), Submission.submission_id.desc()),
        "newest": (Submission.submitted_on.desc(), Submission.submission_id.desc()),
        "oldest": (Submission.submitted_on.asc(), Submission.submission_id.asc()),
    }[sort]
    rows = db.execute(statement.order_by(*order).offset(offset).limit(limit))
    return SubmissionPage(items=[to_out(r) for r in rows], total=total, offset=offset, limit=limit)


@router.get("/GetSubmissionById/{submission_id}", response_model=SubmissionDetailOut, operation_id="GetSubmissionById", summary="GetSubmissionById")
def get_submission(submission_id: int, user: CurrentUser, db: Database):
    require_access(user)
    find_submission(db, user, submission_id)
    return load_detail(db, submission_id)


@router.get("/GetSubmissionHistory/{submission_id}", response_model=list[HistoryOut], operation_id="GetSubmissionHistory", summary="GetSubmissionHistory")
def get_submission_history(submission_id: int, user: CurrentUser, db: Database):
    require_access(user)
    find_submission(db, user, submission_id)
    return load_history(db, submission_id)


@router.patch("/UpdateSubmission/{submission_id}", response_model=SubmissionDetailOut, operation_id="UpdateSubmission", summary="UpdateSubmission")
def update_submission_details(
    submission_id: int, body: SubmissionDetailsUpdate, user: CurrentUser, db: Database
):
    """Edit skill, rate, vendor / PV / IP, client, submitted date or notes.
    Change the status with UpdateSubmissionStatus."""
    require_access(user)
    submission = find_submission(db, user, submission_id, for_update=True)

    changes = body.model_dump(exclude_unset=True)
    for field in REQUIRED_DETAIL_FIELDS:
        if field in changes and changes[field] is None:
            raise HTTPException(422, f"{field} cannot be empty")
    check_ids_exist(db, **{k: v for k, v in changes.items() if k.endswith("_id")})

    after = {f: changes.get(f, getattr(submission, f))
             for f in ("vendor_id", "prime_vendor_id", "implementation_partner_id")}

    current = STATUSES[submission.status]
    if current.needs_prime_vendor and after["prime_vendor_id"] is None:
        raise HTTPException(422, "The submission is at the Prime Vendor stage; the prime vendor cannot be removed")
    if current.needs_implementation_partner and after["implementation_partner_id"] is None:
        raise HTTPException(422, "The submission is at the Implementation Partner stage; the partner cannot be removed")

    if "submitted_on" in changes:
        check_not_future(changes["submitted_on"], "submitted_on")
        if submission.client_submitted_on and changes["submitted_on"] > submission.client_submitted_on:
            raise HTTPException(422, "submitted_on cannot be after the date it reached the client")

    changed = [f for f, v in changes.items() if getattr(submission, f) != v]
    if not changed:
        raise HTTPException(422, "Nothing to update")

    for field in changed:
        setattr(submission, field, changes[field])
    submission.updated_by = user.user_id
    submission.updated_at = utc_now()
    add_history(db, submission, user, action="details_updated", from_status=submission.status,
                notes="Updated: " + ", ".join(f.removesuffix("_id").replace("_", " ") for f in changed))
    db.commit()
    return load_detail(db, submission_id)


@router.post("/UpdateSubmissionStatus/{submission_id}", response_model=SubmissionDetailOut, operation_id="UpdateSubmissionStatus", summary="UpdateSubmissionStatus")
def update_submission_status(submission_id: int, body: StatusUpdate, user: CurrentUser, db: Database):
    """Move a submission to a new stage/outcome, or add a progress note (same status + notes)."""
    require_access(user)
    submission = find_submission(db, user, submission_id, for_update=True)

    effective = body.effective_date or date.today()
    check_not_future(effective, "effective_date")
    if effective < submission.submitted_on:
        raise HTTPException(422, "effective_date cannot be before the date the profile was submitted")

    # Set the PV / IP in the same step if they weren't known before.
    check_ids_exist(db, prime_vendor_id=body.prime_vendor_id,
                        implementation_partner_id=body.implementation_partner_id)
    if body.prime_vendor_id:
        submission.prime_vendor_id = body.prime_vendor_id
    if body.implementation_partner_id:
        submission.implementation_partner_id = body.implementation_partner_id

    new = STATUSES[body.status]
    if new.needs_prime_vendor and not submission.prime_vendor_id:
        raise HTTPException(422, "Set the prime vendor (prime_vendor_id) to use a PV status")
    if new.needs_implementation_partner and not submission.implementation_partner_id:
        raise HTTPException(422, "Set the implementation partner (implementation_partner_id) to use an IP status")

    old_status = submission.status
    if body.status == old_status:
        if not body.notes:
            raise HTTPException(422, f"The submission is already '{old_status}'. Add notes to record an update.")
        action = "note"
    else:
        action = "status_changed"

    submission.status = body.status
    submission.rejection_reason = body.reason if new.requires_reason else None
    if body.notes:
        submission.notes = body.notes

    # Counting rule: it is a submission from the day it reached the end client.
    if new.reached_client:
        if submission.client_submitted_on is None:
            submission.client_submitted_on = effective
    elif body.status != "Withdrawn":
        # Moved back before the client stage (a correction): no longer counted.
        submission.client_submitted_on = None

    submission.updated_by = user.user_id
    submission.updated_at = utc_now()
    add_history(db, submission, user, action=action, from_status=old_status,
                reason=body.reason, notes=body.notes, effective_date=effective)
    db.commit()
    return load_detail(db, submission_id)