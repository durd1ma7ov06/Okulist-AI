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

## Jamoa bilan ishlash (ikki va undan ortiq kishi)

Har kim **o'z kompyuterida, o'z Claude Code'ida** ishlaydi — bitta chatni bo'lishib bo'lmaydi. Claude loyiha qoidalarini ildizdagi [`CLAUDE.md`](CLAUDE.md) dan o'zi o'qiydi.

**Boshlash (jamoadosh uchun):**

1. Sardor GitHub'da sizni repoga *Collaborator* qilib qo'shadi.
2. Kodni oling:
   ```bash
   git clone -b hakaton-oldi-holat https://github.com/durd1ma7ov06/Okulist-AI.git
   ```
3. O'rnatish: [`sayt-va-bot/README.md`](sayt-va-bot/README.md) va [`qurilma/README.md`](qurilma/README.md).
4. Serverga yuklash kerak bo'lsa, sardordan `.pem` kalitni **shaxsan** (Telegram "Saqlanganlar" emas, fleshka yoki shifrlangan arxiv) oling va repo ildiziga qo'ying. Kalit hech qachon Gitga tushmaydi.

**Kelishuv:**

- Ishni bo'lib oling (masalan biri — sayt, biri — qurilma), bir faylni bir vaqtda ikki kishi o'zgartirmasin.
- Ishni boshlashdan oldin `git pull`, tugatgach commit va `git push`.
- Ikkala ilovadagi `faceEyeGuard.ts` / `useFaceEyeGuard.ts` bir xil — birini o'zgartirsangiz, ikkinchisini ham.
- **Botni kompyuterda sinash — faqat test bot bilan.** @BotFather'da o'zingizga bot yarating, `.env` da `TELEGRAM_BOT_TOKEN` ni o'shaning tokeniga va `WEBAPP_URL=http://localhost:5174` ga almashtiring. Prod sozlamasi bilan bot kompyuterda o'zi ishga tushmaydi (jonli bot bilan to'qnashuvdan himoya).

**Serverga yuklashdagi himoya** (`deploy.sh` o'zi tekshiradi):

- GitHub'da sizda yo'q commit bo'lsa — yuklash to'xtaydi: avval `git pull`. Jamoadoshning serverdagi ishi eski kod bilan o'chib ketmaydi.
- Hozir boshqa odam yuklayotgan bo'lsa — serverdagi qulf ikkinchisini to'xtatadi.
- Har bir yuklash serverda yoziladi: kim, qaysi commit, qachon:
  ```bash
  ssh -i "Okulist AI.pem" ubuntu@3.26.70.60 tail /home/ubuntu/okulist-deploy-history.log        # sayt, API, bot
  ssh -i "Okulist Qurilma.pem" ubuntu@16.176.216.76 tail /home/ubuntu/okulist-deploy-history.log  # qurilma
  ```

## Server: zaxira va xavfsizlik (`sayt-va-bot/ops/`)

- **Zaxira:** har kecha 02:30 (Toshkent) `okulist-backup.timer` bazaning tekshirilgan, siqilgan nusxasini `/opt/okulist/backups` ga oladi (oxirgi 14 tasi saqlanadi).
- **Kompyuterga nusxa** (server diski buzilsa ham ma'lumot qolsin) — haftada bir marta: `./sayt-va-bot/ops/pull_backups.sh` → `Desktop/Okulist_zaxira` (bemor ma'lumotlari: hech qayerga yuklamang).
- **Qo'llash** (bir marta, `deploy.sh` dan keyin): `ssh -i "Okulist AI.pem" ubuntu@3.26.70.60 'sudo bash -s' < sayt-va-bot/ops/apply_server_hardening.sh` — timer, nginx xavfsizlik sarlavhalari (HSTS, nosniff, frame-ancestors faqat Telegram) va firewall (22/80/443).
- **Tiklash:** `backup_db.py` boshidagi izohga qarang.
