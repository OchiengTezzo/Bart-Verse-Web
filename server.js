require('dotenv').config();

const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const app = express();

// ---------- Storage (on the host, DATA_DIR points at the persistent disk) ----------
const DATA_DIR = process.env.DATA_DIR || '.';
fs.mkdirSync(DATA_DIR, { recursive: true });
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'database.db'));

// ---------- Database ----------
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  contact TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('sell','barter','both')),
  value REAL NOT NULL CHECK (value > 0),
  wants TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_a INTEGER NOT NULL,
  listing_b INTEGER NOT NULL,
  from_user INTEGER NOT NULL,
  to_user INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  fee_from REAL NOT NULL,
  fee_to REAL NOT NULL,
  fee_paid_from INTEGER NOT NULL DEFAULT 0,
  fee_paid_to INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  offer_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  phone TEXT NOT NULL,
  checkout_request_id TEXT UNIQUE,
  merchant_request_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed')),
  receipt TEXT,
  result_desc TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

// Add newer columns if they are not there yet
for (const col of ["condition TEXT NOT NULL DEFAULT 'good'", 'location TEXT', 'image_url TEXT',
                   'county TEXT', 'sub_county TEXT', 'locality TEXT', 'sub_location TEXT']) {
  try { db.exec(`ALTER TABLE listings ADD COLUMN ${col}`); } catch (e) { /* already added */ }
}
for (const col of ['avatar_url TEXT', 'bio TEXT', 'county TEXT', 'sub_county TEXT',
                   'locality TEXT', 'sub_location TEXT',
                   'show_photo INTEGER NOT NULL DEFAULT 1',
                   'notify_matches INTEGER NOT NULL DEFAULT 1',
                   'notify_offers INTEGER NOT NULL DEFAULT 1',
                   'notify_payments INTEGER NOT NULL DEFAULT 1']) {
  try { db.exec(`ALTER TABLE users ADD COLUMN ${col}`); } catch (e) { /* already added */ }
}

// Convert listings made with the old condition names to the new ones (safe to repeat)
db.exec(`UPDATE listings SET condition = CASE condition
  WHEN 'new' THEN '100' WHEN 'like_new' THEN '75' WHEN 'good' THEN '50' WHEN 'fair' THEN 'second_hand'
  ELSE condition END`);

// ---------- Middleware ----------
app.set('trust proxy', 1);
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET)
  throw new Error('Set SESSION_SECRET before running in production');

app.use(express.json({ limit: '3mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-secret-before-going-live',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' }
}));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(path.join(__dirname, 'public')));

function requireLogin(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Please log in first' });
  next();
}

const clean = (v, max = 80) => String(v || '').trim().slice(0, max);

// ---------- Accounts ----------
app.post('/api/signup', (req, res) => {
  const { name, email, password, contact } = req.body;
  if (!name || !email || !password || !contact)
    return res.status(400).json({ error: 'All fields are required' });
  if (!email.includes('@')) return res.status(400).json({ error: 'Enter a valid email' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  try {
    const hash = bcrypt.hashSync(password, 10);
    const result = db.prepare(
      'INSERT INTO users (name, email, password_hash, contact) VALUES (?, ?, ?, ?)'
    ).run(name.trim(), email.trim().toLowerCase(), hash, contact.trim());
    req.session.userId = Number(result.lastInsertRowid);
    res.status(201).json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: 'That email is already registered' });
  }
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?')
    .get((email || '').trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password || '', user.password_hash))
    return res.status(400).json({ error: 'Wrong email or password' });
  req.session.userId = user.id;
  res.json({ ok: true });
});

// Logging out destroys the session on the server and clears the cookie
app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

app.get('/api/me', (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = db.prepare('SELECT id, name, email, avatar_url, county FROM users WHERE id = ?')
    .get(req.session.userId);
  res.json({ user: user || null });
});

// ---------- Account settings ----------
app.get('/api/settings', requireLogin, (req, res) => {
  const s = db.prepare(`SELECT show_photo, notify_matches, notify_offers, notify_payments
                        FROM users WHERE id = ?`).get(req.session.userId);
  res.json(s);
});

app.put('/api/settings', requireLogin, (req, res) => {
  const flag = v => (v ? 1 : 0);
  const b = req.body || {};
  db.prepare(`UPDATE users SET show_photo = ?, notify_matches = ?, notify_offers = ?, notify_payments = ?
              WHERE id = ?`)
    .run(flag(b.show_photo), flag(b.notify_matches), flag(b.notify_offers), flag(b.notify_payments),
         req.session.userId);
  res.json({ ok: true });
});

