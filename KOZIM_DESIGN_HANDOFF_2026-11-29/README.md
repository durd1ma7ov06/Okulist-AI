# KO‘ZIM — bemor ilovasi va sayt dizayni: agent uchun qat’iy topshiriq

**Sana:** 2026-11-29  
**Maqsad:** ushbu ZIPdagi 4 ta konsept rasmdan KO‘ZIM loyihasining **bemor interfeysini** ishlab chiqish. Mobil ilova va desktop sayt bir mahsulotning moslashuvchan ko‘rinishlari bo‘lsin.  
**Loyiha manbasi:** `C:\Users\Mansur\Desktop\Kozim\web` (React + TypeScript + Vite). ZIPda kod emas, dizayn rasmlari va bajarish talablari bor.

## 0. Eng muhim qoida — barcha rasmlardan ustun

| Test | Bemor nimani ko‘radi? | Javob qanday beriladi? | Qat’iyan bo‘lmasin |
|---|---|---|---|
| **Harf testi** | Oq/neytral maydonda bitta oddiy, tik turgan harf | **Faqat og‘zaki:** bemor harf nomini mikrofonga aytadi | Harf tanlash tugmalari, klaviatura, strelka/yo‘nalish javoblari, tumbling-E ni “Harf testi” sifatida ko‘rsatish |
| **Rang testi** | Rangli nuqtalar doirasi ichidagi son | **Faqat bosish:** sonni katta tugmadan tanlaydi yoki `Ko‘rinmayapti`ni bosadi | Mikrofon, ovoz orqali son aytish, ovoz yozish ruxsati |

Harf testi mikrofon ishlamasa **yashirincha qo‘l bilan javob rejimiga o‘tmasin**. `Mikrofonga ruxsat berish`, `Qayta urinish`, `Testdan chiqish` holatlarini ko‘rsating. Bu holatda javob kiritilmagani natijada aniq qayd etilsin. Navigatsiya, pauza va chiqish tugmalari javob tugmalari hisoblanmaydi.

## 1. ZIP tarkibi

| Fayl | Vazifasi |
|---|---|
| `images/01-mobile-asosiy-ekranlar.png` | Telefon: bosh sahifa, testlar, natijalar, chat, profil |
| `images/02-mobile-test-jarayoni.png` | Telefon: harf testiga tayyorgarlik, **og‘zaki** harf javobi, **bosiladigan** rang soni, ko‘zga dam, natija |
| `images/03-sayt-bosh-panel.png` | Desktop sayt: bemor bosh paneli |
| `images/04-sayt-test-sahifalari.png` | Desktop sayt: og‘zaki harf testi, bosiladigan rang testi, natijalar |

Rasmlar **vizual konsept**. Ulardagi ism, sana, holat, trend, rang plastinkasi, test masofasi va raqamlar haqiqiy tibbiy ma’lumot emas. Rasmdagi mayda matn xato yoki noaniq bo‘lsa, **shu README va mavjud loyihaning tekshirilgan ma’lumot modeli ustun**. Rasmdagi plateni test materiali sifatida ko‘chirib ishlatmang. Kodga rasmni fon qilib qo‘yish o‘rniga haqiqiy, klaviatura va ekran o‘quvchisi bilan ishlaydigan komponentlar yarating.

## 2. Ko‘lam va yakuniy natija

Agent quyidagilarni mavjud `Kozim/web` ichida tayyorlashi kerak:

1. Telefon uchun qulay besh bo‘limli bemor navigatsiyasi: `Bosh sahifa`, `Testlar`, `Natijalar`, `Chat`, `Profil`.
2. Desktopda chap yon menyu va bir xil bo‘limlar; planshetda tartibli moslashuv.
3. Bosh sahifada `Harf testi`, `Rang testi`, `Ko‘zga dam`, oxirgi natija va kerak bo‘lsa shifokor/AI kirishlari.
4. Harf testining **faqat ovozli** javob oqimi; o‘ng va chap ko‘z alohida, mavjud kalibrovka oqimi saqlanadi.
5. Rang testining **faqat bosish** javob oqimi; `Ko‘rinmayapti` alohida javob.
6. Natijalar tarixi, yakunlangan seansning PDFini yuklash.
7. AI yordamchi va haqiqiy shifokor chatini aniq ajratish.
8. Profil: ism, tug‘ilgan yil, viloyat → tuman → mahalla, rozilik va biriktirilgan shifokor ma’lumoti mavjud bo‘lsa.
9. Ko‘zga dam berish mashqi/taymeri.

**Bu paket faqat bemor interfeysi uchun.** Shifokor/admin panelini ushbu rasmlardan qurib chiqarmang. Bemor ekranlarida demo ism yoki soxta natijani real hisobga ulab ko‘rsatmang.

## 3. Dizayn tizimi

