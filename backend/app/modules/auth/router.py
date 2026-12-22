from fastapi import APIRouter, Depends, Request

from app.core.rate_limit import client_ip, login_limiter
from app.db.session import DbSession
from app.modules.auth import service
from app.modules.auth.dependencies import get_user_allowing_password_change
from app.modules.auth.schemas import ChangePasswordRequest, LoginRequest, LoginResponse, UserProfile

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest, request: Request, db: DbSession) -> LoginResponse:
    login_limiter.check(client_ip(request))
    return service.login(db, body.email, body.password)


@router.get("/me", response_model=UserProfile)
def me(user: UserProfile = Depends(get_user_allowing_password_change)) -> UserProfile:
    return user


@router.post("/change-password", response_model=LoginResponse)
def change_password(
    body: ChangePasswordRequest,
    request: Request,
    db: DbSession,
    user: UserProfile = Depends(get_user_allowing_password_change),
) -> LoginResponse:
    login_limiter.check(client_ip(request))
    return service.change_password(db, user.user_id, body.current_password, body.new_password)