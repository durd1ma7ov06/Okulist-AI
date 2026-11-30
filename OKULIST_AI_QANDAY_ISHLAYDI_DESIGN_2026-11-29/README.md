# Okulist AI — “Qanday ishlaydi” sahifasi: to‘liq dizayn topshirig‘i

**Maqsad:** yangi foydalanuvchi Okulist AI’da sayt va qurilma orqali ko‘z skriningi qanday o‘tishini, natijani qayerdan olishini va okulist bilan qanday bog‘lanishini bir sahifada tushunib oladi. Dizaynlar desktop uchun; mobil tartib quyida berilgan.

## Fayllar va sahifa tartibi

| Tartib | Rasm | Sahifadagi bo‘lim |
| --- | --- | --- |
| 1 | `01_bosh_jarayon.png` | Hero va umumiy to‘rt qadam |
| 2 | `02_saytda_testlar.png` | Saytda tayyorgarlik, harf va rang testi |
| 3 | `03_qurilmada_qr_bot.png` | Qurilmada ism → test → natija + QR → bot + PDF |
| 4 | `04_natijadan_keyin.png` | Profil, PDF, AI izohi, okulist va dam olish |
| 5 | `05_shifokor_uchun.png` | Shifokor paneli va rozilik asosida ishlash |
| 6 | `06_savollar_va_cta.png` | Savol-javoblar, ro‘yxatdan o‘tish chaqiruvi va footer |

Rasmlar **vizual konsept**, undagi dashboard grafigi, QR, rang plastinkasi, namuna xulosa va chat haqiqiy ma’lumot emas. Haqiqiy test materiallari va natijalar server/test modulidan keladi. **Quyidagi matnlar va mantiq implementatsiya uchun asosiy manba.** Logotip fayllari `C:\Users\Mansur\Desktop\City AI\OKULIST_AI_LOGO_KIT_2026-11-29` papkasida.

## Global navigatsiya

Har bo‘limning yuqorisida bir xil header: **Okulist AI** logo, **Bosh sahifa**, **Qanday ishlaydi** (faol), **Imkoniyatlar**, **Shifokorlar**, **Kirish**, **Ro‘yxatdan o‘tish**. Sahifa ichida quyidagi langarlar ishlaydi: `#bosqichlar`, `#saytda`, `#qurilmada`, `#natijadan-keyin`, `#shifokor`, `#savollar`. Header `Qanday ishlaydi` sahifasida bitta marta chiqadi; rasm fayllardagi takroriy headerlar alohida bo‘lim maketini ko‘rsatish uchun.

## 1. Hero va to‘rt qadam

- **Sarlavha:** “Ko‘z tekshiruvi qanday ishlaydi?”
- **Izoh:** “Hisob yarating, harf va rang testlarini bajaring, natijani profilingizda saqlang.”
- **Asosiy CTA:** “Boshlash” → ro‘yxatdan o‘tmagan bo‘lsa ro‘yxatdan o‘tish, kirgan bo‘lsa testlar sahifasi.
- **Bosqichlar:** 1. Profil yarating → 2. Testlardan o‘ting → 3. Natijani oling → 4. Okulistga murojaat qiling.
- **Tanlash:** “Saytda” va “Qurilmada” tugmalari tegishli bo‘limga sahifa ichida silliq o‘tkazadi. Bu ikkita mahsulot yo‘li, alohida tashxis turi emas.

## 2. Saytda testlardan o‘tish

### Tayyorlaning

“Yorug‘likni tekshiring”, “Ekran ko‘rsatgan masofani saqlang”, “Ko‘zoynak holatini belgilang”. Masofa **qat’iy raqam bilan marketing rasmlarida berilmaydi**; test modulida ekran kalibrlanishi va protokolga mos ko‘rsatma chiqadi. Agar sharoit mos bo‘lmasa, natija ishonchliligi belgilanadi yoki test davom ettirilmaydi.

### Harf testi