- **Ranglar:** oq `#FFFFFF`, sahifa foni `#F5F9F8`, asosiy matn `#173438`, asosiy harakat `#0F766E`, yengil mint `#E7F5F0`. Ogohlantirish uchun xira amber; holatni faqat rang bilan bildirmang.
- **Kartalar:** 12–18 px yumaloq burchak, nozik chegara, juda yengil soya. Test maydoni oq va bezaksiz.
- **Tipografiya:** Manrope yoki mavjud mos shrift; yirik va aniq sarlavha, kamida 16 px asosiy matn; mobil tugmalar katta va bosishga qulay.
- **Ritmlar:** 8 px asosidagi oraliqlar. Bir ekranda bitta asosiy vazifa ravshan ko‘rinsin.
- **Ikonlar:** mavjud `lucide-react`dan foydalanish mumkin; ikon yonida matn bo‘lsin. Harf kartasida mikrofon, rang kartasida rangli nuqta/son belgisi.
- **Mobil:** 320–430 px kenglikda gorizontal surilish bo‘lmasin; pastki menyu test javobini to‘smasin. Xavfsiz ekran chetlari hisobga olinsin.
- **Desktop:** 1280–1600 px kenglikda chap menyu va asosiy kontent; juda keng ekranda kontent maksimal kenglik bilan cheklansin.
- **Harakat:** muvaffaqiyat, tinglash va yuklash holatlari aniq; `prefers-reduced-motion` hurmat qilinsin.
- **Til:** avval o‘zbek lotin; mavjud ruscha tarjima buzilmasin. Matnlar `src/i18n/translations.ts` orqali yuritilsin.

## 4. Ekranlar va o‘tishlar

### 4.1 Bosh sahifa

- Salomlashuv haqiqiy tanlangan profil ismidan olinadi.
- `Harf testi` va `Rang testi` alohida kartalar. Birinchisida `Og‘zaki javob`, ikkinchisida `Sonni bosib tanlang` ko‘rinadi.
- `Boshlash` foydalanuvchini tegishli tayyorgarlik ekraniga olib boradi; testni darhol savoldan boshlamang.
- Oxirgi natija bo‘lmasa bo‘sh holat; bo‘lsa sana, test turi, matnli holat, `Batafsil`.
- AI va shifokor bir xil rol kabi ko‘rsatilmasin.

### 4.2 Harf testi — faqat og‘zaki

**Oqim:** Tayyorlanish → mikrofon ruxsati va tekshiruv → ko‘z/kalibrovka holati → harf ko‘rsatish → tinglash → nutqni aniqlash → tasdiq yoki qayta urinish → navbatdagi harf → natija.

**Tayyorlanish:** yoritish, ko‘zoynak va ekran/masofa kalibrovkasi mavjud loyiha oqimiga tayansin. Rasmdagi masofani qattiq kodlamang. Mikrofon ruxsatini `Boshlash` kabi foydalanuvchi harakatidan keyin so‘rang. Ruxsat rad etilsa aniq izoh va qayta urinish bo‘lsin.

**Savol ekrani:** bir vaqtning o‘zida bitta **oddiy tik harf** (`A`, `O`, `U`, `K`, `L`, `T`, `Z`, `R`, `N`, `D` kabi mavjud to‘plamdan); o‘ng/chap ko‘z, bosqich, `Harfni ovozda ayting`, mikrofon holati. Ovozli ko‘rsatma tugab, mikrofon tinglashga o‘tganini aniq ajrating. Harfni o‘qib beruvchi TTS ishlatmang. Javob maydoniga harf tugmalarini qo‘ymang. `E`ni aylantirib yo‘nalish tanlash — boshqa test; bu dizaynga kirmaydi.

**Ovoz holatlari:** `Ruxsat kutilmoqda`, `Tinglanyapti`, `Tekshirilmoqda`, `Tushunildi: [harf]`, `Tushunilmadi — qayta ayting`, `Mikrofon ruxsati yo‘q`, `Aloqa yo‘q`, `Pauza`. Nutqni tushunmaganda avtomatik noto‘g‘ri deb baholamang; belgilangan urinish siyosatiga ko‘ra qayta so‘rang yoki javobsiz yakunlang. Ovoz natijasini ekranda ko‘rsatish mumkin, lekin bemor qo‘lda harf tanlab uni o‘zgartirmaydi.

**Texnik qoida:** `src/components/VisionTestView.tsx`da hozir `showButtons`, harf tugmalari va mikrofon xatosidan keyingi tugma fallbacki bor. `letters` rejimida bular olib tashlansin/yopilsin. `src/hooks/useVoiceCommand.ts` va `src/lib/vocabMatcher.ts`dan foydalanib, harf lug‘ati va ishonchlilik holatlari tekshirilsin. `e_chart` yo‘nalish testini `Harf testi` deb nomlamang va bemor uchun asosiy ikki test kartasiga qo‘ymang. Ovoz transkripti noto‘g‘ri o‘qilganida baholashga ketmasin.

