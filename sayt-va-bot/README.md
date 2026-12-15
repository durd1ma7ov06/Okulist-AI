# Okulist AI — sayt va bot (Server 1)

| Papka | Vazifasi |
| --- | --- |
| [`api/`](api/) | FastAPI: kirish (OTP, parol, Telegram), profillar, skrining sessiyalari, PDF hisobot, AI xulosa, shifokor paneli, admin statistikasi va qurilma (`/api/kiosk/*`) endpointlari |
| [`web/`](web/) | React/Vite: landing, ro‘yxatdan o‘tish, testlar, natijalar, Telegram Mini App va `/admin` paneli |
| [`bot/`](bot/) | aiogram 3 bot: Mini App tugmasi, PDF yuborish, eslatmalar, qurilma QR natijasini profilga bog‘lash. `api/app` dagi `pdf_report` va `rules` modullarini qayta ishlatadi, shuning uchun `api/` bilan yonma-yon turishi shart |
| [`docs/`](docs/) | Ma’lumotlar sxemasi, migratsiyalar, release gate auditi, biznes model, Mini App spetsifikatsiyasi. Finalga tayyorgarlik: [`docs/final/`](docs/final/) |

## Mahalliy ishga tushirish

Har bir xizmat uchun alohida PowerShell oynasini `sayt-va-bot` papkasida oching. [Testlar va inklyuziv imkoniyatlar tavsifi](../README.md#testlar) umumiy qo‘llanmada berilgan.

1. `.env.example` dan `.env` yarating (shu papkada). Mahalliy ish uchun kamida:
   `ENVIRONMENT=development`, `DATABASE_URL=sqlite+aiosqlite:///./kozim_dev.db`.
   Kioskni ham sinasangiz, birinchi ishga tushirishdan oldin `KIOSK_DEFAULT_DEVICE_KEY` va `KIOSK_DEFAULT_ADMIN_PIN` ni mahalliy qiymatlar bilan to‘ldiring. [Kioskdagi sozlamalar](../qurilma/README.md) bilan mosligini tekshiring. Botni sinash uchun alohida test tokenidan foydalaning.
2. API:
   ```powershell
   cd api; py -3.12 -m venv .venv; .venv\Scripts\pip install -r requirements.txt -r ..\bot\requirements.txt
   .venv\Scripts\uvicorn app.main:app --reload --port 8001
   ```
3. Sayt (Vite `/api` ni `127.0.0.1:8001` ga uzatadi):
   ```powershell
   cd web; npm ci; npm run dev
   ```
4. [Bot](bot/README.md) uchun API bilan birga o‘rnatilgan Python muhitidan foydalaning.
   ```powershell
   Set-Location bot
   ..\api\.venv\Scripts\python.exe -m app.main
   ```

## Tekshiruv

```powershell
Set-Location api
.\.venv\Scripts\python.exe -m pytest -q
Set-Location ..\web
npm test
npm run build
```

## Harf tanish (ovoz)

Harf lug'ati bitta faylda: [`api/app/data/letter_vocab.json`](api/app/data/letter_vocab.json). Uning nusxalari sayt (`web/src/lib/letterVocab.json`) va qurilmada (`qurilma/src/lib/letterVocab.json`); `pytest` ular bir xilligini va umumiy holatlar (`letterCases.json`) uch joyda bir xil natija berishini tekshiradi.

Aniqlikni o'lchash (Whisper + lug'at, TTS ovozlari bilan 306 namuna):

```powershell
cd api; .venv\Scripts\python scripts\eval_letter_stt.py --verbose
```

## Serverga chiqarish

[`deploy.sh`](deploy.sh) — Git Bash’dan ishga tushiriladi: testlar → web build → arxivni Server 1 ga yuklash → zaxira → `api/app`, `bot/app` va sayt fayllarini almashtirish → `okulist-api` va `okulist-bot` servislarini qayta ishga tushirish → `/api/health` tekshiruvi. Xato bo‘lsa, avtomatik orqaga qaytaradi.

```bash
./deploy.sh            # to‘liq
./deploy.sh --dry-run  # faqat test va build, serverga tegmaydi
```

Server yo‘llari: API `/opt/okulist/api`, bot `/opt/okulist/bot`, venv `/opt/okulist/venv`, sayt `/var/www/okulist-web`, baza `/opt/okulist/api/kozim_prod.db`. `.env` fayllari va baza deploy paytida o‘zgartirilmaydi.

## Zaxira nusxa

```bash
/opt/okulist/venv/bin/python /opt/okulist/api/scripts/backup_db.py          # /opt/okulist/backups, oxirgi 14 ta
```

API ishlab turganda ham xavfsiz (SQLite onlayn backup, `integrity_check`, gzip). Tiklash tartibi skript boshida yozilgan.

## Production talablari

API `ENVIRONMENT=production` da quyidagilarsiz ishga tushmaydi: kamida 32 belgili `JWT_SECRET`, `ALLOW_DEV_AUTH=false`, kamida 12 belgili `STAFF_LOGIN_PASSWORD`, standart bo‘lmagan qurilma kaliti va PIN. Ochiq qolgan klinik, yuridik va infratuzilma bandlari [`docs/RELEASE_GATE_AUDIT.md`](docs/RELEASE_GATE_AUDIT.md) da.

`docker-compose.yml` PostgreSQL bilan ishlaydigan muqobil variant (production hozircha SQLite’da).
