ASHENKEEP — الملف 3: الخطة الهندسية (Engineering Plan) v3.2
المبدأ: محاكاة نقية منفصلة عن العرض، بيانات وسجلات قابلة للتوسع (Registry Pattern)، أداء مُقاس بدون تخصيص ذاكرة في الحلقة الساخنة، وكل ميزة قابلة للاختبار آليًا.


________________


1. الحزمة التقنية
العنصر
	الاختيار
	ملاحظات
	المحرك
	@babylonjs/core (ES modules)
	إصدار مثبت بالضبط في package.json + ملف القفل؛ يُختار في P0 ولا يُحدَّث أثناء مهام الميزات
	اللغة
	TypeScript strict: true
	noUncheckedIndexedAccess مفعّل
	البناء
	Vite
	manualChunks لفصل Babylon؛ base قابل للضبط لـ GitHub Pages
	الاختبار
	Vitest (وحدات + محاكاة + تحقق سجلات) + Playwright (E2E/Smoke)
	Chromium + WebKit إن أمكن
	الجودة
	ESLint + Prettier + tsc --noEmit
	تفشل CI عند أي خطأ
	الواجهة
	HTML/CSS فوق الـCanvas + طبقة <canvas> 2D واحدة لأرقام الضرر
	صفر Layout Thrashing؛ RTL أسهل
	الصوت
	WebAudio مباشرة
	3 طبقات ديناميكية بلا مكتبات
	الرسم
	WebGL2 فقط (لا WebGPU)
	أوسع توافقًا على الهواتف
	التبعيات الإضافية
	ممنوعة دون طلب تغيير
	الحجم أولوية
	

فخ مهم في Babylon: الاستيراد العميق مع استيرادات الآثار الجانبية (standardMaterial، الإضاءة، الظلال، الجسيمات، thinInstance…). نسيانها ينجح في التطوير ويفشل في البناء الإنتاجي. لذلك كل مرحلة تُختبر بـ npm run build && npm run preview.


________________


2. هيكل المستودع وقابلية التوسع (Registry & Pipeline)
ashenkeep/
├─ docs/                  # الملفات الستة (00 إلى 05) + archive/
├─ public/                # favicon, og-image
├─ src/
│  ├─ main.ts             # نقطة الدخول
│  ├─ boot/               # capabilities (WebGL2)، شاشة التحميل، إحماء Shaders، معالج الأخطاء
│  ├─ core/               # loop (مع سقف 60FPS للهاتف), rng, events, fsm, pool, spatial-hash, math, registry
│  ├─ sim/                # ★ المحاكاة النقية: لا استيراد من Babylon/DOM
│  │  ├─ simulation.ts    # الخطوة الثابتة + الحالة
│  │  ├─ modifiers.ts     # ★ خط أنابيب المعدّلات (Base → Talents → Vow → Boons → Synergies → Buffs)
│  │  ├─ entities/        # warden, squire, enemy, tower, projectile, flame
│  │  └─ systems/         # movement, targeting, combat, status, waves, economy, boons, hazards, synergies, events, elites, director, objectives
│  ├─ data/               # ★ سجلات البيانات القابلة للتوسع (Registries)
│  │  ├─ registries.ts    # ENEMY_REGISTRY, TOWER_REGISTRY, BOON_REGISTRY, VOW_REGISTRY, FEATURE_FLAGS
│  │  ├─ warden.ts, enemies.ts, towers.ts, boons.ts, talents.ts
│  │  └─ levels/          # level1.ts, level2.ts, level3.ts
│  ├─ render/             # engine.ts, scene.ts, camera.ts, quality.ts, postfx.ts, sync.ts, textures.ts (خامات إجرائية مولدة مرة واحدة)
│  │  ├─ builders/        # warden, enemies, towers, props (تدرجات Vertex + Fake Rim)
│  │  ├─ vfx/             # thin-shards, shockwave-ring, shake, hitstop-visuals, damage-canvas-2d
│  │  └─ instancing/      # إدارة ThinInstances + color buffers
│  ├─ input/              # keyboard, pointer, joystick, actions
│  ├─ ui/                 # hud/, screens/, components/, styles/, i18n/ (ar.ts, en.ts)
│  ├─ audio/              # engine.ts, sfx.ts, music.ts (3 طبقات)
│  ├─ platform/           # platform.ts, local.ts, poki.ts, crazygames.ts, index.ts
│  ├─ save/               # schema.ts, storage.ts, migrate.ts
│  └─ debug/              # overlay.ts, stress-scene.ts, cheats.ts
├─ tests/ { unit/, sim/, e2e/ }
├─ tools/ { size-report.mjs, ledger-check.mjs }
├─ ASSET_LEDGER.md
└─ vite.config.ts, tsconfig.json, eslint, playwright.config.ts, .github/workflows/ci.yml

قاعدتان معماريتان للتوسع:


