"""Marketing module - Submission report APIs (all under /marketing).

Two numbers are counted for every period:
- client_submissions: profiles that reached the END CLIENT (the official submission count),
  dated by the day they reached the client.
- profiles_sent: profiles sent to vendors, dated by the day they were sent.

Periods (all end on `as_of`, which defaults to today):
- today, this_week (from Monday), this_month (from the 1st),
- last_3_months and last_6_months (rolling, e.g. 10 Sep - 9 Dec for 3 months).

Marketers only ever get numbers for their own submissions.
"""

import calendar
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import and_, case, func, or_, select

from app.modules.recruiting.models import Consultant
from app.modules.marketing.models import Submission
from app.modules.marketing.submissions import (
    MARKETER,
    CurrentUser,
    Database,
    is_management,
    require_access,
    roles_table,
    scope,
    user_roles_table,
    users_table,
)
from app.modules.marketing.workflow import CLOSED_STATUSES, REJECTED_STATUSES, STATUSES

router = APIRouter(tags=["Marketing - Reports"])

PERIOD_NAMES = ("today", "this_week", "this_month", "last_3_months", "last_6_months")
MAX_DAILY_RANGE_DAYS = 366


def months_back(day: date, months: int) -> date:
    """Same day N months earlier (clamped to month end), plus one day -> start of a rolling window."""
    month_index = day.year * 12 + day.month - 1 - months
    year, month = divmod(month_index, 12)
    month += 1
    same_day = min(day.day, calendar.monthrange(year, month)[1])
    return date(year, month, same_day) + timedelta(days=1)


def periods(as_of: date) -> dict[str, tuple[date, date]]:
    return {
        "today": (as_of, as_of),
        "this_week": (as_of - timedelta(days=as_of.weekday()), as_of),
        "this_month": (as_of.replace(day=1), as_of),
        "last_3_months": (months_back(as_of, 3), as_of),
        "last_6_months": (months_back(as_of, 6), as_of),
    }


def resolve_as_of(as_of: date | None) -> date:
    as_of = as_of or date.today()
    if as_of > date.today():
        raise HTTPException(422, "as_of cannot be in the future")
    return as_of


def resolve_marketer_filter(user, marketer_id: int | None) -> int | None:
    """Marketers are always limited to themselves; management may filter by any marketer."""
    if is_management(user):
        return marketer_id
    if marketer_id not in (None, user.user_id):
        raise HTTPException(403, "Marketers can only see their own statistics")
    return user.user_id


def count_columns(windows: dict[str, tuple[date, date]]):
    """SUM(CASE ...) columns: client_<period> and sent_<period> for each period."""
    columns = []
    for name, (start, end) in windows.items():
        columns.append(
            func.coalesce(func.sum(case(
                (and_(Submission.client_submitted_on >= start, Submission.client_submitted_on <= end), 1), else_=0
            )), 0).label(f"client_{name}")
        )
        columns.append(
            func.coalesce(func.sum(case(
                (and_(Submission.submitted_on >= start, Submission.submitted_on <= end), 1), else_=0
            )), 0).label(f"sent_{name}")
        )
    return columns


def in_window(start: date, end: date):
    """Submissions that matter for the reports: sent or reached the client inside the window."""
    return or_(
        and_(Submission.submitted_on >= start, Submission.submitted_on <= end),
        and_(Submission.client_submitted_on >= start, Submission.client_submitted_on <= end),
    )


def counts_from_row(row) -> dict:
    return {
        name: {"client_submissions": int(row._mapping[f"client_{name}"]), "profiles_sent": int(row._mapping[f"sent_{name}"])}
        for name in PERIOD_NAMES
    }


def period_ranges(windows) -> dict:
    return {name: {"from": start, "to": end} for name, (start, end) in windows.items()}


