"""Generate downloadable Excel (.xlsx) and CSV (.csv) quiz import templates."""

import csv
import io

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

TEMPLATE_HEADERS = [
    "question_type",
    "statement",
    "option_a",
    "option_b",
    "option_c",
    "option_d",
    "correct_answer",
    "marks",
    "explanation",
]

SAMPLE_ROWS = [
    [
        "mcq",
        "Which data structure operates on a Last-In, First-Out (LIFO) principle?",
        "Queue",
        "Stack",
        "Linked List",
        "Binary Heap",
        "B",
        2,
        "Stacks push and pop elements from the top (LIFO).",
    ],
    [
        "true_false",
        "In PostgreSQL, a PRIMARY KEY column automatically enforces both UNIQUE and NOT NULL constraints.",
        "True",
        "False",
        "",
        "",
        "True",
        1,
        "Primary keys uniquely identify rows and cannot contain NULL values.",
    ],
    [
        "multi_select",
        "Which of the following HTTP methods are considered idempotent by RFC 9110?",
        "GET",
        "POST",
        "PUT",
        "DELETE",
        "A,C,D",
        3,
        "GET, PUT, and DELETE are idempotent; POST is not.",
    ],
]


def build_csv_template() -> bytes:
    """Return a UTF-8 CSV template with sample MCQ, True/False, and Multi-Select rows."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(TEMPLATE_HEADERS)
    for row in SAMPLE_ROWS:
        writer.writerow(row)
    return buffer.getvalue().encode("utf-8-sig")


def build_xlsx_template() -> bytes:
    """Return a styled Excel (.xlsx) workbook with Questions sheet and Instructions sheet."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Questions"

    header_fill = PatternFill(start_color="0D1B1E", end_color="0D1B1E", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)

    ws.append(TEMPLATE_HEADERS)
    for col_idx in range(1, len(TEMPLATE_HEADERS) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for row in SAMPLE_ROWS:
        ws.append(row)

    col_widths = {
        "A": 16,
        "B": 56,
        "C": 22,
        "D": 22,
        "E": 22,
        "F": 22,
        "G": 18,
        "H": 10,
        "I": 44,
    }
    for col_letter, width in col_widths.items():
        ws.column_dimensions[col_letter].width = width

    # Instructions reference sheet
    guide = wb.create_sheet(title="Instructions")
    guide.append(["Column", "Required", "Allowed Format / Notes"])
    guide_rows = [
        ["question_type", "Yes", "mcq, true_false, or multi_select"],
        ["statement", "Yes", "Clear question prompt (minimum 3 characters)"],
        ["option_a .. option_f", "A & B Yes", "At least option_a and option_b required (optional up to option_f)"],
        ["correct_answer", "Yes", "MCQ: A/B/C/D (or exact option text). True/False: True/False or A/B. Multi-Select: comma-separated letters e.g. A,C,D"],
        ["marks", "Optional", "Positive number (defaults to 1)"],
        ["explanation", "Optional", "Explanation displayed when results are released"],
    ]
    for r in guide_rows:
        guide.append(r)
    guide.column_dimensions["A"].width = 24
    guide.column_dimensions["B"].width = 14
    guide.column_dimensions["C"].width = 80

    output = io.BytesIO()
    wb.save(output)
    return output.getvalue()