### 4.3 Rang testi — faqat bosish

**Oqim:** Tayyorlanish → rang filtri/tungi rejim haqida eslatma → bitta rangli plastinka → bemor son tugmasini bosadi yoki `Ko‘rinmayapti`ni bosadi → keyingi plastinka → natija.

Raqam variantlari **kontekstga mos**, katta va bitta bosishda javobni qabul qiladigan tugmalar bo‘lsin. Tasodifiy ikki bosishda ikki marta baholashni oldini oling. Tanlangan javob qisqa tasdiqlansin va navbatdagi plastinkaga o‘tsin. Birinchi nazorat plastinkasi muvaffaqiyatsiz bo‘lsa natija `Ishonchsiz` sifatida ko‘rsatilsin, “yaxshi” deb chiqmasin. Rang plastinkasi dizayn bezagi emas: mavjud tekshirilgan material ishlatilsin; generatsiya rasmidagi nuqtalarni testga aylantirmang.

**Texnik qoida:** `src/components/ColorTestView.tsx`da hozir `useVoiceCommand`, `submitDigit(..., viaVoice)` va `Rangli doira ichidagi raqamni ayting` degan TTS matni bor. Rang testida ovoz tanish o‘chirilsin, mikrofon so‘ralmasin; ko‘rsatma `Rangli doira ichidagi sonni bosib tanlang` mazmuniga o‘tsin. Mavjud son tugmalari va `Ko‘rinmayapti` saqlanadi. Rang plastinkasini tanlash UI bezaklari bilan aralashtirmang.

### 4.4 Ko‘zga dam

20–20–20 tamoyili asosidagi eslatma, tushunarli taymer, pauza/davom ettirish/yakunlash. Bu dam olish usuli; davolash yoki diagnostika deb yozmang. Test ishlayotganda taymer uning ustiga chiqmasin.

### 4.5 Natijalar va PDF

- Faqat foydalanuvchining o‘ziga tegishli seanslarni ko‘rsating; tanlangan profil konteksti aniq.
- Sana, test turi, yakunlangan/ishonchsiz/tugallanmagan holatlari matn va belgi bilan berilsin. Harf va rang natijalari aralashib ketmasin.
- `PDF yuklab olish` faqat serverda yakunlangan va ruxsatli seans uchun ishlasin; xato bo‘lsa xabar ko‘rsating.
- Grafik faqat bir xil turdagi va ishonchli o‘lchovlarni solishtirsin; rasmdagi yuqoriga chiziqni haqiqiy ma’lumot o‘rniga qo‘ymang.
- `downloadReportPdf(sessionId)` va `getHistory(profileId)` kabi mavjud API funksiyalarini ulab ishlating.

### 4.6 AI va shifokor chati

- `AI yordamchi` va `Shifokorim` alohida yorliq, suhbat tarixi va kim javob berayotgani aniq.
- AI faqat foydalanuvchiga tegishli **haqiqiy** natija kontekstini oladi. Natija bo‘lmasa yoki ma’lumotga ruxsat bo‘lmasa uydirma tarix haqida gapirmaydi.
- AI tashxis yoki shifokor ko‘rigini almashtiradigan xulosa bermaydi; zarur holatda shifokorga murojaat yo‘lini ko‘rsatadi.
- Shifokor chatida biriktirilgan mutaxassis bo‘lmasa mos bo‘sh holat chiqsin; demo shifokor rasmi va ismi real foydalanuvchiga ko‘rsatilmasin.

### 4.7 Profil

Ism va tug‘ilgan yil; viloyat → tuman → mahalla tanlovi mavjud katalog bilan bog‘lansin. Yuqori manzil o‘zgarsa pastki tanlovlar tozalansin. Rozilik aniq maqsad bilan ko‘rsatiladi; yashirincha yoqilmasin. `src/components/ProfileView.tsx`da manzil tanlash va yangilash mavjud — yangi UI shu funksiyalarni buzmasin.

## 5. Mavjud loyihaga qo‘shish xaritasi

