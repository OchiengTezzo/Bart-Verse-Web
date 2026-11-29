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

/* ---------- Click = the phone and laptop swap places ---------- */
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
    const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
    engine = buildScene(THREE, RoomEnvironment, RoundedBoxGeometry);
    if (fxOn()) engine.start();
  } catch (err) {
    console.warn('The 3D scene could not load. The site still works normally.', err);
  } finally {
    loading = false;
  }
}

function buildScene(THREE, RoomEnvironment, RoundedBoxGeometry) {
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  /* ---------- Materials ---------- */
  const M = {
    graphite: new THREE.MeshPhysicalMaterial({ color: 0x2a3238, metalness: 0.9, roughness: 0.28, clearcoat: 0.4, envMapIntensity: 1.2 }),
    silver: new THREE.MeshPhysicalMaterial({ color: 0xdfe9ee, metalness: 1, roughness: 0.18, clearcoat: 0.5, envMapIntensity: 1.3 }),
    gold: new THREE.MeshPhysicalMaterial({ color: 0xf0b24a, metalness: 1, roughness: 0.22, envMapIntensity: 1.3 }),
    teal: new THREE.MeshStandardMaterial({ color: 0x2fa8b5, metalness: 0.6, roughness: 0.3, envMapIntensity: 1.2 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x14181b, metalness: 0.05, roughness: 0.85 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x07161c, emissive: 0x1f8c99, emissiveIntensity: 0.7, metalness: 0.2, roughness: 0.2 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0a1822, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6 }),
    wood: new THREE.MeshStandardMaterial({ color: 0xb9803f, metalness: 0.05, roughness: 0.55 })
  };

  /* ---------- Small helpers ---------- */
  const rbox = (w, h, d, r, mat) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat);
  const cyl = (rt, rb, h, mat) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 32), mat);
  const ring = (r, tube, mat) => new THREE.Mesh(new THREE.TorusGeometry(r, tube, 14, 56), mat);
  const at = (mesh, x, y, z) => { mesh.position.set(x, y, z); return mesh; };
  const tube = (a, b, r, mat) => {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 10), mat);
    m.position.copy(va).add(vb).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    return m;
  };
  // Wrap a model so its middle sits at the origin
  const centred = (g, dx = 0, dy = 0, dz = 0) => { const w = new THREE.Group(); g.position.set(dx, dy, dz); w.add(g); return w; };

  /* ---------- Products (all built from simple shapes) ---------- */
  function phone() {
    const g = new THREE.Group();
    g.add(rbox(0.9, 1.8, 0.1, 0.12, M.graphite));
    g.add(at(rbox(0.8, 1.7, 0.02, 0.09, M.screen), 0, 0, 0.055));
    g.add(at(rbox(0.42, 0.46, 0.04, 0.08, M.rubber), -0.2, 0.62, -0.075));
    [[-0.28, 0.7], [-0.12, 0.54]].forEach(([x, y]) => {
      const lens = cyl(0.08, 0.08, 0.03, M.glass);
      lens.rotation.x = Math.PI / 2;
      g.add(at(lens, x, y, -0.1));
    });
    return g;
  }

  function laptop() {
    const g = new THREE.Group();
    g.add(rbox(2.0, 0.08, 1.35, 0.03, M.silver));
    const keys = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.7), M.rubber);
    keys.rotation.x = -Math.PI / 2;
    g.add(at(keys, 0, 0.042, -0.15));
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.35), M.graphite);
    pad.rotation.x = -Math.PI / 2;
    g.add(at(pad, 0, 0.042, 0.45));
    const lid = new THREE.Group();
    lid.position.set(0, 0.04, -0.675);
    lid.rotation.x = -0.28;
    lid.add(at(rbox(2.0, 1.3, 0.06, 0.03, M.silver), 0, 0.65, 0));
    lid.add(at(new THREE.Mesh(new THREE.PlaneGeometry(1.86, 1.14), M.screen), 0, 0.65, 0.032));
    g.add(lid);
    return centred(g, 0, -0.5, 0);
  }

  function headphones() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 16, 64, Math.PI), M.graphite));
    [-1, 1].forEach(s => {
      const cup = cyl(0.4, 0.4, 0.3, M.teal);
      cup.rotation.z = Math.PI / 2;
      g.add(at(cup, s * 0.9, -0.05, 0));
      const pad = cyl(0.36, 0.36, 0.1, M.rubber);
      pad.rotation.z = Math.PI / 2;
      g.add(at(pad, s * 0.74, -0.05, 0));
      const r = ring(0.3, 0.03, M.gold);
      r.rotation.y = Math.PI / 2;
      g.add(at(r, s * 1.06, -0.05, 0));
    });
    return centred(g, 0, -0.3, 0);
  }

  function dslr() {
    const g = new THREE.Group();
    g.add(rbox(1.5, 0.95, 0.7, 0.08, M.graphite));
    g.add(at(rbox(0.38, 0.95, 0.5, 0.1, M.rubber), 0.55, 0, 0.1));
    g.add(at(rbox(0.55, 0.28, 0.5, 0.06, M.graphite), 0, 0.6, -0.05));
    g.add(at(cyl(0.07, 0.07, 0.05, M.gold), 0.5, 0.52, 0));
    const barrel = cyl(0.4, 0.4, 0.55, M.graphite);
    barrel.rotation.x = Math.PI / 2;
    g.add(at(barrel, 0, 0, 0.62));
    g.add(at(ring(0.38, 0.03, M.gold), 0, 0, 0.9));
    const glassDisc = cyl(0.3, 0.3, 0.06, M.glass);
    glassDisc.rotation.x = Math.PI / 2;
    g.add(at(glassDisc, 0, 0, 0.9));
    return centred(g, 0, 0, -0.3);
  }

  function watch() {
    const g = new THREE.Group();
    g.add(ring(0.5, 0.07, M.silver));
    const face = cyl(0.5, 0.5, 0.1, M.screen);
    face.rotation.x = Math.PI / 2;
    g.add(face);
    g.add(at(rbox(0.04, 0.34, 0.02, 0.01, M.gold), 0, 0.15, 0.06));
    const minute = rbox(0.04, 0.26, 0.02, 0.01, M.gold);
    minute.rotation.z = -1.0;
    g.add(at(minute, 0.1, 0.05, 0.065));
    g.add(at(rbox(0.5, 0.8, 0.08, 0.04, M.rubber), 0, 0.95, -0.02));
    g.add(at(rbox(0.5, 0.8, 0.08, 0.04, M.rubber), 0, -0.95, -0.02));
    return g;
  }

  function bicycle() {
    const g = new THREE.Group();
    [-1.1, 1.1].forEach(x => {
      g.add(at(ring(0.8, 0.05, M.rubber), x, 0, 0));
      g.add(at(ring(0.73, 0.015, M.silver), x, 0, 0));
      g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), M.silver), x, 0, 0));
    });
    const R = [-1.1, 0, 0], F = [1.1, 0, 0], B = [-0.1, -0.05, 0];
    const S = [-0.4, 0.85, 0], H = [0.8, 0.78, 0], Hb = [0.88, 0.55, 0];
    [[R, B], [R, S], [B, S], [B, Hb], [S, H]].forEach(([a, b]) => g.add(tube(a, b, 0.035, M.gold)));
    g.add(tube(Hb, F, 0.03, M.silver));
    g.add(tube(H, [0.7, 0.95, 0], 0.03, M.silver));
    const bar = cyl(0.03, 0.03, 0.5, M.graphite);
    bar.rotation.x = Math.PI / 2;
    g.add(at(bar, 0.7, 0.95, 0));
    g.add(at(rbox(0.35, 0.07, 0.12, 0.03, M.rubber), -0.45, 0.92, 0));
    return centred(g, 0, 0.1, 0);
  }

  function chair() {
    const g = new THREE.Group();
    g.add(rbox(1.1, 0.12, 1.1, 0.04, M.wood));
    const back = rbox(1.1, 1.0, 0.1, 0.04, M.wood);
    back.rotation.x = -0.08;
    g.add(at(back, 0, 0.6, -0.5));
    [-0.45, 0.45].forEach(x => [-0.45, 0.45].forEach(z => g.add(at(cyl(0.05, 0.04, 0.9, M.graphite), x, -0.5, z))));
    return g;
  }

  function speaker() {
    const g = new THREE.Group();
    g.add(rbox(1.0, 1.6, 0.9, 0.1, M.graphite));
    g.add(at(ring(0.3, 0.035, M.silver), 0, -0.3, 0.46));
    const cone = cyl(0.28, 0.28, 0.06, M.rubber);
    cone.rotation.x = Math.PI / 2;
    g.add(at(cone, 0, -0.3, 0.455));
    const cap = cyl(0.1, 0.1, 0.08, M.silver);
    cap.rotation.x = Math.PI / 2;
    g.add(at(cap, 0, -0.3, 0.49));
    g.add(at(ring(0.13, 0.025, M.silver), 0, 0.4, 0.46));
    const tweeter = cyl(0.12, 0.12, 0.05, M.teal);
    tweeter.rotation.x = Math.PI / 2;
    g.add(at(tweeter, 0, 0.4, 0.46));
    return g;
  }

  /* ---------- Hero: a phone and a laptop swapping places ---------- */
  const hero = new THREE.Group();
  scene.add(hero);
  const pivot = new THREE.Group();
  hero.add(pivot);
  const heroPhone = phone();
  const heroLaptop = laptop();
  heroPhone.scale.setScalar(1.0);
  heroLaptop.scale.setScalar(0.95);
  const ORBIT_R = 1.8;
  heroPhone.position.x = -ORBIT_R;
  heroLaptop.position.x = ORBIT_R;
  pivot.add(heroPhone, heroLaptop);

  // Soft glow behind them
  const gc = document.createElement('canvas');
  gc.width = gc.height = 256;
  const g2 = gc.getContext('2d');
  const grad = g2.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(120,220,230,0.55)');
  grad.addColorStop(0.4, 'rgba(60,160,180,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g2.fillStyle = grad;
  g2.fillRect(0, 0, 256, 256);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
  }));
  glow.scale.set(9, 9, 1);
  glow.position.z = -1.5;
  hero.add(glow);

  /* ---------- Lights ---------- */
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const key = new THREE.PointLight(0x6fe0e8, 40, 30);
  key.position.set(-5, 4, 5);
  const warm = new THREE.PointLight(0xffb454, 35, 30);
  warm.position.set(5, -3, 4);
  scene.add(key, warm);

  /* ---------- Floating products in the background ---------- */
  const field = new THREE.Group();
  scene.add(field);
  const CATALOG = [
    { build: headphones, s: 0.7 }, { build: dslr, s: 0.6 }, { build: watch, s: 0.8 },
    { build: bicycle, s: 0.4 }, { build: chair, s: 0.6 }, { build: speaker, s: 0.6 },
    { build: phone, s: 0.7 }, { build: laptop, s: 0.6 }
  ];
  const protos = CATALOG.map(c => ({ model: c.build(), s: c.s }));
  const floaters = [];
  for (let i = 0; i < 16; i++) {
    const p = protos[i % protos.length];
    const m = p.model.clone();
    m.scale.setScalar(p.s * (0.9 + Math.random() * 0.4));
    m.position.set((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 12, -8 + Math.random() * 6);
    m.rotation.y = Math.random() * 6;
    m.userData = { speed: 0.3 + Math.random() * 0.6, phase: Math.random() * 10, baseY: m.position.y };
    field.add(m);
    floaters.push(m);
  }

  /* ---------- Glowing dust ---------- */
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

  let raf = 0, running = false, scrollSmooth = 0, orbit = 0, boost = 0;

  function frame() {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const t = performance.now() / 1000;
    scrollSmooth += (window.scrollY - scrollSmooth) * 0.08;
    const s = scrollSmooth;
    const wide = camera.aspect > 1.1;
    const k = Math.min(1, s / 700);               // 0 on the hero, 1 once you scroll past it
    const sway = Math.sin(s * 0.0014);

    // Hero pair: sits beside the headline, then drifts and shrinks as you scroll
    const tx = wide ? 3.0 * (1 - k) + 3.4 * sway * k : 0;
    const ty = -0.2 - k * 0.6 + Math.sin(t * 0.8) * 0.12;
    const ts = (wide ? 1 : 0.7) * (1 - 0.45 * k);
    hero.position.x += (tx - hero.position.x) * 0.06;
    hero.position.y += (ty - hero.position.y) * 0.06;
    hero.scale.setScalar(hero.scale.x + (ts - hero.scale.x) * 0.06);

    // The phone and the laptop slowly circle each other; a click makes them swap places
    orbit += 0.003 + boost;
    boost *= 0.95;
    pivot.rotation.y = orbit;
    heroPhone.rotation.y = -orbit * 0.7 + Math.sin(t * 0.6) * 0.15;
    heroLaptop.rotation.y = -orbit * 0.7 + Math.cos(t * 0.6) * 0.15;
    heroPhone.position.y = Math.sin(t * 1.1) * 0.12;
    heroLaptop.position.y = Math.cos(t * 1.1) * 0.12;
    hero.rotation.y += (pointer.x * 0.35 - hero.rotation.y) * 0.05;
    hero.rotation.x += (-pointer.y * 0.25 - hero.rotation.x) * 0.05;

    // Camera follows the cursor a little
    camera.position.x += (pointer.x * 0.6 - camera.position.x) * 0.04;
    camera.position.y += (-pointer.y * 0.4 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);

    // Background products drift, turn slowly and move with the scroll
    field.position.y = s * 0.0035;
    floaters.forEach(m => {
      const d = m.userData;
      m.position.y = d.baseY + Math.sin(t * d.speed + d.phase) * 0.5;
      m.rotation.y += 0.006 * d.speed;
      m.rotation.x = Math.sin(t * 0.3 + d.phase) * 0.25;
    });
    dust.rotation.y = t * 0.02;
    dust.position.y = s * 0.002;

    renderer.render(scene, camera);
  }

  return {
    start() { if (running) return; running = true; resize(); frame(); },
    stop() { running = false; cancelAnimationFrame(raf); },
    pulse() { boost = Math.min(boost + 0.13, 0.4); }
  };
}

/* ---------- Header toggle and first start ---------- */
document.getElementById('fx-btn')?.addEventListener('click', () => setFx(!fxOn()));

let stored = null;
try { stored = localStorage.getItem(KEY); } catch (e) { /* ignore */ }
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
setFx(stored ? stored === 'on' : !reduceMotion);