"""Excel (.xlsx) and CSV (.csv) quiz question parser with strict row-level validation."""

import csv
from decimal import Decimal, InvalidOperation
import io
import re

from fastapi import HTTPException, status
from openpyxl import load_workbook

from app.schemas.imports import (
    ImportPreviewQuestion,
    ImportPreviewResponse,
    ImportRowError,
)
from app.schemas.quiz import QuestionOptionInput

MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB safety limit
REQUIRED_COLUMNS = {"question_type", "statement", "option_a", "option_b", "correct_answer"}
OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"]

TYPE_ALIASES = {
    "mcq": "mcq",
    "multiple_choice": "mcq",
    "multiple choice": "mcq",
    "single_choice": "mcq",
    "true_false": "true_false",
    "true/false": "true_false",
    "true false": "true_false",
    "tf": "true_false",
    "boolean": "true_false",
    "multi_select": "multi_select",
    "multi-select": "multi_select",
    "multiple_select": "multi_select",
    "multiple select": "multi_select",
    "msq": "multi_select",
}


def _clean_cell(value: object) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    return "" if text.lower() == "nan" else text


def _normalize_header(col_name: object) -> str:
    return re.sub(r"[\s\-]+", "_", str(col_name or "").strip().lower())


def _extract_rows(file_format: str, content: bytes) -> tuple[list[str], list[tuple[int, list[object]]]]:
    """Return normalized header list and (1-based excel row number, raw cells) pairs."""
    if file_format == "xlsx":
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        try:
            ws = wb.active
            if ws is None:
                return [], []
            raw_rows = list(ws.iter_rows(values_only=True))
        finally:
            wb.close()
        if not raw_rows:
            return [], []
        headers = [_normalize_header(c) for c in raw_rows[0]]
        data_rows = [(idx + 2, list(r)) for idx, r in enumerate(raw_rows[1:])]
        return headers, data_rows

    # CSV parsing (UTF-8 with BOM support)
    text = content.decode("utf-8-sig")
    reader = csv.reader(io.StringIO(text))
    raw_rows = list(reader)
    if not raw_rows:
        return [], []
    headers = [_normalize_header(c) for c in raw_rows[0]]
    data_rows = [(idx + 2, list(r)) for idx, r in enumerate(raw_rows[1:])]
    return headers, data_rows


