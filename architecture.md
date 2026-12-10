# معماری (Architecture) — Jungle Snakes 3D

- **Project ID:** `jungle-snakes-3d-a64e82`
- **Owner:** architect
- **مرحله:** `architecture`
- **تاریخ:** ۱۰ دسامبر ۲۰۲۶
- **نسخه سند:** 1.0 (as-built، مطابق کد موجود در مخزن)
- **مراجع:** `request.md`، `product-spec.md`، `feasibility.md`، `differentiation.md`، `README.md`
- **درخواست مرجع:** بازی مار و پله سه‌بعدی جنگلی هیجان‌انگیز با چهار کاراکتر حیوان سه‌بعدی، تاس سه‌بعدی و حرکت گرافیکی کاراکترها

---

## ۱. خلاصه اجرایی

این محصول یک **برنامه وب استاتیک تک‌صفحه‌ای (SPA)** است که کاملاً در مرورگر اجرا می‌شود؛ هیچ سرور برنامه‌ای، پایگاه داده، API یا وابستگی زمان اجرای `npm` ندارد. معماری از الگوی **«هسته دامنه خالص + لایه نمایش»** پیروی می‌کند:

- `logic.mjs` یک ماژول خالص و بدون DOM است که قوانین بازی (تاس، مار/نردبان، نوبت، برد دقیق، هندسه تخته) را در قالب توابع و ساختار داده تغییرناپذیر (`applyRoll` یک وضعیت جدید برمی‌گرداند) پیاده می‌کند.
- `scene.mjs` لایه رندر Three.js است و یک **facade محدود** (`createJungle`) ارائه می‌دهد؛ orchestrator هرگز با جزئیات صحنه (renderer، material، mesh) سروکار ندارد.
- `main.mjs` نقش **orchestrator/state holder** را دارد: رویداد DOM، وضعیت بازی، قفل انیمیشن، نوبت ربات و همگام‌سازی صحنه با وضعیت.
- `audio.mjs` صدا را با Web Audio و بدون فایل صوتی تولید می‌کند.
- `server.mjs` فقط یک سرور فایل استاتیک ۳۷ خطی با `node:http` است؛ در تولید می‌توان آن را با هر میزبان استاتیک جایگزین کرد.

**ویژگی‌های تعیین‌کننده معماری:** بدون مرحله build، بدون فریم‌ورک، بدون شبکه در زمان اجرا، ES Modules مستقیم، Three.js محلی، و اجرای آفلاین پس از دریافت فایل‌ها. این معماری با محدودیت‌های محیط (Termux/Android، بدون نصب وابستگی) و الزام آفلاین بودن محصول هم‌راستاست.

**صداقت سند:** این سند معماری **وضعیت موجود (as-built)** را توصیف می‌کند، نه یک طرح آرمانی. هر ادعا به فایل و خط ارجاع دارد. مواردی که در این جلسه اجرا/اندازه‌گیری نشده‌اند (رندر مرورگر، FPS موبایل، Safari) صریحاً «اثبات‌نشده» علامت خورده‌اند.

---

## ۲. محرک‌های معماری و محدودیت‌ها

| ID | محرک / محدودیت | منبع | اثر معماری |
|---|---|---|---|
| `D-1` | چهار کاراکتر حیوان سه‌بعدی، تاس سه‌بعدی، حرکت گرافیکی | `request.md` | نیاز به لایه رندر سه‌بعدی و موتور انیمیشن |
| `D-2` | اجرا روی موبایل و مرورگر مدرن | `product-spec.md` §۴ | سقف `DPR` ۲، سایه ۱۰۲۴، دوربین تطبیقی |
| `D-3` | کاملاً آفلاین، بدون CDN | `product-spec.md` `NFR-2` | Three.js در `public/vendor/` نسخه‌بندی‌شده |
| `D-4` | بدون وابستگی npm در زمان اجرا، Node.js `>=20` | `product-spec.md` `NFR-3` | `package.json` بدون `dependencies`؛ سرور `node:http` |
| `D-5` | جدایی منطق از رندر و DOM | `product-spec.md` `NFR-6` | `logic.mjs` خالص؛ تست واحد مستقل |
| `D-6` | رابط فارسی `RTL` با اعداد فارسی | `product-spec.md` `NFR-5` | `lang="fa" dir="rtl"`، تابع `fa()`, CSS منطقی |
| `D-7` | حریم خصوصی کودکان: بدون حساب و ردیابی | `feasibility.md` §۵ | بدون بک‌اند؛ فقط `localStorage` برای وضعیت صدا |
| `D-8` | محیط توسعه Termux/Android | `feasibility.md` §۲ | بدون build chain؛ فایل‌های `.mjs` مستقیم سرو می‌شوند |

---

## ۳. نمای زمینه سیستم (System Context)