app.post('/api/account/password', requireLogin, (req, res) => {
  const { old_password, new_password } = req.body || {};
  if (!old_password || !new_password)
    return res.status(400).json({ error: 'Enter your old and new password' });
  if (String(new_password).length < 8)
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  const u = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.session.userId);
  if (!u || !bcrypt.compareSync(String(old_password), u.password_hash))
    return res.status(400).json({ error: 'Your old password is not correct' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(bcrypt.hashSync(String(new_password), 10), req.session.userId);
  res.json({ ok: true });
});

app.post('/api/account/email', requireLogin, (req, res) => {
  const email = clean(req.body && req.body.email, 120).toLowerCase();
  const password = String((req.body && req.body.password) || '');
  if (!email.includes('@')) return res.status(400).json({ error: 'Enter a valid email' });
  const u = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.session.userId);
  if (!u || !bcrypt.compareSync(password, u.password_hash))
    return res.status(400).json({ error: 'Your password is not correct' });
  try {
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, req.session.userId);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: 'That email is already in use' });
  }
});

// ---------- Kenya locations ----------
// Read from data/kenya-locations.json (built by scripts/build-locations.mjs).
// If the file is missing, the 47 counties are still available.
const FALLBACK_COUNTIES = ['Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa',
  'Homa Bay', 'Isiolo', 'Kajiado', 'Kakamega', 'Kericho', 'Kiambu', 'Kilifi', 'Kirinyaga', 'Kisii',
  'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu', 'Machakos', 'Makueni', 'Mandera', 'Marsabit', 'Meru',
  'Migori', 'Mombasa', "Murang'a", 'Nairobi', 'Nakuru', 'Nandi', 'Narok', 'Nyamira', 'Nyandarua', 'Nyeri',
  'Samburu', 'Siaya', 'Taita-Taveta', 'Tana River', 'Tharaka-Nithi', 'Trans-Nzoia', 'Turkana',
  'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot'];
let LOCATIONS = { counties: FALLBACK_COUNTIES.map(name => ({ name, subCounties: [], localities: [] })) };
try {
  const loaded = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'kenya-locations.json'), 'utf8'));
  if (loaded && Array.isArray(loaded.counties) && loaded.counties.length) LOCATIONS = loaded;
} catch (e) { /* no file yet: the 47 counties are still available */ }
const COUNTY_NAMES = new Set(LOCATIONS.counties.map(c => c.name));

app.get('/api/locations', (req, res) => res.json(LOCATIONS));

// ---------- Photos ----------
// Saves an uploaded JPEG (sent as a data URL) into the uploads folder and returns its web path.
function saveImage(dataUrl) {
  const prefix = 'data:image/jpeg;base64,';
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix)) return null;
  const buf = Buffer.from(dataUrl.slice(prefix.length), 'base64');
  if (buf.length > 2 * 1024 * 1024) return null;
  if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) return null; // must really be a JPEG
  const name = `${crypto.randomUUID()}.jpg`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return `/uploads/${name}`;
}

// ---------- Listings ----------
const CONDITIONS = ['100', '75', '50', 'second_hand', 'old'];

// Note: contact details are deliberately NOT returned here.
// A user who turned off "show my profile photo" appears without a photo.
app.get('/api/listings', (req, res) => {
  const rows = db.prepare(`
    SELECT l.id, l.user_id, l.title, l.description, l.category, l.type,
           l.value, l.wants, l.condition, l.location, l.county, l.sub_county, l.locality, l.sub_location,
           l.image_url, l.created_at, u.name AS owner_name,
           CASE WHEN u.show_photo = 1 THEN u.avatar_url END AS owner_avatar
    FROM listings l JOIN users u ON u.id = l.user_id
    WHERE l.status = 'active'
    ORDER BY l.id DESC
  `).all();
  res.json(rows.map(r => ({ ...r, mine: r.user_id === req.session.userId })));
});

