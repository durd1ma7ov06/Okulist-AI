# Okulist AI

Ko‘rishni dastlabki tekshirish (skrining) platformasi. Natija tibbiy tashxis o‘rnini bosmaydi.

Loyiha ikki mustaqil qismdan iborat:

| Papka | Nima | Qayerda ishlaydi |
| --- | --- | --- |
| [`sayt-va-bot/`](sayt-va-bot/) | API (FastAPI), sayt + Telegram Mini App (React), Telegram bot (aiogram) | Server 1 — [okulist.ursu.uz](https://okulist.ursu.uz), [@okulistAI_bot](https://t.me/okulistAI_bot) |
| [`qurilma/`](qurilma/) | Klinikadagi iPad uchun kiosk ilova (React) | Server 2 — `/api/` so‘rovlarini Server 1 ga uzatadi |

Qurilma o‘z bazasiga ega emas: sessiya, natija va QR kod Server 1 dagi API orqali saqlanadi, bemor esa QR orqali PDF hisobotni botdan oladi.

```
iPad (qurilma) ──/api/──▶ Server 2 nginx ──▶ Server 1 API ◀── sayt / Mini App
                                                   ▲
                                         Telegram bot (QR → PDF)
```

## Tezkor boshlash

- Sayt, API va bot: [`sayt-va-bot/README.md`](sayt-va-bot/README.md)
- Qurilma: [`qurilma/README.md`](qurilma/README.md)

Ildiz papkadagi `*.pem` kalitlar va `SERVER_VA_LOYIHA_TAHLILI.md` (server IP va yo‘llari) faqat shu kompyuterda saqlanadi, Gitga tushmaydi.
