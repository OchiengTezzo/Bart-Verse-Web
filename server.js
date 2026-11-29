const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const db = new DatabaseSync('database.db');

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
`);

app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-secret-before-going-live',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax' }
}));
app.use(express.static('public'));

function requireLogin(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Please log in first' });
  next();
}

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
    return res.status(400).json({ error: 'Wrong email or password' });  req.session.userId = user.id;
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/me', (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?')
    .get(req.session.userId);
  res.json({ user: user || null });
});

// ---------- Listings ----------
// Note: contact details are deliberately NOT returned here.
app.get('/api/listings', (req, res) => {
  const rows = db.prepare(`
    SELECT l.id, l.user_id, l.title, l.description, l.category, l.type,
           l.value, l.wants, l.created_at, u.name AS owner_name
    FROM listings l JOIN users u ON u.id = l.user_id
    WHERE l.status = 'active'
    ORDER BY l.id DESC
  `).all();
  res.json(rows.map(r => ({ ...r, mine: r.user_id === req.session.userId })));
});

app.post('/api/listings', requireLogin, (req, res) => {
  const { title, description, category, type, value, wants } = req.body;
  const v = Number(value);
  if (!title || !category || !['sell', 'barter', 'both'].includes(type) || !(v > 0))
    return res.status(400).json({ error: 'Title, category, type and a value above 0 are required' });
  if (type !== 'sell' && !wants)
    return res.status(400).json({ error: 'Say what you want in return for barter' });
  db.prepare(`INSERT INTO listings (user_id, title, description, category, type, value, wants)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(req.session.userId, title.trim(), (description || '').trim(),
         category.trim(), type, v, (wants || '').trim());
  res.status(201).json({ ok: true });
});

app.delete('/api/listings/:id', requireLogin, (req, res) => {
  db.prepare(`UPDATE listings SET status = 'removed' WHERE id = ? AND user_id = ?`)
    .run(Number(req.params.id), req.session.userId);
  res.json({ ok: true });
});

app.listen(3000, () => console.log('Running at http://localhost:3000'));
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

app.get('/api/matches', requireLogin, (req, res) => {
  const all = db.prepare(`
    SELECT l.id, l.user_id, l.title, l.description, l.category, l.type,
           l.value, l.wants, u.name AS owner_name
    FROM listings l JOIN users u ON u.id = l.user_id
    WHERE l.status = 'active' AND l.type IN ('barter', 'both')
  `).all();
  const mine = all.filter(l => l.user_id === req.session.userId);
  const others = all.filter(l => l.user_id !== req.session.userId);
  const results = [];
  for (const a of mine) {
    for (const b of others) {
      if (!valuesMatch(a.value, b.value)) continue;
      if (!overlaps(words(a.wants), offerWords(b))) continue;
      if (!overlaps(words(b.wants), offerWords(a))) continue;
      results.push({
        mine: { id: a.id, title: a.title, value: a.value },
        theirs: { id: b.id, title: b.title, value: b.value, owner_name: b.owner_name },
        diff_percent: Math.round(Math.abs(a.value - b.value) / Math.max(a.value, b.value) * 1000) / 10
      });
    }
  }
  res.json(results);
});