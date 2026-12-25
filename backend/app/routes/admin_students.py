from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.models import User
from app.schemas.admin import (
    DeleteResponse,
    StudentCreateRequest,
    StudentDetailResponse,
    StudentFilterStatus,
    StudentItem,
    StudentListResponse,
    StudentStatusUpdateRequest,
    StudentUpdateRequest,
)
from app.services.student_service import (
    create_student,
    delete_student,
    get_student_detail,
    list_students,
    set_student_status,
    update_student,
)

router = APIRouter(prefix="/admin/students", tags=["Admin Student Management"])


@router.get("", response_model=StudentListResponse, summary="List, search, and filter students")
def get_students(
    q: str | None = Query(default=None, description="Search by name, email, reg #, or department"),
    status_filter: StudentFilterStatus = Query(default="all", alias="status"),
    department: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentListResponse:
    return list_students(
        db,
        search=q,
        status_filter=status_filter,
        department=department,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=StudentItem,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new student account",
)
def add_student(
    payload: StudentCreateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentItem:
    return create_student(db, payload)


@router.get("/{student_id}", response_model=StudentDetailResponse, summary="Get student details & quiz history")
def read_student_detail(
    student_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentDetailResponse:
    return get_student_detail(db, student_id)


@router.put("/{student_id}", response_model=StudentItem, summary="Update student account details")
def edit_student(
    student_id: int,
    payload: StudentUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentItem:
    return update_student(db, student_id, payload)


@router.patch("/{student_id}/status", response_model=StudentItem, summary="Activate or deactivate student")
def toggle_student_status(
    student_id: int,
    payload: StudentStatusUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentItem:
    return set_student_status(db, student_id, payload.is_active)


@router.delete("/{student_id}", response_model=DeleteResponse, summary="Delete a student account")
def remove_student(
    student_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DeleteResponse:
    return delete_student(db, student_id)
