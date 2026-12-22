from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.permissions import Role


class OnboardEmployeeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    first_name: str = Field(min_length=1, max_length=75)
    last_name: str = Field(min_length=1, max_length=75)
    phone_number: str = Field(pattern=r"^\+?[0-9 ()\-]{7,20}$")
    email: EmailStr = Field(max_length=254)
    role: Role


class EmployeeOut(BaseModel):
    user_id: int
    first_name: str | None
    last_name: str | None
    full_name: str
    phone_number: str | None
    email: str
    is_active: bool
    roles: list[str]
    # True until the employee signs in and replaces the emailed password.
    must_change_password: bool
    created_at: datetime | None
    created_by: str | None
    last_login_at: datetime | None


class StaffListItem(BaseModel):
    full_name: str
    login_id: int
    email: EmailStr