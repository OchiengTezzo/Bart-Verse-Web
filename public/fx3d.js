// Bart-Verse 3D layer. Purely visual: it never touches the app's data or buttons.
const root = document.documentElement;
const KEY = 'bv-fx';
const CDN = 'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models';

// Real, openly licensed product models. Put your own .glb files in public/models/
// and add them here (id = file name without .glb).
const PRODUCTS = [
  { id: 'SheenChair', label: 'Velvet chair', cat: 'Furniture', size: 2.7 },
  { id: 'MaterialsVariantsShoe', label: 'Sneaker', cat: 'Fashion', size: 2.6 },
  { id: 'BoomBox', label: 'Boom box', cat: 'Audio', size: 2.5 },
  { id: 'WaterBottle', label: 'Water bottle', cat: 'Home', size: 2.7 },
  { id: 'Lantern', label: 'Lantern', cat: 'Outdoors', size: 3.1 },
  { id: 'AntiqueCamera', label: 'Antique camera', cat: 'Cameras', size: 2.9 }
];

/* ---------- Page extras added by this file: product caption and model credits ---------- */
const style = document.createElement('style');
style.textContent = `
#bg3d-caption { position: fixed; right: 1rem; bottom: 1rem; z-index: 5; pointer-events: none;
  padding: .4rem .75rem; border-radius: 999px; background: rgb(5 11 14 / .6);
  border: 1px solid rgb(255 255 255 / .14); color: #fff; backdrop-filter: blur(8px);
  font: 500 .75rem "Plus Jakarta Sans", system-ui, sans-serif; opacity: 0; transition: opacity .4s; }
#bg3d-caption.show { opacity: 1; }
html:not(.fx) #bg3d-caption { display: none; }
`;
document.head.appendChild(style);

const caption = document.createElement('div');
caption.id = 'bg3d-caption';
caption.setAttribute('aria-hidden', 'true');
document.body.appendChild(caption);

document.querySelector('.site-footer')?.insertAdjacentHTML('beforeend',
  '<p style="font-size:.75rem;opacity:.7;max-width:48rem;margin:1rem auto 0">' +
  '3D product models from the Khronos glTF Sample Assets: Sheen Chair (Wayfair), Boom Box, Water Bottle ' +
  'and Lantern (Microsoft) and Antique Camera (UX3D), all CC0; Sneaker by Shopify, CC BY 4.0.</p>');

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

/* ---------- Click = a quick spin of the product ---------- */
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
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    engine = buildScene(THREE, RoomEnvironment, GLTFLoader);
    if (fxOn()) engine.start();
  } catch (err) {
    console.warn('The 3D scene could not load. The site still works normally.', err);
  } finally {
    loading = false;
  }
}