```
┌────────────────────┐        HTTP (فقط فایل استاتیک)        ┌─────────────────────────┐
│  مرورگر کاربر      │ ◀─────────────────────────────────── │  میزبان استاتیک          │
│  Chrome / Firefox  │                                      │  server.mjs یا هر CDN    │
│  / Safari (تست‌نشده)│                                      │  ریشه: public/           │
│                    │                                      └─────────────────────────┘
│  ┌──────────────┐  │
│  │ WebGL (GPU)  │  │   هیچ درخواست شبکه‌ای در زمان اجرا وجود ندارد.
│  ├──────────────┤  │   هیچ سرور برنامه‌ای، دیتابیس یا سرویس خارجی وجود ندارد.
│  │ Web Audio    │  │
│  ├──────────────┤  │
│  │ localStorage │  │   تنها داده پایدار: کلید snakes-muted در همان مرورگر.
│  └──────────────┘  │
└────────────────────┘
```

**مرزهای سیستم:** تنها بازیبکننده خارجی، مرورگر و GPU آن است. بازی هیچ داده‌ای ارسال یا دریافت نمی‌کند. این تصمیم آگاهانه است و هم‌زمان نقطه قوت انطباقی (کودکان) و ضعف تجاری (بدون حساب/ذخیره پیشرفت) است.

---

## ۴. نمای کانتینرها و استقرار

| کانتینر | فایل | فناوری | مسئولیت | مقیاس |
|---|---|---|---|---|
| اپلیکیشن کلاینت | `public/index.html` + `js/*.mjs` + `css/style.css` | HTML/CSS/ES Modules + Three.js | کل بازی، رندر، صدا، رابط | ~۷۵۴ KB دارایی (۶۷۲ KB آن Three.js) |
| سرور استاتیک توسعه | `server.mjs` | `node:http` | سرو `public/` روی `127.0.0.1:4174` (پیش‌فرض) | ۳۷ خط، بدون وابستگی |
| بسته توزیع | `dist/jungle-snakes-3d-1.0.1.tgz` | tgz | تحویل فایل‌ها | `sha256 = 6c922327…5056b` (تأییدشده در این جلسه) |
| تست | `test/unit`, `test/integration` | `node:test` | اعتبارسنجی منطق و یکپارچگی | ۱۷ تست |

**مدل استقرار:** `public/` روی هر میزبان استاتیک کپی می‌شود یا `node server.mjs` اجرا می‌شود. چون ES Modules از `file://` در بسیاری از مرورگرها مسدود است، اجرای آفلاین به یک سرور محلی یا (در آینده) `serviceWorker` نیاز دارد. این محدودیت در `feasibility.md` (`T-4`) ثبت شده و در §۱۶ همین سند باز آمده است.

---

## ۵. نمای مؤلفه‌ها (Module Decomposition)

### ۵.۱ جدول ماژول‌ها (اندازه‌ها در این جلسه با `wc -l` تأیید شد)

| ماژول | خط | وابستگی‌ها | API عمومی | مسئولیت |
|---|---|---|---|---|
| `public/js/logic.mjs` | ۱۴۴ | هیچ | `BOARD_LAST`, `SNAKES`, `LADDERS`, `PLAYER_COLORS/EMOJIS/NAMES`, `fa`, `createGame`, `rollDice`, `jumpFor`, `currentPlayer`, `applyRoll`, `movePath`, `cellCenter`, `boardNumbers` | دامنه خالص بازی؛ بدون DOM |
| `public/js/scene.mjs` | ۹۱۰ | `three.module.min.js`, `logic.mjs` | `createJungle(container)` → `JungleAPI` | رندر سه‌بعدی، انیمیشن، مدیریت منابع GPU |
| `public/js/main.mjs` | ۱۸۶ | `logic.mjs`, `scene.mjs`, `audio.mjs` | (entry point — بدون export) | اتصال DOM، وضعیت بازی، جریان نوبت، ربات، debug |
| `public/js/audio.mjs` | ۶۱ | Web Audio API | `playSound`, `isMuted`, `toggleMute` | سنتز افکت صوتی، ذخیره سکوت |
| `server.mjs` | ۳۷ | `node:http`, `node:fs`, `node:path` | (CLI) | سرو استاتیک `public/` |
| `public/index.html` | ۸۸ | CSS + `main.mjs` | DOM contract | ساختار صفحه و overlayهای شروع/برد |
| `public/css/style.css` | ۳۹۶ | — | — | چیدمان واکنش‌گرا، `RTL`، `reduced-motion` |

### ۵.۲ گراف وابستگی (بدون چرخه)

```
index.html
   └── main.mjs ──────────────┐
         ├── logic.mjs ◀─────┼── scene.mjs ── three.module.min.js
         ├── scene.mjs ──────┘        │
         └── audio.mjs                └── logic.mjs (SNAKES, LADDERS, cellCenter, PLAYER_COLORS)

server.mjs ──(فقط فایل‌سیستم، بدون import برنامه‌ای)── public/
```

