from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import settings
from app.db.session import engine
from app.modules.auth.router import router as auth_router
from app.modules.lookups.router import router as lookups_router
from app.modules.marketing.router import router as marketing_router
from app.modules.recruiting.router import router as recruiting_router
from app.modules.users.router import router as users_router

app = FastAPI(
    title="IT Staffing API",
    # Hide Swagger (/docs) in production.
    docs_url="/docs" if settings.environment == "development" else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.environment == "development" else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(recruiting_router)
app.include_router(lookups_router)
app.include_router(marketing_router)


class HealthResponse(BaseModel):
    status: str


@app.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check() -> HealthResponse:
    return HealthResponse(status="ok")


@app.get("/health/database", tags=["Health"])
def database_health() -> dict[str, str]:
    with engine.connect() as connection:
        connection.execute(text("SELECT 1")).scalar_one()
    return {"database": "connected"}