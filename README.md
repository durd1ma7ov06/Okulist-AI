# Okulist AI

Ko‘rish skriningi uchun sayt, Telegram Mini App, klinika qurilmasi va API. Ilova dastlabki skrining natijasini ko‘rsatadi; tibbiy tashxis o‘rnini bosmaydi.

- **Sayt:** [okulist.ursu.uz](https://okulist.ursu.uz) — yagona landing, ro‘yxatdan o‘tish, testlar, natijalar va admin panel.
- **Telegram:** [@okulistAI_bot](https://t.me/okulistAI_bot) — Mini App va klinika QR kodi orqali PDF hisobotni olish.
- **Klinika qurilmasi:** alohida iPad/kiosk interfeysi, ovozli harf testi, rang testi va natija QR kodi.

## Tuzilma

| Papka | Vazifasi |
| --- | --- |
| [`web/`](web/) | React/Vite sayt va Mini App |
| [`api/`](api/) | FastAPI, skrining, profillar, hisobotlar, admin statistikasi |
| [`bot/`](bot/) | Telegram bot va kiosk natijasini profilga bog‘lash |
| [`kiosk/`](kiosk/) | Klinika qurilmasi uchun alohida React ilova |
| [`docs/`](docs/) | Sxema va texnik hujjatlar |

## Mahalliy ishga tushirish

1. `.env.example` dan `.env` yarating. `JWT_SECRET`, `STAFF_LOGIN_PASSWORD`, `TELEGRAM_BOT_TOKEN` va kiosk kalit/PIN qiymatlarini o‘zingiz belgilang. Haqiqiy kalitlarni Git’ga qo‘shmang.
2. API uchun `cd api`, `python -m venv .venv`, `pip install -r requirements.txt`, so‘ng `uvicorn app.main:app --reload --port 8001` ni ishga tushiring.
3. Sayt uchun `cd web`, `npm ci`, `npm run dev` ni ishga tushiring.
4. Qurilma interfeysi uchun `cd kiosk`, `npm ci`, `npm run dev` ni ishga tushiring. Qurilma sozlamalari [`kiosk/README.md`](kiosk/README.md) da.

`docker compose up --build` PostgreSQL, API va botni ko‘taradi. Compose haqiqiy maxfiy qiymatlar berilmasa ishga tushmaydi. PostgreSQL paroli URL ichida ishlatilgani uchun URL uchun xavfsiz belgilarni tanlang yoki tegishli qiymatni kodlang.

## Tekshiruv

```bash
cd api && python -m pytest
cd ../web && npm test && npm run build
cd ../kiosk && npm test && npm run build
```

Admin paneli `/admin` manzilida ochiladi. Jins ko‘rsatkichi foydalanuvchi o‘zi kiritgan qiymatdan olinadi; kiritilmagan profillar alohida sanaladi. Tekshiruvchi bemor kartasini faqat tegishli ruxsat bilan ko‘radi. Admin AI bo‘limi mahalliy jamlangan xulosani beradi; tashqi AI uzatishi alohida `ADMIN_AI_EXTERNAL_ENABLED=true` sozlamasisiz o‘chiq.

Sayt build va prerender tafsilotlari [`web/README.md`](web/README.md) da. Haqiqiy iPad ekran, mikrofon va QR skanerlash sinovi klinikadagi qurilmada alohida o‘tkazilishi kerak.

## Qurilma serveri holati

2026-yil 30-noyabrda qurilma serveridagi `/api/` proksi asosiy APIga ulandi. Tashqi `GET /api/health` JSON bilan javob berdi; qurilma kalitisiz bootstrap so‘rovi kutilganidek `401` qaytardi. Qurilma ID va kalitini asosiy API bilan moslashtirish hamda iPaddagi yakuniy test hali bajarilishi kerak. Joylash va tekshiruv tafsilotlari [`kiosk/DEPLOY_SERVER2.md`](kiosk/DEPLOY_SERVER2.md) va [`kiosk/SERVER1_AUTH_HANDOFF.md`](kiosk/SERVER1_AUTH_HANDOFF.md) da.
