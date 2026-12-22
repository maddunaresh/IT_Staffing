from pydantic import BaseModel, ConfigDict, EmailStr, Field


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=1, max_length=256)


class UserProfile(BaseModel):
    """The signed-in user, as the API and the frontend see them."""

    user_id: int
    full_name: str
    email: EmailStr
    roles: list[str]
    permissions: list[str] = []
    # Roles this user may give when onboarding an employee (empty = cannot onboard).
    onboard_roles: list[str] = []
    must_change_password: bool = False


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile