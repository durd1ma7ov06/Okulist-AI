"""FastAPI application entry point for Okulist AI / KO'ZIM (Faza 0-8 complete API)."""

from contextlib import asynccontextmanager
import csv
from datetime import datetime, timedelta, timezone
import io
import re
import secrets

from fastapi import Depends, FastAPI, File, Form, HTTPException, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials
import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import (
    bearer_scheme,
    create_access_token,
    decode_access_token,
    get_current_user,
    verify_telegram_init_data,
)
from app.config import Settings, get_settings
from app.db import AsyncSessionLocal, get_db, init_db
from app.models import (
    ClinicalReview,
    Consent,
    DoctorAccount,
    EyeExerciseLog,
    LinkToken,
    Location,
    Organization,
    OrgMember,
    OtpChallenge,
    Partner,
    Profile,
    Referral,
    Session,
    TestResult,
    User,
    VoiceTrial,
)
from app.routers_care import router as care_router
from app.schemas import (
    AuthTelegramRequest,
    AuthTelegramResponse,
    DemoSeedOut,
    ExerciseCompleteRequest,
    ExerciseLogOut,
    ExerciseSummaryOut,
    FinishSessionRequest,
    FunnelAnalyticsOut,
    HistorySessionItem,
    LinkCodeLoginRequest,
    MeOverviewOut,
    OrgAnalyticsOut,
    OrganizationCreateRequest,
    OrganizationOut,
    OtpRequest,
    OtpRequestResponse,
    OtpVerifyRequest,
    PartnerOut,
    ProfileCreateRequest,
    ProfileOut,
    ReferralConfirmByCodeRequest,
    ReferralCreateRequest,
    ReferralOut,
    SessionCreateRequest,
    SessionEvaluationOut,
    SessionOut,
    SttCommandResponse,
    TestResultCreateRequest,
    TestResultOut,
    UpdateMeRequest,
    UserOut,
)
from app.security import (
    assert_doctor_can_access_profile,
    check_rate_limit,
    get_verified_doctor_for_user,
    has_active_consent,
    hash_one_time_code,
    record_access_audit,
    require_user_role,
    verify_one_time_code,
)
from app.services.ai_advisor import generate_ai_screening_summary
from app.services.catalog import ensure_seed_exercises, ensure_seed_locations
from app.services.ecosystem import (
    compute_funnel_analytics,
    compute_org_analytics,
    ensure_seed_partners,
    generate_code,
    schedule_followup_for_session,
    seed_judge_demo,
)
from app.services.pdf_report import generate_session_pdf
from app.services.rules import classify_va_eye, evaluate_session, logmar_to_decimal, logmar_to_snellen
from app.services.stt import preload_whisper_model, transcribe_command


@asynccontextmanager
async def lifespan(_: FastAPI):
    cfg = get_settings()
    cfg.validate_production_safety()
    await init_db()
    async with AsyncSessionLocal() as db:
        await ensure_seed_partners(db)
        await ensure_seed_locations(db)
        await ensure_seed_exercises(db)
    try:
        await run_in_threadpool(preload_whisper_model)
    except Exception:
        pass
    yield


settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(care_router)


def _user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        telegram_id=user.telegram_id,
        telegram_username=user.telegram_username,
        phone=user.phone,
        phone_verified=user.phone_verified_at is not None,
        telegram_linked=bool(user.telegram_id and user.telegram_id > 0 and user.telegram_id != 999000111),
        role=user.role,
        partner_id=user.partner_id,
        lang=user.lang,
        consent_at=user.consent_at,
        voice_train_consent=user.voice_train_consent,
        large_font=user.large_font,
    )


def _normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D+", "", raw.strip())
    if len(digits) == 9:
        digits = "998" + digits
    return digits


async def _build_profile_out(p: Profile, db: AsyncSession) -> ProfileOut:
    ids = [x for x in (p.region_id, p.district_id, p.mahalla_id) if x]
    loc_label = None
    if ids:
        locs = {
            l.id: l.name_uz
            for l in (await db.execute(select(Location).where(Location.id.in_(ids)))).scalars().all()
        }
        parts = [locs.get(i) for i in (p.region_id, p.district_id, p.mahalla_id) if locs.get(i)]
        loc_label = " → ".join(parts) if parts else None
    return ProfileOut(
        id=p.id,
        display_name=p.display_name,
        birth_year=p.birth_year,
        uses_glasses=p.uses_glasses,
        region_id=p.region_id,
        district_id=p.district_id,
        mahalla_id=p.mahalla_id,
        location_label=loc_label,
        is_minor=p.is_minor,
        guardian_name=p.guardian_name,
        created_at=p.created_at,
    )


async def _compute_exercise_stats(profile_ids: list[str], db: AsyncSession) -> ExerciseSummaryOut:
    if not profile_ids:
        return ExerciseSummaryOut(
            today_count=0,
            total_count=0,
            total_minutes=0,
            streak_days=0,
            recent_logs=[],
        )
    logs = (
        await db.execute(
            select(EyeExerciseLog)
            .where(EyeExerciseLog.profile_id.in_(profile_ids))
            .order_by(EyeExerciseLog.completed_at.desc())
        )
    ).scalars().all()
    today_date = datetime.now(timezone.utc).date()
    today_count = 0
    total_seconds = 0
    active_days = set()
    for log in logs:
        dt = log.completed_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        d = dt.date()
        active_days.add(d)
        if d == today_date:
            today_count += 1
        total_seconds += log.duration_seconds

    streak = 0
    cursor = today_date if today_date in active_days else today_date - timedelta(days=1)
    while cursor in active_days:
        streak += 1
        cursor = cursor - timedelta(days=1)

    return ExerciseSummaryOut(
        today_count=today_count,
        total_count=len(logs),
        total_minutes=round(total_seconds / 60),
        streak_days=streak,
        recent_logs=[
            ExerciseLogOut(
                id=l.id,
                profile_id=l.profile_id,
                exercise_code=l.exercise_code,
                exercise_version=l.exercise_version,
                duration_seconds=l.duration_seconds,
                cycles_completed=l.cycles_completed,
                discomfort_reported=l.discomfort_reported,
                completed_at=l.completed_at,
            )
            for l in logs[:15]
        ],
    )


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "version": settings.app_version}


@app.get("/api/integrations/status")
async def integrations_status(cfg: Settings = Depends(get_settings)) -> dict[str, str]:
    """Report live status of DB, STT, AI API, and Telegram Bot integrations."""
    return {
        "database": "postgresql" if "postgresql" in cfg.database_url else "sqlite_wal",
        "stt_engine": f"faster-whisper-{cfg.whisper_model_size}",
        "ai_api": f"{cfg.ai_provider}:{cfg.ai_model}" if cfg.ai_api_key else "local_rule_interpreter",
        "telegram_bot": "configured" if cfg.telegram_bot_token else "awaiting_token",
    }


@app.post("/api/auth/telegram", response_model=AuthTelegramResponse)
async def auth_telegram(
    body: AuthTelegramRequest,
    db: AsyncSession = Depends(get_db),
    cfg: Settings = Depends(get_settings),
) -> AuthTelegramResponse:
    """Authenticate Telegram Mini App via HMAC initData (or strict ALLOW_DEV_AUTH local dev mode)."""
    tg_username: str | None = None
    client_key = (body.client_key or "").strip() or None
    telegram_id: int | None = None
    first_name: str | None = None

    if body.init_data.strip():
        try:
            tg_user = verify_telegram_init_data(
                body.init_data,
                cfg.telegram_bot_token,
                max_age_seconds=cfg.init_data_max_age_seconds,
            )
            telegram_id = tg_user.telegram_id
            first_name = tg_user.first_name
            tg_username = tg_user.username
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Telegram authentication failed: {exc}",
            ) from exc
        user = (await db.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
    elif cfg.allow_dev_auth:
        if body.dev_telegram_id is not None:
            telegram_id = body.dev_telegram_id
            first_name = "Foydalanuvchi"
            user = (await db.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
        elif client_key:
            telegram_id = None
            first_name = None
            user = (await db.execute(select(User).where(User.web_client_id == client_key))).scalar_one_or_none()
        else:
            telegram_id = 999000111
            first_name = "Foydalanuvchi"
            user = (await db.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
    else:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Telegram initData",
        )

    if not user:
        user = User(
            telegram_id=telegram_id,
            telegram_username=tg_username,
            web_client_id=client_key if not body.init_data.strip() and body.dev_telegram_id is None else None,
            lang=body.lang,
        )
        db.add(user)
        await db.flush()
    elif tg_username and user.telegram_username != tg_username:
        user.telegram_username = tg_username

    prof_res = await db.execute(
        select(Profile).where(Profile.user_id == user.id).order_by(Profile.created_at.asc())
    )
    default_profile = prof_res.scalars().first()
    if not default_profile:
        default_profile = Profile(user_id=user.id, display_name=first_name)
        db.add(default_profile)
        await db.flush()

    await db.commit()
    await db.refresh(user)
    await db.refresh(default_profile)

    token = create_access_token(user.id, user.telegram_id, cfg)
    return AuthTelegramResponse(
        access_token=token,
        user=_user_out(user),
        default_profile_id=default_profile.id,
    )


@app.post("/api/auth/web-login")
async def disabled_unverified_web_login() -> dict[str, str]:
    """Faza 0 blocker closed: passwordless phone+name login without OTP is strictly forbidden."""
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Tasdiqsiz telefon kirishi o'chirildi. /api/auth/otp/request va /api/auth/otp/verify dan foydalaning.",
    )


@app.post("/api/auth/otp/request", response_model=OtpRequestResponse)
async def request_phone_otp(
    body: OtpRequest,
    db: AsyncSession = Depends(get_db),
    cfg: Settings = Depends(get_settings),
) -> OtpRequestResponse:
    """Issue a hashed, rate-limited, single-use phone OTP challenge (Faza 0)."""
    norm_phone = _normalize_phone(body.phone)
    if len(norm_phone) < 9:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telefon raqami noto'g'ri (masalan: +998901234567)",
        )
    check_rate_limit(f"otp_req:{norm_phone}", max_requests=4, window_seconds=300)

    raw_code = f"{secrets.randbelow(900000) + 100000}"
    ttl_sec = cfg.otp_expire_minutes * 60
    challenge = OtpChallenge(
        phone=norm_phone,
        code_hash=hash_one_time_code(raw_code, cfg),
        expires_at=datetime.now(timezone.utc) + timedelta(seconds=ttl_sec),
    )
    db.add(challenge)
    await db.commit()

    # Optional Telegram Bot DM delivery if this verified phone is already linked to a Telegram user
    delivery_channel = "dev_preview" if (cfg.allow_dev_auth and cfg.environment != "production") else "sms_gateway"
    existing_tg = (
        await db.execute(select(User).where(User.phone == norm_phone, User.telegram_id.is_not(None)))
    ).scalar_one_or_none()
    if existing_tg and existing_tg.telegram_id and existing_tg.telegram_id > 0 and cfg.telegram_bot_token:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                await client.post(
                    f"https://api.telegram.org/bot{cfg.telegram_bot_token}/sendMessage",
                    json={
                        "chat_id": existing_tg.telegram_id,
                        "text": f"🔐 Okulist AI tasdiqlash kodi: {raw_code}\nKod {cfg.otp_expire_minutes} daqiqa amal qiladi.",
                    },
                )
            delivery_channel = "telegram_dm"
        except Exception:
            pass

    return OtpRequestResponse(
        status="sent",
        expires_in_seconds=ttl_sec,
        delivery_channel=delivery_channel,
        dev_preview_code=raw_code if (cfg.allow_dev_auth and cfg.environment != "production") else None,
    )