**قاعده وابستگی:** جهت وابستگی یک‌طرفه است: `main → scene → logic` و `main → logic`. `logic.mjs` به هیچ ماژول دیگری وابسته نیست و هرگز DOM یا Three.js را import نمی‌کند. این همان مرزی است که تست واحد را بدون مرورگر ممکن می‌کند.

### ۵.۳ لایه‌بندی

| لایه | ماژول | قاعده |
|---|---|---|
| Domain (خالص) | `logic.mjs` | بدون side effect، بدون DOM، توابع خالص یا تغییرناپذیر |
| Rendering (View) | `scene.mjs` | فقط Three.js و داده تخته؛ هیچ منطق نوبت/برد ندارد |
| Application (Orchestrator) | `main.mjs` | تنها مالک وضعیت بازی و توالی انیمیشن‌ها |
| Infrastructure | `server.mjs`, `audio.mjs` | I/O مرورگر/فایل‌سیستم |

---

## ۶. مدل داده (Data Architecture)

### ۶.۱ وضعیت بازی (تولید `createGame` در `logic.mjs:43`)

```js
Game = {
  players: Player[],      // ۱..۴
  turn: number,           // index بازیکن فعلی
  winner: number | null,  // id بازیکن برنده
  rolls: number,          // تعداد تاس‌های اعمال‌شده
  history: HistoryEntry[]
}

Player = {
  id: number,             // 1..4
  name: string,           // فارسی یا «ربات 🤖»
  emoji: string,
  color: string,          // hex
  position: number,       // 0 (شروع) .. 100
  computer: boolean
}

HistoryEntry = {
  player: number, dice: number,
  from: number, landed: number,
  jump: { type: 'none'|'snake'|'ladder', to: number },
  final: number, overshoot: boolean
}
```

**اصل تغییرناپذیری:** `applyRoll(game, dice)` شیء ورودی را تغییر نمی‌دهد؛ شیء جدید `{ ...game, players: ... }` می‌سازد (`logic.mjs:94-102`). این تصمیم تست‌پذیری و پیش‌بینی‌پذیری را افزایش می‌دهد و امکان بازپخش تاریخچه را در آینده فراهم می‌کند.

### ۶.۲ داده تخته

| ساختار | نوع | تعداد | اعتبارسنجی‌شده با |
|---|---|---|---|
| `SNAKES` | `Record<from, to>` با `to < from` | ۱۰ | تست `board data is valid and never loops` |
| `LADDERS` | `Record<from, to>` با `to > from` | ۱۰ | همان تست + عدم اشتراک خانه با مار |
| شماره‌گذاری | مارپیچ (boustrophedon) | ۱..۱۰۰ یکتا | تست `the board numbers cover 1..100 once` |

`cellCenter(n)` (خط ۱۲۵–۱۳۲) تنها منبع حقیقت برای مختصات خانه است و هم رندر (`scene.mjs`) و هم تست از آن استفاده می‌کنند؛ بنابراین هندسه بصری و منطق تخته نمی‌توانند واگرا شوند.

### ۶.۳ وضعیت صحنه (Runtime، فقط در `scene.mjs`)

```js
characters: Map<id, {
  group, ring, index, legs[], head, tail,
  phase, position
}>
tweens: Array<{ start, duration, update(t), resolve? }>
```

**هم‌پوشانی مستند وضعیت:** موقعیت بازیکن هم در `Game.players[i].position` و هم در `characters.get(id).position` نگه داشته می‌شود. `main.mjs` پس از هر انیمیشن با `setCharacterPosition` همگام‌سازی می‌کند (`main.mjs:112`). این دوگانگی در حال حاضر مهار شده اما منبع بالقوه ناسازگاری است (§۱۶).

---

## ۷. معماری رفتار (Behavior / Game Loop)

### ۷.۱ ماشین وضعیت جریان بازی

```
[انتخاب تنظیمات] ──شروع──▶ [نوبت بازیکن]
                              │
                    تاس (click یا ربات)
                              ▼
                      [قفل انیمیشن: animating=true]
                              │
                  تاس سه‌بعدی + محاسبه applyRoll
                              │
                     [پرش خانه‌به‌خانه]
                              │
                مار/نردبان? ──بله──▶ [انیمیشن jumpTo]
                              │
                    [همگام‌سازی + گزارش]
                              │
               برنده? ──بله──▶ [صفحه برد + جشن + پایان]
                  │خیر
                  ▼
             [نوبت بعدی] ──ربات?──▶ [setTimeout ۱۲۰۰ms]
                              └──▶ [انتظار کلیک]
```

### ۷.۲ توالی یک تاس (Sequence)

مسیر واقعی در `main.mjs:91-121`:

