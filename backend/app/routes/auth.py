from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.dependencies.auth import get_current_user, require_admin, require_student
from app.dependencies.db import get_db
from app.models import User
from app.schemas.auth import LoginRequest, LogoutResponse, TokenResponse, UserPublic
from app.services.auth_service import authenticate_user

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse, summary="Sign in as Admin or Student")
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate an existing Admin or Admin-created Student account (no public registration)."""
    return authenticate_user(db, payload)


@router.get("/me", response_model=UserPublic, summary="Get authenticated user profile")
def get_me(current_user: User = Depends(get_current_user)) -> UserPublic:
    return UserPublic.model_validate(current_user)


@router.post("/logout", response_model=LogoutResponse, summary="Sign out of current session")
def logout(current_user: User = Depends(get_current_user)) -> LogoutResponse:
    return LogoutResponse(message=f"Signed out {current_user.email} successfully.")


@router.get("/verify-admin", summary="Verify Admin RBAC authorization")
def verify_admin_access(admin: User = Depends(require_admin)) -> dict[str, str | int]:
    return {"authorized": "admin", "user_id": admin.id, "email": admin.email}


@router.get("/verify-student", summary="Verify Student RBAC authorization")
def verify_student_access(student: User = Depends(require_student)) -> dict[str, str | int]:
    return {"authorized": "student", "user_id": student.id, "email": student.email}
