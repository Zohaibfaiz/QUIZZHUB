"""User-scoped notifications service for Admins and Students."""

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.models import Notification, User
from app.schemas.notification import (
    NotificationActionResponse,
    NotificationItem,
    NotificationListResponse,
)


def _count_unread(db: Session, user_id: int) -> int:
    return int(
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == user_id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )


def list_user_notifications(
    db: Session,
    user: User,
    *,
    unread_only: bool = False,
    limit: int = 30,
) -> NotificationListResponse:
    """Return current user's notifications newest-first with unread & total counts."""
    unread_count = _count_unread(db, user.id)
    total_count = int(
        db.scalar(select(func.count(Notification.id)).where(Notification.user_id == user.id)) or 0
    )

    stmt = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    stmt = stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(limit)

    rows = db.scalars(stmt).all()
    return NotificationListResponse(
        unread_count=unread_count,
        total_count=total_count,
        items=[NotificationItem.model_validate(row) for row in rows],
    )


def mark_notification_read(
    db: Session,
    user: User,
    notification_id: int,
) -> NotificationActionResponse:
    """Mark a single notification owned by the current user as read."""
    notif = db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user.id,
        )
    )
    if not notif:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )

    updated = 0
    if not notif.is_read:
        notif.is_read = True
        db.commit()
        updated = 1

    return NotificationActionResponse(
        updated_count=updated,
        unread_count=_count_unread(db, user.id),
    )


def mark_all_notifications_read(
    db: Session,
    user: User,
) -> NotificationActionResponse:
    """Mark every unread notification for the current user as read."""
    result = db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return NotificationActionResponse(
        updated_count=int(result.rowcount or 0),
        unread_count=0,
    )


def delete_notification(
    db: Session,
    user: User,
    notification_id: int,
) -> NotificationActionResponse:
    """Delete a notification strictly owned by the current user."""
    notif = db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user.id,
        )
    )
    if not notif:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )

    db.delete(notif)
    db.commit()
    return NotificationActionResponse(
        updated_count=1,
        unread_count=_count_unread(db, user.id),
    )