1. **گارد ورودی:** `if (!game || animating || game.winner) return` — جلوگیری از دوبار کلیک و تاس پس از برد.
2. `animating = true`؛ دکمه تاس غیرفعال می‌شود (قفل mutex).
3. `dice = rollDice()` (با `Math.random` قابل تزریق در تست).
4. `await jungle.rollDice(dice)` — انیمیشن چرخش/فرود مکعب (۶۲۰ms + ۲۴۰ms، در `scene.mjs:201-217`).
5. `result = applyRoll(game, dice)` — گذار خالص وضعیت؛ `game` فوراً وضعیت نهایی را دارد.
6. `await jungle.hopPath(mover.id, movePath(from, landed))` — پرش قوسی خانه‌به‌خانه (۱۸۰ms هر خانه، `scene.mjs:170-184`).
7. در صورت `jump`، `await jungle.jumpTo(...)` (۸۰۰ms نردبان، ۹۵۰ms مار).
8. همگام‌سازی همه کاراکترها، ثبت پیام فارسی، `animating = false`.
9. اگر برد: `win()`؛ وگرنه `updateTurn()` که ممکن است نوبت ربات را با `setTimeout(doRoll, 1200)` زمان‌بندی کند (`main.mjs:79`).

**نکته طراحی:** محاسبه وضعیت (۵) قبل از پایان انیمیشن حرکت (۶–۷) انجام می‌شود. از آنجا که UI نوبت فقط در پایان به‌روزرسانی می‌شود و `mover` قبل از محاسبه ذخیره شده، این ترتیب بی‌خطر است؛ اما هر تغییر آینده باید این قرارداد را حفظ کند.

### ۷.۳ هم‌زمانی و قفل‌ها

| مکانیزم | مکان | هدف |
|---|---|---|
| `animating` (boolean mutex) | `main.mjs:31, 91-121` | سریال‌سازی تاس‌ها؛ جلوگیری از تداخل انیمیشن |
| `autoTimer` + `clearTimeout` | `main.mjs:32, 78-79, 134, 152, 157` | لغو نوبت ربات هنگام restart/settings |
| `game.winner` guard | `logic.mjs:82`, `main.mjs:92` | توقف کامل پس از برد |
| `rolling` flag | `scene.mjs:83, 202` | توقف چرخش آرام تاس هنگام انیمیشن |
| `disposed` flag | `scene.mjs:82, 247` | توقف حلقه `requestAnimationFrame` پس از dispose |

محیط تک‌رشته‌ای است؛ هیچ thread/worker وجود ندارد. همه انیمیشن‌ها روی یک حلقه `requestAnimationFrame` و به‌صورت Promise-based مدیریت می‌شوند.

### ۷.۴ رفتار ربات

ربات هیچ هوش تصمیمی ندارد؛ فقط در نوبت دوم (index 1) با `setTimeout` تاس می‌اندازد (`main.mjs:79`). این با دامنه محصول (`FR-7`) هم‌خوان و آگاهانه ساده است.

---

## ۸. معماری رندر (Rendering Architecture)

### ۸.۱ خط لوله

```
WebGLRenderer (antialias, DPR≤2, ACESFilmic, sRGB, PCFSoftShadowMap)
   └── Scene (FogExp2 سبز)
        ├── HemisphereLight + DirectionalLight (shadow 1024², ortho ±13) + PointLight طلایی
        ├── محیط رویه‌ای: زمین، ۳۴ درخت، بوته/صخره/گل/قارچ (PRNG بذردار)
        ├── تخته: ۱۰۰ کاشی با geometry/material مشترک + صفحه شماره‌های فارسی (CanvasTexture)
        ├── ۱۰ مار TubeGeometry + نوارها + سر
        ├── ۱۰ نردبان TubeGeometry + پله‌ها
        ├── معبد خانه ۱۰۰
        ├── تاس: Box با ۶ متریال pip (CanvasTexture)
        ├── کرم‌های شب‌تاب (۶۰ اسپرایت)
        └── characters: Map<id, Group>
```

### ۸.۲ تصمیم‌های کارایی

| تصمیم | شاهد | اثر |
|---|---|---|
| سقف `DPR` ۲ | `scene.mjs:30` | کاهش ~۴× بار پیکسلی روی گوشی‌های `DPR 3` |
| سایه ۱۰۲۴ با یک `DirectionalLight` | `scene.mjs:52-59` | تعادل کیفیت/هزینه |
| geometry/material مشترک کاشی‌ها | `scene.mjs:451-467` | ۱۰۰ خانه بدون ۱۰۰ متریال جدا |
| شماره‌ها روی یک `CanvasTexture` | `scene.mjs:478-503` | یک draw call به جای ۱۰۰ متن |
| PRNG بذردار برای محیط | `scene.mjs:339-343, 366-370, 671-675` | صحنه تکرارپذیر و قابل debug |
| `?fast=1` برای تست خودکار | `scene.mjs:79-82, 107-113` | حل فوری tweenها بدون انتظار فریم |

**بودجه کارایی پیشنهادی (از `feasibility.md`):** دسکتاپ ۶۰ FPS؛ گوشی میان‌رده Android حداقل ۳۰ FPS، آستانه توقف < ۲۰ FPS. **وضعیت: اندازه‌گیری نشده** (`T-1`)؛ این سند فقط تصمیم‌های معماری را ثبت می‌کند، نه نتیجه FPS.

