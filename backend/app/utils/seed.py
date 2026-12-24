"""Idempotent database seed script for initial Admin and sample Student accounts."""

import os

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import StudentProfile, User, UserRole
from app.utils.logger import setup_logging
from app.utils.security import hash_password

logger = setup_logging(debug=False)

DEFAULT_ADMIN_EMAIL = os.getenv("SEED_ADMIN_EMAIL", "admin@quizzhub.edu")
DEFAULT_ADMIN_PASSWORD = os.getenv("SEED_ADMIN_PASSWORD", "Admin@1234")
DEFAULT_ADMIN_NAME = os.getenv("SEED_ADMIN_NAME", "System Administrator")

SAMPLE_STUDENTS = [
    {
        "email": "ayesha.khan@quizzhub.edu",
        "password": "Student@1234",
        "full_name": "Ayesha Khan",
        "registration_number": "QH-2026-001",
        "department": "Computer Science",
        "batch": "BSCS-2026",
    },
    {
        "email": "bilal.ahmed@quizzhub.edu",
        "password": "Student@1234",
        "full_name": "Bilal Ahmed",
        "registration_number": "QH-2026-002",
        "department": "Software Engineering",
        "batch": "BSSE-2026",
    },
]


def seed_database(db: Session) -> dict[str, int]:
    """Seed initial Admin and sample Students inside a single atomic transaction."""
    created_admins = 0
    created_students = 0

    existing_admin = db.scalar(select(User).where(User.email == DEFAULT_ADMIN_EMAIL))
    if not existing_admin:
        admin = User(
            email=DEFAULT_ADMIN_EMAIL,
            password_hash=hash_password(DEFAULT_ADMIN_PASSWORD),
            full_name=DEFAULT_ADMIN_NAME,
            role=UserRole.ADMIN.value,
            is_active=True,
        )
        db.add(admin)
        created_admins += 1

    for stu in SAMPLE_STUDENTS:
        existing_user = db.scalar(select(User).where(User.email == stu["email"]))
        if existing_user:
            continue

        user = User(
            email=stu["email"],
            password_hash=hash_password(stu["password"]),
            full_name=stu["full_name"],
            role=UserRole.STUDENT.value,
            is_active=True,
        )
        db.add(user)
        db.flush()  # Populate user.id inside the same transaction

        profile = StudentProfile(
            user_id=user.id,
            registration_number=stu["registration_number"],
            department=stu["department"],
            batch=stu["batch"],
        )
        db.add(profile)
        created_students += 1

    db.commit()
    return {"admins_created": created_admins, "students_created": created_students}


def main() -> None:
    db = SessionLocal()
    try:
        summary = seed_database(db)
        logger.info("Database seed completed: %s", summary)
    except Exception:
        db.rollback()
        logger.exception("Database seed failed; transaction rolled back.")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
