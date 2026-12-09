/**
 * اختبار دخاني بدون متصفح: يشغّل منطق المعركة كاملاً (بناء، موجات، قتال، زعيم)
 * ويتحقق من عدم انهيار الحلقة ووصول نتيجة.
 *
 * التشغيل: npx esbuild scripts/smoke.ts --bundle --platform=node --format=esm --outfile=/tmp/smoke.mjs && node /tmp/smoke.mjs
 */

import * as THREE from 'three';
import { World } from '../src/world/world';
import { Fx } from '../src/fx/fx';
import { Game } from '../src/game/game';
import { WAVES } from '../src/game/waves';
import { bus } from '../src/core/events';
import type { Input } from '../src/core/input';

// ——— بذرة عشوائية ثابتة لنتائج قابلة للتكرار (تُضبط قبل أي إنشاء كائنات) ———
let rngSeed = Number(process.env.SEED ?? 20261209) >>> 0;
Math.random = () => {
  rngSeed = (rngSeed * 1664525 + 1013904223) >>> 0;
  return rngSeed / 4294967296;
};

// ——— مدخلات وهمية ———
function makeInput(): Input & { setPressed: (c: string) => void } {
  const pressed = new Set<string>();
  const obj = {
    keysDown: new Set<string>(),
    mouseX: 0, mouseY: 0, ndcX: 0, ndcY: 0,
    leftClicked: false, rightClicked: false, middleClicked: false,
    middleDragDX: 0, middleDragDY: 0, wheelDelta: 0,
    isDown: (c: string) => obj.keysDown.has(c),
    wasPressed: (c: string) => pressed.has(c),
    moveVector: { x: 0, z: 0 },
    endFrame: () => pressed.clear(),
    setPressed: (c: string) => pressed.add(c),
  };
  return obj as unknown as Input & { setPressed: (c: string) => void };
}

const input = makeInput();
const world = new World('medium');
const fx = new Fx('medium');
const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 400);
camera.position.set(30, 40, 30);
camera.lookAt(0, 0, 0);

const game = new Game(world.scene, world, camera, input, fx);

// تسجيل الأحداث للتحقق
let victory = false;
let defeat = false;
let bossSeen = false;
bus.on('victory', () => { victory = true; });
bus.on('defeat', () => { defeat = true; });
bus.on('bossSpawn', () => { bossSeen = true; });

// WEAK=1 → سيناريو بلا أبراج لاختبار مسار خسارة النواة
const WEAK = process.env.WEAK === '1';

// ——— بناء دفاع قوي (رماد تجريبي للاختبار) ———
game.startBattle('easy');
game.ash = 99999;
const spotTypes = ['sniper', 'flame', 'frost', 'storm', 'sniper', 'flame', 'frost', 'storm', 'sniper', 'sniper', 'flame'] as const;
let built = 0;
if (!WEAK) {
  for (let i = 0; i < world.buildSpots.length && i < spotTypes.length; i++) {
    game.selectedSpot = world.buildSpots[i];
    const r = game.tryBuild(spotTypes[i]);
    if (r.ok) built++;
    else console.error('فشل البناء:', r.reason);
  }
  game.selectedSpot = null;

  // اختبار الترقية والبيع
  let upgrades = 0;
  for (const t of [...game.towers].slice(0, 4)) {
    game.selectedTower = t;
    if (game.tryUpgrade().ok) upgrades++;
    if (game.tryUpgrade().ok) upgrades++;
  }
  const soldBefore = game.towers.length;
  game.selectedTower = game.towers[game.towers.length - 1];
  const sellOk = game.trySell().ok;
  game.selectedTower = null;
  console.log(`✓ بُنيت ${built} برج، ${upgrades} ترقية، بيع: ${sellOk && game.towers.length === soldBefore - 1 ? 'نجح' : 'فشل'}`);

  if (built < 6) {
    console.error('✗ عدد الأبراج غير كافٍ للاختبار');
    process.exit(1);
  }
}