// Create a listing: the type is Barter (Trade-in) or Sell
app.post('/api/listings', requireLogin, (req, res) => {
  const { title, description, category, type, value, wants, condition, image } = req.body;
  const v = Number(value);
  if (!title || !category || !['sell', 'barter'].includes(type) || !(v > 0))
    return res.status(400).json({ error: 'Title, category, type and a value above 0 are required' });
  if (type === 'barter' && !wants)
    return res.status(400).json({ error: 'Say what you want in return for the trade-in' });
  if (!CONDITIONS.includes(condition))
    return res.status(400).json({ error: 'Choose the item condition' });
  const county = clean(req.body.county);
  if (!COUNTY_NAMES.has(county)) return res.status(400).json({ error: 'Choose the county' });
  const subCounty = clean(req.body.sub_county);
  const locality = clean(req.body.locality);
  const subLocation = clean(req.body.sub_location);
  let imageUrl = null;
  if (image) {
    imageUrl = saveImage(image);
    if (!imageUrl) return res.status(400).json({ error: 'The photo must be a JPEG under 2 MB' });
  }
  const display = [subLocation, locality, subCounty, county].filter(Boolean).join(', ');
  db.prepare(`INSERT INTO listings
      (user_id, title, description, category, type, value, wants, condition, location, image_url,
       county, sub_county, locality, sub_location)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(req.session.userId, title.trim(), (description || '').trim(), category.trim(), type, v,
         (wants || '').trim(), condition, display, imageUrl, county, subCounty, locality, subLocation);
  res.status(201).json({ ok: true });
});

app.delete('/api/listings/:id', requireLogin, (req, res) => {
  db.prepare(`UPDATE listings SET status = 'removed' WHERE id = ? AND user_id = ?`)
    .run(Number(req.params.id), req.session.userId);
  res.json({ ok: true });
});

// ---------- Profile ----------
app.get('/api/profile', requireLogin, (req, res) => {
  const u = db.prepare(`SELECT id, name, email, contact, bio, avatar_url, county, sub_county,
                               locality, sub_location, created_at
                        FROM users WHERE id = ?`).get(req.session.userId);
  res.json(u);
});

app.put('/api/profile', requireLogin, (req, res) => {
  const name = clean(req.body.name, 60);
  const contact = clean(req.body.contact, 100);
  const bio = clean(req.body.bio, 300);
  if (!name || !contact) return res.status(400).json({ error: 'Name and contact are required' });
  const county = clean(req.body.county);
  if (county && !COUNTY_NAMES.has(county)) return res.status(400).json({ error: 'Choose a valid county' });
  db.prepare(`UPDATE users SET name = ?, contact = ?, bio = ?, county = ?, sub_county = ?,
                               locality = ?, sub_location = ? WHERE id = ?`)
    .run(name, contact, bio, county,
         county ? clean(req.body.sub_county) : '',
         county ? clean(req.body.locality) : '',
         county ? clean(req.body.sub_location) : '',
         req.session.userId);
  res.json({ ok: true });
});

app.post('/api/profile/avatar', requireLogin, (req, res) => {
  const url = saveImage(req.body.image);
  if (!url) return res.status(400).json({ error: 'The photo must be a JPEG under 2 MB' });
  const old = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(req.session.userId);
  db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(url, req.session.userId);
  if (old && old.avatar_url && old.avatar_url.startsWith('/uploads/'))
    fs.unlink(path.join(UPLOAD_DIR, path.basename(old.avatar_url)), () => {});
  res.json({ ok: true, avatar_url: url });
});

// ---------- Matching ----------
const MATCH_TOLERANCE = 0.07; // values must be within 7% of each other
const STOP = new Set(['the', 'and', 'for', 'with', 'new', 'old', 'any', 'some',
  'good', 'want', 'need', 'looking', 'item', 'items', 'used']);

function words(text) {
  const found = String(text || '').toLowerCase().match(/[a-z0-9]+/g) || [];
  return found
    .map(w => (w.endsWith('ss') ? w : w.replace(/s$/, '')))
    .filter(w => w.length >= 3 && !STOP.has(w));
}

function offerWords(l) {
  return words(`${l.title} ${l.category} ${l.description}`);
}

function overlaps(a, b) {
  const set = new Set(b);
  return a.some(w => set.has(w));
}

function valuesMatch(v1, v2) {
  return Math.abs(v1 - v2) / Math.max(v1, v2) <= MATCH_TOLERANCE;
}

// How close two listings are: 0 same location, 1 same sub-county, 2 same county, 3 different area
const norm = s => String(s || '').trim().toLowerCase();
function proximity(a, b) {
  if (!a.county || norm(a.county) !== norm(b.county)) return 3;
  if (a.locality && norm(a.locality) === norm(b.locality)) return 0;
  if (a.sub_county && norm(a.sub_county) === norm(b.sub_county)) return 1;
  return 2;
}
const WITHIN = { locality: 0, sub_county: 1, county: 2 };

app.get('/api/matches', requireLogin, (req, res) => {
  const all = db.prepare(`
    SELECT l.id, l.user_id, l.title, l.description, l.category, l.type, l.value, l.wants,
           l.location, l.county, l.sub_county, l.locality,
           u.name AS owner_name,
           CASE WHEN u.show_photo = 1 THEN u.avatar_url END AS owner_avatar
    FROM listings l JOIN users u ON u.id = l.user_id
    WHERE l.status = 'active' AND l.type IN ('barter', 'both')
  `).all();
  const mine = all.filter(l => l.user_id === req.session.userId);
  const others = all.filter(l => l.user_id !== req.session.userId);
  const limit = Object.hasOwn(WITHIN, req.query.within) ? WITHIN[req.query.within] : undefined;
  const results = [];
  for (const a of mine) {
    for (const b of others) {
      if (!valuesMatch(a.value, b.value)) continue;
      if (!overlaps(words(a.wants), offerWords(b))) continue;
      if (!overlaps(words(b.wants), offerWords(a))) continue;
      const rank = proximity(a, b);
      if (limit !== undefined && rank > limit) continue;
      results.push({
        mine: { id: a.id, title: a.title, value: a.value, location: a.location },
        theirs: {
          id: b.id, title: b.title, value: b.value, location: b.location,
          owner_name: b.owner_name, owner_avatar: b.owner_avatar
        },
        diff_percent: Math.round(Math.abs(a.value - b.value) / Math.max(a.value, b.value) * 1000) / 10,
        proximity: rank
      });
    }
  }
  // Nearest first, then the closest values
  results.sort((x, y) => x.proximity - y.proximity || x.diff_percent - y.diff_percent);
  res.json(results);
});

// ---------- Offers and fees ----------
const FEE_RATE = 0.05; // each side pays 5% of its own item's value
const fee = v => Math.round(v * FEE_RATE * 100) / 100;

app.post('/api/offers', requireLogin, (req, res) => {
  const me = req.session.userId;
  const get = db.prepare(
    `SELECT * FROM listings WHERE id = ? AND status = 'active' AND type IN ('barter','both')`);
  const a = get.get(Number(req.body.my_listing));
  const b = get.get(Number(req.body.their_listing));
  if (!a || !b || a.user_id !== me || b.user_id === me)
    return res.status(400).json({ error: 'Those listings cannot be matched' });
  if (!valuesMatch(a.value, b.value) ||
      !overlaps(words(a.wants), offerWords(b)) ||
      !overlaps(words(b.wants), offerWords(a)))
    return res.status(400).json({ error: 'These listings are not a match' });
  const exists = db.prepare(`SELECT id FROM offers WHERE status IN ('pending','accepted')
    AND ((listing_a = ? AND listing_b = ?) OR (listing_a = ? AND listing_b = ?))`)
    .get(a.id, b.id, b.id, a.id);
  if (exists) return res.status(400).json({ error: 'An offer for this pair already exists' });
  db.prepare(`INSERT INTO offers (listing_a, listing_b, from_user, to_user, fee_from, fee_to)
              VALUES (?, ?, ?, ?, ?, ?)`)
    .run(a.id, b.id, me, b.user_id, fee(a.value), fee(b.value));
  res.status(201).json({ ok: true });
});

app.get('/api/offers', requireLogin, (req, res) => {
  const me = req.session.userId;
  const rows = db.prepare(`
    SELECT o.*, la.title AS a_title, la.value AS a_value,
           lb.title AS b_title, lb.value AS b_value,
           ua.name AS from_name, ua.contact AS from_contact,
           CASE WHEN ua.show_photo = 1 THEN ua.avatar_url END AS from_avatar,
           ub.name AS to_name, ub.contact AS to_contact,
           CASE WHEN ub.show_photo = 1 THEN ub.avatar_url END AS to_avatar
    FROM offers o
    JOIN listings la ON la.id = o.listing_a
    JOIN listings lb ON lb.id = o.listing_b
    JOIN users ua ON ua.id = o.from_user
    JOIN users ub ON ub.id = o.to_user
    WHERE o.from_user = ? OR o.to_user = ?
    ORDER BY o.id DESC
  `).all(me, me);
  res.json(rows.map(o => {
    const sent = o.from_user === me;
    const bothPaid = o.fee_paid_from && o.fee_paid_to;
    return {
      id: o.id,
      status: o.status,
      direction: sent ? 'sent' : 'received',
      other_name: sent ? o.to_name : o.from_name,
      other_avatar: sent ? o.to_avatar : o.from_avatar,
      my_title: sent ? o.a_title : o.b_title,
      my_value: sent ? o.a_value : o.b_value,
      their_title: sent ? o.b_title : o.a_title,
      their_value: sent ? o.b_value : o.a_value,
      my_fee: sent ? o.fee_from : o.fee_to,
      i_paid: !!(sent ? o.fee_paid_from : o.fee_paid_to),
      they_paid: !!(sent ? o.fee_paid_to : o.fee_paid_from),
      // The other person's contact is sent ONLY when both fees are paid.
      contact: bothPaid ? (sent ? o.to_contact : o.from_contact) : null
    };
  }));
});

app.post('/api/offers/:id/respond', requireLogin, (req, res) => {
  const me = req.session.userId;
  const o = db.prepare(`SELECT * FROM offers WHERE id = ? AND to_user = ? AND status = 'pending'`)
    .get(Number(req.params.id), me);
  if (!o) return res.status(404).json({ error: 'Offer not found' });
  if (req.body.action === 'decline') {
    db.prepare(`UPDATE offers SET status = 'declined' WHERE id = ?`).run(o.id);
    return res.json({ ok: true });
  }
  if (req.body.action !== 'accept') return res.status(400).json({ error: 'Unknown action' });
  const active = db.prepare(`SELECT COUNT(*) AS n FROM listings
                             WHERE id IN (?, ?) AND status = 'active'`).get(o.listing_a, o.listing_b);
  if (active.n !== 2) return res.status(400).json({ error: 'One of the listings is no longer available' });
  const busy = db.prepare(`SELECT id FROM offers WHERE status = 'accepted' AND id != ?
    AND (listing_a IN (?, ?) OR listing_b IN (?, ?))`)
    .get(o.id, o.listing_a, o.listing_b, o.listing_a, o.listing_b);
  if (busy) return res.status(400).json({ error: 'One of the listings is already in an accepted deal' });
  db.prepare(`UPDATE offers SET status = 'accepted' WHERE id = ?`).run(o.id);
  res.json({ ok: true });
});

// ---------- M-Pesa (Daraja STK Push) ----------
const MPESA_BASE = process.env.MPESA_ENV === 'production'
  ? 'https://api.safaricom.co.ke'
  : 'https://sandbox.safaricom.co.ke';

async function mpesaToken() {
  const auth = Buffer.from(
    `${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`).toString('base64');
  const r = await fetch(`${MPESA_BASE}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${auth}` } });
  if (!r.ok) throw new Error('Could not get M-Pesa token');
  return (await r.json()).access_token;
}

function mpesaTimestamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
         `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function mpesaPassword(timestamp) {
  return Buffer.from(
    `${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${timestamp}`).toString('base64');
}

function normalisePhone(input) {
  let s = String(input || '').replace(/[^0-9]/g, '');
  if (s.startsWith('0')) s = '254' + s.slice(1);
  else if (s.startsWith('7') || s.startsWith('1')) s = '254' + s;
  return /^254[17]\d{8}$/.test(s) ? s : null;
}

// Marks one side's fee as paid; when both sides have paid, the listings leave the site.
function settle(p, receipt) {
  db.prepare(`UPDATE payments SET status = 'paid', receipt = ? WHERE id = ?`)
    .run(receipt || null, p.id);
  const o = db.prepare('SELECT * FROM offers WHERE id = ?').get(p.offer_id);
  const col = o.from_user === p.user_id ? 'fee_paid_from' : 'fee_paid_to';
  db.prepare(`UPDATE offers SET ${col} = 1 WHERE id = ?`).run(o.id);
  const after = db.prepare('SELECT * FROM offers WHERE id = ?').get(o.id);
  if (after.fee_paid_from && after.fee_paid_to)
    db.prepare(`UPDATE listings SET status = 'traded' WHERE id IN (?, ?)`)
      .run(o.listing_a, o.listing_b);
}

// Asks Safaricom directly whether a payment went through, so a fake callback cannot fool us.
async function verifyPayment(p, receipt) {
  if (p.status !== 'pending') return p.status;
  const token = await mpesaToken();
  const timestamp = mpesaTimestamp();
  const r = await fetch(`${MPESA_BASE}/mpesa/stkpushquery/v1/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: process.env.MPESA_SHORTCODE,
      Password: mpesaPassword(timestamp),
      Timestamp: timestamp,
      CheckoutRequestID: p.checkout_request_id
    })
  });
  const data = await r.json();
  if (data.ResultCode === undefined || data.ResultCode === null) return 'pending';
  if (String(data.ResultCode) === '0') { settle(p, receipt); return 'paid'; }
  db.prepare(`UPDATE payments SET status = 'failed', result_desc = ? WHERE id = ?`)
    .run(String(data.ResultDesc || ''), p.id);
  return 'failed';
}

app.post('/api/offers/:id/mpesa', requireLogin, async (req, res) => {
  try {
    const me = req.session.userId;
    const o = db.prepare(`SELECT * FROM offers WHERE id = ? AND status = 'accepted'
                          AND (from_user = ? OR to_user = ?)`).get(Number(req.params.id), me, me);
    if (!o) return res.status(404).json({ error: 'Offer not found' });
    const iAmFrom = o.from_user === me;
    if (iAmFrom ? o.fee_paid_from : o.fee_paid_to)
      return res.status(400).json({ error: 'You have already paid' });
    const phone = normalisePhone(req.body.phone);
    if (!phone) return res.status(400).json({ error: 'Enter a valid Safaricom number, e.g. 0712345678' });
    const amount = Math.ceil(iAmFrom ? o.fee_from : o.fee_to);

    const token = await mpesaToken();
    const timestamp = mpesaTimestamp();
    const r = await fetch(`${MPESA_BASE}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        BusinessShortCode: process.env.MPESA_SHORTCODE,
        Password: mpesaPassword(timestamp),
        Timestamp: timestamp,
        // Paybill: CustomerPayBillOnline. Till number: CustomerBuyGoodsOnline with MPESA_TILL set.
        TransactionType: process.env.MPESA_TRANSACTION_TYPE || 'CustomerPayBillOnline',
        Amount: amount,
        PartyA: phone,
        PartyB: process.env.MPESA_TILL || process.env.MPESA_SHORTCODE,
        PhoneNumber: phone,
        CallBackURL: process.env.MPESA_CALLBACK_URL || 'https://example.com/api/mpesa/callback',
        AccountReference: `BV-${o.id}`,
        TransactionDesc: 'Bart-Verse fee'
      })
    });
    const data = await r.json();
    if (String(data.ResponseCode) !== '0')
      return res.status(400).json({ error: data.errorMessage || data.ResponseDescription || 'M-Pesa request failed' });
    db.prepare(`INSERT INTO payments (offer_id, user_id, amount, phone, checkout_request_id, merchant_request_id)
                VALUES (?, ?, ?, ?, ?, ?)`)
      .run(o.id, me, amount, phone, data.CheckoutRequestID, data.MerchantRequestID);
    res.json({ ok: true, message: 'Check your phone and enter your M-Pesa PIN' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not start the payment' });
  }
});

app.get('/api/offers/:id/payment-status', requireLogin, async (req, res) => {
  try {
    const p = db.prepare(`SELECT * FROM payments WHERE offer_id = ? AND user_id = ?
                          ORDER BY id DESC LIMIT 1`).get(Number(req.params.id), req.session.userId);
    if (!p) return res.json({ status: 'none' });
    res.json({ status: await verifyPayment(p) });
  } catch (e) {
    res.json({ status: 'pending' });
  }
});

// Safaricom calls this after the customer pays. We never trust its contents:
// we re-check with Safaricom before marking anything as paid.
app.post('/api/mpesa/callback', (req, res) => {
  const cb = req.body && req.body.Body && req.body.Body.stkCallback;
  if (cb) {
    const p = db.prepare('SELECT * FROM payments WHERE checkout_request_id = ?')
      .get(cb.CheckoutRequestID);
    if (p) {
      const items = (cb.CallbackMetadata && cb.CallbackMetadata.Item) || [];
      const found = items.find(i => i.Name === 'MpesaReceiptNumber');
      verifyPayment(p, found ? found.Value : null).catch(console.error);
    }
  }
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

// ---------- Start ----------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Running on port ${PORT}`));