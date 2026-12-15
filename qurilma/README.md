# Okulist AI · Kiosk

Klinikadagi iPad uchun React ilovasi. [Barcha testlar va inklyuziv imkoniyatlar](../README.md#inklyuziv-imkoniyatlar) umumiy qo‘llanmada berilgan.

## Tekshiruv qanday o‘tadi?

1. Ism kiritish yoki ismsiz davom etish mumkin. Foydalanuvchi javob berish usulini tanlaydi.
2. **Harflar** rejimida harf ovoz chiqarib o‘qiladi. **Halqalar** rejimida ochiq tomon ovoz yoki qo‘l ishorasi bilan ko‘rsatiladi. Ochiq kaft «ko‘rinmayapti» javobini bildiradi. Xodim javobni tugma yoki klaviaturadan ham kiritishi mumkin.
3. Har bir ko‘z alohida tekshiriladi. Rang testida foydalanuvchi nuqtalar ichidagi raqamni yoki «Ko‘rmadim» tugmasini bosadi.
4. Rang testidan so‘ng ko‘z skaneri ochiladi. Suratni qayta olish yoki skanerni o‘tkazib yuborish mumkin.
5. Yakuniy ekranda test va skaner natijalari jamlanadi. QR-kod yoki `/claim K-XXXXXX` orqali [Telegram botdan](https://t.me/okulistAI_bot) ko‘rish o‘tkirligi va rang testi bo‘yicha PDF olinadi.

## Mahalliy ishga tushirish

1. [API](../sayt-va-bot/README.md) uchun `KIOSK_DEFAULT_DEVICE_KEY` va `KIOSK_DEFAULT_ADMIN_PIN` ni birinchi ishga tushirishdan oldin mahalliy sinov qiymatlari bilan to‘ldiring. API `8001` portida ishlashi kerak.
2. Shu papkadagi `.env.example` asosida `.env` yarating. `VITE_KIOSK_ID` ro‘yxatdagi qurilmaga, `VITE_KIOSK_KEY` mahalliy API kalitiga mos bo‘lsin. `VITE_API_BASE_URL` ni bo‘sh qoldiring.
3. Shu papkada `npm ci`, keyin `npm run dev` buyruqlarini bajaring. [Mahalliy kioskni oching](http://localhost:5176).
4. Kalibrlash va mikrofonni tekshirish uchun bosh sahifada **Okulist AI** logotipini 5 soniya bosib turing va qurilma PIN kodini kiriting.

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
