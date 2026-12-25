from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    expected_role: Literal["admin", "student"] | None = None


class StudentProfileSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    registration_number: str
    department: str | None = None
    batch: str | None = None
    phone: str | None = None


class UserPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str
    role: Literal["admin", "student"]
    is_active: bool
    last_login_at: datetime | None = None
    created_at: datetime
    student_profile: StudentProfileSummary | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserPublic


class LogoutResponse(BaseModel):
    message: str