### ۸.۳ چرخه حیات منابع

`createJungle` یک closure با منابع اختصاصی می‌سازد و `dispose()` (`scene.mjs:310-316`) `ResizeObserver` را قطع، هندسه/متریال/تکسچرها را آزاد، renderer را dispose و canvas را حذف می‌کند. `setCharacters` نیز کاراکترهای قبلی را قبل از ساخت جدید آزاد می‌کند (`scene.mjs:120-124`). این برای «شروع دوباره» بدون نشتی حافظه ضروری است.

### ۸.۴ دوربین

`frameCamera()` (`scene.mjs:85-97`) فاصله را از `FRAME_RADIUS = 8.6` و `fov = 45` با در نظر گرفتن aspect محاسبه می‌کند تا کل تخته در هر نسبت تصویر دیده شود. یک intro ۲.۴ ثانیه‌ای از نمای بالا به نمای نهایی وجود دارد و سپس sway آرام اعمال می‌شود (`scene.mjs:252-262`).

---

## ۹. سیستم انیمیشن

| ویژگی | پیاده‌سازی | فایل |
|---|---|---|
| موتور | آرایه `tweens` با `{start, duration, update(t), resolve}`؛ به‌روزرسانی در حلقه فریم | `scene.mjs:107-113, 264-272` |
| easing | خطی + easing دستی در خود `update` (مثلاً `Math.sin(Math.PI * t)`) | `hopPath`, `jumpTo`, `rollDice` |
| پرش حرکت | ۱۸۰ms هر خانه، ارتفاع `sin(πt)·0.38` | `scene.mjs:170-184` |
| مار/نردبان | ۹۵۰/۸۰۰ms با مسیر موجی متفاوت | `scene.mjs:186-199` |
| تاس | چرخش ۶π/۸π + فرود به `Euler` وجه هدف | `scene.mjs:201-217` |
| جشن برد | ۴۰ چهاروجهی با سرعت تصادفی و gravity ساده | `scene.mjs:219-244` |
| idle | پا، سر، دم، حلقه و کرم شب‌تاب با `sin(t)` | `scene.mjs:274-289` |

**چرا `AnimationMixer` استفاده نشده؟** هیچ کلیپ `glTF` وجود ندارد؛ همه کاراکترها از primitive ساخته شده‌اند. یک tween سبک ۲۰ خطی برای این دامنه کافی و قابل تست (`fast` mode) است (`ADR-9`).

---

## ۱۰. قراردادهای رابط (Interface Contracts)

### ۱۰.۱ `JungleAPI` (مرز View/Orchestrator)

| متد | ورودی | خروجی | side effect |
|---|---|---|---|
| `setCharacters(list)` | `{id, animal}[]` | void | ساخت/حذف گروه کاراکترها |
| `setCharacterPosition(id, position)` | id، 0..100 | void | همگام‌سازی موقعیت و چیدمان |
| `hopPath(id, path)` | مسیر خانه‌ها | `Promise<void>` | انیمیشن پرش |
| `jumpTo(id, target, type)` | target، `'snake'|'ladder'` | `Promise<void>` | انیمیشن مار/نردبان |
| `rollDice(value)` | 1..6 | `Promise<void>` | انیمیشن تاس و فرود روی وجه |
| `celebrate(id)` | id | void | ذرات جشن |
| `placeAll(positions?)` | اختیاری | void | چیدمان همه |
| `debug()` | — | `DebugSnapshot` | هیچ (فقط خواندن) |
| `dispose()` | — | void | آزادسازی کامل منابع |

**قرارداد خرابی:** اگر `createJungle` به دلیل نبود WebGL پرتاب خطا کند، `main.mjs` یک **null-object** با همان امضاها می‌سازد و پیام فارسی در `#stage` نمایش می‌دهد (`main.mjs:34-40`). بنابراین orchestrator بدون تغییر منطقی در حالت بدون WebGL هم قابل اجراست (الگوی Null Object).

### ۱۰.۲ پارامترهای URL (حالت بررسی)

| پارامتر | مقدار | اثر | مکان |
|---|---|---|---|
| `players` | 2..4 | تعداد بازیکن اولیه | `main.mjs:44-45` |
| `auto` | `1` | شروع خودکار + یک تاس | `main.mjs:182-185` |
| `fast` | `1` | حل فوری tweenها | `scene.mjs:81` |
| `debug` | `1` | نوشتن `#debug-output` در DOM | `main.mjs:43, 47-63` |

### ۱۰.۳ قرارداد `DebugSnapshot`

```js
{ turn, winner, positions: [{id, name, position}],
  scene: { characters, snakes, ladders, tiles, diceFaces,
           chars: [{id, position, x, y, z, inView}] },
  action: 'turn' | 'roll', dice?, result? }
```

