'use strict';
/**
 * משיכת מחירים אמיתיים מקבצי שקיפות המחירים שהרשתות מפרסמות לפי חוק.
 * אין כאן מחירים מומצאים: רשת שלא עונה מסומנת כלא זמינה.
 * אפשר להוסיף/לשנות רשתות במערך CHAINS למטה.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/weekly-meal-planner' : path.join(__dirname, '..', 'data'));
const CACHE_FILE = path.join(DATA_DIR, 'price-cache.json');
const TTL_MS = Number(process.env.PRICE_TTL_HOURS || 12) * 3600 * 1000;
const TIMEOUT_MS = Number(process.env.PRICE_TIMEOUT_MS || 60000);

const CHAINS = [
  { id: 'shufersal', name: 'שופרסל', type: 'shufersal' },
  { id: 'rami_levy', name: 'רמי לוי', type: 'cerberus', username: 'RamiLevi' },
  { id: 'yochananof', name: 'יוחננוף', type: 'cerberus', username: 'yohananof' },
  { id: 'tiv_taam', name: 'טיב טעם', type: 'cerberus', username: 'TivTaam' },
  { id: 'victory', name: 'ויקטורי', type: 'laib', code: 'victory' },
  { id: 'carrefour', name: 'קרפור', type: 'carrefour' },
  { id: 'machsanei_hashuk', name: 'מחסני השוק', type: 'laib', code: 'machsanei' },
];

const UA = 'Mozilla/5.0 (compatible; WeeklyMealPlanner/1.0; price-transparency client)';

async function fetchWithTimeout(url, opts = {}, attempt = 0) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal, headers: { 'user-agent': UA, ...(opts.headers || {}) } });
  } catch (e) {
    if (attempt < 1 && e.name !== 'AbortError') return fetchWithTimeout(url, opts, attempt + 1);
    throw e;
  } finally { clearTimeout(t); }
}

function decodeXml(buf) {
  // קבצים מגיעים ב-UTF-8 או UTF-16
  if (buf.length > 1 && buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le');
  if (buf.length > 1 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.alloc(buf.length);
    for (let i = 0; i + 1 < buf.length; i += 2) { swapped[i] = buf[i + 1]; swapped[i + 1] = buf[i]; }
    return swapped.toString('utf16le');
  }
  return buf.toString('utf8');
}

async function downloadXml(url, opts = {}) {
  const res = await fetchWithTimeout(url, opts);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  let buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
  const text = decodeXml(buf);
  if (!/<(root|Root|Items|Promotions|Stores|Chain)/i.test(text.slice(0, 4000))) {
    throw new Error('התשובה אינה קובץ מחירים XML');
  }
  return text;
}

function tag(block, name) {
  const m = block.match(new RegExp('<' + name + '>([\\s\\S]*?)</' + name + '>', 'i'));
  return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : '';
}
function num(v) { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; }

function parseItems(xml) {
  const items = [];
  const re = /<Item>([\s\S]*?)<\/Item>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const price = num(tag(b, 'ItemPrice'));
    const name = tag(b, 'ItemName');
    if (!name || price == null || price <= 0) continue;
    const status = tag(b, 'ItemStatus');
    if (status && status !== '1' && status !== '0') { /* 1=פעיל בדרך כלל; לא מסננים באגרסיביות */ }
    items.push({
      code: tag(b, 'ItemCode'),
      name,
      manufacturer: tag(b, 'ManufacturerName'),
      price,
      unitPrice: num(tag(b, 'UnitOfMeasurePrice')),
      quantity: num(tag(b, 'Quantity')),
      unit: tag(b, 'UnitOfMeasure'),
      weighted: tag(b, 'bIsWeighted') === '1',
      updated: tag(b, 'PriceUpdateDate'),
    });
  }
  return items;
}