| Fayl | Agent bajaradigan ish |
|---|---|
| `web/src/App.tsx` | Bemor navigatsiyasi, alohida test kirishlari va mobil/desktop joylashuv. Mavjud autentifikatsiya va seans oqimini saqlash. |
| `web/src/components/VisionTestView.tsx` | `letters` rejimini faqat ovozli qilish; harf/javob tugmalari va avtomatik button fallbackini olib tashlash. |
| `web/src/hooks/useVoiceCommand.ts` | Ruxsat, tinglash, qayta urinish va noaniq transkript holatlarini UIga aniq uzatish. |
| `web/src/lib/vocabMatcher.ts` | Harf talaffuzi lug‘atini mavjud o‘zbek/rus tillarida tekshirish; noto‘g‘ri moslikni baholamaslik. |
| `web/src/components/VoiceStatusBar.tsx` | Harf testida aniq ovoz holatlari; rang testida ishlatilmaydi. |
| `web/src/components/ColorTestView.tsx` | Sonni faqat bosish; ovoz hooki va mikrofonni o‘chirish. |
| `web/src/components/ResultsView.tsx`, `web/src/App.tsx`dagi `history` | Natija kartasi/tarixi, PDF yuklash va xato/bo‘sh holat. |
| `web/src/components/ProfileView.tsx` | Bemor profili, manzil va rozilikni dizaynga moslash. |
| `web/src/components/CareAndChatView.tsx` | AI va shifokor chatini aniq ajratish. |
| `web/src/components/EyeExercisesView.tsx` | Ko‘zga dam ko‘rinishi va taymer holatlari. |
| `web/src/i18n/translations.ts` | Yangi o‘zbekcha va ruscha UI matnlarini bir joyda saqlash. |

Mavjud API funksiyalari va ma’lumot turlarini tekshirib, ularga mos ulang. Serverdan kelmagan ma’lumotni mahalliy `localStorage`ga “haqiqiy natija” sifatida yozmang. Maxfiy tibbiy ma’lumotlar, ovoz yozuvi va manzil ma’lumotlari uchun mavjud autentifikatsiya/ruxsat tekshiruvini chetlab o‘tmang.

## 6. Amalga oshirish tartibi — har bosqich tugallansin

1. Mavjud kodning `App.tsx`, ikki test komponenti, API, profil, natijalar va chat oqimini ko‘rib chiqing. Qaysi ekran mavjud va qaysi biri faqat dizayn ekanini yozing.
2. Rang va o‘lcham tokenlari bilan responsiv bemor qobig‘ini yarating. Besh asosiy bo‘limga kirish ishlasin.
3. Harf testini **faqat og‘zaki** ishlaydigan qilib tuzating; ruxsat rad etilishi, tinimsiz tinglash, noaniq javob, pauza va tugash holatlarini bering.
4. Rang testidan mikrofon yo‘lini olib tashlang; faqat bosiladigan son va `Ko‘rinmayapti` qolsin.
5. Bosh sahifa, tayyorgarlik, test, natijalar, PDF, chat, profil, ko‘zga dam ekranlarini rasmlarga moslang.
6. O‘zbek/rus matnlarni tekshiring; mobil va desktopda matn sig‘ishini, klaviatura navigatsiyasini, kontrastni ko‘ring.
7. Quyidagi qabul mezonlarini amalda tekshirib, natijasini hisobotda bering. Muammo qolsa aniq fayl va sababini yozing.

## 7. Qabul mezonlari — “tayyor” deyishdan oldin

- [ ] 390 px telefonda va 1440 px desktopda besh bo‘lim ishlaydi, kesilgan matn yoki gorizontal scroll yo‘q.
- [ ] `Harf testi`ni boshlaganda mikrofon ruxsati tegishli paytda so‘raladi; bitta tik harf va tinglash holati ko‘rinadi.
- [ ] Harf testida **hech qanday harf/yo‘nalish/klaviatura javob tugmasi yo‘q**; harf faqat og‘zaki aytiladi.
- [ ] Mikrofon rad etilganda yoki nutq tanilmaganda test soxta javob bilan davom etmaydi; qayta urinish/chiqish tushunarli.
- [ ] `Rang testi`ga kirishda mikrofon so‘ralmaydi; son tugmalari va `Ko‘rinmayapti` bosiladi.
- [ ] Rang testida ovoz orqali javob qabul qilinmaydi; bitta bosish bitta javobni saqlaydi.
- [ ] Profilning viloyat/tuman/mahalla tanlovi va saqlash ishlaydi.
- [ ] Natija haqiqiy yakunlangan seansdan keladi; PDF har tegishli qatorda yuklanadi, xato holati ko‘rsatiladi.
- [ ] AI va shifokor chati kim javob berganini adashtirmaydi; uydirma bemor natijasi ko‘rsatilmaydi.
- [ ] `npm run build` va mavjud tegishli testlar muvaffaqiyatli tugaydi; ovoz va bosish oqimlari brauzerda qo‘lda tekshiriladi.

## 8. Agent yakuniy hisobot formati

Agent yakunda quyidagilarni yozsin: qaysi fayllarni o‘zgartirgani; harf va rang testining yangi javob mexanizmi; mobil/desktop ko‘rinishlar; PDF/chat/profilning real ulanish holati; qanday tekshiruvlar o‘tgani; ochiq qolgan cheklovlar. Rasmlardagi sun’iy ma’lumotlarni haqiqiy ishlash deb da’vo qilmasin.
