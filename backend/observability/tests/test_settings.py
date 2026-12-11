# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import pytest

from fantasy_observability.settings import AppEnv, LogFormat, ObservabilitySettings


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in (
        "APP_ENV",
        "OTEL_ENABLED",
        "OTEL_EXPORTER_OTLP_ENDPOINT",
        "OTEL_SERVICE_NAME",
        "LOG_LEVEL",
    ):
        monkeypatch.delenv(name, raising=False)


# ---- Happy path ---- #


def test_settings_defaults_local_without_export() -> None:
    # Arrange / Act
    settings = ObservabilitySettings()

    # Assert
    assert settings.app_env is AppEnv.LOCAL
    assert settings.export_enabled is False
    assert settings.log_format is LogFormat.PIPE
    assert (settings.log_max_path_chars, settings.log_max_line_chars) == (60, 400)


def test_export_enabled_production_defaults_on(monkeypatch: pytest.MonkeyPatch) -> None:
    # Arrange
    monkeypatch.setenv("APP_ENV", "production")

    # Act
    settings = ObservabilitySettings()

    # Assert
    assert settings.export_enabled is True


def test_export_enabled_explicit_flag_wins() -> None:
    # Arrange / Act
    production_off = ObservabilitySettings(app_env="production", otel_enabled=False)
    local_on = ObservabilitySettings(app_env="local", otel_enabled=True)

    # Assert
    assert production_off.export_enabled is False
    assert local_on.export_enabled is True


@pytest.mark.parametrize(
    ("endpoint", "expected"),
    [
        ("http://otel-collector:4318", "http://otel-collector:4318"),
        ("http://otel-collector:4318/", "http://otel-collector:4318"),
        ("http://otel-collector:4318/v1/traces", "http://otel-collector:4318"),
        ("http://otel-collector:4318/v1/logs", "http://otel-collector:4318"),
    ],
)
def test_otlp_base_endpoint_signal_path_is_stripped(endpoint: str, expected: str) -> None:
    # Arrange / Act
    settings = ObservabilitySettings(otel_exporter_otlp_endpoint=endpoint)

    # Assert
    assert settings.otlp_base_endpoint == expected


# ---- Edge cases ---- #


def test_otlp_base_endpoint_blank_is_none() -> None:
    # Arrange / Act
    settings = ObservabilitySettings(otel_exporter_otlp_endpoint="  ")

    # Assert
    assert settings.otel_exporter_otlp_endpoint is None
    assert settings.otlp_base_endpoint is None


def test_settings_blank_env_values_are_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    # Arrange
    monkeypatch.setenv("OTEL_ENABLED", "")
    monkeypatch.setenv("OTEL_SERVICE_NAME", " ")

    # Act
    settings = ObservabilitySettings()

    # Assert
    assert settings.otel_enabled is None
    assert settings.otel_service_name is None
    assert settings.export_enabled is False


def test_log_level_lowercase_is_normalised() -> None:
    # Arrange / Act
    settings = ObservabilitySettings(log_level=" debug ")

    # Assert
    assert settings.log_level == "DEBUG"
