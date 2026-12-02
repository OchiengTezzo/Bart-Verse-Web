// Bart-Verse 3D layer. Purely visual: it never touches the app's data or buttons.
const root = document.documentElement;
const KEY = 'bv-fx';
const TAU = Math.PI * 2;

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

/* ---------- Click = a quick spin of the products ---------- */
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

/* ---------- Screen artwork for the phone and laptop ---------- */
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

function drawUI(g, w, h) {
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#101a4a');
  bg.addColorStop(0.6, '#1d3aa8');
  bg.addColorStop(1, '#e8b84a');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.font = `bold ${Math.round(h * 0.05)}px Georgia`;
  g.fillText('Bart-Verse', w * 0.08, h * 0.1);
  const cols = w > h ? 3 : 2;
  const gap = w * 0.04;
  const tw = (w - gap * (cols + 1)) / cols;
  const th = tw * 0.8;
  for (let i = 0; i < cols * 2; i++) {
    const x = gap + (i % cols) * (tw + gap);
    const y = h * 0.18 + Math.floor(i / cols) * (th + gap);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    rr(g, x, y, tw, th, tw * 0.08); g.fill();
    g.fillStyle = 'rgba(232,184,74,0.9)';
    rr(g, x + tw * 0.08, y + th * 0.68, tw * 0.5, th * 0.09, th * 0.04); g.fill();
  }
}

