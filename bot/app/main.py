"""Okulist AI Telegram Bot (aiogram 3) — Screening, PDF Reports, Reminders & M2 Partner Portal."""

import asyncio
from datetime import datetime, timedelta, timezone
import logging
from pathlib import Path
import secrets
import sys

from aiogram import Bot, Dispatcher, F
from aiogram.filters import Command
from aiogram.types import (
    BotCommand,
    BufferedInputFile,
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    WebAppInfo,
)
from sqlalchemy import func, select

# Allow importing shared pdf_report & rules from api/app cleanly when running in monorepo
_API_ROOT = Path(__file__).resolve().parents[2] / "api"
if _API_ROOT.exists() and str(_API_ROOT) not in sys.path:
    sys.path.insert(0, str(_API_ROOT))

from app.config import get_bot_settings
from app.db import (
    AsyncSessionLocal,
    EyeExerciseLog,
    Followup,
    Partner,
    Profile,
    Referral,
    Session,
    TestResult,
    User,
    init_bot_db,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("okulist_ai.bot")

dp = Dispatcher()


def _main_keyboard(webapp_url: str) -> InlineKeyboardMarkup | None:
    """Return ONLY the Mini App button when HTTPS is configured (zero extra inline buttons)."""
    if webapp_url.startswith("https://"):
        return InlineKeyboardMarkup(
            inline_keyboard=[[
                InlineKeyboardButton(
                    text="👁 Okulist AI (Mini App)",
                    web_app=WebAppInfo(url=webapp_url),
                )
            ]]
        )
    return None


async def ensure_user_and_profile(
    telegram_id: int,
    first_name: str | None,
    username: str | None = None,
) -> tuple[User, Profile]:
    async with AsyncSessionLocal() as db:
        user = (
            await db.execute(select(User).where(User.telegram_id == telegram_id))
        ).scalar_one_or_none()
        if not user:
            user = User(telegram_id=telegram_id, telegram_username=username, lang="uz-latn")
            db.add(user)
            await db.flush()
        elif username and user.telegram_username != username:
            user.telegram_username = username

        profile = (
            await db.execute(
                select(Profile).where(Profile.user_id == user.id).order_by(Profile.created_at.asc())
            )
        ).scalars().first()
        if not profile:
            profile = Profile(user_id=user.id, display_name=first_name or "Foydalanuvchi")
            db.add(profile)
            await db.flush()

        await db.commit()
        await db.refresh(user)
        await db.refresh(profile)
        return user, profile


async def generate_link_code_for_user(
    telegram_id: int, first_name: str | None, username: str | None = None
) -> str:
    await ensure_user_and_profile(telegram_id, first_name, username)
    code = f"{secrets.randbelow(900000) + 100000}"
    expires = datetime.now(timezone.utc) + timedelta(minutes=15)
    async with AsyncSessionLocal() as db:
        user = (
            await db.execute(select(User).where(User.telegram_id == telegram_id))
        ).scalar_one()
        user.link_code = code
        user.link_code_expires_at = expires
        await db.commit()
    return code


async def fetch_profile_text(
    telegram_id: int, first_name: str | None, username: str | None = None
) -> tuple[str, InlineKeyboardMarkup]:
    user, profile = await ensure_user_and_profile(telegram_id, first_name, username)
    async with AsyncSessionLocal() as db:
        prof_ids = [
            row[0] for row in (await db.execute(select(Profile.id).where(Profile.user_id == user.id))).all()
        ]
        sess_count = (
            await db.execute(
                select(func.count())
                .select_from(Session)
                .where(Session.profile_id.in_(prof_ids), Session.finished_at.is_not(None))
            )
        ).scalar_one()
        last_sess = (
            await db.execute(
                select(Session)
                .where(Session.profile_id.in_(prof_ids), Session.finished_at.is_not(None))
                .order_by(Session.finished_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        last_va = "-"
        if last_sess:
            va_rows = (
                await db.execute(
                    select(TestResult).where(
                        TestResult.session_id == last_sess.id,
                        TestResult.test_code.in_(["va", "va_letters"]),
                    )
                )
            ).scalars().all()
            eyes = {r.eye: (r.score or {}).get("decimal", "-") for r in va_rows}
            last_va = f"OD: {eyes.get('OD', '-')} | OS: {eyes.get('OS', '-')} ({(last_sess.overall or '-').upper()})"

        ex_logs = (
            await db.execute(
                select(EyeExerciseLog).where(EyeExerciseLog.profile_id.in_(prof_ids))
            )
        ).scalars().all()
        today_d = datetime.now(timezone.utc).date()
        ex_today = sum(
            1
            for l in ex_logs
            if (l.completed_at.replace(tzinfo=timezone.utc) if l.completed_at.tzinfo is None else l.completed_at).date() == today_d
        )

    glasses_str = (
        "Ha" if profile.uses_glasses is True else ("Yo'q" if profile.uses_glasses is False else "Kiritilmagan")
    )
    tg_tag = f"@{user.telegram_username}" if user.telegram_username else f"ID: {user.telegram_id}"
    text = (
        f"👤 <b>Shaxsiy profilingiz (Okulist AI)</b>\n\n"
        f"• Ism-familiya: <b>{profile.display_name or 'Kiritilmagan'}</b>\n"
        f"• Telegram: {tg_tag}\n"
        f"• Telefon: {user.phone or 'Kiritilmagan'}\n"
        f"• Tug'ilgan yil: {profile.birth_year or '-'}\n"
        f"• Ko'zoynak / linza: {glasses_str}\n\n"
        f"📊 <b>Skrining statistikasi:</b>\n"
        f"• O'tkazilgan testlar: <b>{sess_count}</b> ta\n"
        f"• Oxirgi ko'rsatkich: {last_va}\n\n"
        f"🧘 <b>Ko'z dam olish mashqlari:</b>\n"
        f"• Bugun: <b>{ex_today}</b> marta | Jami: <b>{len(ex_logs)}</b> marta\n\n"
        f"✏️ Ismni o'zgartirish: <code>/setname Ali Valiyev</code>"
    )
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [
            InlineKeyboardButton(text="🔑 Saytga ulash kodi", callback_data="cmd_code"),
            InlineKeyboardButton(text="🧘 Ko'z mashqlari", callback_data="cmd_exercises"),
        ],
        [
            InlineKeyboardButton(text="📊 Natijalarim", callback_data="cmd_history"),
            InlineKeyboardButton(text="📄 PDF hisobot", callback_data="cmd_report"),
        ],
    ])
    return text, kb


BOT_EXERCISES: list[tuple[str, str, int, str]] = [
    (
        "20_20_20",
        "👀 20-20-20 qoidasi",
        20,
        "Ekrandan ko'zingizni uzing va kamida 6 metr uzoqlikdagi nuqtaga (deraza orti) 20 soniya qarang.",
    ),
    (
        "palming",
        "🤲 Palming (iliq kaft dami)",
        30,
        "Kaftlaringizni bir-biriga ishqalab iliting, ko'zni yuming va kaftlarni bosmasdan 30 soniya ustiga qo'yib chuqur nafas oling.",
    ),
    (
        "figure8",
        "♾ Sakkizlik kuzatuvi",
        30,
        "Boshni qimirlatmasdan faqat ko'zlaringiz bilan havoda katta gorizontal ∞ (cheksizlik) shaklini 5 marta sekin chizing.",
    ),
    (
        "near_far",
        "🎯 Yaqin–Uzoq fokus",
        35,
        "Bosh barmog'ingizga (20 sm) 3 soniya qarang, so'ng xona oxiridagi buyumga 3 soniya qarang. 5 marta takrorlang.",
    ),
    (
        "blink_reset",
        "💧 Quruqlikka qarshi miltillatish",
        25,
        "Ko'zingizni 10 marta yumshoq yuming, har safar 1-2 soniya to'liq yopiq tuting — bu ko'z yoshi pardasini tiklaydi.",
    ),
]


def _exercises_keyboard() -> InlineKeyboardMarkup:
    rows = [
        [InlineKeyboardButton(text=f"{title} ({sec}s)", callback_data=f"ex_show:{code}")]
        for code, title, sec, _ in BOT_EXERCISES
    ]
    rows.append([InlineKeyboardButton(text="🌐 Barcha animatsiyali mashqlar saytda", callback_data="cmd_profile")])
    return InlineKeyboardMarkup(inline_keyboard=rows)


async def fetch_history_text(telegram_id: int) -> str:
    async with AsyncSessionLocal() as db:
        user = (
            await db.execute(select(User).where(User.telegram_id == telegram_id))
        ).scalar_one_or_none()
        if not user:
            return "Hali skrining natijalari yo'q. /start orqali testni boshlang."

        profile_ids = [
            row[0] for row in (await db.execute(select(Profile.id).where(Profile.user_id == user.id))).all()
        ]
        if not profile_ids:
            return "Hali skrining natijalari yo'q."

        sessions = (
            await db.execute(
                select(Session)
                .where(Session.profile_id.in_(profile_ids), Session.finished_at.is_not(None))
                .order_by(Session.finished_at.desc())
                .limit(5)
            )
        ).scalars().all()
        if not sessions:
            return "Hali yakunlangan skrininglar topilmadi."

        lines = ["📊 Oxirgi skrining natijalaringiz:\n"]
        for s in sessions:
            res_q = await db.execute(
                select(TestResult).where(
                    TestResult.session_id == s.id,
                    TestResult.test_code.in_(["va", "va_letters"]),
                )
            )
            eyes = {r.eye: r.score or {} for r in res_q.scalars().all()}
            od = eyes.get("OD", {}).get("decimal", "-")
            os = eyes.get("OS", {}).get("decimal", "-")
            date_str = s.finished_at.strftime("%Y-%m-%d %H:%M") if s.finished_at else "-"
            lines.append(
                f"• {date_str} | Holat: {(s.overall or '-').upper()} | OD: {od} | OS: {os}"
            )
        lines.append("\n📄 Oxirgi PDF hisobotni olish uchun /report buyrug'ini yuboring.")
        lines.append("⚠️ Eslatma: bu tibbiy tashxis emas, dastlabki skrining.")
        return "\n".join(lines)


async def build_latest_pdf(telegram_id: int) -> tuple[bytes, str] | None:
    """Build Unicode PDF bytes for the user's most recent completed screening."""
    from app.services.pdf_report import generate_session_pdf
    from app.services.rules import evaluate_session

    async with AsyncSessionLocal() as db:
        user = (
            await db.execute(select(User).where(User.telegram_id == telegram_id))
        ).scalar_one_or_none()
        if not user:
            return None

        profiles = (
            await db.execute(select(Profile).where(Profile.user_id == user.id))
        ).scalars().all()
        if not profiles:
            return None

        prof_map = {p.id: p for p in profiles}
        latest_sess = (
            await db.execute(
                select(Session)
                .where(
                    Session.profile_id.in_(list(prof_map.keys())),
                    Session.finished_at.is_not(None),
                    Session.status == "completed",
                )
                .order_by(Session.finished_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if not latest_sess:
            return None

        profile = prof_map[latest_sess.profile_id]
        results = (
            await db.execute(select(TestResult).where(TestResult.session_id == latest_sess.id))
        ).scalars().all()
        results_list = [
            {
                "test_code": r.test_code,
                "eye": r.eye,
                "payload": r.payload,
                "score": r.score,
                "severity": r.severity,
            }
            for r in results
        ]

        age_years = (
            datetime.now(timezone.utc).year - profile.birth_year
            if profile.birth_year is not None
            else None
        )
        eval_out = evaluate_session(results=results_list, lang=user.lang, age_years=age_years)
        pdf_bytes = generate_session_pdf(
            session_id=latest_sess.id,
            profile_name=profile.display_name or "Foydalanuvchi",
            birth_year=profile.birth_year,
            uses_glasses=profile.uses_glasses,
            distance_mm=latest_sess.distance_mm,
            input_mode=latest_sess.input_mode,
            evaluation={
                "overall": eval_out.overall,
                "disclaimer": eval_out.disclaimer,
                "summary_text": eval_out.summary_text,
                "eye_metrics": eval_out.eye_metrics,
                "cards": eval_out.cards,
            },
            results_list=results_list,
        )
        return pdf_bytes, f"okulist_ai_hisobot_{latest_sess.id[:8]}.pdf"


async def fetch_reminders_text(telegram_id: int) -> str:
    async with AsyncSessionLocal() as db:
        user = (
            await db.execute(select(User).where(User.telegram_id == telegram_id))
        ).scalar_one_or_none()
        if not user:
            return "Hali rejalashtirilgan eslatmalar yo'q."
        profile_ids = [
            row[0] for row in (await db.execute(select(Profile.id).where(Profile.user_id == user.id))).all()
        ]
        if not profile_ids:
            return "Hali rejalashtirilgan eslatmalar yo'q."

        fups = (
            await db.execute(
                select(Followup)
                .where(Followup.profile_id.in_(profile_ids))
                .order_by(Followup.due_at.asc())
                .limit(5)
            )
        ).scalars().all()
        if not fups:
            return "Hali rejalashtirilgan eslatmalar yo'q."

        lines = ["⏰ Qayta tekshiruv eslatmalari:\n"]
        for f in fups:
            lines.append(f"• {f.due_at.strftime('%Y-%m-%d')} — ({f.kind})")
        return "\n".join(lines)


async def _resolve_partner_scope(telegram_id: int) -> tuple[bool, str | None, bool]:
    """Verify Faza 0 role/partner scoping for bot referral actions.

    Returns (allowed, partner_id_filter, is_platform_admin).
    """
    async with AsyncSessionLocal() as db:
        user = (
            await db.execute(select(User).where(User.telegram_id == telegram_id))
        ).scalar_one_or_none()
        if user and user.role == "platform_admin":
            return True, None, True
        if user and user.role in ("partner_operator", "clinic_admin") and user.partner_id:
            return True, user.partner_id, False
        partner = (
            await db.execute(select(Partner).where(Partner.telegram_chat_id == telegram_id))
        ).scalar_one_or_none()
        if partner:
            return True, partner.id, False
    return False, None, False


async def send_partner_portal(target_msg: Message, actor_tg_id: int) -> None:
    allowed, partner_id, is_admin = await _resolve_partner_scope(actor_tg_id)
    if not allowed:
        await target_msg.answer(
            "⛔ Ushbu bo'lim faqat tasdiqlangan hamkor klinika operatorlari uchun."
        )
        return

    async with AsyncSessionLocal() as db:
        q = (
            select(Referral, Partner)
            .join(Partner, Referral.partner_id == Partner.id)
            .order_by(Referral.created_at.desc())
            .limit(5)
        )
        if not is_admin and partner_id:
            q = q.where(Referral.partner_id == partner_id)
        rows = (await db.execute(q)).all()

    if not rows:
        await target_msg.answer("🏥 Hozircha kiruvchi yo'naltirish so'rovlari yo'q.")
        return

    for ref, partner in rows:
        status_label = {
            "sent": "⏳ Kutilmoqda",
            "seen": "👁 Ko'rildi",
            "attended": "✅ Keldi",
            "no_show": "❌ Kelmadi",
        }.get(ref.status, ref.status)
        text = (
            f"🏥 <b>{partner.name}</b>\n"
            f"Kod: <code>{ref.confirm_code}</code> | Holat: {status_label}\n"
            f"Bemor: {ref.patient_name or 'Anonim'} ({ref.contact_phone or '-'})"
        )
        kb = InlineKeyboardMarkup(
            inline_keyboard=[[
                InlineKeyboardButton(text="✅ Keldi", callback_data=f"ref_ok:{ref.id}"),
                InlineKeyboardButton(text="❌ Kelmadi", callback_data=f"ref_no:{ref.id}"),
            ]]
        )
        await target_msg.answer(text, parse_mode="HTML", reply_markup=kb)


@dp.message(Command("start"))
async def cmd_start(message: Message) -> None:
    if not message.from_user:
        return
    await ensure_user_and_profile(
        message.from_user.id, message.from_user.first_name, message.from_user.username
    )
    settings = get_bot_settings()
    if settings.webapp_url.startswith("https://"):
        text = (
            "Assalomu alaykum! <b>Okulist AI</b> Mini App orqali ko'rish qobiliyatingizni tekshiring, "
            "mashqlar bajaring va AI bilan suhbatlashing.\n\n"
            "Boshlash uchun pastdagi <b>Okulist AI (Mini App)</b> tugmasini bosing."
        )
    else:
        text = (
            "Assalomu alaykum! <b>Okulist AI</b>.\n\n"
            f"Ilovani ochish uchun manzil: {settings.webapp_url}\n"
            "<i>Eslatma: Telegram ichida Mini App tugmasi chiqishi uchun .env faylidagi WEBAPP_URL ga HTTPS manzil qo'ying.</i>"
        )
    await message.answer(text, parse_mode="HTML", reply_markup=_main_keyboard(settings.webapp_url))


@dp.message(Command("profile"))
async def cmd_profile(message: Message) -> None:
    if not message.from_user:
        return
    text, kb = await fetch_profile_text(
        message.from_user.id, message.from_user.first_name, message.from_user.username
    )
    await message.answer(text, parse_mode="HTML", reply_markup=kb)


@dp.callback_query(F.data == "cmd_profile")
async def cb_profile(call: CallbackQuery) -> None:
    if call.from_user and call.message:
        text, kb = await fetch_profile_text(
            call.from_user.id, call.from_user.first_name, call.from_user.username
        )
        await call.message.answer(text, parse_mode="HTML", reply_markup=kb)
    await call.answer()


@dp.message(Command("code"))
async def cmd_code(message: Message) -> None:
    if not message.from_user:
        return
    code = await generate_link_code_for_user(
        message.from_user.id, message.from_user.first_name, message.from_user.username
    )
    await message.answer(
        f"🔑 <b>Saytga ulash kodingiz:</b> <code>{code}</code>\n\n"
        "Ushbu 6 xonali kodni saytdagi «Profilim → Telegram bilan ulash» bo'limiga kiriting (15 daqiqa amal qiladi).\n"
        "Shunda sayt va botdagi barcha testlaringiz, PDF hisobotlar va mashqlar birlashadi.",
        parse_mode="HTML",
    )


@dp.callback_query(F.data == "cmd_code")
async def cb_code(call: CallbackQuery) -> None:
    if call.from_user and call.message:
        code = await generate_link_code_for_user(
            call.from_user.id, call.from_user.first_name, call.from_user.username
        )
        await call.message.answer(
            f"🔑 <b>Saytga ulash kodingiz:</b> <code>{code}</code>\n\n"
            "Ushbu 6 xonali kodni saytdagi «Profilim → Telegram bilan ulash» bo'limiga kiriting (15 daqiqa amal qiladi).",
            parse_mode="HTML",
        )
    await call.answer("Kod yaratildi ✓")


@dp.message(Command("setname"))
async def cmd_setname(message: Message) -> None:
    if not message.from_user:
        return
    parts = (message.text or "").split(maxsplit=1)
    if len(parts) < 2 or len(parts[1].strip()) < 2:
        await message.answer("Foydalanish: <code>/setname Ali Valiyev</code>", parse_mode="HTML")
        return
    new_name = parts[1].strip()[:64]
    _, profile = await ensure_user_and_profile(
        message.from_user.id, message.from_user.first_name, message.from_user.username
    )
    async with AsyncSessionLocal() as db:
        p = (await db.execute(select(Profile).where(Profile.id == profile.id))).scalar_one()
        p.display_name = new_name
        await db.commit()
    await message.answer(f"✅ Ism-familiyangiz saqlandi: <b>{new_name}</b>", parse_mode="HTML")


@dp.message(Command("exercises"))
async def cmd_exercises(message: Message) -> None:
    await message.answer(
        "🧘 <b>Ko'zni dam oldiruvchi mashqlar</b>\n\n"
        "Ekrandan ko'z charchog'i va quruqlikni kamaytirish uchun quyidagi mashqlardan birini tanlang.\n"
        "<i>Eslatma: mashqlar ko'z charchog'ini yengillashtiradi, lekin ko'zoynak yoki shifokor ko'rigini almashtirmaydi.</i>",
        parse_mode="HTML",
        reply_markup=_exercises_keyboard(),
    )


@dp.callback_query(F.data == "cmd_exercises")
async def cb_exercises(call: CallbackQuery) -> None:
    if call.message:
        await call.message.answer(
            "🧘 <b>Ko'zni dam oldiruvchi mashqlar</b>\n\n"
            "Bajarish uchun mashqni tanlang:",
            parse_mode="HTML",
            reply_markup=_exercises_keyboard(),
        )
    await call.answer()


@dp.callback_query(F.data.startswith("ex_show:"))
async def cb_exercise_show(call: CallbackQuery) -> None:
    code = call.data.split(":", 1)[1]
    match = next((x for x in BOT_EXERCISES if x[0] == code), None)
    if not match or not call.message:
        await call.answer()
        return
    ex_code, title, sec, desc = match
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=f"✅ Bajardim ({sec}s saqlash)", callback_data=f"ex_done:{ex_code}:{sec}")],
        [InlineKeyboardButton(text="⬅️ Barcha mashqlar", callback_data="cmd_exercises")],
    ])
    await call.message.answer(
        f"<b>{title}</b> ({sec} soniya)\n\n{desc}\n\nTaymer tugagach, pastdagi tugmani bosing:",
        parse_mode="HTML",
        reply_markup=kb,
    )
    await call.answer()


@dp.callback_query(F.data.startswith("ex_done:"))
async def cb_exercise_done(call: CallbackQuery) -> None:
    if not call.from_user or not call.message:
        await call.answer()
        return
    _, ex_code, sec_s = call.data.split(":", 2)
    _, profile = await ensure_user_and_profile(
        call.from_user.id, call.from_user.first_name, call.from_user.username
    )
    async with AsyncSessionLocal() as db:
        db.add(EyeExerciseLog(
            profile_id=profile.id,
            exercise_code=ex_code,
            duration_seconds=int(sec_s),
            cycles_completed=1,
        ))
        await db.commit()
    await call.answer("Mashq saqlandi ✓")
    await call.message.answer("👏 Barakalla! Ko'z mashqi profilingizga saqlandi. /profile orqali statistikani ko'ring.")


@dp.message(Command("history"))
async def cmd_history(message: Message) -> None:
    if message.from_user:
        await message.answer(await fetch_history_text(message.from_user.id))


@dp.callback_query(F.data == "cmd_history")
async def cb_history(call: CallbackQuery) -> None:
    if call.from_user and call.message:
        await call.message.answer(await fetch_history_text(call.from_user.id))
    await call.answer()


@dp.message(Command("report"))
async def cmd_report(message: Message) -> None:
    if not message.from_user:
        return
    res = await build_latest_pdf(message.from_user.id)
    if not res:
        await message.answer("📄 Hali tugallangan skrining hisoboti topilmadi.")
        return
    pdf_bytes, filename = res
    await message.answer_document(
        BufferedInputFile(pdf_bytes, filename=filename),
        caption="📄 Okulist AI skrining hisoboti. Eslatma: bu tibbiy tashxis emas.",
    )


@dp.callback_query(F.data == "cmd_report")
async def cb_report(call: CallbackQuery) -> None:
    if call.from_user and call.message:
        res = await build_latest_pdf(call.from_user.id)
        if not res:
            await call.message.answer("📄 Hali tugallangan skrining hisoboti topilmadi.")
        else:
            pdf_bytes, filename = res
            await call.message.answer_document(
                BufferedInputFile(pdf_bytes, filename=filename),
                caption="📄 Okulist AI skrining hisoboti. Eslatma: bu tibbiy tashxis emas.",
            )
    await call.answer()


@dp.message(Command("remind"))
async def cmd_remind(message: Message) -> None:
    if message.from_user:
        await message.answer(await fetch_reminders_text(message.from_user.id))


@dp.callback_query(F.data == "cmd_remind")
async def cb_remind(call: CallbackQuery) -> None:
    if call.from_user and call.message:
        await call.message.answer(await fetch_reminders_text(call.from_user.id))
    await call.answer()


@dp.message(Command("partner"))
async def cmd_partner(message: Message) -> None:
    if message.from_user:
        await send_partner_portal(message, message.from_user.id)


@dp.callback_query(F.data == "cmd_partner")
async def cb_partner(call: CallbackQuery) -> None:
    if call.message and call.from_user:
        await send_partner_portal(call.message, call.from_user.id)
    await call.answer()


@dp.callback_query(F.data.startswith("lang_"))
async def cb_lang(call: CallbackQuery) -> None:
    lang_code = call.data.replace("lang_", "", 1)
    if call.from_user:
        async with AsyncSessionLocal() as db:
            user = (
                await db.execute(select(User).where(User.telegram_id == call.from_user.id))
            ).scalar_one_or_none()
            if user:
                user.lang = lang_code
                await db.commit()
    await call.answer("Til saqlandi ✓")
    if call.message:
        await call.message.answer(
            "Язык переключён на русский." if lang_code == "ru" else "Til o'zbek tiliga o'zgartirildi."
        )


@dp.callback_query(F.data.startswith("ref_ok:") | F.data.startswith("ref_no:"))
async def cb_referral_action(call: CallbackQuery) -> None:
    if not call.from_user:
        await call.answer()
        return
    allowed, partner_id, is_admin = await _resolve_partner_scope(call.from_user.id)
    if not allowed:
        await call.answer("⛔ Ruxsat yo'q", show_alert=True)
        return
    action, ref_id = call.data.split(":", 1)
    new_status = "attended" if action == "ref_ok" else "no_show"
    async with AsyncSessionLocal() as db:
        ref = (await db.execute(select(Referral).where(Referral.id == ref_id))).scalar_one_or_none()
        if not ref:
            await call.answer("So'rov topilmadi", show_alert=True)
            return
        if not is_admin and ref.partner_id != partner_id:
            await call.answer("⛔ Boshqa klinika so'rovi", show_alert=True)
            return
        ref.status = new_status
        if new_status == "attended" and ref.attended_at is None:
            ref.attended_at = datetime.now(timezone.utc)
        await db.commit()
    await call.answer("Yangilandi ✓")
    if call.message:
        await call.message.answer(
            f"Kod {ref.confirm_code} holati yangilandi: {'✅ Keldi' if new_status == 'attended' else '❌ Kelmadi'}"
        )


@dp.message(Command("confirm"))
async def cmd_confirm(message: Message) -> None:
    if not message.from_user:
        return
    allowed, partner_id, is_admin = await _resolve_partner_scope(message.from_user.id)
    if not allowed:
        await message.answer("⛔ Faqat tasdiqlangan hamkor klinika operatorlari tasdiqlashi mumkin.")
        return
    parts = (message.text or "").split()
    if len(parts) < 2:
        await message.answer("Foydalanish: /confirm KZM-1234")
        return
    code = parts[1].strip().upper()
    async with AsyncSessionLocal() as db:
        ref = (
            await db.execute(select(Referral).where(Referral.confirm_code == code))
        ).scalar_one_or_none()
        if not ref:
            await message.answer(f"Kod topilmadi: {code}")
            return
        if not is_admin and ref.partner_id != partner_id:
            await message.answer("⛔ Boshqa klinikaning yo'llanmasini tasdiqlay olmaysiz.")
            return
        ref.status = "attended"
        if ref.attended_at is None:
            ref.attended_at = datetime.now(timezone.utc)
        await db.commit()
    await message.answer(f"✅ Tashrif tasdiqlandi: {code}")


@dp.message(Command("help"))
async def cmd_help(message: Message) -> None:
    await message.answer(
        "ℹ️ Okulist AI buyruqlari:\n"
        "/start — Asosiy menyu va testni boshlash\n"
        "/profile — Shaxsiy profil va ko'z statistikasi\n"
        "/code — Saytga ulash uchun 6 xonali kod\n"
        "/exercises — Ko'zni dam oldiruvchi mashqlar\n"
        "/history — Oxirgi natijalar\n"
        "/report — Oxirgi PDF hisobotni yuklash\n"
        "/remind — Qayta tekshiruv eslatmalari\n"
        "/partner — Hamkor klinika tashriflarini tasdiqlash\n"
        "/confirm KZM-1234 — Kod orqali tashrif tasdiqlash\n"
        "/delete — Barcha ma'lumotlarimni o'chirish\n\n"
        "Muhim: Bu tibbiy tashxis emas."
    )


@dp.callback_query(F.data == "cmd_help")
async def cb_help(call: CallbackQuery) -> None:
    if call.message:
        await call.message.answer(
            "Bu dastlabki ko'rish skriningi. Aniq tashxis uchun optometrist/oftalmolog ko'rigidan o'ting."
        )
    await call.answer()


@dp.message(Command("delete"))
async def cmd_delete(message: Message) -> None:
    if not message.from_user:
        return
    async with AsyncSessionLocal() as db:
        user = (
            await db.execute(select(User).where(User.telegram_id == message.from_user.id))
        ).scalar_one_or_none()
        if user:
            await db.delete(user)
            await db.commit()
    await message.answer("🗑 Barcha profil va skrining natijalaringiz bazadan o'chirildi.")


async def configure_bot_commands(bot: Bot, webapp_url: str) -> None:
    """Register clean Mini-App-only Telegram menu."""
    commands = [
        BotCommand(command="start", description="Okulist AI Mini App ni ochish"),
    ]
    await bot.set_my_commands(commands)
    if webapp_url.startswith("https://"):
        await bot.set_chat_menu_button(
            menu_button=MenuButtonWebApp(
                text="Okulist AI",
                web_app=WebAppInfo(url=webapp_url),
            )
        )


async def main() -> None:
    settings = get_bot_settings()
    await init_bot_db()
    if not settings.telegram_bot_token:
        logger.warning("TELEGRAM_BOT_TOKEN is empty; bot exiting cleanly until configured.")
        return

    bot = Bot(token=settings.telegram_bot_token)
    me = await bot.get_me()
    await configure_bot_commands(bot, settings.webapp_url)
    logger.info("Connected to @%s (id=%s). Starting polling...", me.username, me.id)
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
