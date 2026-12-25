from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.models import User
from app.schemas.reapproval import (
    AdminReapprovalDetailResponse,
    AdminReapprovalListResponse,
    ReapprovalApproveRequest,
    ReapprovalRejectRequest,
    ReapprovalRequestItem,
)
from app.services.reapproval_service import (
    approve_reapproval_request,
    direct_admin_resume_attempt,
    get_admin_reapproval_detail,
    list_admin_reapproval_requests,
    reject_reapproval_request,
)

router = APIRouter(prefix="/admin/reapprovals", tags=["Admin Reapproval & Resume"])


@router.get("", response_model=AdminReapprovalListResponse, summary="List student reapproval requests")
def read_reapprovals(
    status_filter: str = Query(default="all", alias="status"),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminReapprovalListResponse:
    return list_admin_reapproval_requests(db, status_filter=status_filter)


@router.get(
    "/{request_id}",
    response_model=AdminReapprovalDetailResponse,
    summary="Inspect reapproval request with full attempt answers, timer & security logs",
)
def read_reapproval_detail(
    request_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminReapprovalDetailResponse:
    return get_admin_reapproval_detail(db, request_id)


@router.post(
    "/{request_id}/approve",
    response_model=ReapprovalRequestItem,
    summary="Approve reapproval (exact-point resume, timer stays paused until student resumes)",
)
def approve_request(
    request_id: int,
    payload: ReapprovalApproveRequest | None = None,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ReapprovalRequestItem:
    return approve_reapproval_request(db, admin, request_id, payload or ReapprovalApproveRequest())


@router.post(
    "/{request_id}/reject",
    response_model=ReapprovalRequestItem,
    summary="Reject reapproval (keep suspended or disqualify, preserving all answers & logs)",
)
def reject_request(
    request_id: int,
    payload: ReapprovalRejectRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ReapprovalRequestItem:
    return reject_reapproval_request(db, admin, request_id, payload)


@router.post(
    "/attempts/{attempt_id}/direct-resume",
    summary="Directly approve a suspended attempt to resume",
)
def direct_resume(
    attempt_id: int,
    payload: ReapprovalApproveRequest | None = None,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, str | int]:
    return direct_admin_resume_attempt(db, admin, attempt_id, payload or ReapprovalApproveRequest())