@router.get("/GetSubmissionSummary", operation_id="GetSubmissionSummary", summary="GetSubmissionSummary")
def submission_summary(
    user: CurrentUser,
    db: Database,
    as_of: date | None = None,
    marketer_id: int | None = Query(None, description="Managers / Super Admins only"),
):
    """Headline numbers for the dashboard: counts per period, open pipeline and rejections."""
    require_access(user)
    as_of = resolve_as_of(as_of)
    marketer_id = resolve_marketer_filter(user, marketer_id)
    windows = periods(as_of)
    six_start = windows["last_6_months"][0]

    base = select(*count_columns(windows)).select_from(Submission).where(in_window(six_start, as_of))
    base = scope(base, user)
    if marketer_id is not None:
        base = base.where(Submission.marketer_id == marketer_id)
    totals = counts_from_row(db.execute(base).one())

    def scoped(statement):
        statement = scope(statement, user)
        return statement.where(Submission.marketer_id == marketer_id) if marketer_id is not None else statement

    # Open submissions right now, by status.
    pipeline_rows = db.execute(
        scoped(select(Submission.status, func.count().label("n")).where(Submission.status.not_in(CLOSED_STATUSES)))
        .group_by(Submission.status)
    ).all()
    pipeline = {name: 0 for name, info in STATUSES.items() if name not in CLOSED_STATUSES}
    pipeline.update({r.status: r.n for r in pipeline_rows})

    # Rejections in the last 6 months, by the stage that rejected.
    rejected_rows = db.execute(
        scoped(
            select(Submission.status, func.count().label("n"))
            .where(Submission.status.in_(REJECTED_STATUSES))
            .where(Submission.updated_at >= six_start)
        ).group_by(Submission.status)
    ).all()
    rejections = {name: 0 for name in REJECTED_STATUSES}
    rejections.update({r.status: r.n for r in rejected_rows})

    return {
        "as_of": as_of,
        "marketer_id": marketer_id,
        "periods": period_ranges(windows),
        "counts": totals,
        "open_pipeline": pipeline,
        "rejections_last_6_months": rejections,
    }


@router.get("/GetMarketerStatistics", operation_id="GetMarketerStatistics", summary="GetMarketerStatistics")
def marketer_statistics(
    user: CurrentUser,
    db: Database,
    as_of: date | None = None,
    include_inactive: bool = Query(False, description="Also list deactivated marketers"),
):
    """One row per marketer. Marketers get only their own row."""
    require_access(user)
    as_of = resolve_as_of(as_of)
    windows = periods(as_of)
    six_start = windows["last_6_months"][0]

    marketers = (
        users_table.join(user_roles_table, users_table.c.user_id == user_roles_table.c.user_id)
        .join(roles_table, user_roles_table.c.role_id == roles_table.c.role_id)
        .outerjoin(
            Submission,
            and_(Submission.marketer_id == users_table.c.user_id, in_window(six_start, as_of)),
        )
    )
    statement = (
        select(users_table.c.user_id, users_table.c.full_name, users_table.c.is_active, *count_columns(windows))
        .select_from(marketers)
        .where(roles_table.c.role_name == MARKETER)
        .group_by(users_table.c.user_id, users_table.c.full_name, users_table.c.is_active)
        .order_by(users_table.c.full_name)
    )
    if not is_management(user):
        statement = statement.where(users_table.c.user_id == user.user_id)
    elif not include_inactive:
        statement = statement.where(users_table.c.is_active == 1)

    rows = db.execute(statement).all()
    return {
        "as_of": as_of,
        "periods": period_ranges(windows),
        "marketers": [
            {
                "marketer_id": r.user_id,
                "name": r.full_name,
                "is_active": bool(r.is_active),
                "counts": counts_from_row(r),
            }
            for r in rows
        ],
    }


