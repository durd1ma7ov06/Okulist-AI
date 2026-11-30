# Okulist AI Qurilma — Klinik iPad Kiosk Ilovasi (Server 2)

Ushbu loyiha shifoxona va klinikalardagi iPad stendiga mo‘ljallangan **mustaqil Kiosk web-ilovasi** bo‘lib, **Server 2** da joylashtiriladi va **Server 1** (`Kozim/api` + `@okulistAI_bot`) bilan himoyalangan `X-Kiosk-Id` / `X-Kiosk-Key` headerlari orqali ishlaydi.

## Afzalliklari
- **To‘liq Kiosk qulflangan interfeysi**: yon menyu, chat, sozlamalar yo‘q — iPad landshaft ekranida bemor uchun faqat aniq bosqichlar.
- **3 soniyada tezkor start**: ism ixtiyoriy (*«Ismsiz davom etish»*), ko‘zoynak va shoshilinch alomat filtri.
- **Harf testi (100% ovozli)**: klinika stendidagi bemor ekranga tegmasdan ovoz orqali o‘qiydi (iPad Safari `audio/mp4` + Whisper STT bilan mos).
- **Rang testi (faqat bosish)**: katta 2x2 tugmalar va *«Ko‘rinmayapti»*.
- **2-ustunli Yakuniy Natija + QR Kod**: chapda OD/OS va Rang holati, o‘ngda Telegram botga bog‘langan skanerlanadigan QR kod (`https://t.me/okulistAI_bot?start=claim_...`) va qisqa kod (`/claim K-XXXXXX`). Telegramdan skaner qilinganda bemorga darhol **PDF hisobot** yuboriladi va iPad ekrani jonli tarzda tasdiqlaydi hamda keyingi bemor uchun avtomatik yangilanadi.
- **Yashirin Klinika Admin paneli**: Bosh sahifadagi **Okulist AI** logotipini **5 soniya** bosib turib PIN (`2026`) kiritilsa, bank kartasi kalibrlash (`pxPerMm`), masofa (`60 sm` / `100 sm`), mikrofon tekshiruvi va kunlik statistika ochiladi.

## Ishga tushirish (Lokal)
1. Server 1 (`Kozim/api`) port `8001` da ishlab turganiga ishonch hosil qiling.
2. `.env` faylini `.env.example` asosida tekshiring (`VITE_KIOSK_ID=kiosk-01`, `VITE_KIOSK_KEY=okl-kiosk-dev-key-2026`).
3. Ishga tushiring:
   ```bash
   npm install
   npm run dev
   ```
   Brauzerda `http://localhost:5176` ni oching.

## Server 2 ga Deploy (Docker / Nginx)
```bash
docker build \
  --build-arg VITE_API_BASE_URL=https://api.okulist-ai.uz \
  --build-arg VITE_KIOSK_ID=kiosk-01 \
  --build-arg VITE_KIOSK_KEY=SIZNING_MAXFIY_KALIT \
  --build-arg VITE_TELEGRAM_BOT_USERNAME=okulistAI_bot \
  -t okulist-ai-qurilma .

docker run -d -p 80:80 --name okulist-kiosk okulist-ai-qurilma
```
> Server 1 `.env` faylida `ALLOWED_ORIGINS` ichiga Server 2 domenini (masalan `https://kiosk.okulist-ai.uz`) qo‘shing.
