# FIRE, FROST & EARTH · نار وصقيع وتراب

[![Check](https://github.com/alhibi/fire/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/alhibi/fire/actions/workflows/ci.yml)

قارئ تحريري عربي لثلاث مجلات: **Psyche** و**Aeon** و**Noema**. لكل مصدر عالمه البصري المستقل، ولكل مقال نسخة عربية تُحفظ بعد أول قراءة، وأرشيف دائم على Cloudflare D1 لا يفقد مقالًا حتى لو اختفى من الخلاصة.

**[افتح القارئ](https://art.freebuff.site)** · Next.js 16 · React 19 · Cloudflare Workers · D1 · R2

---

## العوالم الثلاثة

| العالم | المصدر | العنصر | الطابع |
| --- | --- | --- | --- |
| **عالم اللهب** | [Psyche](https://psyche.co) | النار | النفس والسلوك والتجربة الإنسانية |
| **عالم الصقيع** | [Aeon](https://aeon.co) | الجليد | الفلسفة والعلوم والأسئلة الكبرى |
| **عالم التراب** | [Noema](https://www.noemamag.com) | الأرض | التقنية والفكر ومستقبل الكوكب |

الغلاف يجمع أحدث مقال من كل عالم، وكل عالم له صفحته وأرشيفه وطريقه في العرض؛ والانتقال بينها يحافظ على الهوية البصرية لكل مصدر بدل توحيدها في قالب واحد.

## ما يفعله التطبيق

- **قراءة عربية أولًا**: يُترجم المقال كاملًا إلى العربية (مع الحفاظ على العناوين والروابط والتنسيق) ويُخزَّن في D1، فتُفتح النسخة العربية فورًا في كل زيارة لاحقة.
- **قراءة إنجليزية متاحة دائمًا**: زر التبديل يعرض النص الأصلي، والنص العربي لا يمنع الوصول إلى المصدر.
- **فهرس دائم لكل مقال**: عناوين Psyche وAeon وNoema تُجمع من الخلاصات وخرائط الموقع (sitemaps) وتُحفظ في جدول `articles`، فلا يضيع مقال لأن الخلاصة تدور.
- **أرشيف كامل داخل كل عالم**: أسفل صفحة كل عالم فهرس لكل مقالات مصدره — القديمة والجديدة — مع عدّاد إجمالي، و48 مادة في الصفحة الأولى ثم «تحميل المزيد»، وبحث فوري في الأرشيف كله دون مغادرة العالم.
- **بحث في النص الكامل** عبر FTS5 (مع بديل `LIKE` عند تعذّر FTS): يطال العناوين والملخصات ونصوص المقالات المؤرشفة.
- **أرشيف ذاتي النمو**: كل مقال يُفتح يُحفظ بنصه الكامل، ودفعة صغيرة كل عشر دقائق تُكمل بقية الأرشيف في الخلفية دون إغراق الحصة.
- **مكتبة على الجهاز**: حفظ المقالات، قائمة القراءة، سجل القراءة، موضع التوقف، وإعدادات القراءة (الخط، العرض، السمة) في `localStorage`، مع نسخة نصية للقراءة دون اتصال.
- **ثلاث واجهات لا قالب واحد**: ألوان وطباعة وحركة مختلفة لكل عالم، مع احترام `prefers-reduced-motion`.
- **بلا حسابات ولا تتبّع**: لا تسجيل دخول ولا أدوات تحليل، والصفحات `noindex`.

## كيف يعمل

```
Next.js App Router (RSC + Client)
        │
        ├── lib/feeds.ts        خلاصات Psyche / Aeon / Noema
        ├── lib/extract.ts      استخراج نص المقال وتنظيفه (linkedom)
        ├── lib/translate.ts    محرّك الترجمة + النسخ المضمّنة في البناء
        ├── lib/catalog.ts      الفهرس الدائم + FTS5 + بذرة الـsitemaps
        └── app/api/*           feed · catalog · article · translate · health
                    │
                    ▼
        Cloudflare D1 (DB)
        ├── articles            كل مقال: بياناته، نصه، حالته
        ├── articles_fts        فهرس FTS5 مرتبط بالمقالات
        ├── translations        النسخ العربية الكاملة
        └── catalog_meta        علامات البذرة والأرشفة ونسخة FTS
                    │
                    ▼
        Cloudflare R2           ذاكرة Next الإضافية (incremental cache)
```

### دورة حياة المقال

1. **الاكتشاف**: الخلاصة تجلب الأحدث، وخرائط الموقع تجلب أرشيف كل مصدر (بذر مستقل لكل مصدر: فشل مصدر لا يوقف الآخرين).
2. **الحفظ الأولي**: يُحفظ العنوان والرابط والملخص والصورة والكاتب، وتُكتب الصفوف المتغيّرة فقط لتوفير حصة D1 اليومية.
3. **الفتح**: يُستخرج النص الكامل ويُحفظ في `articles.content` و`body_text`، ويُفهرس في FTS5.
4. **الترجمة**: تُقرأ النسخة المحفوظة إن وُجدت. وإلا تُترجم وتُكتب في `translations`، ثم تُقدَّم من D1 في كل مرة بعد ذلك.
5. **الانقطاع**: إن تعذّر الوصول إلى المصدر، تُقدَّم النسخة المحفوظة من `articles.content` بدل صفحة خطأ.

### الترجمة على Workers

مسار الترجمة في الإنتاج محكوم بحدّ Cloudflare للطلبات الفرعية (50 لكل استدعاء). لذلك لا يُرسل طلب لكل فقرة؛ بل تُجمَّع نصوص المقال في طلبات قليلة كبيرة مع علامات فصل، ثم يُعاد توزيع الترجمة على العقد الأصلية، فتبقى البنية والروابط سليمة. في البناء المحلي (Node) يُستخدم مزوّد Bing عالي الجودة كما هو، وتُضمَّن النسخ الجاهزة داخل حزمة Workers.

## التشغيل محليًا

المتطلبات: **Node.js 22+** وnpm.

```bash
npm ci
npm run dev
```

يعمل التطبيق على `http://localhost:3000`. في وضع Node لا يوجد ارتباط D1، لذا تبقى الترجمة على القرص (`data/translations`) والقراءة تعمل من الخلاصات الحية. أما الفهرسة الدائمة والتخزين السحابي فتظهر عند تشغيل نسخة Workers محليًا:

```bash
# بعد أن يولّد Freebuff Sites ملف freebuff.wrangler.jsonc
npx wrangler dev --config freebuff.wrangler.jsonc --port 8787
```

## الأوامر

| الأمر | الوظيفة |
| --- | --- |
| `npm run dev` | خادم التطوير على `0.0.0.0:3000` |
| `npm run build` | بناء Next، ويسبقه `prebuild` (ترجمة مقالات + تضمين الأرشيف) |
| `npm start` | تشغيل نسخة البناء |
| `npm run typecheck` | فحص TypeScript |
| `npm test` | اختبارات Node (بلا شبكة) |
| `npm run check` | `typecheck` + `test` |
| `npm run test:live` | اختبار مزوّد الترجمة الحيّ (`FF_LIVE=1`) |
| `npm run pretranslate` | ترجمة المقالات المطلوبة في `data/pretranslate.txt` |
| `npm run audit:archive` | تدقيق سلامة النسخ العربية |
| `npm run coverage` | تغطية الأرشيف |
| `npm run repair:archive` | إصلاح السجلات الناقصة |

## الإعدادات

الأسرار لا تُكتب في المستودع؛ استخدم بيئة التشغيل أو `.env.local` (متجاهَل في Git):

```bash
# رمز سيرفر-إلى-سيرفر يحمي مسارات المزامنة والأرشفة
CATALOG_SYNC_TOKEN=

# 0 لتعطيل الترجمة الاستباقية أثناء البناء
FF_PRETRANSLATE=
```

يوجد نموذج جاهز في `.env.example`. أي قيمة توضع في `CATALOG_SYNC_TOKEN` يجب أن تبقى على الخادم فقط؛ المسارات المحمية ترفض العمل إن لم يُضبط الرمز بدل أن تصبح عامة.

## واجهات API

| المسار | الوصف |
| --- | --- |
| `GET /api/feed?source=psyche\|aeon\|noema` | خلاصة مصدر واحد |
| `GET/POST /api/catalog?q=&scope=&limit=&offset=` | بحث/أحدث المقالات من الفهرس الدائم، مع `total` وإجمالي الأرشيف وترقيم الصفحات |
| `GET/POST /api/article` | استخراج مقال أو إرجاع النسخة المحفوظة |
| `POST /api/translate` | النسخة العربية الجاهزة أو ترجمتها وانتظارها |
| `GET /api/health` | حالة التطبيق وإحصاءات النسخ المضمّنة |
| `POST /api/catalog/sync` | مزامنة الخرائط والخلاصات (يتطلب `Authorization: Bearer`) |
| `POST /api/catalog/archive` | دفعة أرشفة نص كامل محدودة (يتطلب الرمز) |

## النشر

التطبيق منشور على **Freebuff Sites** كـWorker متوافق مع OpenNext:

1. `sites_prepare_next` يثبّت محوّل OpenNext، ينشئ إعدادات Freebuff، يبني Next ويحزم الـWorker.
2. `sites_deploy` يرفع حزمة `freebuff-sites-build/manifest.json` (مجلد مولَّد ومتجاهَل في Git).
3. الارتباطات في الإنتاج: `DB` (D1)، `NEXT_INC_CACHE_R2_BUCKET` (R2)، والسر `CATALOG_SYNC_TOKEN`.

ملفات `freebuff.wrangler.jsonc` و`freebuff.open-next.config.ts` يولّدها Freebuff Sites وتُعاد كتابتها عند كل نشر؛ لا تعدّلها يدويًا. التحقق المحلي من توافق Workers يتم عبر `wrangler dev` قبل النشر.

### الحصص والأداء

- تُكتب صفوف الخلاصة فقط عند تغيّرها، ويُحدَّث `last_seen` مرة يوميًا، حتى لا تستهلك كل زيارة حصة الكتابة.
- بذرة كل مصدر تُنفَّذ مرة وتُوسم بعلامة إكمال في `catalog_meta`، وتُستأنف إذا انقطعت.
- أرشيف النصوص الكاملة يتقدّم بدفعات صغيرة (10 مقالات كل 10 دقائق) محكومة بعلامة في D1.
- النسخ العربية تُكتب مرة واحدة لكل مقال، ثم تُقرأ من D1 بلا استدعاء خارجي.

## بنية المشروع

```text
app/
  page.tsx                 الغلاف وأحدث مقال من كل عالم
  psyche/ aeon/ noema/     صفحات العوالم الثلاثة
  read/[source]/[...slug]/ غرفة القراءة
  search/ library/         البحث والمكتبة
  api/                     feed · catalog · article · translate · health
components/                Gate, Reader, worlds, Library, SearchView, Nav
lib/                       feeds, extract, catalog, translate, markup, sources, store
scripts/                   pretranslate, embed-archive, audit, coverage, repair
tests/                     اختبارات العقد والتحويل والترجمة والبحث
styles/                    نظام كل عالم + القارئ + المكتبة
data/                      قائمة الترجمة الاستباقية والنسخ المحلية
artifacts/                 لقطات من مراحل التصميم
```

## ملاحظات

- المحتوى الأصلي ملك لمجلات Psyche وAeon وNoema؛ هذا التطبيق واجهة قراءة شخصية وترجمة لأغراض الوصول، وليس إعادة نشر.
- مزوّدات الترجمة عامة وغير رسمية؛ النسخ المضمّنة والمخزّنة تبقى قابلة للقراءة إذا تعذّر المزوّد.
- لا توجد حسابات أو تحليلات أو تتبّع.

## English summary

A bilingual-by-design Arabic editorial reader for Psyche, Aeon and Noema. It keeps a durable D1 catalog of every article, translates essays into Arabic on first read and stores the editions, provides full-text search and an offline library, and ships three distinct visual worlds. Built with Next.js 16 and deployed as an OpenNext Worker on Cloudflare with D1 and R2.
