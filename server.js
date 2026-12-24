'use strict';
/**
 * שרת עצמאי ללא תלויות חיצוניות. הרצה: node server.js  (או npm start)
 * משתני סביבה: PORT, DATA_DIR, PRICE_TTL_HOURS, PRICE_TIMEOUT_MS
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { refreshPrices, compareBasket, readCache, CHAINS } = require('./lib/prices');

const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/weekly-meal-planner' : path.join(__dirname, 'data'));
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const PORT = Number(process.env.PORT || 3000);

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => { data += chunk; if (data.length > 5 * 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const forwardedPath = url.searchParams.get('__originalPath');
  const pathname = forwardedPath === null
    ? url.pathname
    : '/' + forwardedPath.replace(/^\/+/, '');
  try {
    if (pathname === '/api/health') return sendJson(res, 200, { ok: true, time: new Date().toISOString() });

    if (pathname === '/api/config' && req.method === 'GET') {
      return sendJson(res, 200, {
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
        supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      });
    }

    if (pathname === '/api/catalog/search' && req.method === 'GET') {
      const query = (url.searchParams.get('q') || '').trim();
      if (!query) return sendJson(res, 400, { error: 'חסר חיפוש' });
      const cache = readCache();
      if (!cache) return sendJson(res, 200, { query, products: [], updatedAt: null, source: 'cache' });
      const normalize = value => String(value || '')
        .toLowerCase()
        .replace(/["'׳״]/g, '')
        .replace(/[^א-תa-z0-9 ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const needle = normalize(query);
      const seen = new Map();
      for (const chain of cache.chains || []) {
        if (!chain.available) continue;
        for (const item of chain.items || []) {
          const name = String(item.name || '').trim();
          const haystack = normalize(name);
          if (!haystack.includes(needle) && !needle.split(' ').every(token => haystack.includes(token))) continue;
          const key = haystack;
          const current = seen.get(key);
          const unit = /ק״ג|קג|كيلו|kg/i.test(item.unit || name) ? 'kg'
            : /גרם|g/i.test(item.unit || name) ? 'g'
            : /ליטר|ליט/i.test(item.unit || name) ? 'l'
            : /מ"ל|ml/i.test(item.unit || name) ? 'ml'
            : 'unit';
          const product = {
            name,
            unit,
            qty: unit === 'unit' ? 1 : unit === 'kg' ? 1 : unit === 'g' ? 500 : unit === 'l' ? 1 : unit === 'ml' ? 500 : 1,
            price: Number(item.price) || null,
            chain: chain.name,
            code: item.code || null,
            dept: 'אחר',
          };
          if (!current || product.price < current.price) seen.set(key, product);
        }
      }
      const products = [...seen.values()].sort((a, b) => {
        if (a.name === query) return -1;
        if (b.name === query) return 1;
        return a.name.localeCompare(b.name, 'he');
      }).slice(0, 50);
      return sendJson(res, 200, { query, products, updatedAt: cache.fetchedAt || null, source: 'שקיפות מחירים' });
    }

    if (pathname === '/api/product/image' && req.method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
      if (!q) return sendJson(res, 400, { error: 'חסר שם מוצר' });
      const api = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=' +
        encodeURIComponent(q + ' food') + '&gsrnamespace=6&gsrlimit=3&prop=imageinfo&iiprop=url&iiurlwidth=240&format=json&origin=*';
      let data = null;
      try {
        const response = await fetch(api, { headers: { 'user-agent': 'WeeklyMealPlanner/1.0' } });
        if (response.ok) data = await response.json();
      } catch (_) {}
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      const image = pages.map(p => p.imageinfo?.[0]?.thumburl || p.imageinfo?.[0]?.url).find(Boolean) || null;
      if (image) return sendJson(res, 200, { query: q, image });
      const label = q.replace(/[&<>"']/g, '').slice(0, 18);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" rx="36" fill="#fff1df"/><text x="120" y="105" text-anchor="middle" font-size="72">🛒</text><text x="120" y="170" text-anchor="middle" font-size="18" fill="#315b78">${label}</text></svg>`;
      return sendJson(res, 200, { query: q, image: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) });
    }

    if (pathname === '/api/receipts/parse' && req.method === 'POST') {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) return sendJson(res, 503, { error: 'חסר GEMINI_API_KEY בשרת' });
      const body = await readBody(req);
      const image = String(body.image || '').slice(0, 3_500_000);
      if (!image) return sendJson(res, 400, { error: 'הוסף תמונת קבלה' });
      const match = image.match(/^data:(.+);base64,(.+)$/);
      if (!match) return sendJson(res, 400, { error: 'פורמט תמונה לא תקין' });
      const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(apiKey), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [
            { inline_data: { mime_type: match[1], data: match[2] } },
            { text: 'חלץ קבלה ותחזיר JSON בלבד: {"store":"שם חנות","total":123.45,"date":"YYYY-MM-DD","items":[{"name":"שם מוצר","qty":1,"unit":"unit"}],"note":"..."}. יחידות מותרות: unit,kg,g,l,ml.' }
          ] }]
        }),
      });
      const data = await response.json();
      if (!response.ok) return sendJson(res, 502, { error: data.error?.message || 'Gemini לא הצליח לקרוא את הקבלה' });
      const raw = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (!raw) return sendJson(res, 502, { error: 'לא התקבל טקסט קבלה' });
      try {
        const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        return sendJson(res, 200, JSON.parse(cleaned));
      } catch (_) {
        return sendJson(res, 502, { error: 'לא התקבל JSON תקין', raw });
      }
    }

    if (pathname === '/api/recipes/parse' && req.method === 'POST') {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) return sendJson(res, 503, { error: 'חסר GEMINI_API_KEY בשרת' });
      const body = await readBody(req);
      const text = String(body.text || '').slice(0, 10000);
      const image = String(body.image || '').slice(0, 3_500_000);
      const parts = [];
      if (text) parts.push({ text: 'נתון המתכון הבא:\n' + text });
      if (image) {
        const match = image.match(/^data:(.+);base64,(.+)$/);
        if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
      }
      if (!parts.length) return sendJson(res, 400, { error: 'הוסף תמונה או טקסט למתכון' });
      parts.push({ text: 'חלץ והחזר JSON בלבד במבנה: {"name":"...", "meal":"breakfast|lunch|dinner", "minutes":30, "ingredients":["שם - כמות יחידה"], "steps":["שלב..."]}. אם חסר מידע אפשר להציע ערך סביר. אל תוסיף markdown או טקסט נוסף.' });
      const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(apiKey), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }] }),
      });
      const data = await response.json();
      if (!response.ok) return sendJson(res, 502, { error: data.error?.message || 'Gemini לא הצליח לעבד את המתכון' });
      const raw = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (!raw) return sendJson(res, 502, { error: 'לא התקבל תוצאת מתכון מהמודל' });
      try {
        const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        return sendJson(res, 200, JSON.parse(cleaned));
      } catch (_) {
        return sendJson(res, 502, { error: 'Gemini החזיר תשובה שאינה JSON תקין', raw });
      }
    }

    if (pathname === '/api/state' && req.method === 'GET') {
      try { return sendJson(res, 200, JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))); }
      catch (_) { return sendJson(res, 200, {}); }
    }
    if (pathname === '/api/state' && req.method === 'PUT') {
      const state = await readBody(req);
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tempFile = STATE_FILE + '.tmp';
      fs.writeFileSync(tempFile, JSON.stringify(state, null, 2));
      fs.renameSync(tempFile, STATE_FILE);
      return sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
    }

    if (pathname === '/api/prices/status' && req.method === 'GET') {
      const cache = readCache();
      return sendJson(res, 200, {
        chains: CHAINS.map(c => {
          const hit = cache && cache.chains.find(x => x.id === c.id);
          return { id: c.id, name: c.name, available: !!(hit && hit.available), items: hit ? hit.items.length : 0, updatedAt: hit ? hit.updatedAt : null, error: hit && !hit.available ? hit.error : null };
        }),
        fetchedAt: cache ? cache.fetchedAt : null,
      });
    }
    if (pathname === '/api/prices/refresh' && req.method === 'POST') {
      const body = await readBody(req);
      const cache = await refreshPrices(body.location || null, true);
      return sendJson(res, 200, {
        fetchedAt: cache.fetchedAt,
        chains: cache.chains.map(c => ({ id: c.id, name: c.name, available: c.available, items: c.items.length, error: c.error || null, store: c.store ? { name: c.store.name, city: c.store.city } : null })),
      });
    }
    if (pathname === '/api/compare' && req.method === 'POST') {
      const body = await readBody(req);
      const items = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
      if (!items.length) return sendJson(res, 400, { error: 'אין פריטים בסל' });
      const cache = await refreshPrices(body.location || null, !!body.forceRefresh);
      return sendJson(res, 200, compareBasket(cache, items, body.location || null));
    }

    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'לא נמצא' });

    // קבצים סטטיים
    let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
    if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
    fs.readFile(filePath, (err, content) => {
      if (err) {
        // SPA fallback
        return fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, index) => {
          if (e2) { res.writeHead(404); return res.end('Not found'); }
          res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(index);
        });
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      res.end(content);
    });
  } catch (e) {
    sendJson(res, 500, { error: String(e.message || e) });
  }
}

if (require.main === module) {
  http.createServer(handler).listen(PORT, () => {
    console.log('אתר התפריט השבועי רץ על http://localhost:' + PORT);
  });
}
module.exports = handler;
