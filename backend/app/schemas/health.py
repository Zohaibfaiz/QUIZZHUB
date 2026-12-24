from datetime import datetime, timezone
from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    environment: str
    database_connected: bool
    database_info: str
    server_time_utc: datetime

    @classmethod
    def build(
        cls,
        *,
        app_name: str,
        version: str,
        environment: str,
        database_connected: bool,
        database_info: str,
    ) -> "HealthResponse":
        return cls(
            status="healthy" if database_connected else "degraded",
            app_name=app_name,
            version=version,
            environment=environment,
            database_connected=database_connected,
            database_info=database_info,
            server_time_utc=datetime.now(timezone.utc),
        )
