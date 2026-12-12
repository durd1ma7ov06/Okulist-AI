# Okulist AI Qurilma — Klinik iPad Kiosk Ilovasi (Server 2)

Ushbu loyiha shifoxona va klinikalardagi iPad stendiga mo‘ljallangan **mustaqil Kiosk web-ilovasi** bo‘lib, **Server 2** da joylashtiriladi va **Server 1** (`../sayt-va-bot/api` + `@okulistAI_bot`) bilan himoyalangan `X-Kiosk-Id` / `X-Kiosk-Key` headerlari orqali ishlaydi.

## Afzalliklari
- **To‘liq Kiosk qulflangan interfeysi**: yon menyu, chat, sozlamalar yo‘q — iPad landshaft ekranida bemor uchun faqat aniq bosqichlar.
- **3 soniyada tezkor start**: ism ixtiyoriy (*«Ismsiz davom etish»*), ko‘zoynak va shoshilinch alomat filtri.
- **Harf testi (100% ovozli)**: klinika stendidagi bemor ekranga tegmasdan ovoz orqali o‘qiydi (iPad Safari `audio/mp4` + Whisper STT bilan mos).
- **Rang testi (faqat bosish)**: katta 2x2 tugmalar va *«Ko‘rinmayapti»*.
- **2-ustunli Yakuniy Natija + QR Kod**: chapda OD/OS va Rang holati, o‘ngda Telegram botga bog‘langan skanerlanadigan QR kod (`https://t.me/okulistAI_bot?start=claim_...`) va qisqa kod (`/claim K-XXXXXX`). Telegramdan skaner qilinganda bemorga darhol **PDF hisobot** yuboriladi va iPad ekrani jonli tarzda tasdiqlaydi hamda keyingi bemor uchun avtomatik yangilanadi.
- **Yashirin Klinika Admin paneli**: Bosh sahifadagi **Okulist AI** logotipini **5 soniya** bosib turib qurilma PINi kiritilsa, bank kartasi kalibrlash (`pxPerMm`), masofa (`60 sm` / `100 sm`), mikrofon tekshiruvi va kunlik statistika ochiladi.

## Ishga tushirish (Lokal)
1. `../sayt-va-bot/api` port `8001` da ishlab turganiga ishonch hosil qiling (Vite `/api` ni unga uzatadi).
2. `.env` faylini `.env.example` asosida tekshiring (`VITE_KIOSK_ID=kiosk-01`; dev kaliti va `2026` PIN faqat lokalda ishlaydi, productionda API ularni rad etadi).
3. Ishga tushiring:
   ```bash
   npm ci
   npm run dev
   ```
   Brauzerda `http://localhost:5176` ni oching.

## Server 2 ga chiqarish

Git Bash'dan [`deploy.sh`](deploy.sh): testlar → kalitsiz production build → Server 2 ga yuklash → zaxira → `/var/www/okulist-kiosk` ni yangilash → `/api/health` va yangi build tekshiruvi. Xato bo‘lsa, avtomatik orqaga qaytaradi. `./deploy.sh --dry-run` serverga tegmaydi.

### Docker bilan (muqobil)

Production build qurilmaning o‘z domenidagi `/api/*` yo‘liga murojaat qiladi.
`nginx.conf` bu so‘rovlarni `https://okulist.ursu.uz` ga HTTPS orqali uzatadi.
Shu sabab qurilma buildiga vaqtinchalik `sslip.io` API manzilini kiritmang.
Qurilmaning **ro‘yxatdan o‘tgan** ID va kaliti asosiy API bilan mos bo‘lishi kerak.
Kalitni ommaviy JavaScript buildga kiritmang: klinika iPadida logotipni 5 soniya
bosib turing va admin sozlamalarida haqiqiy qurilma ID, kalit hamda PINni kiriting.
Sozlamalar PIN tekshiruvi muvaffaqiyatli bo‘lgachgina saqlanadi.

```bash
docker build \
  --build-arg VITE_API_BASE_URL= \
  --build-arg VITE_KIOSK_ID=kiosk-01 \
  --build-arg VITE_TELEGRAM_BOT_USERNAME=okulistAI_bot \
  -t okulist-ai-qurilma .

docker run -d -p 80:80 --name okulist-kiosk okulist-ai-qurilma
```

Server 1 bilan aloqa serverlar orasidagi proxy orqali o‘tadi; qurilma brauzeriga
alohida CORS ruxsati shart emas. Deploydan keyin qurilma domenidagi
`GET /api/health` JSON qaytarishini va `POST /api/kiosk/bootstrap` to‘g‘ri
qurilma kaliti bilan muvaffaqiyatli ishlashini tekshiring. `401` — ID/kalit
mos emas; `404` yoki `405` — proxy yo‘li noto‘g‘ri; tarmoq xatosi — DNS,
TLS yoki server ulanishini tekshirish kerak.

Batafsil: [`docs/DEPLOY_SERVER2.md`](docs/DEPLOY_SERVER2.md), [`docs/SERVER1_AUTH_HANDOFF.md`](docs/SERVER1_AUTH_HANDOFF.md), [`docs/OKULIST_AI_KIOSK_VA_DEPLOY_REJA.md`](docs/OKULIST_AI_KIOSK_VA_DEPLOY_REJA.md).