@router.get("/GetConsultantStatistics", operation_id="GetConsultantStatistics", summary="GetConsultantStatistics")
def consultant_statistics(
    user: CurrentUser,
    db: Database,
    as_of: date | None = None,
    marketer_id: int | None = Query(None, description="Managers / Super Admins only"),
    search: str = Query("", max_length=150),
    sort: Literal["name", "most_submitted", "least_submitted"] = "name",
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    """One row per consultant: every hotlisted consultant (even with 0 submissions),
    plus anyone else submitted in the last 6 months. Marketers see counts for their own submissions only."""
    require_access(user)
    as_of = resolve_as_of(as_of)
    marketer_id = resolve_marketer_filter(user, marketer_id)
    windows = periods(as_of)
    six_start = windows["last_6_months"][0]

    join_on = and_(Submission.consultant_id == Consultant.consultant_id, in_window(six_start, as_of))
    if marketer_id is not None:
        join_on = and_(join_on, Submission.marketer_id == marketer_id)

    six_month_client = func.coalesce(func.sum(case(
        (and_(Submission.client_submitted_on >= six_start, Submission.client_submitted_on <= as_of), 1), else_=0
    )), 0)

    statement = (
        select(
            Consultant.consultant_id,
            Consultant.first_name,
            Consultant.last_name,
            Consultant.email,
            Consultant.is_hotlisted,
            func.max(Submission.client_submitted_on).label("last_client_submission"),
            *count_columns(windows),
        )
        .select_from(Consultant)
        .outerjoin(Submission, join_on)
        .group_by(Consultant.consultant_id, Consultant.first_name, Consultant.last_name,
                  Consultant.email, Consultant.is_hotlisted)
        .having(or_(Consultant.is_hotlisted == True, func.count(Submission.submission_id) > 0))  # noqa: E712
    )
    if search:
        statement = statement.where(
            or_(
                Consultant.first_name.contains(search, autoescape=True),
                Consultant.last_name.contains(search, autoescape=True),
                Consultant.email.contains(search, autoescape=True),
            )
        )

    total = db.scalar(select(func.count()).select_from(statement.subquery()))
    order = {
        "name": (Consultant.first_name, Consultant.last_name),
        "most_submitted": (six_month_client.desc(), Consultant.first_name),
        "least_submitted": (six_month_client.asc(), Consultant.first_name),
    }[sort]
    rows = db.execute(statement.order_by(*order).offset(offset).limit(limit)).all()

    return {
        "as_of": as_of,
        "marketer_id": marketer_id,
        "periods": period_ranges(windows),
        "total": total,
        "offset": offset,
        "limit": limit,
        "consultants": [
            {
                "consultant_id": r.consultant_id,
                "name": f"{r.first_name} {r.last_name}",
                "email": r.email,
                "is_hotlisted": bool(r.is_hotlisted),
                "last_client_submission": r.last_client_submission,
                "counts": counts_from_row(r),
            }
            for r in rows
        ],
    }


@router.get("/GetDailySubmissionStatistics", operation_id="GetDailySubmissionStatistics", summary="GetDailySubmissionStatistics")
def daily_statistics(
    user: CurrentUser,
    db: Database,
    date_from: date | None = Query(None, description="Defaults to 29 days before date_to"),
    date_to: date | None = Query(None, description="Defaults to today"),
    marketer_id: int | None = Query(None, description="Managers / Super Admins only"),
):
    """Day-by-day counts (for charts and daily performance). Days with nothing show 0."""
    require_access(user)
    date_to = resolve_as_of(date_to)
    date_from = date_from or (date_to - timedelta(days=29))
    if date_from > date_to:
        raise HTTPException(422, "date_from must be on or before date_to")
    if (date_to - date_from).days >= MAX_DAILY_RANGE_DAYS:
        raise HTTPException(422, f"The range can be at most {MAX_DAILY_RANGE_DAYS} days")
    marketer_id = resolve_marketer_filter(user, marketer_id)

    def per_day(date_column):
        statement = (
            select(date_column.label("day"), func.count().label("n"))
            .where(date_column >= date_from)
            .where(date_column <= date_to)
            .group_by(date_column)
        )
        statement = scope(statement, user)
        if marketer_id is not None:
            statement = statement.where(Submission.marketer_id == marketer_id)
        return {r.day: r.n for r in db.execute(statement)}

    client = per_day(Submission.client_submitted_on)
    sent = per_day(Submission.submitted_on)

    days = []
    day = date_from
    while day <= date_to:
        days.append({"date": day, "client_submissions": client.get(day, 0), "profiles_sent": sent.get(day, 0)})
        day += timedelta(days=1)

    return {
        "date_from": date_from,
        "date_to": date_to,
        "marketer_id": marketer_id,
        "totals": {
            "client_submissions": sum(d["client_submissions"] for d in days),
            "profiles_sent": sum(d["profiles_sent"] for d in days),
        },
        "days": days,
    }