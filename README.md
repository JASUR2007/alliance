# MAYA — Sun’iy intellekt asosida uskunalarni kuzatish

MAYA — NKMK ideatoni uchun sanoat uskunalariga profilaktik xizmat ko‘rsatish va ehtiyot qismlarga talabni prognozlash namoyishi. Interfeys o‘zbek tilida, lotin yozuvida. Namoyishda NKMKning haqiqiy ishlab chiqarish ma’lumotlari ishlatilmaydi.

Nasos tahlilida `pump-ae-demo-v1` 6–3–6 avtoenkoderi har bir nasosning dastlabki 70% o‘lchovlarida alohida o‘qitiladi; keyingi yozuvlar chegarani belgilash uchun ishlatiladi, oxirgi uchta o‘lchov esa baholanadi. Kamida 30 ta to‘liq o‘lchov kerak. Sensor hissasi tiklash xatosi orqali ko‘rsatiladi. Bu sun’iy ma’lumotlarga asoslangan namoyish modeli: haqiqiy nosozliklarda aniqlik, yolg‘on signal va qamrov hali o‘lchanmagan. Muhandis tasdiqlash yoki rad etish qarori alohida saqlanadi; bu qaror hozircha modelni qayta o‘qitmaydi.

## Ish jarayoni

**PUMP-104** nasosida tebranish ortganda MAYA o‘lchovlarni tarixiy me’yor bilan solishtiradi. Muhandis tashxisni tasdiqlaydi. Tizim BRG-A podshipnigi qoldig‘ini tekshiradi, omborlararo ko‘chirishni xarid bilan solishtiradi va ta’mirlashni rejalashtiradi. Ta’mir yakunlangach, qism sarfi yoziladi va taxminiy iqtisodiy samara hisoblanadi.

- **Uskunalar** — telemetriya, statistik og‘ishlar, o‘xshash uskunalar va ta’mir tarixi.
- **Ta’mirlash jarayoni** — Kanban, holatlar jadvali, muhandis tasdig‘i, zaxirani band qilish va sarflash.
- **Zaxiralar va xaridlar** — qoldiqlar, tanqislik, talab prognozi va kutilayotgan yetkazmalar.
- **Hisobotlar** — to‘xtash vaqti va taxminiy ROI. Statistik og‘ish bali nosozlik ehtimolini anglatmaydi.
- **MAYA yordamchisi** — ixtiyoriy OpenRouter integratsiyasi. Faqat sun’iy ma’lumotlardan foydalaning.

To‘liq namoyish bazasida 150 ta uskuna, 750 ta tarkibiy qism, 350 ta ehtiyot qism, 600 ta tarixiy ta’mir va taxminan ikki yillik kunlik telemetriya bor.

## Mahalliy ishga tushirish

```sh
docker compose up --build -d
```

[Mahalliy MAYA](http://localhost:8080/) saytini ochib **Namoyishni boshlash** tugmasini bosing. Docker Compose frontend, Node.js API va PostgreSQL 16 xizmatlarini alohida ishga tushiradi. PostgreSQL birinchi ishga tushishda sun’iy ma’lumotlar bilan to‘ldiriladi. Ilgari yaratilgan SQLite fayli joyida qoladi va avtomatik ko‘chirilmaydi.

`npm run setup` paketlarni o‘rnatadi. `npm run dev` frontend va API'ni birga ishga tushiradi. PostgreSQL ulanishi uchun `.env` faylida `DATABASE_URL` ko‘rsatiladi. OpenRouter uchun serverda `OPENROUTER_API_KEY` sozlanadi.

```sh
npm test
npm run typecheck
npm run build
```

## Render

`render.yaml` mustaqil statik frontend, Node.js web service va boshqariladigan PostgreSQL bazasini belgilaydi. Render loyihasi uchun `VITE_API_URL` frontendda, `FRONTEND_ORIGIN` API'da va `DATABASE_URL` serverda qo‘llanadi. Ommaviy namoyish resursida faqat sun’iy ma’lumotlarni saqlang.
