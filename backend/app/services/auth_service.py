from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import User
from app.schemas.auth import LoginRequest, TokenResponse, UserPublic
from app.utils.security import create_access_token, verify_password


def authenticate_user(db: Session, payload: LoginRequest) -> TokenResponse:
    """Validate credentials, enforce active status & role portal rules, and issue JWT."""
    normalized_email = payload.email.strip().lower()

    user = db.scalar(
        select(User)
        .options(joinedload(User.student_profile))
        .where(func.lower(User.email) == normalized_email)
    )

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Please contact the administrator.",
        )

    if payload.expected_role and user.role != payload.expected_role:
        target_portal = "Admin" if user.role == "admin" else "Student"
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This account belongs to the {target_portal} portal. Please switch tabs to sign in.",
        )

    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)

    token, expires_in = create_access_token(
        user_id=user.id,
        email=user.email,
        role=user.role,
    )

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in=expires_in,
        user=UserPublic.model_validate(user),
    )