function parsePromos(xml) {
  // מפה: ItemCode -> {price, description, minQty} למבצעים פתוחים (לא מועדון) עם מחיר מוזל מפורש
  const promos = {};
  const re = /<Promotion>([\s\S]*?)<\/Promotion>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const club = tag(b, 'ClubId') || tag(b, 'ClubID');
    if (club && club !== '0') continue;
    const desc = tag(b, 'PromotionDescription');
    const discounted = num(tag(b, 'DiscountedPrice'));
    const minQty = num(tag(b, 'MinQty')) || 1;
    const codes = [...b.matchAll(/<ItemCode>([^<]+)<\/ItemCode>/gi)].map(x => x[1].trim());
    if (!codes.length || discounted == null || discounted <= 0) continue;
    for (const code of codes) {
      if (!promos[code] || discounted < promos[code].price) {
        promos[code] = { price: discounted, description: desc, minQty };
      }
    }
  }
  return promos;
}

function parseStores(xml) {
  const stores = [];
  const re = /<Store>([\s\S]*?)<\/Store>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    stores.push({
      id: tag(b, 'StoreID') || tag(b, 'StoreId'),
      name: tag(b, 'StoreName'),
      city: tag(b, 'City'),
      address: tag(b, 'Address'),
      lat: num(tag(b, 'Latitude')),
      lng: num(tag(b, 'Longitude')),
    });
  }
  return stores.filter(s => s.id || s.name);
}

function fileStoreId(filename) {
  const parts = filename.replace(/\.(gz|xml)$/i, '').split('-');
  // PriceFull<Chain>-<SubChain>-<Store>-<date>-<time> או PriceFull<Chain>-<Store>-<datetime>
  if (parts.length >= 5) return parts[2];
  if (parts.length >= 3) return parts[1];
  return '';
}
function fileDateKey(filename) {
  const digits = filename.replace(/\D/g, '');
  return digits.slice(-14);
}
function pickFile(files, prefix, preferredStoreId) {
  const list = files.filter(f => f.toLowerCase().includes(prefix.toLowerCase()));
  if (!list.length) return null;
  const byDate = [...list].sort((a, b) => fileDateKey(b).localeCompare(fileDateKey(a)));
  if (preferredStoreId) {
    const match = byDate.find(f => String(Number(fileStoreId(f))) === String(Number(preferredStoreId)));
    if (match) return match;
  }
  return byDate[0];
}
function haversineKm(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) * 10) / 10;
}
const CITY_CODES = { 'פתח תקווה':'7900','תל אביב':'5000','ירושלים':'3000','חיפה':'4000','באר שבע':'9000','ראשון לציון':'8300','נתניה':'7400','אשדוד':'70','רמת גן':'8600','חולון':'6600','בני ברק':'6100','רחובות':'8400' };
function chooseStore(stores, location) {
  if (!stores || !stores.length) return null;
  if (location && location.lat != null) {
    let best = null;
    for (const s of stores) {
      const d = haversineKm(location, s);
      if (d != null && (!best || d < best.distanceKm)) best = { ...s, distanceKm: d };
    }
    if (best) return best;
  }
  if (location && location.city) {
    const code = CITY_CODES[location.city];
    const inCity = stores.find(s => s.city && (s.city.includes(location.city) || (code && String(s.city) === code)));
    if (inCity) return { ...inCity, distanceKm: null, sameCity: true };
  }
  return { ...stores[0], distanceKm: null };
}

/* ---------- פורטלים ---------- */

async function shufersalFiles(catID) {
  const res = await fetchWithTimeout(`https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=${catID}&storeId=0`);
  if (!res.ok) throw new Error('שופרסל HTTP ' + res.status);
  const html = await res.text();
  const links = [...html.matchAll(/href="([^"]+)"/gi)].map(m => m[1].replace(/&amp;/g, '&'))
    .filter(u => /price|promo|stores/i.test(u));
  return links;
}
async function fetchShufersal(location) {
  let stores = [];
  try {
    const storeLinks = await shufersalFiles(5);
    const link = pickFile(storeLinks, 'Stores');
    if (link) stores = parseStores(await downloadXml(link));
  } catch (_) { /* סניפים אופציונלי */ }
  const store = chooseStore(stores, location);
  const priceLinks = await shufersalFiles(2);
  const priceLink = pickFile(priceLinks, 'PriceFull', store && store.id);
  if (!priceLink) throw new Error('לא נמצא קובץ PriceFull בשופרסל');
  const items = parseItems(await downloadXml(priceLink));
  let promos = {};
  try {
    const promoLinks = await shufersalFiles(4);
    const promoLink = pickFile(promoLinks, 'PromoFull', store && store.id);
    if (promoLink) promos = parsePromos(await downloadXml(promoLink));
  } catch (_) {}
  return { items, promos, store, source: 'prices.shufersal.co.il' };
}

