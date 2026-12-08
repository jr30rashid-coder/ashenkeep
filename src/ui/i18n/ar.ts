/**
 * Arabic UI strings (RTL). Key set must match en.ts exactly
 * (tests/unit/i18n.test.ts fails on any drift in either direction).
 */
import type { TranslationKey } from './en.js';

export const ar: Record<TranslationKey, string> = {
  'app.title': 'حصون الرماد: آخر حارس',
  'app.subtitle': 'آخر حارس يحمي البوابة.',
  'boot.loading': 'نُوقد الحصن…',
  'boot.loadingHint': 'نصيحة: هجومك تلقائي — مكان وقوفك هو ما يهم.',
  'boot.webglMissing.title': 'هذا الجهاز لا يستطيع تشغيل اللعبة',
  'boot.webglMissing.body': 'تحتاج ASHENKEEP إلى WebGL2. جرّب تحديث المتصفح أو افتح اللعبة على جهاز آخر.',
  'boot.webglMissing.retry': 'أعد المحاولة',
  'error.title': 'حدث خطأ',
  'error.body': 'نجا الحصن. أعد التحميل للمتابعة — تقدّمك محفوظ.',
  'error.reload': 'إعادة التحميل',
  'error.details': 'تفاصيل تقنية',
  'quality.label': 'جودة الرسوم',
  'quality.0': 'الحد الأدنى',
  'quality.1': 'منخفضة',
  'quality.2': 'متوسطة',
  'quality.3': 'عالية',
  'debug.title': 'التشخيص',
  'debug.fps': 'إطار/ث',
  'debug.drawCalls': 'نداءات الرسم',
  'debug.enemies': 'الأعداء',
  'debug.quality': 'الجودة',
  'debug.meshes': 'المجسمات',
  'debug.textures': 'الخامات',
  'debug.save': 'الحفظ',
  'debug.platform': 'المنصة',
  'menu.play': 'العب',
  'menu.settings': 'الإعدادات',
  'menu.language': 'اللغة',
  'hud.dash': 'تفادي',
  'hud.nova': 'نوفا',
  'common.close': 'إغلاق',
  'common.back': 'رجوع',
  'common.on': 'مفعّل',
  'common.off': 'متوقف',
};
