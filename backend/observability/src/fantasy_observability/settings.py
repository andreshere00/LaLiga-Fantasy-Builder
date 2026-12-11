"""Environment-driven settings for logging and tracing."""

from __future__ import annotations

from enum import StrEnum

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class AppEnv(StrEnum):
    """Deployment environment of a service."""

    LOCAL = "local"
    DEVELOPMENT = "development"
    PRODUCTION = "production"


class LogFormat(StrEnum):
    """Console log line format."""

    PIPE = "pipe"
    JSON = "json"


class ObservabilitySettings(BaseSettings):
    """Logging and tracing configuration shared by every Python service.

    Every field reads the environment variable of the same name in upper case
    (``APP_ENV``, ``OTEL_ENABLED``, ``LOG_MAX_LINE_CHARS`` ...).
    """

    model_config = SettingsConfigDict(extra="ignore", case_sensitive=False)

    app_env: AppEnv = AppEnv.LOCAL
    otel_enabled: bool | None = Field(
        default=None,
        description="Export spans and logs over OTLP. Unset means on only in production.",
    )
    otel_exporter_otlp_endpoint: str | None = Field(
        default=None,
        description="OTLP/HTTP base URL, for example http://otel-collector:4318.",
    )
    otel_service_name: str | None = None
    log_level: str = "INFO"
    log_format: LogFormat = LogFormat.PIPE
    trace_methods: bool = Field(
        default=True,
        description="Run the traced wrappers. False makes every traced method a pass-through.",
    )
    trace_signatures: bool = Field(
        default=True,
        description="Show the full signature in the method field, not only Class.method.",
    )
    log_max_path_chars: int = Field(default=60, ge=8)
    log_max_method_chars: int = Field(default=60, ge=8)
    log_max_message_chars: int = Field(default=200, ge=8)
    log_max_line_chars: int = Field(default=400, ge=32)
    otel_attribute_value_length_limit: int = Field(default=256, ge=16)

    @field_validator("otel_enabled", "otel_service_name", mode="before")
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        """Treat an empty environment value (``OTEL_ENABLED=``) as unset."""
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("log_level")
    @classmethod
    def _upper_level(cls, value: str) -> str:
        """Normalise the log level name."""
        return value.strip().upper() or "INFO"

    @field_validator("otel_exporter_otlp_endpoint")
    @classmethod
    def _blank_endpoint_is_none(cls, value: str | None) -> str | None:
        """Treat an empty endpoint as unset."""
        if value is None or not value.strip():
            return None
        return value.strip()

    @property
    def export_enabled(self) -> bool:
        """Whether OTLP export is on.

        Returns:
            ``OTEL_ENABLED`` when set, otherwise true only in production.
        """
        if self.otel_enabled is not None:
            return self.otel_enabled
        return self.app_env is AppEnv.PRODUCTION

    @property
    def otlp_base_endpoint(self) -> str | None:
        """OTLP/HTTP base URL without a signal path.

        A legacy ``.../v1/traces`` or ``.../v1/logs`` value is reduced to its base so one
        variable serves both signals.

        Returns:
            Base URL, or ``None`` to let the exporters use their own default.
        """
        endpoint = self.otel_exporter_otlp_endpoint
        if endpoint is None:
            return None
        endpoint = endpoint.rstrip("/")
        for suffix in ("/v1/traces", "/v1/logs", "/v1/metrics"):
            if endpoint.endswith(suffix):
                return endpoint[: -len(suffix)]
        return endpoint