- Sarlavha: **Harf testi**. Ko‘rsatma: **“Harfni ovoz bilan ayting.”**
- Ekranda bitta yirik harf/optotip va mikrofon holati. **Yo‘nalish strelkalari va ekranga bosib javob berish variantlari yo‘q.**
- Ovoz tanilmasa “Eshitilmadi, qayta ayting” deb qayta urinish. Taxminiy javobni avtomatik to‘g‘ri deb hisoblamaslik. Chap/o‘ng ko‘z protokoliga mos ajratiladi.

### Rang testi

- Sarlavha: **Rang testi**. Ko‘rsatma: **“Ko‘rgan raqamingizni bosing.”**
- Raqamli plastinka va yirik javob tugmalari, shuningdek **“Ko‘rmadim”**. **Mikrofon yoki og‘zaki javob yo‘q.**
- Dizayn rasmdagi plastinka faqat illustratsiya; sinovda huquqi va validatsiyasi tekshirilgan material hamda ekran sharoiti qo‘llanadi.

Bo‘lim ostidagi doimiy izoh: **“Testlar dastlabki skrining uchun; tashxisni okulist tasdiqlaydi.”**

## 3. Qurilmada tekshiruv va QR

1. **Ism kiriting.** Qurilma ismni sessiyaga bog‘laydi. Umumiy joyda telefon/pasport so‘ramaydi.
2. **Testlardan o‘ting.** Harfga faqat ovoz bilan, rangdagi raqamga faqat ekranga bosib javob beriladi.
3. **Natija + QR bir ekranda.** Chapda server qaytargan dastlabki skrining xulosasi va mavjud test natijalari; o‘ngda shu sessiyaga tegishli katta QR. “Aniq tashxisni okulist tasdiqlaydi.” Faqat shifokor tasdiqlagan ma’lumot bo‘lsa “tasdiqlangan tashxis” deb ataladi.
4. **Bot va PDF.** QR Telegram botga bir martalik token bilan olib boradi. Foydalanuvchi natijani o‘z profiliga bog‘lashni tasdiqlaydi, keyin PDFni yuklab oladi. QR ichida ism, tibbiy ma’lumot yoki PDF bo‘lmaydi.
5. QR olingach yoki vaqt tugagach qurilma ism, xulosa va QRni umumiy ekrandan tozalab boshlang‘ich holatga qaytadi.

**Eslatma:** hozirgi backend QR va bot orqali natijani bog‘lashni qo‘llaydi, ammo rasmlardagi bot tasdiqlash bosqichi va umumiy joy uchun qisqa PIN/yopilish xavfsizligi alohida implementatsiya qilinishi kerak. U tayyor bo‘lmaguncha sayt matnida “maxsus PIN bilan himoyalangan” deb va’da bermang. Sahifada QR qanday ishlashi umumiy tarzda tushuntiriladi.

## 4. Natijadan keyin

| Karta | Ko‘rinadigan matn | Bosilganda |
| --- | --- | --- |
| Profil va PDF | “Skrining natijalaringizni profilingizda saqlang va PDF ko‘rinishida yuklab oling.” | Kirgan foydalanuvchining natijalar tarixi; tanlangan sessiyaning PDFi. |
| AI yordamchi | “Natijani sodda tilda tushunishga yordam beradi. Tashxis qo‘ymaydi.” | Faqat foydalanuvchining ruxsati bilan o‘sha sessiya haqida chat. Kasallik nomini yoki dori tavsiyasini o‘zi to‘qib chiqarmaydi. |
| Okulist bilan aloqa | “Natijangiz bo‘yicha savol bering yoki ko‘rikka yoziling.” | Hudud va mavjud mutaxassisga ko‘ra shifokorlar sahifasi; natijani ulashish alohida rozilik bilan. |
| Ko‘zga dam | “Qisqa tanaffus taymeri va oddiy mashqlar.” | Dam olish bo‘limi. Mashqlar davolash deb ko‘rsatilmaydi. |

## 5. Shifokor uchun

**Bu bo‘lim rejalashtirilgan shifokor paneli dizaynini ko‘rsatadi. Funksiya ishlab, ruxsat va kirish nazorati tekshirilmaguncha ommaviy saytga “hozir ishlaydi” ma’nosida qo‘ymang; zarur bo‘lsa “Tez orada” deb belgilang.**

