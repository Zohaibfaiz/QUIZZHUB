from fastapi import APIRouter

from app.config import settings
from app.database import check_db_connection
from app.schemas.health import HealthResponse

router = APIRouter(prefix="/health", tags=["System Health"])


@router.get("", response_model=HealthResponse, summary="Check API and PostgreSQL health")
def get_health() -> HealthResponse:
    connected, info = check_db_connection()
    short_info = info.split(",")[0] if connected else "PostgreSQL unavailable"
    return HealthResponse.build(
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        database_connected=connected,
        database_info=short_info,
    )
