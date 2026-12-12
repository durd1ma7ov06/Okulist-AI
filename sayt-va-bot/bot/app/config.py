"""Configuration for the KO'ZIM aiogram 3 Telegram Bot."""

from functools import lru_cache
import os
from pydantic_settings import BaseSettings, SettingsConfigDict


class BotSettings(BaseSettings):
    telegram_bot_token: str = ""
    webapp_url: str = "https://localhost:5174"
    database_url: str = "sqlite+aiosqlite:///../api/kozim_dev.db"
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_name: str = "Okulist AI"

    model_config = SettingsConfigDict(
        # OKULIST_NO_ENV_FILE=1 (testlarda) production .env qiymatlari o'qilmasin.
        env_file=None if os.environ.get("OKULIST_NO_ENV_FILE") else (".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_bot_settings() -> BotSettings:
    return BotSettings()