def parse_and_validate_upload(filename: str, content: bytes) -> ImportPreviewResponse:
    """Validate uploaded .xlsx or .csv file and return valid preview rows + explicit row errors."""
    if not filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Filename is required.")

    lower_name = filename.lower()
    if lower_name.endswith(".xlsx"):
        file_format = "xlsx"
    elif lower_name.endswith(".csv"):
        file_format = "csv"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file format. Please upload an Excel (.xlsx) or CSV (.csv) file.",
        )

    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File exceeds the 5 MB upload limit.",
        )

    try:
        headers, data_rows = _extract_rows(file_format, content)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unable to read {file_format.upper()} file: {exc}",
        ) from exc

    non_empty_headers = [h for h in headers if h]
    if not non_empty_headers:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded spreadsheet contains no columns or rows.",
        )

    missing_cols = sorted(REQUIRED_COLUMNS - set(headers))
    if missing_cols:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Missing required column(s): "
                + ", ".join(missing_cols)
                + ". Download the sample template to verify column names."
            ),
        )

    valid_questions: list[ImportPreviewQuestion] = []
    errors: list[ImportRowError] = []
    total_rows = 0

    for excel_row_num, raw_cells in data_rows:
        row_values: dict[str, str] = {}
        for col_idx, col_name in enumerate(headers):
            if not col_name:
                continue
            cell_val = raw_cells[col_idx] if col_idx < len(raw_cells) else None
            row_values[col_name] = _clean_cell(cell_val)

        if not any(row_values.values()):
            continue

        total_rows += 1
        raw_statement = row_values.get("statement", "")
        row_errors: list[ImportRowError] = []

        # 1. Validate question_type
        raw_type = row_values.get("question_type", "").lower()
        q_type = TYPE_ALIASES.get(raw_type)
        if not q_type:
            row_errors.append(
                ImportRowError(
                    row_number=excel_row_num,
                    field="question_type",
                    message=(
                        f"Invalid question_type '{row_values.get('question_type', '')}'. "
                        "Use 'mcq', 'true_false', or 'multi_select'."
                    ),
                    raw_statement=raw_statement or None,
                )
            )

        # 2. Validate statement
        if len(raw_statement) < 3:
            row_errors.append(
                ImportRowError(
                    row_number=excel_row_num,
                    field="statement",
                    message="Question statement must be at least 3 characters long.",
                    raw_statement=raw_statement or None,
                )
            )

        # 3. Validate marks (optional, defaults to 1.00)
        raw_marks = row_values.get("marks", "")
        marks = Decimal("1.00")
        if raw_marks:
            try:
                parsed_marks = Decimal(raw_marks)
                if parsed_marks <= Decimal("0") or parsed_marks > Decimal("1000"):
                    raise InvalidOperation()
                marks = parsed_marks.quantize(Decimal("0.01"))
            except (InvalidOperation, ValueError):
                row_errors.append(
                    ImportRowError(
                        row_number=excel_row_num,
                        field="marks",
                        message=f"Invalid marks value '{raw_marks}'. Must be a positive number.",
                        raw_statement=raw_statement or None,
                    )
                )

        # 4. Collect non-empty options
        letter_to_text: dict[str, str] = {}
        ordered_options: list[tuple[str, str]] = []
        for letter in OPTION_LETTERS:
            col_key = f"option_{letter.lower()}"
            val = row_values.get(col_key, "")
            if val:
                letter_to_text[letter] = val
                ordered_options.append((letter, val))

        if q_type == "true_false":
            if len(ordered_options) != 2:
                row_errors.append(
                    ImportRowError(
                        row_number=excel_row_num,
                        field="options",
                        message="True/False questions must have exactly 2 options (option_a and option_b).",
                        raw_statement=raw_statement or None,
                    )
                )
        elif len(ordered_options) < 2:
            row_errors.append(
                ImportRowError(
                    row_number=excel_row_num,
                    field="options",
                    message="At least 2 non-empty answer options (option_a, option_b) are required.",
                    raw_statement=raw_statement or None,
                )
            )

        # 5. Validate correct_answer against collected options
        raw_correct = row_values.get("correct_answer", "")
        correct_indices: set[int] = set()
        if not raw_correct:
            row_errors.append(
                ImportRowError(
                    row_number=excel_row_num,
                    field="correct_answer",
                    message="correct_answer is required.",
                    raw_statement=raw_statement or None,
                )
            )
        elif ordered_options:
            tokens = [t.strip() for t in re.split(r"[,;|]+", raw_correct) if t.strip()]
            letter_index_map = {letter: idx for idx, (letter, _) in enumerate(ordered_options)}
            text_index_map = {text.lower(): idx for idx, (_, text) in enumerate(ordered_options)}

            unmatched: list[str] = []
            for token in tokens:
                upper_tok = token.upper()
                lower_tok = token.lower()
                if upper_tok in letter_index_map:
                    correct_indices.add(letter_index_map[upper_tok])
                elif upper_tok.startswith("OPTION_") and upper_tok[-1:] in letter_index_map:
                    correct_indices.add(letter_index_map[upper_tok[-1:]])
                elif lower_tok in text_index_map:
                    correct_indices.add(text_index_map[lower_tok])
                else:
                    unmatched.append(token)

            if unmatched:
                row_errors.append(
                    ImportRowError(
                        row_number=excel_row_num,
                        field="correct_answer",
                        message=(
                            f"Unrecognized correct_answer token(s): {', '.join(unmatched)}. "
                            f"Available options: {', '.join(letter_to_text.keys())}."
                        ),
                        raw_statement=raw_statement or None,
                    )
                )
            elif q_type in ("mcq", "true_false") and len(correct_indices) != 1:
                row_errors.append(
                    ImportRowError(
                        row_number=excel_row_num,
                        field="correct_answer",
                        message=f"{q_type} questions must specify exactly 1 correct answer.",
                        raw_statement=raw_statement or None,
                    )
                )
            elif q_type == "multi_select" and len(correct_indices) < 1:
                row_errors.append(
                    ImportRowError(
                        row_number=excel_row_num,
                        field="correct_answer",
                        message="Multiple Select questions must specify at least 1 correct answer.",
                        raw_statement=raw_statement or None,
                    )
                )

        if row_errors:
            errors.extend(row_errors)
            continue

        valid_questions.append(
            ImportPreviewQuestion(
                row_number=excel_row_num,
                question_type=q_type,
                statement=raw_statement,
                marks=marks,
                explanation=row_values.get("explanation") or None,
                options=[
                    QuestionOptionInput(
                        option_text=opt_text,
                        is_correct=(idx in correct_indices),
                    )
                    for idx, (_, opt_text) in enumerate(ordered_options)
                ],
            )
        )

    if total_rows == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No question rows found in the uploaded file.",
        )

    invalid_row_nums = {err.row_number for err in errors}

    return ImportPreviewResponse(
        filename=filename,
        file_format=file_format,
        total_rows=total_rows,
        valid_count=len(valid_questions),
        invalid_count=len(invalid_row_nums),
        valid_questions=valid_questions,
        errors=errors,
    )
