"""Twelve-factor configuration: everything comes from QZ_* environment variables."""

from functools import lru_cache

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="QZ_", env_file=".env", extra="ignore")

    env: str = "dev"
    instance: str = "api-local"
    log_level: str = "INFO"

    database_url: str = "postgresql+asyncpg://qz:qz@localhost:5432/qz"
    db_pool_size: int = 10
    db_max_overflow: int = 20

    redis_url: str = "redis://localhost:6379/0"
    redis_max_connections: int = 200

    # Leave empty to run without Kafka (events go to the Redis Streams fallback).
    kafka_bootstrap: str | None = "localhost:9092"
    kafka_client_id: str = "qz-api"

    secret_key: SecretStr = SecretStr("dev-insecure-change-me")
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173", "http://localhost:4173"])
    site_url: str = "http://localhost:5173"
    trusted_proxies: int = 1

    run_ttl_seconds: int = 12 * 3600
    share_ttl_seconds: int = 30 * 86400
    daily_board_ttl_seconds: int = 8 * 86400

    # Token-bucket limits: (capacity, refill per second)
    rl_runs: tuple[int, float] = (10, 10 / 60)
    rl_finish: tuple[int, float] = (10, 10 / 60)
    rl_read: tuple[int, float] = (60, 2.0)
    rl_telemetry: tuple[int, float] = (20, 0.5)

    # Anti-cheat
    min_clear_seconds: float = 12 * 60
    # Quick Shift runs the same story at 3x pace.
    min_quick_clear_seconds: float = 4 * 60
    max_decisions_per_second: float = 9.5
    clock_slack_seconds: float = 45

    live_broadcast_interval: float = 2.0
    # Per-instance WebSocket cap; beyond it clients poll the cached REST endpoint instead.
    live_max_clients: int = 3000
    moderated_base: int = 4_182_331_009

    # Single-service hosts (no separate worker process): drain the event stream inside the API.
    embedded_worker: bool = False
    # Cap on each Redis Streams fallback topic (approximate MAXLEN).
    fallback_maxlen: int = 200_000

    @field_validator("database_url")
    @classmethod
    def async_driver(cls, v: str) -> str:
        """Managed Postgres hands out postgres:// URLs; SQLAlchemy async needs the asyncpg driver."""
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+asyncpg://" + v[len(prefix) :]
        return v

    @field_validator("kafka_bootstrap")
    @classmethod
    def empty_is_none(cls, v: str | None) -> str | None:
        return v or None

    @model_validator(mode="after")
    def production_guards(self) -> "Settings":
        if self.env == "prod" and self.secret_key.get_secret_value() in {"dev-insecure-change-me", "change-me", ""}:
            raise ValueError("QZ_SECRET_KEY must be set to a strong random value in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