این قرارداد پایه شواهد خودکار مرورگری است؛ هر تغییر در آن باید هم‌زمان در `scene.debug()` و `main.writeDebug()` به‌روزرسانی شود.

### ۱۰.۴ قرارداد صدا

`playSound(kind)` با `kind ∈ {click, tick, ladder, snake, win, lose}`؛ سنتز oscillator بدون دارایی صوتی؛ `toggleMute()` وضعیت را در `localStorage['snakes-muted']` پایدار می‌کند (`audio.mjs:4-8, 52-58`).

---

## ۱۱. مدیریت خطا و تنزل تدریجی (Graceful Degradation)

| سناریو | رفتار فعلی | فایل | ارزیابی |
|---|---|---|---|
| نبود WebGL | پیام فارسی + Null Object | `main.mjs:34-40` | ✅ طراحی‌شده |
| نبود `AudioContext` | `playSound` بی‌صدا برمی‌گردد | `audio.mjs:19-25` | ✅ |
| خطای `localStorage` (حریم خصوصی) | `try/catch` و ادامه | `audio.mjs:4-8, 53-58` | ✅ |
| URL نامعتبر (مثلاً `players=99`) | بازه بررسی می‌شود؛ پیش‌فرض ۲ | `main.mjs:44-45` | ✅ |
| مسیر ناموجود در سرور | `404` | `server.mjs:28-32` | ✅ |
| `decodeURIComponent` روی URL بدشکل | **استثنای `URIError` مهارنشده** | `server.mjs:21` | ❌ یافته این جلسه (§۱۶) |
| مسیر خواهر (`public-evil/`) | **از گارد عبور می‌کند** | `server.mjs:24` | ❌ یافته این جلسه (§۱۶) |
| انیمیشن قطع‌شده / tab مخفی | tweenها با زمان واقعی ادامه می‌یابند | `scene.mjs:264-272` | ⚠️ قابل قبول؛ تست نشده |

---

## ۱۲. امنیت، حریم خصوصی، دسترس‌پذیری

### ۱۲.۱ امنیت

- **سطح حمله تولید:** صفر API، صفر ورودی کاربر به سرور، بدون احراز هویت، بدون پایگاه داده. تنها مؤلفه شبکه‌ای، سرور استاتیک توسعه است.
- **بدون `eval`/`innerHTML` از ورودی کاربر:** پیام‌ها با `textContent` نوشته می‌شوند (`main.mjs:86`)؛ پیام خطای WebGL تنها `innerHTML` ثابت است (`main.mjs:38`).
- **CDN سوم‌شخص:** هیچ؛ Three.js محلی با مجوز MIT.
- **حریم خصوصی:** هیچ telemetry، کوکی، حساب یا ارسال داده. تنها ذخیره‌سازی، پرچم سکوت صداست (`localStorage`). این برای مخاطب کودک نقطه قوت انطباقی است.

### ۱۲.۲ دسترس‌پذیری (وضعیت واقعی)

| مورد | وضعیت | شاهد |
|---|---|---|
| `lang="fa" dir="rtl"` | ✅ | `index.html:2` |
| `role="status"`, `aria-live`, `aria-pressed` | ✅ | `index.html:24, 34, 15` |
| `prefers-reduced-motion` در CSS | ✅ | `style.css:388` |
| `prefers-reduced-motion` در انیمیشن‌های JS/سه‌بعدی | ❌ رعایت نمی‌شود | `scene.mjs` |
| `:focus-visible` | ❌ تعریف نشده (grep در `style.css` هیچ یافته‌ای نداشت) | `style.css` |

---

## ۱۳. معماری تست

| لایه | فایل | پوشش | نتیجه این جلسه |
|---|---|---|---|
| Unit (Domain) | `test/unit/logic.test.mjs` (۱۴۷ خط) | اعتبار تخته، تاس ۱..۶، ساخت بازی، حرکت، مار/نردبان، برد دقیق، نوبت، شماره‌گذاری، `cellCenter`، `movePath`، تاریخچه | ✅ |
| Integration | `test/integration/assets.test.mjs` (۳۹ خط) | وجود دارایی‌های `index.html`، importهای `main`، آفلاین بودن، ۱۰ مار + ۱۰ نردبان | ✅ |
| Browser/E2E | (در `npm test` نیست) | رندر واقعی، تاس، حرکت چهار کاراکتر | ⚠️ فقط اجرای دستی headless در مرحله `feasibility`؛ شاهد در `feasibility.md` §۳.۲ |

**دستور:** `npm test` → `node --test test/unit test/integration`.
**نتیجه تأییدشده در این جلسه:** `tests 17 · pass 17 · fail 0` (duration ≈ ۵۴۴ms).

**شکاف‌های تست (صادقانه):**