// ——— محاكاة الإطارات ———
const dt = 1 / 20; // خطوة ثابتة
const maxFrames = 60000;
let frame = 0;
let lastWave = 0;
let errors = 0;

const t0 = Date.now();
for (frame = 0; frame < maxFrames; frame++) {
  // مدخلات متنوعة: البطل يتحرك نحو أقرب تهديد للنواة (محاكاة لاعب)
  if (frame % 30 === 0) {
    let threat: { x: number; z: number } | null = null;
    let best = Infinity;
    for (const e of game.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.position.x, e.position.z);
      if (d < best) {
        best = d;
        threat = { x: e.position.x, z: e.position.z };
      }
    }
    if (threat) {
      const dx = threat.x - game.hero.position.x;
      const dz = threat.z - game.hero.position.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 3.5) {
        (input.moveVector as { x: number; z: number }).x = dx / d;
        (input.moveVector as { x: number; z: number }).z = dz / d;
      } else {
        (input.moveVector as { x: number; z: number }).x = 0;
        (input.moveVector as { x: number; z: number }).z = 0;
      }
    } else {
      (input.moveVector as { x: number; z: number }).x = 0;
      (input.moveVector as { x: number; z: number }).z = 0;
    }
  }
  if (frame % 40 === 0) input.leftClicked = true;
  if (frame % 700 === 0) input.setPressed('KeyQ');
  if (frame % 450 === 0) input.setPressed('KeyE');
  if (frame % 160 === 0) input.setPressed('ShiftLeft');
  if (frame % 900 === 0) input.setPressed('Space'); // استدعاء مبكر

  try {
    game.update(dt);
  } catch (err) {
    errors++;
    console.error(`✗ خطأ في الإطار ${frame} (الموجة ${game.wave}):`, err);
    if (errors > 3) break;
  }

  if (game.wave !== lastWave) {
    lastWave = game.wave;
    console.log(`  → الموجة ${game.wave}/${WAVES.length} — أعداء: ${game.enemies.length}, رماد: ${game.ash}, نواة: ${Math.round(game.keep.hp)}, بطل: lvl ${game.hero.level}`);
  }

  if (victory || defeat) break;

  input.endFrame();
}

const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`\n✓ انتهى في ${frame} إطاراً (${elapsed} ثانية)`);

// ——— التحقق ———
const problems: string[] = [];
if (errors > 0) problems.push(`${errors} أخطاء استثناء أثناء الحلقة`);
if (!victory && !defeat) problems.push('لم تصل المعركة إلى نتيجة (فوز/خسارة)');
if (WEAK && !defeat) problems.push('سيناريو الضعف: توقعت هزيمة سقوط النواة');
if (!WEAK && !victory) problems.push('سيناريو القوة: توقعت نصراً');
if (victory && !bossSeen) problems.push('فوز بدون ظهور الزعيم؟');
if (!WEAK && game.kills === 0) problems.push('لم يُقتل أي عدو');
if (!WEAK && built < 6) problems.push('بناء ناقص');
if (Number.isNaN(game.keep.hp)) problems.push('صحة النواة NaN');
if (game.hero.level < 1) problems.push('مستوى البطل غير صالح');

console.log('— النتيجة —');
console.log(`الحالة: ${victory ? 'نصر ✓' : defeat ? 'هزيمة (متوقعة مع بطل خامل)' : 'غير محسوم'}`);
console.log(`الموجة: ${game.wave}/${WAVES.length} | القتلى: ${game.kills} | الرماد المتبقي: ${game.ash}`);
console.log(`النواة: ${Math.round(game.keep.hp)}/${game.keep.maxHp} | البطل: مستوى ${game.hero.level}`);
console.log(`الزعماء ظهروا: ${bossSeen ? 'نعم' : 'لا'}`);

if (problems.length > 0) {
  console.error('\n✗ مشكلات:');
  for (const p of problems) console.error('  -', p);
  process.exit(1);
}
console.log('\n✓ كل الفحوصات نجحت');
process.exit(0);