@app.post("/api/auth/otp/verify", response_model=AuthTelegramResponse)
async def verify_phone_otp(
    body: OtpVerifyRequest,
    db: AsyncSession = Depends(get_db),
    cfg: Settings = Depends(get_settings),
) -> AuthTelegramResponse:
    """Verify server-side OTP challenge and authenticate phone owner."""
    norm_phone = _normalize_phone(body.phone)
    check_rate_limit(f"otp_verify:{norm_phone}", max_requests=10, window_seconds=300)

    challenge = (
        await db.execute(
            select(OtpChallenge)
            .where(OtpChallenge.phone == norm_phone, OtpChallenge.used_at.is_(None))
            .order_by(OtpChallenge.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if not challenge:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Faol OTP kodi topilmadi")

    exp = challenge.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    now = datetime.now(timezone.utc)
    if exp < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OTP kodi muddati tugagan")
    if challenge.attempts >= challenge.max_attempts:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Juda ko'p noto'g'ri urinish — yangi OTP so'rang",
        )

    if not verify_one_time_code(body.code, challenge.code_hash, cfg):
        challenge.attempts += 1
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="OTP kodi noto'g'ri")

    challenge.used_at = now
    user = (await db.execute(select(User).where(User.phone == norm_phone))).scalar_one_or_none()
    if not user:
        user = User(
            telegram_id=None,
            phone=norm_phone,
            phone_verified_at=now,
            lang=body.lang,
            consent_at=now if body.consent_accepted else None,
        )
        db.add(user)
        await db.flush()
    else:
        user.phone_verified_at = now

    prof = (
        await db.execute(select(Profile).where(Profile.user_id == user.id).order_by(Profile.created_at.asc()))
    ).scalars().first()
    is_minor = (now.year - body.birth_year) < 18 if body.birth_year else False
    if not prof:
        prof = Profile(
            user_id=user.id,
            display_name=body.full_name.strip() if body.full_name else "Foydalanuvchi",
            birth_year=body.birth_year,
            is_minor=is_minor,
        )
        db.add(prof)
        await db.flush()
    else:
        if body.full_name and body.full_name.strip() and (not prof.display_name or prof.display_name == "Foydalanuvchi"):
            prof.display_name = body.full_name.strip()
        if body.birth_year is not None and prof.birth_year is None:
            prof.birth_year = body.birth_year
            prof.is_minor = is_minor

    if body.consent_accepted and not await has_active_consent(db, prof.id, "screening"):
        db.add(
            Consent(
                profile_id=prof.id,
                granted_by_user_id=user.id,
                consent_type="screening",
                version="1.0",
                scope="vision_and_color_screening",
            )
        )

    await db.commit()
    await db.refresh(user)
    await db.refresh(prof)
    token = create_access_token(user.id, user.telegram_id, cfg)
    return AuthTelegramResponse(
        access_token=token,
        user=_user_out(user),
        default_profile_id=prof.id,
    )


@app.post("/api/auth/link-code", response_model=AuthTelegramResponse)
async def auth_by_link_code(
    body: LinkCodeLoginRequest,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
    cfg: Settings = Depends(get_settings),
) -> AuthTelegramResponse:
    """Bind or sign into @okulistAI_bot via rate-limited single-use 6-digit code."""
    check_rate_limit("link_code_global", max_requests=25, window_seconds=60)
    raw_code = body.code.strip().upper()
    code_hash = hash_one_time_code(raw_code, cfg)
    now = datetime.now(timezone.utc)

    # Check LinkToken table first (preferred hashed single-use token), fallback to legacy User.link_code
    lt = (
        await db.execute(
            select(LinkToken)
            .where(LinkToken.code_hash == code_hash, LinkToken.used_at.is_(None))
            .limit(1)
        )
    ).scalar_one_or_none()

    tg_user: User | None = None
    if lt:
        exp = lt.expires_at if lt.expires_at.tzinfo else lt.expires_at.replace(tzinfo=timezone.utc)
        if exp < now or lt.attempts >= lt.max_attempts:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kod muddati tugagan")
        tg_user = (await db.execute(select(User).where(User.id == lt.user_id))).scalar_one_or_none()
        lt.used_at = now
    else:
        tg_user = (
            await db.execute(select(User).where(User.link_code == raw_code, User.telegram_id > 0))
        ).scalar_one_or_none()
        if tg_user and tg_user.link_code_expires_at is not None:
            exp = tg_user.link_code_expires_at
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp < now:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kod muddati tugagan")

    if not tg_user or not tg_user.telegram_id or tg_user.telegram_id <= 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kod topilmadi. @okulistAI_bot da /code buyrug'ini yuboring.",
        )

    tg_user.link_code = None
    tg_user.link_code_expires_at = None

    tg_prof = (
        await db.execute(select(Profile).where(Profile.user_id == tg_user.id).order_by(Profile.created_at.asc()))
    ).scalars().first()
    if not tg_prof:
        tg_prof = Profile(user_id=tg_user.id, display_name="Foydalanuvchi")
        db.add(tg_prof)
        await db.flush()

    # Merging requires active verified caller session owning cur_user
    if body.merge_current and credentials and credentials.scheme.lower() == "bearer":
        try:
            payload = decode_access_token(credentials.credentials, cfg)
            cur_id = payload.get("sub")
        except HTTPException:
            cur_id = None
        if cur_id and cur_id != tg_user.id:
            cur_user = (await db.execute(select(User).where(User.id == cur_id))).scalar_one_or_none()
            if cur_user and (cur_user.telegram_id is None or cur_user.telegram_id < 0):
                if cur_user.phone and cur_user.phone_verified_at and not tg_user.phone:
                    phone_val = cur_user.phone
                    ver_val = cur_user.phone_verified_at
                    cur_user.phone = None
                    cur_user.phone_verified_at = None
                    await db.flush()
                    tg_user.phone = phone_val
                    tg_user.phone_verified_at = ver_val
                cur_profs = (
                    await db.execute(select(Profile).where(Profile.user_id == cur_user.id))
                ).scalars().all()
                for cp in cur_profs:
                    if cp.display_name and (not tg_prof.display_name or tg_prof.display_name == "Foydalanuvchi"):
                        tg_prof.display_name = cp.display_name
                    if cp.birth_year and tg_prof.birth_year is None:
                        tg_prof.birth_year = cp.birth_year
                        tg_prof.is_minor = cp.is_minor
                    if cp.uses_glasses is not None and tg_prof.uses_glasses is None:
                        tg_prof.uses_glasses = cp.uses_glasses
                    if cp.region_id and not tg_prof.region_id:
                        tg_prof.region_id = cp.region_id
                        tg_prof.district_id = cp.district_id
                        tg_prof.mahalla_id = cp.mahalla_id
                    for sr in (await db.execute(select(Session).where(Session.profile_id == cp.id))).scalars().all():
                        sr.profile_id = tg_prof.id
                    for ex in (await db.execute(select(EyeExerciseLog).where(EyeExerciseLog.profile_id == cp.id))).scalars().all():
                        ex.profile_id = tg_prof.id
                await db.flush()
                await db.delete(cur_user)

    await record_access_audit(db, tg_user.id, tg_user.role, tg_prof.id, "link_telegram_account", "code_verified", "allowed")
    await db.commit()
    await db.refresh(tg_user)
    await db.refresh(tg_prof)

    token = create_access_token(tg_user.id, tg_user.telegram_id, cfg)
    return AuthTelegramResponse(
        access_token=token,
        user=_user_out(tg_user),
        default_profile_id=tg_prof.id,
    )