1. نقاء src/sim/**: ممنوع استيراد render/, ui/, audio/, @babylonjs/*, أو window/document.
2. التوسع بالبيانات لا بالشروط المتشعبة: إضافة برج أو عدو أو جمرة أو حارس جديد مستقبلاً تتم عبر تسجيله في data/registries.ts مع دوال خطاف (hooks?: { onHit?, onKill?, onTick? })، ولا يُسمح بتكديس switch(id) داخل sim/systems/.
3. خط أنابيب الإحصائيات (StatModifier Pipeline): كل قيمة قابلة للتعديل (ضرر، مدى، تبريد، سرعة) تُحسب عبر دالة نقية تجمع المعدّلات من الموهبات والعهد والجمرات والتآزر بدلاً من ضرب المتغيرات عشوائياً.


________________


3. حلقة اللعب والزمن
* خطوة ثابتة 1/60 ث للمحاكاة بمُراكِم وحد أقصى 5 خطوات لكل إطار.
* سقف الرسم 60 FPS على الهواتف (v3.2): في core/loop.ts يُتخطى تصيير الإطار على الأجهزة المحمولة إذا مرّ أقل من ~16ms منذ آخر إطار لتفادي استنزاف البطارية والسخونة على شاشات 120Hz.
* timeScale عام للمحاكاة (Hit-stop = 0 لـ 40ms، التباطؤ = 0.3، تباطؤ نهاية الموجة = 0.4 لـ 0.35 ث).
* تسريع اللعب ×1.5: يُطبَّق على timeScale للمحاكاة فقط، ويُلغى أثناء الزعيم والإيقاف.
* الإيقاف التلقائي: عند visibilitychange/blur/إعلان/فتح قائمة.
* بذرة عشوائية ثابتة (mulberry32) لإعادة الإنتاج والمحاكاة.


________________


4. نموذج الكيانات والـPooling (صفر GC في الحلقة الساخنة)
* لا new داخل الحلقة الساخنة: استخدام Pools مسبقة الحجز للأعداء، المقذوفات، شظايا الموت، وأرقام الضرر، واستخدام مصفوفات/متجهات مؤقتة مُعاد استخدامها (TmpVectors, Float32Array) في render/sync.ts.
* شبكة تجزئة مكانية (Spatial Hash) بخلية 2u للاستهداف والتصادم.
* الاستهداف الذكي (systems/targeting.ts): يدعم دالة وزن أولوية (Sapper > Wraith > أقرب للحصن > أقرب للحارس) قابلة للضبط من البيانات.


________________


5. العرض والأداء (Babylon.js — ترقيات v3.2)
المحرك: new Engine(canvas, false, { powerPreference: "high-performance", stencil: false, preserveDrawingBuffer: false }).


* setHardwareScalingLevel(1 / min(devicePixelRatio, cap))، ومعالجة onContextLostObservable / onContextRestoredObservable.
* scene.skipPointerMovePicking = true؛ تحديد نقاط البناء بحساب هندسي لا Picking شبكات.


قواعد الأداء البصري:


1. الثابت: دمج الشبكات (Mesh.MergeMeshes) + freezeWorldMatrix() + material.freeze().
2. ThinInstances من البداية (P2+): شبكات Ghoul وHound وSapper والمقذوفات وشظايا الموت تُدار كـThinInstances بمخزن مصفوفات ومخزن ألوان (registerInstancedBuffer("color", 4)) لتشغيل فلاش الإصابة ووميض Sapper بـ 1 Draw Call لكل نوع. (الحارس والمرافق وBrute وWraith والزعماء يستخدمون شبكات مستقلة لمرونة الحركة أو الشفافية).
3. إحماء الـShaders (boot/warmup.ts): تصيير إطار واحد خفي لجميع المواد والشبكات المدمجة أثناء شاشة التحميل قبل دخول الساحة، لمنع أي تجمّد في أول ثانية قتال.
4. أرقام الضرر (vfx/damage-canvas-2d.ts): طبقة <canvas> 2D واحدة فوق المشهد ترسم حتى 40 رقماً في تمريرة واحدة بدون عناصر DOM.
5. المؤثرات الإجرائية الآمنة: توليد خامة التوهج الدائري وحلقة الصدمة مرة واحدة عبر DynamicTexture واستخدامها على مستويات Additive بدلاً من كتابة GLSL مخصص قد يتعثر على بعض معالجات الهواتف.
6. الإضاءة المزيفة: تدرج إضاءة (Fake Rim) داخل Vertex Colors + بقع Additive، ما يجعل الجودات 0 و1 مقروءة وجميلة حتى بعد إطفاء GlowLayer وBloom.


مستويات الجودة (تكيفية):


المستوى
	Scaling
	Glow/Bloom
	الظلال
	الجسيمات/الشظايا
	Grain
	3 عالية
	1.0
	نعم
	نعم (1024)
	×1
	نعم
	2 متوسطة
	1.25
	Glow خفيف فقط
	لا (Blob)
	×0.7
	لا
	1 منخفضة
	1.5
	لا (Fake Rim + Additive فقط)
	Blob
	×0.4
	لا
	0 دنيا
	2.0 + سقف أعداء
	لا (Fake Rim + Additive فقط)
	لا
	×0.2
	لا
	

________________


6. الإدخال والحفظ والمنصة
* الإدخال: Pointer Events متعدد اللمس، touch-action: none، تحويل الاتجاه بزاوية الكاميرا (45°) في طبقة الإدخال.
* الحفظ (ashenkeep.save.v1): مجموع تحقق FNV-1a + نسخة احتياطية .bak + migrate.ts لترقية الإصدارات المستقبلية دون فقدان البيانات.
* المنصة (Platform Adapter): LocalPlatform أولاً، ثم PokiPlatform وCrazyGamesPlatform في P8 فقط عبر VITE_PLATFORM.


________________


7. ميزانيات الأداء واستراتيجية الاختبار
المقياس
	هدف كمبيوتر
	هدف هاتف متوسط
	معدل الإطارات
	60 ثابت
	60 (سقف مقيد)، 30 مقبول في الجودة الدنيا
	زمن إطار المحاكاة
	< 2 ms
	< 4 ms
	Draw Calls
	< 100
	< 100 (بفضل ThinInstances)
	الأعداء المتزامنون
	120
	60
	حجم أول تحميل (مضغوط)
	≤ 3 MB هدف داخلي
	نفسه
	

الاختبارات (Vitest + Playwright):


* وحدات: ضرر، درع، StatModifier Pipeline، اقتصاد، Pool، Spatial Hash، الحفظ والترحيل، i18n (ar/en).
* تحقق السجلات (data-integrity.test.ts): فحص كل سجل في Registries (حقول، مفاتيح i18n، لا قيم سالبة أو NaN).
* محاكاة: بوت آلي يلعب 10 موجات بعدة بذور.
* E2E: دورة كاملة + تبديل لغة + حفظ وإعادة تحميل.


________________


8. التحسينات التقنية المتقدمة (استقرار وذاكرة وتوسع)
* حماية الصوت (Audio Voice Limiting): تحديد سقف الأصوات المتزامنة (Voice Pool بحد 6–8 قنوات) مع تأخير عشوائي طفيف (10–25ms) وتمرير المخرج عبر DynamicsCompressorNode لمنع التشويش (Clipping) وتقطّع الصوت على متصفح Safari/iOS.
* منع السحب العرضي وانطفاء الشاشة: إضافة overscroll-behavior: none وuser-select: none في CSS لمنع السحب للتحديث، واستدعاء navigator.wakeLock.request("screen") (داخل try/catch) أثناء اللعب لمنع خفوت شاشة الهاتف.
* إعادة التشغيل الحتمي للأعطال (Deterministic Bug Replay): تسجيل البذرة (seed) وسجل مدخلات اللاعب المضغوط في الذاكرة لإعادة إنتاج أي خطأ أو خلل توازن حرفياً عند تصدير تقرير JSON.
* بوابة فحص تسرب الذاكرة وحجم الحزمة: فحص آلي في Playwright يقارن عدد meshes وmaterials وtextures قبل الجولة وبعد 5 جولات إعادة محاولة متتالية (يفشل الاختبار عند أي زيادة)، مع تنبيه في tools/size-report.mjs عند استيراد وحدات Babylon ثقيلة بالخطأ (مثل GUI أو Physics أو SceneLoader).
* نقل بيانات الحركة عبر TypedArrays (Float32Array): تمرير مواقع وزوايا الكيانات من المحاكاة إلى render/sync.ts عبر مصفوفة مسطحة مسبقة الحجز للتمهيد لنقل src/sim/ إلى Web Worker مستقبلاً دون كائنات وسطية.


________________


9. معمارية التوسع الاحترافي (v3.2 Pro)
* واجهة العرض القابلة للاستبدال (Swappable Renderer): عزل بناء المجسمات خلف واجهة EntityMeshFactory بحيث يمكن مستقبلاً استبدال الأشكال الإجرائية بنماذج glTF مضغوطة (Draco/Meshopt) عبر السجل دون لمس src/sim/.
* سجل الأسلحة (WEAPON_REGISTRY): تعريف WeaponDef في src/data/registries.ts (زاوية الضرب، المدى، الضرر، نوع الهجوم، خطافات التأثير) لدعم تعدد أسلحة الحارس مستقبلاً.
* محرر المراحل والموازنة (src/debug/editor.ts): وضع ?editor=1 (يُحذف في بناء المنصة الإنتاجي) لرسم نقاط المسار ومواقع البناء واختبار الموجات وتصدير ملف المرحلة بصيغة JSON/TS.
* جاهزية الحفظ السحابي ولوحات الصدارة: إضافة دوال اختيارية (syncCloudSave?, submitScore?) داخل واجهة Platform دون تفعيلها حالياً، لتسهيل التوسع لاحقاً إلى Steam أو تطبيقات الهواتف.
* مخازن Toon Ramp: توليد خامة 3-Step Toon Gradient مرة واحدة في render/textures.ts وإعادة استخدامها عبر جميع المواد المجمّدة.