- `fa()` و `boardNumbers()` جز `boardNumbers` (که تست دارد) پوشش کامل ندارند.
- `main.mjs` (orchestrator) هیچ تست خودکاری ندارد؛ فقط از طریق مرورگر.
- `server.mjs` هیچ تستی ندارد (دو یافته امنیتی §۱۶ بدون تست مانده‌اند).
- `audio.mjs` تست ندارد.
- هیچ تست بصری regression / اسکرین‌شات مقایسه‌ای وجود ندارد.

---

## ۱۴. ساخت و توزیع (Build & Distribution)

| مورد | وضعیت |
|---|---|
| Build step | ❌ ندارد؛ فایل‌ها مستقیم سرو می‌شوند |
| Bundler/Transpiler | ❌ ندارد |
| نسخه‌بندی | `package.json` → `1.0.0` |
| بسته توزیع | `dist/jungle-snakes-3d-1.0.1.tgz` |
| یکپارچگی | `SHA256SUMS` + `build-report.json`؛ هش تأییدشده: `6c922327…5056b` |
| گزارش ساخت | `build.md`, `build-report.json` |
| مجوز | `LICENSE` (MIT) + `public/vendor/three-LICENSE` (MIT) |

**تناقض مستند (تأییدشده این جلسه):** `README.md:8` پورت `4179` را می‌گوید اما پیش‌فرض `server.mjs:7` برابر `4174` است. یکی باید اصلاح شود (`T-8`).

---

## ۱۵. تصمیم‌های معماری (ADRs)

| ID | تصمیم | جایگزین‌های ردشده | دلیل | پیامد |
|---|---|---|---|---|
| `ADR-1` | Vanilla JS + ES Modules بدون build | React/Vue + Vite | حداقل پیچیدگی، اجرا در Termux، آفلاین کامل | بدون HMR/type-check؛ مقیاس‌پذیری متوسط |
| `ADR-2` | Three.js محلی در `vendor/` | CDN، Babylon.js | آفلاین بودن و مجوز MIT | به‌روزرسانی دستی کتابخانه |
| `ADR-3` | هسته دامنه خالص و مستقل | منطق داخل رویدادهای DOM | تست‌پذیری با `node:test`، NFR-6 | نیاز به همگام‌سازی وضعیت با صحنه |
| `ADR-4` | وضعیت واحد قابل تغییر در `main` + نمای صحنه | دو store مستقل | سادگی؛ یک منبع حقیقت منطقی | دوگانگی position بین game و scene (§۱۶) |
| `ADR-5` | کاراکترها و محیط رویه‌ای (primitive) | مدل‌های glTF/خریداری‌شده | حجم کم، بدون دارایی خارجی و ریسک مجوز | کیفیت هنری پایین‌تر از مدل حرفه‌ای |
| `ADR-6` | صدای سنتزی Web Audio | فایل mp3/ogg | حجم صفر، بدون مجوز صوتی | تنوع صدا محدود |
| `ADR-7` | سرور استاتیک `node:http` | Express/Vite preview | بدون وابستگی | باید امنیت مسیر خودش را کامل کند (§۱۶) |
| `ADR-8` | بدون بک‌اند، حساب و ذخیره پیشرفت | لیدربورد/حساب | حریم خصوصی کودکان، هزینه صفر | درآمد و بازگشت کاربر محدود |
| `ADR-9` | موتور tween سفارشی Promise-based | `AnimationMixer` Three.js | عدم وجود کلیپ؛ نیاز به `fast` mode تست | باید دستی dispose/کنترل شود |
| `ADR-10` | کیفیت ثابت با سقف `DPR` ۲ | کیفیت تطبیقی بر اساس FPS | سادگی و قابل پیش‌بینی بودن | ممکن است روی گوشی ضعیف کند باشد؛ اندازه‌گیری نشده |

---

## ۱۶. بدهی فنی و شکاف‌های شناسایی‌شده (As-built Gaps)

