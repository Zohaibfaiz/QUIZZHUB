from contextlib import asynccontextmanager
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.config import settings
from app.database import Base, SessionLocal, check_db_connection, engine
from app.routes.admin_ai import router as admin_ai_router
from app.routes.admin_analytics import router as admin_analytics_router
from app.routes.admin_dashboard import router as admin_dashboard_router
from app.routes.admin_imports import router as admin_imports_router
from app.routes.admin_monitoring import router as admin_monitoring_router
from app.routes.admin_quizzes import router as admin_quizzes_router
from app.routes.admin_reapprovals import router as admin_reapprovals_router
from app.routes.admin_results import router as admin_results_router
from app.routes.admin_students import router as admin_students_router
from app.routes.admin_warnings import router as admin_warnings_router
from app.routes.auth import router as auth_router
from app.routes.health import router as health_router
from app.routes.notifications import router as notifications_router
from app.routes.student_portal import router as student_portal_router
from app.services.scheduler_service import start_scheduler, stop_scheduler
from app.utils.logger import setup_logging

logger = setup_logging(debug=settings.DEBUG)


def _ensure_serverless_db_ready() -> None:
    """Idempotently create tables and seed initial accounts when running on serverless platforms."""
    import app.models  # noqa: F401
    from app.utils.seed import seed_database

    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT pg_advisory_lock(884210)"))
            try:
                existing_tables = set(inspect(conn).get_table_names())
                if "users" not in existing_tables:
                    logger.info("Bootstrapping PostgreSQL schema for fresh serverless deployment...")
                    Base.metadata.create_all(bind=conn)
                    conn.commit()
                    db = SessionLocal()
                    try:
                        summary = seed_database(db)
                        logger.info("Serverless initial seed completed: %s", summary)
                    finally:
                        db.close()
            finally:
                conn.execute(text("SELECT pg_advisory_unlock(884210)"))
                conn.commit()
    except Exception:
        logger.exception("Serverless DB bootstrap check failed.")


@asynccontextmanager
async def lifespan(_: FastAPI):
    is_serverless = bool(os.getenv("VERCEL"))
    if settings.ENVIRONMENT.lower() == "production" and settings.JWT_SECRET_KEY.startswith("change-me"):
        logger.critical(
            "SECURITY WARNING: JWT_SECRET_KEY is using a placeholder value in production! "
            "Set a strong 64-character random secret immediately."
        )
    connected, info = check_db_connection()
    if connected:
        logger.info("PostgreSQL connected: %s", info.split(",")[0])
        if is_serverless:
            _ensure_serverless_db_ready()
        elif settings.ENVIRONMENT != "test":
            start_scheduler()
    else:
        logger.warning("PostgreSQL not reachable at startup: %s", info)
    yield
    if not is_serverless:
        stop_scheduler()
    logger.info("QUIZZHUB API shutting down cleanly.")


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health_router, prefix=settings.API_V1_PREFIX)
    app.include_router(auth_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_dashboard_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_students_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_quizzes_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_imports_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_ai_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_monitoring_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_reapprovals_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_warnings_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_results_router, prefix=settings.API_V1_PREFIX)
    app.include_router(admin_analytics_router, prefix=settings.API_V1_PREFIX)
    app.include_router(notifications_router, prefix=settings.API_V1_PREFIX)
    app.include_router(student_portal_router, prefix=settings.API_V1_PREFIX)

    @app.get("/", tags=["Root"])
    def root():
        return {
            "application": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "docs": "/docs",
            "health": f"{settings.API_V1_PREFIX}/health",
        }

    return app


app = create_app()
