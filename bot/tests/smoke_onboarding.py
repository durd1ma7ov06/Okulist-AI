"""Offline bot onboarding smoke test; uses a temporary SQLite database."""

import asyncio
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace


async def main() -> None:
    with tempfile.TemporaryDirectory(prefix="okulist-bot-smoke-") as temp_dir:
        database = Path(temp_dir) / "bot.db"
        os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{database.as_posix()}"
        os.environ["WEBAPP_URL"] = "https://example.test/"

        from app.db import AsyncSessionLocal, Profile, User, engine, init_bot_db
        from app.main import cmd_code, cmd_profile, cmd_start
        from sqlalchemy import select

        await init_bot_db()

        class FakeMessage:
            def __init__(self) -> None:
                self.from_user = SimpleNamespace(
                    id=44332211,
                    first_name="Ali",
                    last_name="Valiyev",
                    username="ali_kozim",
                )
                self.text = "/start"
                self.sent = []

            async def answer(self, text, **kwargs):
                self.sent.append((text, kwargs))

        message = FakeMessage()
        await cmd_start(message)
        assert "Ali Valiyev" in message.sent[-1][0]
        assert "Open MiniApp" in message.sent[-1][0]

        def assert_single_miniapp_button() -> None:
            keyboard = message.sent[-1][1]["reply_markup"]
            assert len(keyboard.inline_keyboard) == 1
            assert len(keyboard.inline_keyboard[0]) == 1
            button = keyboard.inline_keyboard[0][0]
            assert button.text == "Open MiniApp"
            assert button.web_app.url == "https://example.test/"
            assert button.callback_data is None

        assert_single_miniapp_button()

        async with AsyncSessionLocal() as db:
            user = (await db.execute(select(User).where(User.telegram_id == 44332211))).scalar_one()
            profile = (await db.execute(select(Profile).where(Profile.user_id == user.id))).scalar_one()
            assert user.telegram_username == "ali_kozim"
            assert profile.display_name == "Ali Valiyev"

        message.text = "/code"
        await cmd_code(message)
        assert_single_miniapp_button()
        assert "Gmail tasdiqlovi kerak emas" in message.sent[-1][0]
        async with AsyncSessionLocal() as db:
            user = (await db.execute(select(User).where(User.telegram_id == 44332211))).scalar_one()
            assert user.link_code and len(user.link_code) == 6
            assert user.link_code in message.sent[-1][0]
            assert user.link_code_expires_at is not None

        message.text = "/profile"
        await cmd_profile(message)
        assert "Ali Valiyev" in message.sent[-1][0]
        assert_single_miniapp_button()

        print("Bot onboarding and site link code smoke passed")
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
