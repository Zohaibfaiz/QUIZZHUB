from typing import Literal

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.imports.parser import parse_and_validate_upload
from app.imports.service import commit_bulk_questions
from app.imports.template import build_csv_template, build_xlsx_template
from app.models import User
from app.schemas.imports import ImportCommitRequest, ImportCommitResponse, ImportPreviewResponse

router = APIRouter(prefix="/admin/imports", tags=["Admin Excel/CSV Import"])


@router.get("/template", summary="Download sample Excel (.xlsx) or CSV (.csv) import template")
def download_import_template(
    file_format: Literal["xlsx", "csv"] = Query(default="xlsx", alias="format"),
    _: User = Depends(require_admin),
) -> Response:
    if file_format == "csv":
        data = build_csv_template()
        return Response(
            content=data,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="quizzhub_questions_template.csv"'},
        )

    data = build_xlsx_template()
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="quizzhub_questions_template.xlsx"'},
    )


@router.post(
    "/preview",
    response_model=ImportPreviewResponse,
    summary="Upload and validate Excel/CSV questions before importing",
)
async def preview_import_file(
    file: UploadFile = File(...),
    _: User = Depends(require_admin),
) -> ImportPreviewResponse:
    content = await file.read()
    return parse_and_validate_upload(file.filename or "", content)


@router.post(
    "/quizzes/{quiz_id}/commit",
    response_model=ImportCommitResponse,
    summary="Save reviewed & valid imported questions into a quiz",
)
def commit_imported_questions(
    quiz_id: int,
    payload: ImportCommitRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ImportCommitResponse:
    return commit_bulk_questions(db, quiz_id, payload, source="import")
