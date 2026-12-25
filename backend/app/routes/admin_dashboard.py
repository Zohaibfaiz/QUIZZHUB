from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.models import User
from app.schemas.admin import AdminDashboardResponse
from app.services.dashboard_service import get_admin_dashboard

router = APIRouter(prefix="/admin/dashboard", tags=["Admin Dashboard"])


@router.get("", response_model=AdminDashboardResponse, summary="Get Admin dashboard metrics & feeds")
def read_admin_dashboard(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminDashboardResponse:
    return get_admin_dashboard(db)