function buildScene(THREE, RoomEnvironment, GLTFLoader) {
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  // Lights
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const key = new THREE.PointLight(0x6fe0e8, 40, 30);
  key.position.set(-5, 4, 5);
  const warm = new THREE.PointLight(0xffb454, 35, 30);
  warm.position.set(5, -3, 4);
  scene.add(key, warm);

  // Hero: the featured product sits here, with a soft glow behind it
  const hero = new THREE.Group();
  scene.add(hero);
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

  // Background layer: small product copies and listing photos
  const field = new THREE.Group();
  scene.add(field);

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

  /* ----- Product models ----- */
  const loader = new GLTFLoader();
  const items = [];      // loaded hero products
  const floaters = [];   // small background copies
  let current = -1;
  let lastSwap = 0;

  function loadGLB(name) {
    // Looks in public/models first (fast, works offline), then falls back to the CDN.
    const urls = [`/models/${name}.glb`, `${CDN}/${name}/glTF-Binary/${name}.glb`];
    return new Promise((resolve, reject) => {
      const attempt = i => {
        if (i >= urls.length) { reject(new Error('Could not load model ' + name)); return; }
        loader.load(urls[i], resolve, undefined, () => attempt(i + 1));
      };
      attempt(0);
    });
  }

  function randomSpot() {
    let x, y;
    do { x = (Math.random() - 0.5) * 18; y = (Math.random() - 0.5) * 11; }
    while (x > 0.8 && x < 5.2 && Math.abs(y) < 3.2);   // keep the hero area clear
    return [x, y, -7 + Math.random() * 5.5];
  }

  function addFloater(holder) {
    const m = holder.clone(true);
    m.scale.multiplyScalar(0.3 + Math.random() * 0.3);
    const [x, y, z] = randomSpot();
    m.position.set(x, y, z);
    m.rotation.set(Math.random() * 0.8, Math.random() * 6, 0);
    m.userData = { speed: 0.3 + Math.random() * 0.5, phase: Math.random() * 10, baseY: y };
    field.add(m);
    floaters.push(m);
  }

  function showItem(i) {
    if (current >= 0) items[current].target = 0;
    current = i;
    items[i].target = 1;
    lastSwap = performance.now() / 1000;
    caption.textContent = `${items[i].meta.label} \u00b7 ${items[i].meta.cat}`;
  }

  function addProduct(meta, obj) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const dims = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    obj.position.sub(center);                         // centre the model on its own origin
    const holder = new THREE.Group();
    holder.add(obj);
    holder.scale.setScalar(meta.size / Math.max(dims.x, dims.y, dims.z));  // same visual size for every product
    const pivot = new THREE.Group();
    pivot.add(holder);
    pivot.visible = false;
    pivot.scale.setScalar(0.0001);
    hero.add(pivot);
    items.push({ pivot, meta, vis: 0, target: 0 });
    if (current === -1) showItem(items.length - 1);
    addFloater(holder);
    addFloater(holder);
  }

  let productsStarted = false;
  async function loadProducts() {
    if (productsStarted) return;
    productsStarted = true;
    const conn = navigator.connection;
    if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return;   // save data on slow links
    caption.textContent = 'Loading products...';
    for (const meta of PRODUCTS) {                    // one at a time so the connection is not flooded
      try {
        const gltf = await loadGLB(meta.id);
        addProduct(meta, gltf.scene);
      } catch (e) { console.warn(e.message); }
    }
    if (!items.length) caption.textContent = '';
  }

  /* ----- Real listing photos floating in the background ----- */
  const texLoader = new THREE.TextureLoader();
  const SLOTS = [[-6.2, 2.4, -3], [-5.4, -2.4, -4], [6.4, -3.2, -3.5], [-2.6, -4.6, -5], [5.6, 4.2, -4.5], [7.4, 0.8, -5]];
  const photoCards = new Map();   // image url -> { slot, mesh }

  function removeCard(entry) {
    if (!entry.mesh) return;
    field.remove(entry.mesh);
    entry.mesh.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
  }

  async function loadPhotos() {
    try {
      const res = await fetch('/api/listings');
      const list = (await res.json()).filter(l => l.image_url).slice(0, SLOTS.length);
      const wanted = new Set(list.map(l => l.image_url));
      for (const [url, entry] of [...photoCards]) {
        if (!wanted.has(url)) { removeCard(entry); photoCards.delete(url); }
      }
      for (const l of list) {
        if (photoCards.has(l.image_url)) continue;
        const used = new Set([...photoCards.values()].map(c => c.slot));
        const slot = SLOTS.findIndex((_, i) => !used.has(i));
        if (slot === -1) break;
        const entry = { slot, mesh: null };
        photoCards.set(l.image_url, entry);
        texLoader.load(l.image_url, tex => {
          if (photoCards.get(l.image_url) !== entry) { tex.dispose(); return; }
          tex.colorSpace = THREE.SRGBColorSpace;
          const aspect = Math.min(1.6, Math.max(0.7, tex.image.width / tex.image.height));
          const h = 1.5, w = h * aspect;
          const card = new THREE.Group();
          const back = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.12, h + 0.12),
            new THREE.MeshBasicMaterial({ color: 0x0b1418, transparent: true, opacity: 0.9 }));
          const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
          pic.position.z = 0.01;
          card.add(back, pic);
          const [x, y, z] = SLOTS[slot];
          card.position.set(x, y, z);
          card.userData = { phase: Math.random() * 10, baseY: y, baseX: x };
          field.add(card);
          entry.mesh = card;
        }, undefined, () => photoCards.delete(l.image_url));
      }
    } catch (e) { /* the photos are optional */ }
  }

  /* ----- Render loop ----- */
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  let raf = 0, running = false, scrollSmooth = 0, spinVel = 0, extraY = 0, lastPhotos = -1000;

  function frame() {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const t = performance.now() / 1000;
    scrollSmooth += (window.scrollY - scrollSmooth) * 0.08;
    const s = scrollSmooth;
    const wide = camera.aspect > 1.1;
    const k = Math.min(1, s / 700);               // 0 on the hero, 1 once you scroll past it
    const sway = Math.sin(s * 0.0014);

    // Featured product: beside the headline, then drifting and shrinking as you scroll
    const tx = wide ? 3.0 * (1 - k) + 3.4 * sway * k : 0;
    const ty = -0.2 - k * 0.6 + Math.sin(t * 0.8) * 0.12;
    const ts = (wide ? 1 : 0.7) * (1 - 0.45 * k);
    hero.position.x += (tx - hero.position.x) * 0.06;
    hero.position.y += (ty - hero.position.y) * 0.06;
    hero.scale.setScalar(hero.scale.x + (ts - hero.scale.x) * 0.06);

    spinVel *= 0.95;
    extraY += spinVel;
    hero.rotation.y = pointer.x * 0.5 + t * 0.25 + s * 0.0012 + extraY;
    hero.rotation.x = -pointer.y * 0.2 + Math.sin(t * 0.5) * 0.08;

    // Products spin in and shrink out when the featured item changes
    items.forEach(it => {
      it.vis += (it.target - it.vis) * 0.07;
      it.pivot.visible = it.vis > 0.01;
      it.pivot.scale.setScalar(Math.max(it.vis, 0.0001));
      it.pivot.rotation.y = (1 - it.vis) * -2.4;
    });
    if (items.length > 1 && t - lastSwap > 6.5) showItem((current + 1) % items.length);

    caption.classList.toggle('show', fxOn() && window.scrollY < 600 && !!caption.textContent);

    // Camera follows the cursor a little
    camera.position.x += (pointer.x * 0.6 - camera.position.x) * 0.04;
    camera.position.y += (-pointer.y * 0.4 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);

    // Background products and photos drift with the scroll
    field.position.y = s * 0.0035;
    floaters.forEach(m => {
      const d = m.userData;
      m.position.y = d.baseY + Math.sin(t * d.speed + d.phase) * 0.5;
      m.rotation.y += 0.006 * d.speed;
    });
    for (const entry of photoCards.values()) {
      if (!entry.mesh) continue;
      const d = entry.mesh.userData;
      entry.mesh.position.y = d.baseY + Math.sin(t * 0.6 + d.phase) * 0.25;
      entry.mesh.rotation.y = pointer.x * 0.35 - d.baseX * 0.03;
      entry.mesh.rotation.x = -pointer.y * 0.15;
    }
    dust.rotation.y = t * 0.02;
    dust.position.y = s * 0.002;

    if (t - lastPhotos > 45) { lastPhotos = t; loadPhotos(); }   // pick up newly listed photos

    renderer.render(scene, camera);
  }

  return {
    start() { if (running) return; running = true; resize(); loadProducts(); frame(); },
    stop() { running = false; cancelAnimationFrame(raf); caption.classList.remove('show'); },
    pulse() { spinVel += 0.22; }
  };
}

/* ---------- Header toggle and first start ---------- */
document.getElementById('fx-btn')?.addEventListener('click', () => setFx(!fxOn()));

let stored = null;
try { stored = localStorage.getItem(KEY); } catch (e) { /* ignore */ }
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
setFx(stored ? stored === 'on' : !reduceMotion);