"""Local single-host estimates, independent of the provider's actual billing."""

import sqlite3
import time
from contextlib import closing
from decimal import Decimal
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="YOU_",
        env_file=Path(__file__).resolve().parents[2] / ".env",
        extra="ignore",
        hide_input_in_errors=True,
        frozen=True,
    )
    api_key: SecretStr = SecretStr("")
    paid_enabled: bool = False
    estimated_budget_usd: Decimal = Field(default=Decimal(0), ge=0, decimal_places=3)
    requests_per_minute: int = Field(default=5, ge=1, le=60)


class ProviderError(Exception):
    def __init__(self, code: str, status: int | None = None):
        self.code = code
        self.status = status
        super().__init__(code)


# Thousandths of a US dollar. Search never requests full-page extraction.
PRICES = {
    "search": 5,
    "contents": 1,
    "answer": 5,
    "lite": 12,
    "standard": 50,
    "deep": 100,
    "exhaustive": 450,
}


class Ledger:
    def __init__(self, path: Path):
        self.path = path

    def reserve(self, settings: Settings, operation: str, units: int):
        cost = PRICES[operation] * units
        try:
            with closing(sqlite3.connect(self.path, timeout=2)) as db, db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("""CREATE TABLE IF NOT EXISTS usage (
                    created REAL NOT NULL, operation TEXT NOT NULL, mills INTEGER NOT NULL
                )""")
                now = time.time()
                total, recent = db.execute(
                    "SELECT COALESCE(SUM(mills),0), COUNT(*) FILTER (WHERE created > ?) FROM usage",
                    (now - 60,),
                ).fetchone()
                if recent >= settings.requests_per_minute:
                    raise ProviderError("rate_limited")
                if total + cost > settings.estimated_budget_usd * 1000:
                    raise ProviderError("budget_exceeded")
                db.execute("INSERT INTO usage VALUES (?,?,?)", (now, operation, cost))
        except sqlite3.Error:
            raise ProviderError("usage_unavailable") from None
