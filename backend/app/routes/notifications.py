from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.dependencies.auth import get_current_user
from app.dependencies.db import get_db
from app.models import User
from app.schemas.notification import NotificationActionResponse, NotificationListResponse
from app.services.notification_service import (
    delete_notification,
    list_user_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=NotificationListResponse, summary="List current user's notifications")
def read_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=30, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationListResponse:
    return list_user_notifications(db, current_user, unread_only=unread_only, limit=limit)


@router.patch(
    "/read-all",
    response_model=NotificationActionResponse,
    summary="Mark all notifications for the current user as read",
)
def read_all_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationActionResponse:
    return mark_all_notifications_read(db, current_user)


@router.patch(
    "/{notification_id}/read",
    response_model=NotificationActionResponse,
    summary="Mark a single notification as read",
)
def read_single_notification(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationActionResponse:
    return mark_notification_read(db, current_user, notification_id)


@router.delete(
    "/{notification_id}",
    response_model=NotificationActionResponse,
    summary="Dismiss / delete a notification owned by the current user",
)
def remove_notification(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationActionResponse:
    return delete_notification(db, current_user, notification_id)
