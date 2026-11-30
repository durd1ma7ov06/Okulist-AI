"""Configuration for the KO'ZIM aiogram 3 Telegram Bot."""

from functools import lru_cache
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
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_bot_settings() -> BotSettings:
    return BotSettings()

