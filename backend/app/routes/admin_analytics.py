from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.models import User
from app.schemas.analytics import AdminAnalyticsResponse
from app.services.analytics_service import get_admin_analytics

router = APIRouter(prefix="/admin/analytics", tags=["Admin Analytics & Reports"])


@router.get("", response_model=AdminAnalyticsResponse, summary="Get comprehensive quiz, student, question & security analytics")
def read_analytics(
    quiz_id: int | None = Query(default=None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminAnalyticsResponse:
    return get_admin_analytics(db, quiz_id=quiz_id)
