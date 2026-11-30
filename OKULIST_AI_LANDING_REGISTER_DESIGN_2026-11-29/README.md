# Okulist AI — landing va ro‘yxatdan o‘tish dizayni

Rasmlar desktop sayt uchun vizual maket. Nom va logo — **Okulist AI**. Dizayndagi matnlar quyidagi oqimga mos ravishda ishlab chiqiladi.

## Ekranlar

| Fayl | Vazifa |
| --- | --- |
| `01_landing_page.png` | Loyiha haqida qisqa ma’lumot va ro‘yxatdan o‘tishga kirish |
| `02_royxatdan_otish.png` | Ism va aloqa usulini kiritish, rozilik, kod so‘rash |
| `03_kodni_tasdiqlash.png` | Telefon/emailga kelgan kodni kiritib hisobni ochish |

## Foydalanuvchi yo‘li

1. Landingdagi **Ro‘yxatdan o‘tish** yoki **Bepul boshlash** tugmasi ro‘yxatdan o‘tish sahifasiga olib boradi.
2. Foydalanuvchi ism-familiyasini kiritadi, **Telefon** yoki **Email** usulini tanlaydi, shartlarga rozilik bildiradi va **Tasdiqlash kodini yuborish**ni bosadi.
3. Kod tasdiqlash sahifasida 6 xonali kod kiritiladi. Email tanlangan bo‘lsa sarlavha **“Email manzilingizni tasdiqlang”**, telefon tanlangan bo‘lsa **“Telefon raqamingizni tasdiqlang”** bo‘ladi. Manzil/raqam qisman yashiriladi.
4. To‘g‘ri koddan so‘ng foydalanuvchi shaxsiy bosh sahifaga o‘tadi. Kod muddati tugasa yoki xato bo‘lsa aniq xabar va **Kodni qayta yuborish** amali ko‘rsatiladi.

## Landing mazmuni

- Sarlavha: **Ko‘zingiz salomatligini nazorat qiling**.
- Izoh: **Harf va rang skriningi, natijalar tarixi va okulist bilan aloqa — barchasi bir joyda.**
- Uch qadam: **Profil yarating → Testlardan o‘ting → Natijani saqlang**.
- Asosiy havolalar: **Qanday ishlaydi**, **Imkoniyatlar**, **Shifokorlar**, **Kirish**.
- Pastki izoh: **Skrining shifokor tashxisini almashtirmaydi.**

## Implementatsiya eslatmalari

- Joriy loyiha API’sida telefon OTP (`/api/auth/otp/request`, `/api/auth/otp/verify`) va email OTP (`/api/auth/email-otp/request`, `/api/auth/email-otp/verify`) mavjud. Shu sababli maketda **parol maydoni yo‘q**. Uydirma parol oqimini qo‘shmang.
- Ro‘yxatdan o‘tish birinchi bosqichida hudud shart emas. Viloyat/tuman/mahalla shaxsiy profilda so‘ralishi mumkin.
- Kod yuborish tugmasi bo‘sh yoki noto‘g‘ri aloqa ma’lumotida faol bo‘lmasin. Rozilik belgilanmagan bo‘lsa davom ettirilmasin. Kodni qayta yuborish server ruxsat bergan vaqtda ochilsin.
- Mobil ekranda landingning ikki ustuni va ro‘yxat formasi bir ustunga tushadi; asosiy CTA birinchi ekran ichida qoladi. Forma maydonlari va tugmalar sensorli boshqaruvga qulay bo‘lsin.
- Maketlardagi dekorativ natijalar grafigi haqiqiy tibbiy ko‘rsatkich emas. Natija va grafiklar faqat foydalanuvchining real ma’lumotlari bilan ko‘rsatiladi.
- Logo manbasi: `C:\Users\Mansur\Desktop\City AI\OKULIST_AI_LOGO_KIT_2026-11-29`. Saytga `logo_horizontal.svg` ishlatilsin.
