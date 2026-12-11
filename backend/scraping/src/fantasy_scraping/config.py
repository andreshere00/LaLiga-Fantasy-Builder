"""Process settings for the scraping HTTP service."""

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Environment for the private scraping process.

    Attributes:
        scraping_service_token: Shared secret the API sends as ``X-Service-Token``.
        debug: When true, an empty token is allowed so local probes can start.
        expose_docs: When true, serve Swagger at ``/docs`` without enabling debug
            probes.
        service_port: Port uvicorn binds inside the container.
        log_level: Root log level.
        log_json: Legacy switch for JSON lines when ``LOG_FORMAT`` is unset.
        otel_service_name: ``service.name`` when ``OTEL_SERVICE_NAME`` is unset.
        otel_exporter_otlp_endpoint: OTLP/HTTP base URL when the environment has none.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore", populate_by_name=True)

    scraping_service_token: SecretStr = Field(default=SecretStr(""))
    datamb_enabled: bool = False
    debug: bool = False
    expose_docs: bool = Field(default=False, validation_alias="SCRAPING_EXPOSE_DOCS")
    service_port: int = Field(default=8002, validation_alias="SCRAPING_SERVICE_PORT")
    log_level: str = "INFO"
    # Legacy: selects JSON lines only when LOG_FORMAT is unset. APP_ENV, OTEL_ENABLED,
    # LOG_FORMAT and the LOG_MAX_* caps are read by fantasy_observability itself.
    log_json: bool = False
    otel_service_name: str = "laliga-fantasy-builder-scraping"
    otel_exporter_otlp_endpoint: str | None = None


def get_settings() -> Settings:
    """Load process settings from the environment.

    Returns:
        The settings object.
    """
    return Settings()