@app.get("/api/me/overview", response_model=MeOverviewOut)
async def get_me_overview(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MeOverviewOut:
    profiles = (
        await db.execute(select(Profile).where(Profile.user_id == user.id).order_by(Profile.created_at.asc()))
    ).scalars().all()
    prof_ids = [p.id for p in profiles]
    sessions_count = 0
    if prof_ids:
        sessions_count = (
            await db.execute(
                select(func.count())
                .select_from(Session)
                .where(Session.profile_id.in_(prof_ids), Session.status == "completed")
            )
        ).scalar_one()
    ex_stats = await _compute_exercise_stats(prof_ids, db)
    prof_outs = [await _build_profile_out(p, db) for p in profiles]
    return MeOverviewOut(
        user=_user_out(user),
        profiles=prof_outs,
        sessions_count=sessions_count,
        exercises_today=ex_stats.today_count,
        exercises_total=ex_stats.total_count,
        exercise_minutes_total=ex_stats.total_minutes,
        streak_days=ex_stats.streak_days,
    )


@app.post("/api/exercises/complete", response_model=ExerciseSummaryOut, status_code=status.HTTP_201_CREATED)
async def complete_eye_exercise(
    body: ExerciseCompleteRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExerciseSummaryOut:
    await _get_owned_profile(body.profile_id, user, db)
    # Prevent rapid duplicate completions within 10 seconds from inflating streaks
    recent = (
        await db.execute(
            select(EyeExerciseLog)
            .where(
                EyeExerciseLog.profile_id == body.profile_id,
                EyeExerciseLog.exercise_code == body.exercise_code,
            )
            .order_by(EyeExerciseLog.completed_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if recent:
        prev_dt = recent.completed_at
        if prev_dt.tzinfo is None:
            prev_dt = prev_dt.replace(tzinfo=timezone.utc)
        if (datetime.now(timezone.utc) - prev_dt).total_seconds() < 10:
            return await _compute_exercise_stats([body.profile_id], db)

    log = EyeExerciseLog(
        profile_id=body.profile_id,
        exercise_code=body.exercise_code,
        exercise_version="1.0",
        duration_seconds=body.duration_seconds,
        cycles_completed=body.cycles_completed,
        discomfort_reported=body.discomfort_reported,
    )
    db.add(log)
    await db.commit()
    return await _compute_exercise_stats([body.profile_id], db)


@app.get("/api/exercises/{profile_id}", response_model=ExerciseSummaryOut)
async def get_eye_exercises(
    profile_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExerciseSummaryOut:
    await _get_owned_profile(profile_id, user, db)
    return await _compute_exercise_stats([profile_id], db)


@app.patch("/api/me", response_model=UserOut)
async def update_me(
    body: UpdateMeRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    if body.lang is not None:
        user.lang = body.lang
    if body.large_font is not None:
        user.large_font = body.large_font
    if body.voice_train_consent is not None:
        user.voice_train_consent = body.voice_train_consent
    if body.consent_accepted is True and user.consent_at is None:
        user.consent_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(user)
    return _user_out(user)


@app.delete("/api/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await db.delete(user)
    await db.commit()


@app.get("/api/profiles", response_model=list[ProfileOut])
async def list_profiles(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ProfileOut]:
    res = await db.execute(
        select(Profile).where(Profile.user_id == user.id).order_by(Profile.created_at.asc())
    )
    return [await _build_profile_out(p, db) for p in res.scalars().all()]


async def _validate_and_apply_location(
    prof: Profile,
    body: ProfileCreateRequest,
    db: AsyncSession,
) -> None:
    reg_id = body.region_id
    dist_id = body.district_id
    mah_id = body.mahalla_id

    if not any(x is not None for x in (reg_id, dist_id, mah_id)):
        return

    if dist_id and not reg_id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="region_id majburiy")
    if mah_id and not dist_id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="district_id majburiy")

    if reg_id:
        r = (
            await db.execute(
                select(Location).where(Location.id == reg_id, Location.level == "region", Location.is_active.is_(True))
            )
        ).scalar_one_or_none()
        if not r:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Viloyat topilmadi")
    if dist_id:
        d = (
            await db.execute(
                select(Location).where(
                    Location.id == dist_id,
                    Location.level == "district",
                    Location.parent_id == reg_id,
                    Location.is_active.is_(True),
                )
            )
        ).scalar_one_or_none()
        if not d:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Tuman tanlangan viloyatga tegishli emas")
    if mah_id:
        m = (
            await db.execute(
                select(Location).where(
                    Location.id == mah_id,
                    Location.level == "mahalla",
                    Location.parent_id == dist_id,
                    Location.is_active.is_(True),
                )
            )
        ).scalar_one_or_none()
        if not m:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Mahalla tanlangan tumanga tegishli emas")

    prof.region_id = reg_id
    prof.district_id = dist_id
    prof.mahalla_id = mah_id
    prof.location_updated_at = datetime.now(timezone.utc)


@app.post("/api/profiles", response_model=ProfileOut, status_code=status.HTTP_201_CREATED)
async def create_profile(
    body: ProfileCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProfileOut:
    now_year = datetime.now(timezone.utc).year
    if body.birth_year is not None and body.birth_year > now_year:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Tug'ilgan yil kelajakda bo'lishi mumkin emas")
    is_minor = (now_year - body.birth_year) < 18 if body.birth_year else False
    profile = Profile(
        user_id=user.id,
        display_name=body.display_name,
        birth_year=body.birth_year,
        uses_glasses=body.uses_glasses,
        is_minor=is_minor,
        guardian_user_id=user.id if is_minor else None,
        guardian_name=body.guardian_name,
    )
    await _validate_and_apply_location(profile, body, db)
    db.add(profile)
    await db.flush()
    if is_minor and body.guardian_consent:
        db.add(
            Consent(
                profile_id=profile.id,
                granted_by_user_id=user.id,
                consent_type="guardian",
                version="1.0",
                scope=f"guardian:{body.guardian_name or 'parent'}",
            )
        )
    await db.commit()
    await db.refresh(profile)
    return await _build_profile_out(profile, db)


@app.patch("/api/profiles/{profile_id}", response_model=ProfileOut)
async def update_profile(
    profile_id: str,
    body: ProfileCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProfileOut:
    profile = await _get_owned_profile(profile_id, user, db)
    now_year = datetime.now(timezone.utc).year
    if body.birth_year is not None and body.birth_year > now_year:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Tug'ilgan yil kelajakda bo'lishi mumkin emas")

    if body.display_name is not None:
        profile.display_name = body.display_name
    if body.birth_year is not None:
        profile.birth_year = body.birth_year
        profile.is_minor = (now_year - body.birth_year) < 18
        if profile.is_minor and not profile.guardian_user_id:
            profile.guardian_user_id = user.id
    if body.uses_glasses is not None:
        profile.uses_glasses = body.uses_glasses
    if body.guardian_name is not None:
        profile.guardian_name = body.guardian_name

    await _validate_and_apply_location(profile, body, db)
    if profile.is_minor and body.guardian_consent is True and not await has_active_consent(db, profile.id, "guardian"):
        db.add(
            Consent(
                profile_id=profile.id,
                granted_by_user_id=user.id,
                consent_type="guardian",
                version="1.0",
                scope=f"guardian:{profile.guardian_name or 'parent'}",
            )
        )

    await db.commit()
    await db.refresh(profile)
    return await _build_profile_out(profile, db)


async def _get_owned_profile(profile_id: str, user: User, db: AsyncSession) -> Profile:
    res = await db.execute(
        select(Profile).where(Profile.id == profile_id, Profile.user_id == user.id)
    )
    profile = res.scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")
    return profile


async def _get_owned_session(session_id: str, user: User, db: AsyncSession) -> tuple[Session, Profile]:
    res = await db.execute(
        select(Session, Profile)
        .join(Profile, Session.profile_id == Profile.id)
        .where(Session.id == session_id, Profile.user_id == user.id)
    )
    row = res.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
    return row[0], row[1]


@app.post("/api/sessions", response_model=SessionOut, status_code=status.HTTP_201_CREATED)
async def create_session(
    body: SessionCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionOut:
    await _get_owned_profile(body.profile_id, user, db)
    if body.org_id:
        member = (
            await db.execute(
                select(OrgMember).where(OrgMember.org_id == body.org_id, OrgMember.user_id == user.id)
            )
        ).scalar_one_or_none()
        if not member and user.role != "platform_admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Ushbu tashkilot nomidan seans yaratish ruxsati yo'q",
            )

    sess = Session(
        profile_id=body.profile_id,
        org_id=body.org_id,
        session_kind=body.session_kind,
        status="in_progress",
        rule_version="1.2.0",
        clinical_review_status="clinical_review_required",
        calibration_method=body.calibration_method,
        lighting_ok=body.lighting_ok,
        distance_mm=body.distance_mm,
        px_per_mm=body.px_per_mm,
        input_mode=body.input_mode,
        app_version=body.app_version,
    )
    db.add(sess)
    await db.commit()
    await db.refresh(sess)
    return SessionOut(
        id=sess.id,
        profile_id=sess.profile_id,
        org_id=sess.org_id,
        session_kind=sess.session_kind,
        status=sess.status,
        rule_version=sess.rule_version,
        clinical_review_status=sess.clinical_review_status,
        calibration_method=sess.calibration_method,
        lighting_ok=sess.lighting_ok,
        started_at=sess.started_at,
        finished_at=sess.finished_at,
        distance_mm=sess.distance_mm,
        px_per_mm=float(sess.px_per_mm) if sess.px_per_mm is not None else None,
        input_mode=sess.input_mode,
        overall=sess.overall,
    )


@app.post("/api/sessions/{session_id}/results", response_model=TestResultOut)
async def save_test_result(
    session_id: str,
    body: TestResultCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TestResultOut:
    sess, _ = await _get_owned_session(session_id, user, db)

    score = dict(body.score or {})
    severity: str | None = None
    if body.test_code in ("va", "va_letters") and "logmar" in score and score["logmar"] is not None:
        logmar = float(score["logmar"])
        score["logmar"] = round(logmar, 2)
        score["decimal"] = logmar_to_decimal(logmar)
        score["snellen"] = logmar_to_snellen(logmar)
        severity = classify_va_eye(logmar)
    elif body.test_code == "amsler":
        severity = "red" if body.payload.get("has_anomaly") else "green"
    elif body.test_code == "astig":
        severity = "yellow" if body.payload.get("unequal_lines") else "green"
    elif body.test_code == "color":
        control_ok = body.payload.get("controlPassed", True)
        err = int(score.get("errors", body.payload.get("errors", 0)))
        severity = "invalid" if not control_ok else ("yellow" if err >= 2 else "green")
    elif body.test_code == "near":
        severity = "yellow" if body.payload.get("difficulty") else "green"

    existing_res = await db.execute(
        select(TestResult).where(
            TestResult.session_id == sess.id,
            TestResult.test_code == body.test_code,
            TestResult.eye == body.eye,
        )
    )
    record = existing_res.scalar_one_or_none()
    if record:
        record.distance_mm = body.distance_mm or sess.distance_mm
        record.payload = body.payload
        record.score = score
        record.severity = severity
    else:
        record = TestResult(
            session_id=sess.id,
            test_code=body.test_code,
            eye=body.eye,
            distance_mm=body.distance_mm or sess.distance_mm,
            payload=body.payload,
            score=score,
            severity=severity,
        )
        db.add(record)

    await db.commit()
    await db.refresh(record)
    return TestResultOut(
        id=record.id,
        session_id=record.session_id,
        test_code=record.test_code,
        eye=record.eye,
        distance_mm=record.distance_mm,
        payload=record.payload,
        score=record.score,
        severity=record.severity,
        created_at=record.created_at,
    )


@app.post("/api/sessions/{session_id}/finish", response_model=SessionEvaluationOut)
async def finish_session(
    session_id: str,
    body: FinishSessionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionEvaluationOut:
    sess, profile = await _get_owned_session(session_id, user, db)
    already_finished = sess.finished_at is not None and sess.status in ("completed", "incomplete", "invalid")

    res = await db.execute(select(TestResult).where(TestResult.session_id == sess.id))
    results_list = [
        {
            "test_code": r.test_code,
            "eye": r.eye,
            "payload": r.payload,
            "score": r.score,
            "severity": r.severity,
        }
        for r in res.scalars().all()
    ]

    age_years: int | None = None
    if profile.birth_year is not None:
        age_years = datetime.now(timezone.utc).year - profile.birth_year

    evaluation = evaluate_session(
        results=results_list,
        lang=user.lang,
        age_years=age_years,
        emergency_flags=body.emergency_flags,
        session_kind=sess.session_kind,
        calibration_method=sess.calibration_method,
    )

    if not already_finished:
        sess.overall = evaluation.overall
        sess.status = evaluation.status
        sess.rule_version = evaluation.rule_version
        sess.clinical_review_status = evaluation.clinical_review_status
        sess.finished_at = datetime.now(timezone.utc)
        if evaluation.status == "completed":
            await schedule_followup_for_session(db, profile.id, evaluation.overall)
        await db.commit()
        await db.refresh(sess)

    survey_payload = next((r["payload"] for r in results_list if r["test_code"] == "survey"), {})
    extra_tests = [r for r in results_list if r["test_code"] not in ("va", "va_letters", "survey")]
    allow_external = await has_active_consent(db, profile.id, "external_ai")
    ai_explanation, ai_source = await generate_ai_screening_summary(
        patient_name=profile.display_name or "",
        age_years=age_years,
        overall=evaluation.overall,
        eye_metrics=evaluation.eye_metrics,
        extra_tests=extra_tests,
        survey=survey_payload,
        lang=user.lang,
        allow_external_ai=allow_external,
    )

    return SessionEvaluationOut(
        session_id=sess.id,
        session_kind=sess.session_kind,
        status=sess.status,
        rule_version=sess.rule_version,
        clinical_review_status=sess.clinical_review_status,
        overall=evaluation.overall,
        disclaimer=evaluation.disclaimer,
        summary_text=evaluation.summary_text,
        ai_explanation=ai_explanation,
        ai_source=ai_source,
        doctor_review_required=evaluation.doctor_review_required,
        eye_metrics=evaluation.eye_metrics,
        cards=evaluation.cards,
        finished_at=sess.finished_at,
    )


@app.post("/api/stt/command", response_model=SttCommandResponse)
async def stt_command(
    audio: UploadFile = File(...),
    vocab: str = Form("letters"),
    session_id: str | None = Form(None),
    expected: str | None = Form(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SttCommandResponse:
    if vocab not in ("directions", "digits", "letters"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported vocab")

    audio_bytes = await audio.read()
    if len(audio_bytes) > 512_000:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Audio chunk exceeds 500 KB limit",
        )

    stt_res = await run_in_threadpool(transcribe_command, audio_bytes, vocab)

    if session_id:
        try:
            sess, _ = await _get_owned_session(session_id, user, db)
            trial = VoiceTrial(
                session_id=sess.id,
                expected=expected,
                recognized=stt_res.label,
                confidence=stt_res.confidence,
                engine=stt_res.engine,
                latency_ms=stt_res.latency_ms,
                fallback_used=stt_res.label is None,
            )
            db.add(trial)
            await db.commit()
        except Exception:
            await db.rollback()

    return SttCommandResponse(
        label=stt_res.label,
        confidence=stt_res.confidence,
        raw_transcript=stt_res.raw_transcript,
        engine=stt_res.engine,
        latency_ms=stt_res.latency_ms,
    )


@app.get("/api/report/{session_id}")
async def download_report_pdf(
    session_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    # Either patient owner OR verified authorized doctor with active consent (Faza 4 & 6)
    sess = (await db.execute(select(Session).where(Session.id == session_id))).scalar_one_or_none()
    if not sess:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")

    profile = (await db.execute(select(Profile).where(Profile.id == sess.profile_id))).scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")

    if profile.user_id != user.id:
        if user.role == "doctor":
            doc = await get_verified_doctor_for_user(db, user)
            await assert_doctor_can_access_profile(db, doc, profile.id, "download_pdf", f"session:{sess.id}")
        else:
            await record_access_audit(db, user.id, user.role, profile.id, "download_pdf", "unauthorized", "denied")
            await db.commit()
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")

    if sess.status != "completed" or sess.finished_at is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PDF faqat muvaffaqiyatli yakunlangan skrining seanslari uchun yaratiladi",
        )

    res = await db.execute(select(TestResult).where(TestResult.session_id == sess.id))
    results_list = [
        {
            "test_code": r.test_code,
            "eye": r.eye,
            "payload": r.payload,
            "score": r.score,
            "severity": r.severity,
        }
        for r in res.scalars().all()
    ]

    age_years = (
        datetime.now(timezone.utc).year - profile.birth_year
        if profile.birth_year is not None
        else None
    )
    eval_out = evaluate_session(
        results=results_list,
        lang=user.lang,
        age_years=age_years,
        session_kind=sess.session_kind,
        calibration_method=sess.calibration_method,
    )
    review_row = (
        await db.execute(
            select(ClinicalReview, DoctorAccount)
            .join(DoctorAccount, ClinicalReview.doctor_id == DoctorAccount.id)
            .where(ClinicalReview.session_id == sess.id, ClinicalReview.approved_for_patient.is_(True))
            .order_by(ClinicalReview.updated_at.desc())
            .limit(1)
        )
    ).first()
    review_dict = None
    if review_row:
        rv, doc = review_row
        review_dict = {
            "doctor_name": doc.full_name,
            "review_status": rv.review_status,
            "clinical_note": rv.clinical_note,
            "updated_at": rv.updated_at.strftime("%Y-%m-%d %H:%M"),
        }

    pdf_bytes = generate_session_pdf(
        session_id=sess.id,
        profile_name=profile.display_name or "Foydalanuvchi",
        birth_year=profile.birth_year,
        uses_glasses=profile.uses_glasses,
        distance_mm=sess.distance_mm,
        input_mode=sess.input_mode,
        evaluation={
            "overall": eval_out.overall,
            "disclaimer": eval_out.disclaimer,
            "summary_text": eval_out.summary_text,
            "eye_metrics": eval_out.eye_metrics,
            "cards": eval_out.cards,
            "session_kind": sess.session_kind,
            "calibration_method": sess.calibration_method,
            "rule_version": sess.rule_version,
            "clinical_review": review_dict,
        },
        results_list=results_list,
    )
    await db.commit()
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="okulist_ai_hisobot_{sess.id[:8]}.pdf"'
        },
    )


@app.post("/api/report/{session_id}/send-telegram")
async def send_report_to_telegram(
    session_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    cfg: Settings = Depends(get_settings),
) -> dict[str, str]:
    if not cfg.telegram_bot_token:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="TELEGRAM_BOT_TOKEN is not configured",
        )
    if not user.telegram_id or user.telegram_id <= 0 or user.telegram_id == 999000111:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telegram bot bilan ulanish yo'q. @okulistAI_bot ga /code yuborib profilingizni ulang.",
        )
    pdf_resp = await download_report_pdf(session_id=session_id, user=user, db=db)
    tg_url = f"https://api.telegram.org/bot{cfg.telegram_bot_token}/sendDocument"
    async with httpx.AsyncClient(timeout=15.0) as client:
        tg_res = await client.post(
            tg_url,
            data={
                "chat_id": str(user.telegram_id),
                "caption": "Okulist AI skrining hisoboti. Eslatma: bu tibbiy tashxis emas.",
            },
            files={
                "document": (
                    f"okulist_ai_hisobot_{session_id[:8]}.pdf",
                    pdf_resp.body,
                    "application/pdf",
                )
            },
        )
    if tg_res.status_code >= 400:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Telegram send failed")
    return {"status": "sent"}


@app.get("/api/history/{profile_id}", response_model=list[HistorySessionItem])
async def get_history(
    profile_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[HistorySessionItem]:
    await _get_owned_profile(profile_id, user, db)
    sess_res = await db.execute(
        select(Session)
        .where(Session.profile_id == profile_id, Session.finished_at.is_not(None))
        .order_by(Session.finished_at.desc())
        .limit(30)
    )
    sessions = sess_res.scalars().all()
    if not sessions:
        return []

    sess_ids = [s.id for s in sessions]
    res_q = await db.execute(select(TestResult).where(TestResult.session_id.in_(sess_ids)))
    by_session_va: dict[str, dict] = {}
    by_session_color: dict[str, dict] = {}
    for r in res_q.scalars().all():
        if r.test_code in ("va", "va_letters") and r.eye in ("OD", "OS"):
            by_session_va.setdefault(r.session_id, {})[r.eye] = r.score or {}
        elif r.test_code == "color":
            by_session_color[r.session_id] = r.payload or r.score or {}

    rev_q = await db.execute(
        select(ClinicalReview, DoctorAccount)
        .join(DoctorAccount, ClinicalReview.doctor_id == DoctorAccount.id)
        .where(ClinicalReview.session_id.in_(sess_ids), ClinicalReview.approved_for_patient.is_(True))
    )
    rev_map: dict[str, dict] = {}
    for rv, doc in rev_q.all():
        rev_map[rv.session_id] = {
            "doctor_name": doc.full_name,
            "review_status": rv.review_status,
            "clinical_note": rv.clinical_note,
            "updated_at": rv.updated_at.isoformat(),
        }

    return [
        HistorySessionItem(
            id=s.id,
            session_kind=s.session_kind,
            status=s.status,
            rule_version=s.rule_version,
            calibration_method=s.calibration_method,
            started_at=s.started_at,
            finished_at=s.finished_at,
            overall=s.overall,
            input_mode=s.input_mode,
            eye_metrics=by_session_va.get(s.id, {}),
            color_summary=by_session_color.get(s.id),
            clinical_review=rev_map.get(s.id),
        )
        for s in sessions
    ]


# --- M1, M2, M3, M6, M8 Endpoints (Secured with Faza 0 Object & Role Authorization) ---

@app.get("/api/partners", response_model=list[PartnerOut])
async def list_partners(
    region: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> list[PartnerOut]:
    await ensure_seed_partners(db)
    q = select(Partner).order_by(Partner.is_paid_partner.asc(), Partner.name.asc())
    if region:
        q = q.where(Partner.region == region)
    res = await db.execute(q)
    return [
        PartnerOut(
            id=p.id,
            name=p.name,
            kind=p.kind,
            region=p.region,
            address=p.address,
            phone=p.phone,
            working_hours=p.working_hours,
            price_tier=p.price_tier,
            is_paid_partner=p.is_paid_partner,
        )
        for p in res.scalars().all()
    ]


@app.post("/api/referrals", response_model=ReferralOut, status_code=status.HTTP_201_CREATED)
async def create_referral(
    body: ReferralCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReferralOut:
    if not body.consent_share:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit consent_share is required before sharing referral info",
        )
    sess, _ = await _get_owned_session(body.session_id, user, db)
    partner = (await db.execute(select(Partner).where(Partner.id == body.partner_id))).scalar_one_or_none()
    if not partner:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Partner not found")

    ref = Referral(
        session_id=sess.id,
        partner_id=partner.id,
        status="sent",
        consent_share=True,
        patient_name=body.patient_name,
        contact_phone=body.contact_phone,
        confirm_code=generate_code("KZM", 4),
    )
    db.add(ref)
    await db.commit()
    await db.refresh(ref)

    return ReferralOut(
        id=ref.id,
        session_id=ref.session_id,
        partner_id=ref.partner_id,
        partner_name=partner.name,
        status=ref.status,
        confirm_code=ref.confirm_code,
        patient_name=ref.patient_name,
        contact_phone=ref.contact_phone,
        overall=sess.overall,
        created_at=ref.created_at,
        attended_at=ref.attended_at,
    )


@app.get("/api/referrals/mine", response_model=list[ReferralOut])
async def list_my_referrals(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ReferralOut]:
    """Patient-scoped referrals list (returns ONLY referrals belonging to current user)."""
    res = await db.execute(
        select(Referral, Partner, Session)
        .join(Partner, Referral.partner_id == Partner.id)
        .join(Session, Referral.session_id == Session.id)
        .join(Profile, Session.profile_id == Profile.id)
        .where(Profile.user_id == user.id)
        .order_by(Referral.created_at.desc())
        .limit(40)
    )
    return [
        ReferralOut(
            id=ref.id,
            session_id=ref.session_id,
            partner_id=ref.partner_id,
            partner_name=partner.name,
            status=ref.status,
            confirm_code=ref.confirm_code,
            patient_name=ref.patient_name,
            contact_phone=ref.contact_phone,
            overall=sess.overall,
            created_at=ref.created_at,
            attended_at=ref.attended_at,
        )
        for ref, partner, sess in res.all()
    ]


@app.get("/api/partner/referrals", response_model=list[ReferralOut])
async def list_partner_referrals(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ReferralOut]:
    """Partner/Clinic/Admin scoped referral list (Faza 0 BOLA block: strictly denies patients)."""
    require_user_role(user, ["partner_operator", "clinic_admin", "platform_admin"])
    q = (
        select(Referral, Partner, Session)
        .join(Partner, Referral.partner_id == Partner.id)
        .join(Session, Referral.session_id == Session.id)
        .order_by(Referral.created_at.desc())
        .limit(40)
    )
    if user.role != "platform_admin":
        if not user.partner_id:
            return []
        q = q.where(Referral.partner_id == user.partner_id)
    res = await db.execute(q)
    return [
        ReferralOut(
            id=ref.id,
            session_id=ref.session_id,
            partner_id=ref.partner_id,
            partner_name=partner.name,
            status=ref.status,
            confirm_code=ref.confirm_code,
            patient_name=ref.patient_name,
            contact_phone=ref.contact_phone,
            overall=sess.overall,
            created_at=ref.created_at,
            attended_at=ref.attended_at,
        )
        for ref, partner, sess in res.all()
    ]


@app.post("/api/referrals/confirm", response_model=ReferralOut)
async def confirm_referral_by_code(
    body: ReferralConfirmByCodeRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReferralOut:
    """Confirm attendance strictly scoped to authorized partner operators / admins (Faza 0 BOLA fix)."""
    require_user_role(user, ["partner_operator", "clinic_admin", "platform_admin"])
    code = body.confirm_code.strip().upper()
    row = (
        await db.execute(
            select(Referral, Partner, Session)
            .join(Partner, Referral.partner_id == Partner.id)
            .join(Session, Referral.session_id == Session.id)
            .where(Referral.confirm_code == code)
        )
    ).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Confirm code not found")

    ref, partner, sess = row
    if user.role != "platform_admin" and ref.partner_id != user.partner_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Boshqa klinikaning yo'llanmasini tasdiqlash mumkin emas",
        )

    ref.status = body.status
    if body.status == "attended" and ref.attended_at is None:
        ref.attended_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(ref)

    return ReferralOut(
        id=ref.id,
        session_id=ref.session_id,
        partner_id=ref.partner_id,
        partner_name=partner.name,
        status=ref.status,
        confirm_code=ref.confirm_code,
        patient_name=ref.patient_name,
        contact_phone=ref.contact_phone,
        overall=sess.overall,
        created_at=ref.created_at,
        attended_at=ref.attended_at,
    )


@app.post("/api/orgs", response_model=OrganizationOut, status_code=status.HTTP_201_CREATED)
async def create_org(
    body: OrganizationCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> OrganizationOut:
    org = Organization(
        name=body.name,
        type=body.type,
        region=body.region,
        invite_code=generate_code("ORG", 4),
        created_by=user.id,
    )
    db.add(org)
    await db.flush()
    db.add(OrgMember(org_id=org.id, user_id=user.id, role="admin"))
    await db.commit()
    await db.refresh(org)
    return OrganizationOut(
        id=org.id,
        name=org.name,
        type=org.type,
        region=org.region,
        invite_code=org.invite_code,
        created_at=org.created_at,
    )


@app.get("/api/orgs", response_model=list[OrganizationOut])
async def list_orgs(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[OrganizationOut]:
    res = await db.execute(
        select(Organization)
        .join(OrgMember, OrgMember.org_id == Organization.id)
        .where(OrgMember.user_id == user.id)
        .order_by(Organization.created_at.desc())
    )
    return [
        OrganizationOut(
            id=o.id,
            name=o.name,
            type=o.type,
            region=o.region,
            invite_code=o.invite_code,
            created_at=o.created_at,
        )
        for o in res.scalars().all()
    ]


@app.get("/api/orgs/{org_id}/analytics", response_model=OrgAnalyticsOut)
async def get_org_analytics(
    org_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> OrgAnalyticsOut:
    member = (
        await db.execute(
            select(OrgMember).where(OrgMember.org_id == org_id, OrgMember.user_id == user.id)
        )
    ).scalar_one_or_none()
    if not member and user.role != "platform_admin":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    org = (await db.execute(select(Organization).where(Organization.id == org_id))).scalar_one()
    return OrgAnalyticsOut(**(await compute_org_analytics(db, org)))


@app.get("/api/orgs/{org_id}/export.csv")
async def export_org_csv(
    org_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    analytics = await get_org_analytics(org_id=org_id, user=user, db=db)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "org_name", "total_tests", "privacy_locked", "green", "yellow", "red",
        "emergency", "referred", "attended", "attendance_rate_pct",
    ])
    writer.writerow([
        analytics.org_name,
        analytics.total_tests,
        analytics.privacy_locked,
        analytics.green_count,
        analytics.yellow_count,
        analytics.red_count,
        analytics.emergency_count,
        analytics.referred_count,
        analytics.attended_count,
        analytics.attendance_rate,
    ])
    return Response(
        content=buf.getvalue().encode("utf-8-sig"),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="org_{org_id[:8]}_hisobot.csv"'},
    )


@app.get("/api/analytics/funnel", response_model=FunnelAnalyticsOut)
async def get_funnel(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FunnelAnalyticsOut:
    require_user_role(user, ["clinic_admin", "platform_admin"])
    return FunnelAnalyticsOut(**(await compute_funnel_analytics(db)))


@app.post("/api/demo/seed", response_model=DemoSeedOut)
async def run_demo_seed(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    cfg: Settings = Depends(get_settings),
) -> DemoSeedOut:
    if cfg.environment == "production" and user.role != "platform_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo seed is disabled in production",
        )
    data = await seed_judge_demo(db, user)
    return DemoSeedOut(**data)