function screenTexture(THREE, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  drawUI(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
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

  // Materials
  const M = {
    silver: new THREE.MeshPhysicalMaterial({ color: 0xcdd5e6, metalness: 1, roughness: 0.22, clearcoat: 0.5, envMapIntensity: 1.3 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x14161d, metalness: 0.7, roughness: 0.4, envMapIntensity: 1.1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x07102a, metalness: 0.1, roughness: 0.03, clearcoat: 1, envMapIntensity: 2 }),
    gold: new THREE.MeshPhysicalMaterial({ color: 0xe8b84a, metalness: 1, roughness: 0.22, envMapIntensity: 1.3 }),
    navy: new THREE.MeshStandardMaterial({ color: 0x1b2a6b, metalness: 0.6, roughness: 0.35, envMapIntensity: 1.2 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x0c0f1c, metalness: 0.1, roughness: 0.85 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x4f78ff, metalness: 0.85, roughness: 0.25, envMapIntensity: 1.2 })
  };

  /* ----- Product models, built from simple shapes ----- */
  function makePhone() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new RoundedBoxGeometry(0.95, 1.9, 0.11, 4, 0.12), M.silver));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.8),
      new THREE.MeshBasicMaterial({ map: screenTexture(THREE, 512, 1024), toneMapped: false }));
    screen.position.z = 0.057;
    g.add(screen);
    const island = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.44, 0.03, 3, 0.08), M.dark);
    island.position.set(-0.2, 0.66, -0.07);
    g.add(island);
    [[-0.3, 0.76], [-0.3, 0.56], [-0.1, 0.66]].forEach(([x, y]) => {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 32), M.glass);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(x, y, -0.095);
      g.add(lens);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.012, 10, 32), M.gold);
      ring.position.set(x, y, -0.09);
      g.add(ring);
    });
    return g;
  }

  function makeLaptop() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.08, 1.5, 3, 0.04), M.silver));
    const keys = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.6), M.dark);
    keys.rotation.x = -Math.PI / 2; keys.position.set(0, 0.042, -0.25); g.add(keys);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.45), M.dark);
    pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.042, 0.38); g.add(pad);
    const lid = new THREE.Group();
    lid.position.set(0, 0.04, -0.75);
    lid.rotation.x = -0.26;
    const shell = new THREE.Mesh(new RoundedBoxGeometry(2.2, 1.45, 0.06, 3, 0.03), M.silver);
    shell.position.y = 0.725;
    lid.add(shell);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 1.3),
      new THREE.MeshBasicMaterial({ map: screenTexture(THREE, 1024, 640), toneMapped: false }));
    screen.position.set(0, 0.725, 0.032);
    lid.add(screen);
    g.add(lid);
    return g;
  }

  function makeHeadphones() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 16, 64, Math.PI), M.navy));
    [-1, 1].forEach(side => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.2, 48), M.navy);
      cup.rotation.z = Math.PI / 2; cup.position.set(side * 0.86, 0, 0); g.add(cup);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.025, 12, 48), M.gold);
      ring.rotation.y = Math.PI / 2; ring.position.set(side * 0.97, 0, 0); g.add(ring);
      const pad = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.09, 16, 48), M.leather);
      pad.rotation.y = Math.PI / 2; pad.position.set(side * 0.74, 0, 0); g.add(pad);
    });
    return g;
  }

  function makeCamera() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.95, 0.6, 4, 0.09), M.dark));
    const top = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.14, 0.6, 3, 0.05), M.silver);
    top.position.y = 0.5; g.add(top);
    const hump = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.25, 0.35, 3, 0.06), M.dark);
    hump.position.set(0, 0.68, -0.05); g.add(hump);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 32), M.gold);
    dial.position.set(0.5, 0.6, 0); g.add(dial);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.45, 48), M.dark);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0.05, -0.02, 0.5); g.add(barrel);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 48), M.silver);
    rim.rotation.x = Math.PI / 2; rim.position.set(0.05, -0.02, 0.72); g.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.3, 48), M.glass);
    lens.position.set(0.05, -0.02, 0.775); g.add(lens);
    const gring = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.02, 12, 48), M.gold);
    gring.position.set(0.05, -0.02, 0.775); g.add(gring);
    const grip = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.9, 0.5, 3, 0.1), M.leather);
    grip.position.set(-0.62, -0.02, 0.12); g.add(grip);
    return g;
  }

  // The showcase: the four products, arranged together
  const showcase = new THREE.Group();
  scene.add(showcase);
  const laptop = makeLaptop();      laptop.position.set(0.1, -0.7, 0);     laptop.rotation.x = 0.12;
  const phone = makePhone();        phone.position.set(-1.9, 0.1, 0.9);    phone.rotation.z = 0.12;
  const headphones = makeHeadphones(); headphones.position.set(1.8, 1.25, -0.2);
  const cam = makeCamera();         cam.position.set(1.9, -1.2, 0.7);      cam.rotation.y = -0.3;
  const items = [
    { o: laptop, ph: 0 }, { o: phone, ph: 1.7 }, { o: headphones, ph: 3.1 }, { o: cam, ph: 4.4 }
  ];
  items.forEach(it => {
    it.y = it.o.position.y;
    it.ry = it.o.rotation.y;
    showcase.add(it.o);
  });

  // Soft glows behind the products
  function glowSprite(color0, color1, size) {
    const gc = document.createElement('canvas');
    gc.width = gc.height = 256;
    const g = gc.getContext('2d');
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, color0);
    grad.addColorStop(0.4, color1);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
    }));
    sp.scale.set(size, size, 1);
    return sp;
  }
  const blueGlow = glowSprite('rgba(110,140,255,0.5)', 'rgba(50,80,210,0.16)', 9);
  blueGlow.position.set(0, 0, -2);
  const goldGlow = glowSprite('rgba(255,200,90,0.35)', 'rgba(230,170,60,0.1)', 5);
  goldGlow.position.set(1.2, -0.8, -1.5);
  showcase.add(blueGlow, goldGlow);

  // Lights
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const key = new THREE.PointLight(0x7c9bff, 40, 30);
  key.position.set(-5, 4, 5);
  const warm = new THREE.PointLight(0xffc860, 35, 30);
  warm.position.set(5, -3, 4);
  scene.add(key, warm);

  // Real listing photos, floating around the products (they appear once listings have photos)
  const cards = [];
  const loader = new THREE.TextureLoader();
  fetch('/api/listings')
    .then(r => r.json())
    .then(list => {
      list.filter(l => l.image_url).slice(0, 6).forEach(l => {
        loader.load(l.image_url, tex => {
          tex.colorSpace = THREE.SRGBColorSpace;
          const a = tex.image.width / tex.image.height, pa = 4 / 3;
          if (a > pa) { tex.repeat.x = pa / a; tex.offset.x = (1 - tex.repeat.x) / 2; }
          else { tex.repeat.y = a / pa; tex.offset.y = (1 - tex.repeat.y) / 2; }
          const card = new THREE.Group();
          const frame = new THREE.Mesh(new RoundedBoxGeometry(1.5, 1.14, 0.05, 3, 0.04), M.gold);
          const pic = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.05),
            new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
          pic.position.z = 0.03;
          card.add(frame, pic);
          scene.add(card);
          cards.push(card);
        });
      });
    })
    .catch(() => { /* no photos: products only */ });

  // Floating shapes in the background
  const field = new THREE.Group();
  scene.add(field);
  const shapes = [
    new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.IcosahedronGeometry(0.34, 0),
    new THREE.OctahedronGeometry(0.38), new THREE.SphereGeometry(0.3, 24, 16)
  ];
  const mats = [M.blue, M.gold, M.silver];
  const floaters = [];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(shapes[i % shapes.length], mats[i % mats.length]);
    m.position.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 12, -8 + Math.random() * 5);
    m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    m.userData = { speed: 0.3 + Math.random() * 0.6, phase: Math.random() * 10, baseY: m.position.y };
    field.add(m);
    floaters.push(m);
  }

  // Glowing dust
  const COUNT = 450;
  const pos = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 24;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 16;
    pos[i * 3 + 2] = -8 + Math.random() * 10;
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(pg, new THREE.PointsMaterial({
    size: 0.04, color: 0xb9c8ff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending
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

    // The showcase sits beside the headline, then drifts and shrinks as you scroll
    const tx = wide ? 3.0 * (1 - k) + 3.4 * sway * k : 0;
    const ty = -0.1 - k * 0.6 + Math.sin(t * 0.8) * 0.1;
    const base = (wide ? 0.95 : 0.6) * (1 - 0.45 * k) * (cards.length ? 0.8 : 1);
    showcase.position.x += (tx - showcase.position.x) * 0.06;
    showcase.position.y += (ty - showcase.position.y) * 0.06;
    showcase.scale.setScalar(showcase.scale.x + (base - showcase.scale.x) * 0.06);

    // Click spins the products once, then they settle facing forward again
    spinVel *= 0.95;
    extraY += spinVel;
    extraY += (Math.round(extraY / TAU) * TAU - extraY) * 0.03;
    showcase.rotation.y = pointer.x * 0.35 + Math.sin(t * 0.3) * 0.25 + Math.sin(s * 0.002) * 0.4 + extraY;
    showcase.rotation.x = -pointer.y * 0.2;

    items.forEach(it => {
      it.o.position.y = it.y + Math.sin(t * 0.8 + it.ph) * 0.08;
      it.o.rotation.y = it.ry + Math.sin(t * 0.45 + it.ph) * 0.45;
    });

    // Photo cards orbit the products and face the viewer
    const n = cards.length;
    const sc = showcase.scale.x;
    cards.forEach((c, i) => {
      const a = (i / n) * TAU + t * 0.18;
      c.position.set(
        showcase.position.x + Math.cos(a) * 3.0 * sc,
        showcase.position.y + Math.sin(a * 1.3) * 0.5 * sc,
        Math.sin(a) * 1.6 - 0.5
      );
      c.scale.setScalar(sc * 0.95);
      c.lookAt(camera.position);
    });

    camera.position.x += (pointer.x * 0.6 - camera.position.x) * 0.04;
    camera.position.y += (-pointer.y * 0.4 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);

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