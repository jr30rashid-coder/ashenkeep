/** نقطة الدخول: الإعداد، حلقة اللعبة، الربط بين الأنظمة */

import * as THREE from 'three';
import './style.css';
import { Input } from './core/input';
import { audio } from './audio/audio';
import { Fx } from './fx/fx';
import { Game } from './game/game';
import { UI } from './ui/ui';
import { CameraRig, KEEP_POS, World } from './world/world';
import type { QualityLevel } from './core/types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

// ——— المُصيّر ———
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

// ——— العالم والكاميرا ———
const input = new Input(canvas);
const initialQuality: QualityLevel = 'medium';
const world = new World(initialQuality);
const fx = new Fx(initialQuality);
const rig = new CameraRig(window.innerWidth / window.innerHeight);
const game = new Game(world.scene, world, rig.camera, input, fx);

// اهتزاز الكاميرا
game.onShake = (amount) => {
  rig.addShake(amount);
};

// ——— الجودة ———
function applyQuality(q: QualityLevel): void {
  const dpr = window.devicePixelRatio || 1;
  const ratio = q === 'low' ? 1 : q === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = q === 'high';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const moon = world.scene.userData['moon'] as THREE.DirectionalLight | undefined;
  if (moon) {
    moon.castShadow = q === 'high';
    moon.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
    moon.shadow.needsUpdate = true;
  }
  world.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
      else if (m) m.needsUpdate = true;
    }
  });
}
applyQuality(initialQuality);

// ——— الواجهة ———
const ui = new UI(uiRoot, game, {
  applyQuality,
  startBattle: (d) => {
    game.startBattle(d);
    rig.autoOrbit = false;
    rig.setFollow(true);
  },
});

// ——— أول تفاعل يفتح الصوت ———
const unlockOnce = () => {
  audio.unlock();
  window.removeEventListener('pointerdown', unlockOnce);
  window.removeEventListener('keydown', unlockOnce);
};
window.addEventListener('pointerdown', unlockOnce);
window.addEventListener('keydown', unlockOnce);

// ——— أزرار لمسافة الاستدعاء المبكر ———
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') ui.escape();
});

// ——— تغيير الحجم ———
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  rig.resize(w / h);
});

// ——— حلقة اللعبة —───
let last = performance.now();
const keepTarget = KEEP_POS.clone();

function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  // إدخال الكاميرا (التحريك بالزر الأوسط في المعركة فقط)
  const inMenu = game.phase === 'menu';
  rig.handleInput(
    input.wheelDelta,
    inMenu ? 0 : input.middleDragDX,
    inMenu ? 0 : input.middleDragDY,
  );

  // منطق اللعبة
  game.update(dt);

  // تتبع الكاميرا
  rig.autoOrbit = inMenu;
  if (inMenu) {
    rig.follow(keepTarget);
  } else {
    rig.follow(game.hero.position);
  }
  rig.update(dt);

  // الواجهة
  ui.update();

  renderer.render(world.scene, rig.camera);
  input.endFrame();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
