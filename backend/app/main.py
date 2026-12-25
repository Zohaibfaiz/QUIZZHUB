from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import check_db_connection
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


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.ENVIRONMENT.lower() == "production" and settings.JWT_SECRET_KEY.startswith("change-me"):
        logger.critical(
            "SECURITY WARNING: JWT_SECRET_KEY is using a placeholder value in production! "
            "Set a strong 64-character random secret immediately."
        )
    connected, info = check_db_connection()
    if connected:
        logger.info("PostgreSQL connected: %s", info.split(",")[0])
        if settings.ENVIRONMENT != "test":
            start_scheduler()
    else:
        logger.warning("PostgreSQL not reachable at startup: %s", info)
    yield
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
