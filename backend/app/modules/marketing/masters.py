"""Marketing module - Skills, Clients, Vendors, Prime Vendors and Implementation Partners
(all under /marketing). Used by submissions now and interviews later.

- Any signed-in user can view and add.
- No duplicates: names are compared ignoring upper/lower case and ALL spaces,
  so "Tek Systems", "TEKSYSTEMS" and " tek  systems " are the same name.
- Marketing skills are a separate list from the recruiting skills (/lookups/skills).
"""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.marketing.models import (
    Client,
    ImplementationPartner,
    MarketingSkill,
    PrimeVendor,
    Vendor,
    name_key,
)
from app.modules.marketing.submissions import CurrentUser, Database

router = APIRouter(tags=["Marketing - Skills, Clients and Vendors"])


class NameInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=150)


class ItemOut(BaseModel):
    id: int
    name: str


class AddedOut(ItemOut):
    message: str


def list_items(db: Session, model, search: str = "", limit: int | None = None) -> list[ItemOut]:
    # Alphabetical, ignoring upper/lower case.
    statement = select(model).order_by(model.name_key, model.id)
    if search:
        # Search also ignores spaces and case: "tek sys" finds "TekSystems".
        statement = statement.where(model.name_key.contains(name_key(search), autoescape=True))
    if limit:
        statement = statement.limit(limit)
    return [ItemOut(id=item.id, name=item.name) for item in db.scalars(statement)]


def add_item(db: Session, model, raw_name: str, label: str, max_length: int = 150) -> AddedOut:
    name = " ".join(raw_name.split())  # tidy extra spaces for display
    if len(name) > max_length:
        raise HTTPException(422, f"{label} name can be at most {max_length} characters")
    key = name_key(name)

    def duplicate_error(existing):
        return HTTPException(409, f"{label} '{existing.name}' already exists (id {existing.id})")

    existing = db.scalars(select(model).where(model.name_key == key)).first()
    if existing is not None:
        raise duplicate_error(existing)

    item = model(name=name, name_key=key)
    try:
        db.add(item)
        db.flush()
        result = AddedOut(id=item.id, name=item.name, message=f"{label} added successfully")
        db.commit()
    except IntegrityError as exc:
        # Someone added the same name at the same moment: the unique key stopped it.
        db.rollback()
        existing = db.scalars(select(model).where(model.name_key == key)).first()
        if existing is not None:
            raise duplicate_error(existing) from exc
        raise
    return result


def search_param(what: str):
    return Query("", max_length=150, description=f"Part of the {what} name (case and spaces ignored)")


# ---------- Skills ----------


@router.get("/GetSkills", response_model=list[ItemOut], operation_id="GetSkills", summary="GetSkills")
def get_skills(user: CurrentUser, db: Database, search: str = search_param("skill")):
    """Marketing skills: id and name (not the recruiting /lookups/skills list)."""
    return list_items(db, MarketingSkill, search)


@router.post("/AddSkill", response_model=AddedOut, status_code=201, operation_id="AddSkill", summary="AddSkill")
def add_skill(body: NameInput, user: CurrentUser, db: Database):
    return add_item(db, MarketingSkill, body.name, "Skill", max_length=100)


# ---------- Clients ----------


@router.get("/GetClients", response_model=list[ItemOut], operation_id="GetClients", summary="GetClients")
def get_clients(user: CurrentUser, db: Database, search: str = search_param("client"),
                limit: int = Query(500, ge=1, le=2000)):
    return list_items(db, Client, search, limit)


@router.post("/AddClient", response_model=AddedOut, status_code=201, operation_id="AddClient", summary="AddClient")
def add_client(body: NameInput, user: CurrentUser, db: Database):
    return add_item(db, Client, body.name, "Client")


# ---------- Vendors ----------


@router.get("/GetVendors", response_model=list[ItemOut], operation_id="GetVendors", summary="GetVendors")
def get_vendors(user: CurrentUser, db: Database, search: str = search_param("vendor"),
                limit: int = Query(500, ge=1, le=2000)):
    return list_items(db, Vendor, search, limit)


@router.post("/AddVendor", response_model=AddedOut, status_code=201, operation_id="AddVendor", summary="AddVendor")
def add_vendor(body: NameInput, user: CurrentUser, db: Database):
    return add_item(db, Vendor, body.name, "Vendor")


# ---------- Prime Vendors ----------


@router.get("/GetPrimeVendors", response_model=list[ItemOut], operation_id="GetPrimeVendors", summary="GetPrimeVendors")
def get_prime_vendors(user: CurrentUser, db: Database, search: str = search_param("prime vendor"),
                      limit: int = Query(500, ge=1, le=2000)):
    return list_items(db, PrimeVendor, search, limit)


@router.post("/AddPrimeVendor", response_model=AddedOut, status_code=201, operation_id="AddPrimeVendor", summary="AddPrimeVendor")
def add_prime_vendor(body: NameInput, user: CurrentUser, db: Database):
    return add_item(db, PrimeVendor, body.name, "Prime Vendor")


# ---------- Implementation Partners ----------


@router.get("/GetImplementationPartners", response_model=list[ItemOut],
            operation_id="GetImplementationPartners", summary="GetImplementationPartners")
def get_implementation_partners(user: CurrentUser, db: Database, search: str = search_param("implementation partner"),
                                limit: int = Query(500, ge=1, le=2000)):
    return list_items(db, ImplementationPartner, search, limit)


@router.post("/AddImplementationPartner", response_model=AddedOut, status_code=201,
             operation_id="AddImplementationPartner", summary="AddImplementationPartner")
def add_implementation_partner(body: NameInput, user: CurrentUser, db: Database):
    return add_item(db, ImplementationPartner, body.name, "Implementation Partner")