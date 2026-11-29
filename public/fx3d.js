// Bart-Verse 3D layer. Purely visual: it never touches the app's data or buttons.
const root = document.documentElement;
const KEY = 'bv-fx';

const canvasEl = document.createElement('canvas');
canvasEl.id = 'bg3d';
canvasEl.setAttribute('aria-hidden', 'true');
document.body.prepend(canvasEl);

const pointer = { x: 0, y: 0 };
window.addEventListener('pointermove', e => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
}, { passive: true });

let engine = null;
let loading = false;

const fxOn = () => root.classList.contains('fx');

function setFx(on) {
  root.classList.toggle('fx', on);
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* ignore */ }
  const btn = document.getElementById('fx-btn');
  if (btn) btn.textContent = on ? '3D: On' : '3D: Off';
  if (on) startScene(); else if (engine) engine.stop();
}

/* ---------- 3D tilt on listing cards ---------- */
if (window.matchMedia('(hover: hover)').matches) {
  document.addEventListener('mousemove', e => {
    if (!fxOn() || !e.target.closest) return;
    const card = e.target.closest('.listing');
    if (!card) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    card.style.setProperty('--ry', (x * 10).toFixed(2) + 'deg');
    card.style.setProperty('--rx', (-y * 10).toFixed(2) + 'deg');
  });
  document.addEventListener('mouseout', e => {
    if (!e.target.closest) return;
    const card = e.target.closest('.listing');
    if (card && !card.contains(e.relatedTarget)) {
      card.style.removeProperty('--rx');
      card.style.removeProperty('--ry');
    }
  });
}

/* ---------- Click = a quick spin of the rings ---------- */
document.addEventListener('click', e => {
  if (engine && e.target.closest && e.target.closest('button, .btn')) engine.pulse();
});

/* ---------- Load Three.js and start the scene ---------- */
async function startScene() {
  if (engine) { engine.start(); return; }
  if (loading) return;
  loading = true;
  try {
    const THREE = await import('three');
    const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
    engine = buildScene(THREE, RoomEnvironment);
    if (fxOn()) engine.start();
  } catch (err) {
    console.warn('The 3D scene could not load. The site still works normally.', err);
  } finally {
    loading = false;
  }
}

function buildScene(THREE, RoomEnvironment) {
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  // Materials
  const silver = new THREE.MeshPhysicalMaterial({ color: 0xdfe9ee, metalness: 1, roughness: 0.16, clearcoat: 0.6, envMapIntensity: 1.3 });
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xf0b24a, metalness: 1, roughness: 0.2, envMapIntensity: 1.3 });
  const teal = new THREE.MeshStandardMaterial({ color: 0x3fb8c4, metalness: 0.85, roughness: 0.25, envMapIntensity: 1.2 });

  // Hero: two linked rings, the "swap" symbol
  const hero = new THREE.Group();
  scene.add(hero);
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.24, 48, 140), silver);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.24, 48, 140), gold);
  ringA.position.x = -0.62;
  ringB.position.x = 0.62;
  ringB.rotation.x = Math.PI / 2;
  hero.add(ringA, ringB);

  // Soft glow behind the rings
  const gc = document.createElement('canvas');
  gc.width = gc.height = 256;
  const g = gc.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(120,220,230,0.55)');
  grad.addColorStop(0.4, 'rgba(60,160,180,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
  }));
  glow.scale.set(8, 8, 1);
  glow.position.z = -1.5;
  hero.add(glow);

  // Lights
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const key = new THREE.PointLight(0x6fe0e8, 40, 30);
  key.position.set(-5, 4, 5);
  const warm = new THREE.PointLight(0xffb454, 35, 30);
  warm.position.set(5, -3, 4);
  scene.add(key, warm);

  // Floating "goods" drifting in the background
  const field = new THREE.Group();
  scene.add(field);
  const shapes = [
    new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.IcosahedronGeometry(0.34, 0),
    new THREE.OctahedronGeometry(0.38), new THREE.TorusKnotGeometry(0.26, 0.08, 80, 12),
    new THREE.SphereGeometry(0.3, 24, 16)
  ];
  const mats = [teal, gold, silver];
  const floaters = [];
  for (let i = 0; i < 22; i++) {
    const m = new THREE.Mesh(shapes[i % shapes.length], mats[i % mats.length]);
    m.position.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 12, -7 + Math.random() * 6);
    m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    m.userData = { speed: 0.3 + Math.random() * 0.6, phase: Math.random() * 10, baseY: m.position.y };
    field.add(m);
    floaters.push(m);
  }

  // Glowing dust
  const COUNT = 500;
  const pos = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 24;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 16;
    pos[i * 3 + 2] = -8 + Math.random() * 10;
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(pg, new THREE.PointsMaterial({
    size: 0.04, color: 0x9fe8ee, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  scene.add(dust);

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  let raf = 0, running = false, scrollSmooth = 0, spinVel = 0, extraY = 0;

  function frame() {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const t = performance.now() / 1000;
    scrollSmooth += (window.scrollY - scrollSmooth) * 0.08;
    const s = scrollSmooth;
    const wide = camera.aspect > 1.1;
    const k = Math.min(1, s / 700);               // 0 on the hero, 1 once you scroll past it
    const sway = Math.sin(s * 0.0014);

    // Rings: sit beside the headline, then drift and shrink as you scroll
    const tx = wide ? 3.0 * (1 - k) + 3.4 * sway * k : 0;
    const ty = -0.2 - k * 0.6 + Math.sin(t * 0.8) * 0.12;
    const ts = (wide ? 1 : 0.7) * (1 - 0.45 * k);
    hero.position.x += (tx - hero.position.x) * 0.06;
    hero.position.y += (ty - hero.position.y) * 0.06;
    hero.scale.setScalar(hero.scale.x + (ts - hero.scale.x) * 0.06);

    spinVel *= 0.95;
    extraY += spinVel;
    hero.rotation.y = pointer.x * 0.5 + t * 0.25 + s * 0.0012 + extraY;
    hero.rotation.x = -pointer.y * 0.35 + Math.sin(t * 0.5) * 0.12;

    // Camera follows the cursor a little
    camera.position.x += (pointer.x * 0.6 - camera.position.x) * 0.04;
    camera.position.y += (-pointer.y * 0.4 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);

    // Background goods drift, spin and move with the scroll
    field.position.y = s * 0.0035;
    floaters.forEach(m => {
      const d = m.userData;
      m.position.y = d.baseY + Math.sin(t * d.speed + d.phase) * 0.5;
      m.rotation.x += 0.004 * d.speed;
      m.rotation.y += 0.006 * d.speed;
    });
    dust.rotation.y = t * 0.02;
    dust.position.y = s * 0.002;

    renderer.render(scene, camera);
  }

  return {
    start() { if (running) return; running = true; resize(); frame(); },
    stop() { running = false; cancelAnimationFrame(raf); },
    pulse() { spinVel += 0.22; }
  };
}

/* ---------- Header toggle and first start ---------- */
document.getElementById('fx-btn')?.addEventListener('click', () => setFx(!fxOn()));

let stored = null;
try { stored = localStorage.getItem(KEY); } catch (e) { /* ignore */ }
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
setFx(stored ? stored === 'on' : !reduceMotion);