- **1. Hududni biriktirish:** shifokorning mahalla/tuman xizmat hududi tasdiqlanadi.
- **2. Natijani ko‘rish:** faqat bemor rozilik bergan va shifokor vakolatiga mos natijalar ochiladi. Shunchaki bir hududda yashash barcha natijalarni ko‘rishga ruxsat bermaydi.
- **3. Aloqa va yo‘naltirish:** shifokor chatga javob beradi, kerak bo‘lsa yuzma-yuz ko‘rikka chaqiradi.
- **Maxfiylik matni:** “Bemor roziligisiz natija shifokorga ochilmaydi.”

Dashboard rasmidagi kulrang satrlar maket, real bemorlar emas. Haqiqiy sahifada rolga asoslangan ruxsat, shifokor/hudud tasdiqlash, ulashish tarixi va kim ko‘rganini qayd etish talab qilinadi.

## 6. Savol-javob va yakuniy CTA

FAQ akkordeonlari: birinchi savol ochiq, qolganlari yopiq; bittasi ochilganda boshqasi yopilishi mumkin. Klaviatura bilan ham boshqariladi.

1. **Test tashxis qo‘yadimi?** — “Yo‘q. Bu dastlabki skrining; aniq tashxis uchun okulist ko‘rigi kerak.”
2. **Natijani qayerdan olaman?** — “Saytdagi shaxsiy profilingizdan ko‘rasiz. Qurilmada test qilgan bo‘lsangiz, QR orqali Telegram botga bog‘lab, PDFni yuklab olasiz.”
3. **Qurilmadagi QR qanday ishlaydi?** — “QR botni ochadi va bir martalik kod yordamida shu tekshiruvni profilingizga bog‘laydi. QRning o‘zida tibbiy ma’lumot bo‘lmaydi.”
4. **Natijamni kim ko‘ra oladi?** — “Profilingizga siz kirasiz. Okulist faqat siz natijani ulashishga rozilik berganingiz va u vakolatli bo‘lgan holatda ko‘ra oladi.”
5. **Okulistga qanday yozaman?** — “Profilingizdagi ‘Okulist bilan aloqa’ bo‘limidan hududingizdagi mavjud mutaxassisni tanlang va xabar yuboring.”

Yakuniy CTA: **“Ko‘rish salomatligini kuzatishni boshlang”** → **Ro‘yxatdan o‘tish**. Ikkinchi tugma **“Shifokor bilan bog‘lanish”** → shifokorlar sahifasi yoki mavjud bo‘lmasa “Tez orada”. Footer: logo, **Maxfiylik**, **Yordam**, **Aloqa**.

## Mobil va tekshirish mezonlari

- Mobil tartibda barcha kartalar bir ustunga tushadi; header menyusi ochiladigan bo‘ladi. Harf/rang farqi va natija+QR bir ekran tamoyili mobil tushuntirishda ham saqlanadi.
- CTA tugmalari, FAQ va Saytda/Qurilmada tanlovi klaviatura va sensorli ekran bilan ishlaydi. Har rasmning qisqa `alt` matni bo‘ladi.
- Maketlarda tasodifan paydo bo‘lgan matn emas, shu READMEdagi o‘zbekcha matn ishlatiladi. Haqiqiy QR rasmdan olinmaydi, server sessiyasi uchun yaratiladi.
- Bemor ma’lumoti, davolash tavsiyasi, kasallik tashxisi yoki tasdiqlanmagan statistika marketing rasmlaridan haqiqiy UIga ko‘chirilmaydi.
- Sahifa 6 bo‘limni to‘liq qamrab olsa, header/CTA/FAQ ishlasa, barcha havolalar o‘z manziliga olib borsa va mobil ko‘rinish o‘qilsa tayyor hisoblanadi.

## Rasmiy kontekst

- [National Eye Institute — vision screening va mutaxassis ko‘rigi](https://www.nei.nih.gov/about/education-and-outreach/glaucoma-resources/national-eye-institute-statement-detection-glaucoma-and-adult-vision-screening)
- [Telegram Bots — Deep Linking](https://core.telegram.org/bots/features#deep-linking)
