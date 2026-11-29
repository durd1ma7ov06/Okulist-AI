# KO'ZIM — Telegram Mini App: ovozli ko'rish skrining va maslahatchi

> **Muhim ogohlantirish:** Ushbu ilova tibbiy tashxis qo'ymaydi, dori yoki davolash tavsiya qilmaydi. Bu faqat dastlabki ko'rish skriningi va shifokorga yo'naltiruvchi vositadir.

## Tuzilma (Monorepo)

- `/web` — Telegram Mini App frontend (React + Vite + TypeScript + Tailwind + Framer Motion)
- `/api` — Backend REST API (FastAPI + Python + deterministik maslahat dvigateli)
- `/bot` — Telegram Bot (`aiogram 3`, Faza 3 da to'ldiriladi)
- `/ml` — O'zbekcha ovozli buyruqlar (KWS/Whisper) o'qitish va ma'lumot yig'ish (Faza 5)
- `/docs` — PostgreSQL sxema, qabul mezonlari va texnik eslatmalar

## Ishga tushirish (Mahalliy dev)

### 1. Backend (`/api`)
```bash
cd api
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (`/web`)
```bash
cd web
npm install
npm run dev
```

### 3. Testlar
```bash
# Backend testlari
cd api && pytest

# Frontend testlari
cd web && npm test
```

## Muhit o'zgaruvchilari
`.env.example` faylidan nusxa olib `.env` yarating. Mahalliy brauzerda Telegram tashqarisida tekshirish uchun `ALLOW_DEV_AUTH=true` ishlatiladi (ishlab chiqarishda `false` bo'lishi shart).