async function fetchCarrefour(location) {
  const res = await fetchWithTimeout('https://prices.carrefour.co.il/');
  if (!res.ok) throw new Error('קרפור HTTP ' + res.status);
  const html = await res.text();
  const pathMatch = html.match(/path\s*[:=]\s*['"](\d{8})['"]/i) || html.match(/(\d{8})\//);
  const fileNames = [...new Set([...html.matchAll(/['"]([^'"]*(?:PriceFull|PromoFull|Stores)[^'"]*)['"]/gi)].map(m => m[1]))];
  if (!fileNames.length) throw new Error('לא נמצאה רשימת קבצים בקרפור');
  const base = 'https://prices.carrefour.co.il/' + (pathMatch ? pathMatch[1] + '/' : '');
  const urlFor = f => /^https?:/i.test(f) ? f : base + f.split('/').pop();
  let stores = [];
  try {
    const sf = pickFile(fileNames, 'Stores');
    if (sf) stores = parseStores(await downloadXml(urlFor(sf)));
  } catch (_) {}
  const store = chooseStore(stores, location);
  const pf = pickFile(fileNames, 'PriceFull', store && store.id);
  if (!pf) throw new Error('לא נמצא PriceFull בקרפור');
  const items = parseItems(await downloadXml(urlFor(pf)));
  let promos = {};
  try {
    const pr = pickFile(fileNames, 'PromoFull', store && store.id);
    if (pr) promos = parsePromos(await downloadXml(urlFor(pr)));
  } catch (_) {}
  return { items, promos, store, source: 'prices.carrefour.co.il' };
}

function cookieHeader(res, jar) {
  const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  for (const c of raw) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  return Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
}
async function fetchCerberus(chain, location) {
  const jar = {};
  const loginPage = await fetchWithTimeout('https://url.publishedprices.co.il/login');
  if (!loginPage.ok) throw new Error('פורטל המחירים HTTP ' + loginPage.status);
  let cookie = cookieHeader(loginPage, jar);
  const html = await loginPage.text();
  const csrf = (html.match(/name="csrftoken"[^>]*content="([^"]+)"/i) || html.match(/csrftoken[^a-z0-9]+([a-z0-9._-]{10,})/i) || [])[1];
  if (!csrf) throw new Error('לא נמצא טוקן התחברות בפורטל');
  const body = new URLSearchParams({ username: chain.username, password: '', csrftoken: csrf });
  const loginRes = await fetchWithTimeout('https://url.publishedprices.co.il/login/user', {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie },
    body,
  });
  cookie = cookieHeader(loginRes, jar);
  if (loginRes.status !== 302 && loginRes.status !== 200) throw new Error('התחברות לפורטל נכשלה (' + loginRes.status + ')');
  const filePage = await fetchWithTimeout('https://url.publishedprices.co.il/file', { headers: { cookie } });
  cookie = cookieHeader(filePage, jar);
  const fileHtml = await filePage.text();
  const csrf2 = (fileHtml.match(/name="csrftoken"[^>]*content="([^"]+)"/i) || [])[1] || csrf;
  const dirBody = new URLSearchParams({
    csrftoken: csrf2, sEcho: '1', iColumns: '5', sColumns: '', iDisplayStart: '0', iDisplayLength: '3000',
    sSearch: '', bRegex: 'false', iSortingCols: '1', iSortCol_0: '0', sSortDir_0: 'desc',
  });
  const dirRes = await fetchWithTimeout('https://url.publishedprices.co.il/file/json/dir', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: dirBody,
  });
  if (!dirRes.ok) throw new Error('רשימת קבצים HTTP ' + dirRes.status);
  const dirText = await dirRes.text();
  const files = [...new Set([...dirText.matchAll(/([A-Za-z]*(?:PriceFull|PromoFull|StoresFull|Stores)[^"\\\s]*\.(?:gz|xml))/gi)].map(m => m[1]))];
  if (!files.length) throw new Error('הפורטל לא החזיר קבצים לרשת זו');
  const dl = f => downloadXml('https://url.publishedprices.co.il/file/d/' + encodeURIComponent(f), { headers: { cookie } });
  let stores = [];
  try {
    const sf = pickFile(files, 'StoresFull') || pickFile(files, 'Stores');
    if (sf) stores = parseStores(await dl(sf));
  } catch (_) {}
  const store = chooseStore(stores, location);
  const pf = pickFile(files, 'PriceFull', store && store.id);
  if (!pf) throw new Error('לא נמצא PriceFull');
  const items = parseItems(await dl(pf));
  let promos = {};
  try {
    const pr = pickFile(files, 'PromoFull', store && store.id);
    if (pr) promos = parsePromos(await dl(pr));
  } catch (_) {}
  return { items, promos, store, source: 'url.publishedprices.co.il' };
}

async function fetchLaib(chain) {
  // ויקטורי ומחסני השוק עברו לפורטל laibcatalog; מנסים, ואם לא עונה — לא זמין, בלי להמציא.
  const urls = [
    `https://laibcatalog.co.il/${chain.code}`,
    'https://laibcatalog.co.il/',
  ];
  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const html = await res.text();
      const files = [...html.matchAll(/href="([^"]*(?:PriceFull|PromoFull|Stores)[^"]*)"/gi)].map(m => m[1]);
      const pf = pickFile(files, 'PriceFull');
      if (!pf) throw new Error('לא נמצאו קבצי מחירים בפורטל');
      const abs = new URL(pf, url).href;
      const items = parseItems(await downloadXml(abs));
      return { items, promos: {}, store: null, source: 'laibcatalog.co.il' };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('הפורטל לא ענה');
}

/* ---------- מטמון ---------- */

function readCache() {
  try { return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch (_) { return null; }
}
function writeCache(cache) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
}

async function refreshPrices(location, force) {
  const existing = readCache();
  if (!force && existing && Date.now() - existing.fetchedAt < TTL_MS) return existing;
  let cerberusQueue = Promise.resolve();
  const runChain = async chain => {
    try {
      let data;
      if (chain.type === 'shufersal') data = await fetchShufersal(location);
      else if (chain.type === 'carrefour') data = await fetchCarrefour(location);
      else if (chain.type === 'cerberus') data = await fetchCerberus(chain, location);
      else data = await fetchLaib(chain);
      if (!data.items.length) throw new Error('קובץ המחירים ריק');
      return {
        id: chain.id, name: chain.name, available: true, source: data.source,
        store: data.store, items: data.items, promos: data.promos,
        updatedAt: new Date().toISOString(),
      };
    } catch (e) {
      const prev = existing && existing.chains.find(c => c.id === chain.id && c.available);
      if (prev) return { ...prev, stale: true, error: String(e.message || e) };
      return { id: chain.id, name: chain.name, available: false, error: String(e.message || e), items: [], promos: {}, store: null };
    }
  };
  const results = await Promise.all(CHAINS.map(chain => {
    if (chain.type !== 'cerberus') return runChain(chain);
    const p = cerberusQueue.then(() => runChain(chain));
    cerberusQueue = p.catch(() => {});
    return p;
  }));
  const cache = { fetchedAt: Date.now(), location: location || null, chains: results };
  try { writeCache(cache); } catch (_) {}
  return cache;
}

/* ---------- התאמת סל ---------- */

function normalize(s) {
  return String(s || '').toLowerCase().replace(/["'׳״]/g, '').replace(/[^א-תa-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
const DERIVATIVE_WORDS = ['אטריות','איטריות','ביסקויט','ביסקוויט','שוקולד','בטעם','פתיתים','ספרינג','קרטוניות','עוגיות','חטיף','רוטב','אבקה','תרכיז','משקה','יוגורט','גלידה','ממרח','קורנפלקס','דגני','וופל','קרקר','ציפס','שניצל','קציצות','המבורגר','נקניק','פסטרמה','מעושן','כבוש','משומר','קפוא','מוקפא','מגורדת','מיובשות','מיובש','אומגה','מהדרין'];
function scoreItem(item, query) {
  const name = normalize(item.name);
  const q = normalize(query);
  const tokens = q.split(' ').filter(t => t.length > 1);
  if (!tokens.length) return 0;
  let score = 0;
  for (const t of tokens) if (name.includes(t)) score += 2;
  if (name.includes(q)) score += 6;
  if (name.startsWith(q)) score += 8;                 // "חלב 3%..." ולא "ביסקויט חלב"
  if (name.split(' ')[0] === tokens[0]) score += 4;
  for (const w of DERIVATIVE_WORDS) if (name.includes(w) && !q.includes(w)) score -= 7;
  if (/מארז|מבצע/.test(name)) score -= 1;
  score -= Math.min(4, name.length / 30);             // שם קצר ומדויק עדיף
  return score;
}
function effectivePrice(chain, item, qty) {
  const promo = chain.promos && chain.promos[item.code];
  if (promo && promo.price < item.price && qty >= (promo.minQty || 1)) {
    return { price: promo.price, promo: promo.description || 'מבצע', regular: item.price };
  }
  return { price: item.price, promo: null, regular: item.price };
}
function unitCost(item, price, wantQty, wantUnit) {
  // מחזיר עלות לכמות המבוקשת: ק״ג/גרם, ליטר/מ״ל, יחידה
  const u = normalize(item.unit);
  const packQty = item.quantity && item.quantity > 0 ? item.quantity : null;
  if (wantUnit === 'kg' || wantUnit === 'g') {
    const wantKg = wantUnit === 'kg' ? wantQty : wantQty / 1000;
    if (item.weighted) {
      let perKg = price;
      if (/100 גרם/.test(u)) perKg = price * 10;
      else if (/גרם/.test(u) && !/קילו|קג/.test(u)) perKg = price * 1000;
      return { cost: perKg * wantKg, packs: null, note: 'מחיר לק״ג' };
    }
    if (packQty && /גרם|קילו|קג/.test(u)) {
      const packKg = /קילו|קג/.test(u) && !/גרם/.test(u) ? packQty : packQty / 1000;
      const packs = Math.max(1, Math.ceil(wantKg / packKg));
      return { cost: packs * price, packs, note: packs + ' אריזות' };
    }
    return { cost: price, packs: 1, note: 'אריזה' };
  }
  if (wantUnit === 'l' || wantUnit === 'ml') {
    const wantL = wantUnit === 'l' ? wantQty : wantQty / 1000;
    if (packQty && /מיליליטר|מל|ליטר/.test(u)) {
      const packL = /ליטר/.test(u) && !/מיליליטר|מל/.test(u) ? packQty : packQty / 1000;
      const packs = Math.max(1, Math.ceil(wantL / packL));
      return { cost: packs * price, packs, note: packs + ' אריזות' };
    }
    return { cost: price * Math.max(1, Math.ceil(wantL)), packs: Math.max(1, Math.ceil(wantL)), note: '' };
  }
  // אריזת יחידות (למשל ביצים 12 יח׳): כמות האריזה מהשם או משדה הכמות
  const nameQty = (item.name.match(/(\d+)\s*יח/) || [])[1];
  const perPack = nameQty ? Number(nameQty) : (packQty && /יח/.test(u) ? packQty : 1);
  const packs = Math.max(1, Math.ceil((wantQty || 1) / Math.max(1, perPack)));
  return { cost: packs * price, packs, note: packs > 1 ? packs + ' אריזות' : '' };
}

function compareBasket(cache, basketItems, location) {
  const chains = cache.chains.map(chain => {
    if (!chain.available) {
      return { id: chain.id, name: chain.name, available: false, error: chain.error || 'לא זמין כרגע', total: null, found: 0, missing: basketItems.map(i => i.name), lines: [], store: null, distanceKm: null, updatedAt: null };
    }
    let total = 0, regularTotal = 0;
    const lines = [], missing = [];
    for (const want of basketItems) {
      const candidates = chain.items
        .map(item => ({ item, score: scoreItem(item, want.query || want.name) }))
        .filter(c => c.score >= 4)
        .sort((a, b) => b.score - a.score)
        .slice(0, 12);
      if (!candidates.length) { missing.push(want.name); lines.push({ want: want.name, found: false }); continue; }
      // מבין ההתאמות הטובות בוחרים את הזולה לכמות המבוקשת, ומציעים חלופה זולה יותר אם יש
      const topScore = candidates[0].score;
      const priced = candidates.filter(c => c.score >= topScore - 1).map(c => {
        const eff = effectivePrice(chain, c.item, want.qty || 1);
        const uc = unitCost(c.item, eff.price, want.qty || 1, want.unit || 'unit');
        const reg = unitCost(c.item, eff.regular, want.qty || 1, want.unit || 'unit');
        return { ...c, eff, cost: uc.cost, regularCost: reg.cost, packs: uc.packs, note: uc.note };
      }).sort((a, b) => a.cost - b.cost);
      const best = priced[0];
      const alternative = priced.find(p => p.item.code !== best.item.code && p.cost < best.cost) || null;
      total += best.cost; regularTotal += best.regularCost;
      lines.push({
        want: want.name, found: true, product: best.item.name, code: best.item.code,
        price: Math.round(best.eff.price * 100) / 100, cost: Math.round(best.cost * 100) / 100,
        promo: best.eff.promo, packs: best.packs, note: best.note,
        alternative: alternative ? { product: alternative.item.name, cost: Math.round(alternative.cost * 100) / 100, saving: Math.round((best.cost - alternative.cost) * 100) / 100 } : null,
      });
    }
    const store = chain.store;
    const distanceKm = store && store.distanceKm != null ? store.distanceKm
      : (location && store ? haversineKm(location, store) : null);
    return {
      id: chain.id, name: chain.name, available: true, stale: !!chain.stale,
      total: Math.round(total * 100) / 100,
      regularTotal: Math.round(regularTotal * 100) / 100,
      promoSaving: Math.round((regularTotal - total) * 100) / 100,
      found: basketItems.length - missing.length, missing, lines,
      store: store ? { name: store.name, city: store.city, address: store.address, sameCity: !!store.sameCity } : null,
      distanceKm, updatedAt: chain.updatedAt, source: chain.source,
    };
  });
  const available = chains.filter(c => c.available && c.found > 0);
  const cheapest = available.length ? [...available].sort((a, b) => (b.found - a.found) || (a.total - b.total))[0] : null;
  const nearest = available.filter(c => c.distanceKm != null).sort((a, b) => a.distanceKm - b.distanceKm)[0] || available.find(c => c.store && c.store.sameCity) || null;
  // ציון משתלם: מחיר + עלות נסיעה משוערת 1.2 ₪ לק״מ הלוך־חזור
  const bestValue = available.length ? [...available].sort((a, b) =>
    (a.total + (a.distanceKm || 5) * 2.4) - (b.total + (b.distanceKm || 5) * 2.4))[0] : null;
  // פיצול: כל פריט ברשת הזולה ביותר עבורו
  let splitTotal = 0; const splitByChain = {};
  basketItems.forEach((want, idx) => {
    let bestLine = null, bestChain = null;
    for (const c of available) {
      const line = c.lines[idx];
      if (line && line.found && (!bestLine || line.cost < bestLine.cost)) { bestLine = line; bestChain = c; }
    }
    if (bestLine) {
      splitTotal += bestLine.cost;
      splitByChain[bestChain.name] = (splitByChain[bestChain.name] || 0) + bestLine.cost;
    }
  });
  return {
    fetchedAt: cache.fetchedAt, chains,
    cheapestId: cheapest && cheapest.id, nearestId: nearest && nearest.id, bestValueId: bestValue && bestValue.id,
    split: { total: Math.round(splitTotal * 100) / 100, byChain: splitByChain, savingVsCheapest: cheapest ? Math.round((cheapest.total - splitTotal) * 100) / 100 : 0 },
  };
}

module.exports = { CHAINS, refreshPrices, compareBasket, readCache };