| ID | یافته | شدت | شاهد | اقدام پیشنهادی |
|---|---|---|---|---|
| `A-1` | گارد مسیر سرور با `startsWith(ROOT)` قابل دور زدن با مسیر خواهر است (`public-evil`) | متوسط (سرور توسعه؛ در تولید استاتیک بی‌اثر) | `server.mjs:24`؛ این جلسه: `/app/public-evil/secret.txt` → `true` | `file === ROOT \|\| file.startsWith(ROOT + path.sep)` یا `path.relative` |
| `A-2` | `decodeURIComponent('%')` استثنای `URIError` پرتاب می‌کند و در request handler مهار نشده | متوسط | `server.mjs:21`؛ این جلسه: `URIError: URI malformed` | `try/catch` و پاسخ `400` |
| `A-3` | تناقض پورت `README` (4179) و `server.mjs` (4174) | کم | `README.md:8` vs `server.mjs:7` | یکی‌سازی مستندات |
| `A-4` | دوگانگی منبع موقعیت (`Game.players[].position` و `entry.position` در صحنه) | کم-متوسط | `main.mjs:112`، `scene.mjs:163-168` | در آینده: یک store و `render(state)` یک‌طرفه |
| `A-5` | `scene.mjs` تک‌فایل ۹۱۰ خطی | کم | `wc -l` | در صورت رشد: تفکیک به `environment/board/animals/dice/tween` |
| `A-6` | انیمیشن‌های JS به `prefers-reduced-motion` احترام نمی‌گذارند | کم | `scene.mjs`؛ فقط CSS پشتیبانی می‌شود | خواندن `matchMedia` و کوتاه‌کردن tweenها |
| `A-7` | `:focus-visible` تعریف نشده | کم | grep در `style.css` | افزودن استایل تمرکز |
| `A-8` | بدون PWA (`manifest`/`serviceWorker`)؛ آفلاین نیاز به سرور محلی دارد | متوسط (محصولی) | `T-4` در `feasibility.md` | تصمیم محصولی و در صورت تأیید افزودن |
| `A-9` | کارایی واقعی موبایل اندازه‌گیری نشده | متوسط-بالا | `T-1`, `T-5` | پروفایل روی گوشی؛ در صورت نیاز کیفیت تطبیقی |
| `A-10` | فونت `Vazirmatn` در بسته نیست | کم | `product-spec.md` §۷ | بسته‌بندی فونت یا حذف ارجاع |
| `A-11` | مستندات قدیمی هش بسته قبلی (`6c922327…`) را نقل می‌کنند | کم | `needs.md`, `competitors.md`, `feasibility.md` | به‌روزرسانی به `6c922327…` |
| `A-12` | خط‌شمار `scene.mjs` در `feasibility.md` (۷۷۳) با واقعیت (۹۱۰) نمی‌خواند | کم | `wc -l` این جلسه | به‌روزرسانی سند |

---

## ۱۷. چشم‌انداز تکامل (Evolution Roadmap)

| نسخه | محور | کارهای معماری |
|---|---|---|
| `1.0.x` (نگهداری) | رفع بدهی کم‌خطر | `A-1`, `A-2`, `A-3`, `A-7`, `A-11`, `A-12` |
| `1.1` | موبایل و دسترس‌پذیری | اندازه‌گیری FPS (`A-9`)، `reduced-motion` برای JS (`A-6`)، `focus-visible`، تست Safari/iOS |
| `1.2` | آفلاین واقعی | `manifest` + `serviceWorker` (PWA) برای نصب و اجرای بدون سرور محلی (`A-8`) |
| `1.3` | کیفیت تطبیقی | مانیتور FPS ساده → کاهش سایه/`DPR`/ذرات در دستگاه ضعیف (جایگزینی `ADR-10`) |
| `1.4` | ساختاردهی | تفکیک `scene.mjs` و افزودن تست E2E مرورگری به CI (`A-5`) |
| بعد از ۱.x | محتوا | تخته/تم دوم، مدل‌های glTF، حالت سرعت؛ بازی آنلاین همچنان خارج از دامنه |

---

## ۱۸. شواهد تأیید این جلسه (۱۰ دسامبر ۲۰۲۶)

| # | بررسی | دستور | نتیجه |
|---|---|---|---|
| `V-1` | تست خودکار | `npm test` | `tests 17 · pass 17 · fail 0` (≈۵۴۴ms) |
| `V-2` | اندازه ماژول‌ها | `wc -l` | `logic 144`, `scene 910`, `main 186`, `audio 61`, `server 37`, `index 88`, `css 396` |
| `V-3` | یکپارچگی بسته | `sha256sum dist/...tgz` | `6c922327…5056b` مطابق `SHA256SUMS` |
| `V-4` | بدون وابستگی | `node -e` روی `package.json` | `dependencies: undefined`, `devDependencies: undefined` |
| `V-5` | دور زدن گارد مسیر | `node -e` با `path.join/normalize` | `/app/public-evil/secret.txt` از `startsWith('/app/public')` عبور کرد |
| `V-6` | URL بدشکل | `node -e "decodeURIComponent('%')"` | `URIError: URI malformed` |
| `V-7` | حضور `reduced-motion` در CSS | grep | `style.css:388` |
| `V-8` | نبود `focus-visible` | grep | هیچ یافته‌ای نداشت |

**آنچه در این جلسه اثبات نشد:** رندر مرورگری دوباره اجرا نشد؛ FPS، Safari/iOS، تعامل لمسی و کیفیت بصری همان‌طور که در `feasibility.md` و `product-spec.md` ثبت شده باز مانده‌اند. ادعای موفقیت بازار مطرح نمی‌شود.

---

## ۱۹. محدودیت‌های این سند

- این معماری توصیف **وضعیت موجود** است؛ هیچ تصمیم جدیدی در کد اعمال نشده است.
- ارزیابی‌ها مبتنی بر خواندن کد و اجرای تست‌های Node است، نه پروفایل واقعی GPU.
- اندازه‌گیری کارایی، سازگاری Safari و تجربه لمسی نیازمند دستگاه واقعی و مرحله `review` است.
