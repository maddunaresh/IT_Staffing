from fastapi import APIRouter, Depends

from app.core.permissions import Permission, Role
from app.db.session import DbSession
from app.modules.auth.dependencies import require_permission
from app.modules.auth.schemas import UserProfile
from app.modules.users import service
from app.modules.users.schemas import EmployeeOut, OnboardEmployeeRequest, StaffListItem

router = APIRouter(prefix="/admin", tags=["Employees"])

can_view = require_permission(Permission.EMPLOYEES_VIEW)
can_onboard = require_permission(
    Permission.EMPLOYEES_ONBOARD_MANAGER,
    Permission.EMPLOYEES_ONBOARD_STAFF,
)


@router.post("/users", response_model=EmployeeOut, status_code=201)
def onboard_employee(
    body: OnboardEmployeeRequest,
    db: DbSession,
    actor: UserProfile = Depends(can_onboard),
) -> EmployeeOut:
    """Create an employee and email them a temporary password.
    Managers can only onboard Recruiters and Marketers."""
    return service.onboard_employee(db, actor, body)


@router.get("/users", response_model=list[EmployeeOut], dependencies=[Depends(can_view)])
def list_employees(db: DbSession) -> list[EmployeeOut]:
    return service.list_employees(db)


@router.get("/recruiters", response_model=list[StaffListItem], dependencies=[Depends(can_view)])
def list_recruiters(db: DbSession) -> list[StaffListItem]:
    return service.list_active_by_role(db, Role.RECRUITER)


@router.get("/marketers", response_model=list[StaffListItem], dependencies=[Depends(can_view)])
def list_marketers(db: DbSession) -> list[StaffListItem]:
    return service.list_active_by_role(db, Role.MARKETER)