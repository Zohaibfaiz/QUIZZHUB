from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import StudentProfile, User, UserRole
from app.schemas.auth import LoginRequest, StudentSignupRequest, TokenResponse, UserPublic
from app.utils.security import create_access_token, hash_password, verify_password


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


def register_student_account(db: Session, payload: StudentSignupRequest) -> TokenResponse:
    """Create a new Student-only account (never Admin), persist profile, and issue JWT."""
    normalized_email = payload.email.strip().lower()
    normalized_reg = payload.registration_number.strip().upper()

    if db.scalar(select(User.id).where(func.lower(User.email) == normalized_email)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please sign in instead.",
        )

    if db.scalar(
        select(StudentProfile.id).where(
            func.lower(StudentProfile.registration_number) == normalized_reg.lower()
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This registration / roll number is already registered.",
        )

    now = datetime.now(timezone.utc)
    try:
        user = User(
            email=normalized_email,
            password_hash=hash_password(payload.password),
            full_name=payload.full_name.strip(),
            role=UserRole.STUDENT.value,  # Strictly hardcoded — admin signup is never public
            is_active=True,
            last_login_at=now,
        )
        db.add(user)
        db.flush()

        profile = StudentProfile(
            user_id=user.id,
            registration_number=normalized_reg,
            department=(payload.department.strip() if payload.department and payload.department.strip() else None),
            batch=(payload.batch.strip() if payload.batch and payload.batch.strip() else None),
        )
        db.add(profile)
        db.commit()
    except Exception:
        db.rollback()
        raise

    loaded_user = db.scalar(
        select(User)
        .options(joinedload(User.student_profile))
        .where(User.id == user.id)
    )

    token, expires_in = create_access_token(
        user_id=loaded_user.id,
        email=loaded_user.email,
        role=loaded_user.role,
    )

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in=expires_in,
        user=UserPublic.model_validate(loaded_user),
    )
