#!/usr/bin/env node
/**
 * closet-funnel-stats.js: a read-only, aggregate-only snapshot of how people
 * fill their closets. Ojo has no analytics SDK, so this is the only way to see
 * where people stop adding pieces, and to measure a change after it ships.
 *
 * It only reads (find / aggregate, no writes), and it prints counts and
 * percentiles only: never an email, name, id, location or photo URL.
 *
 * Run it against production from your own terminal:
 *   MONGO_URI="<production connection string>" node scripts/closet-funnel-stats.js
 *
 * Optional:
 *   EXCLUDE_USER_IDS=id1,id2   leave out your own and test accounts
 *   SESSION_GAP_MIN=30         minutes of quiet that end an adding session
 */

const path = require('path');
const { createRequire } = require('module');

// The Mongo driver lives in the server's node_modules, not the app's.
const requireServer = createRequire(path.join(__dirname, '..', 'server', 'package.json'));
const { MongoClient, ObjectId } = requireServer('mongodb');

const URI = process.env.MONGO_URI;
if (!URI) {
  console.error('Set MONGO_URI to the database you want to read (nothing is written).');
  process.exit(1);
}
const EXCLUDE = new Set(
  (process.env.EXCLUDE_USER_IDS || '').split(',').map(s => s.trim()).filter(Boolean),
);
const SESSION_GAP_MS = Number(process.env.SESSION_GAP_MIN || 30) * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

// Copy of GARMENT_TO_FORM_TYPE in src/components/ArticleModal/detection.ts, used
// only to tell "kept the AI's type" from "changed it".
const AI_TO_FORM = {
  't-shirt': 'T-Shirt', 'long-sleeve-shirt': 'Shirt', 'dress-shirt': 'Shirt',
  polo: 'Shirt', 'tank-top': 'T-Shirt', hoodie: 'Hoodie', sweatshirt: 'Sweater',
  sweater: 'Sweater', cardigan: 'Sweater', jacket: 'Jacket', blazer: 'Jacket',
  coat: 'Coat', puffer: 'Jacket', vest: 'Jacket', jeans: 'Jeans', pants: 'Pants',
  shorts: 'Shorts', leggings: 'Pants', skirt: 'Skirt', dress: 'Dress',
  jumpsuit: 'Dress', hat: 'Hat', cap: 'Cap', scarf: 'Scarf', gloves: 'Gloves',
  belt: 'Belt', bag: 'Bag', shoes: 'Shoes', boots: 'Boots', sneakers: 'Sneakers',
  sandals: 'Sandals', socks: 'Socks', watch: 'Watch',
};

// ─── small helpers ───────────────────────────────────────────────────────────

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(0)}%` : '–');
const quantile = (xs, q) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};
const fmt = (x, digits = 0) => (x == null ? '–' : Number(x).toFixed(digits));
const BUCKETS = [
  ['0', n => n === 0],
  ['1-4', n => n >= 1 && n <= 4],
  ['5-9', n => n >= 5 && n <= 9],
  ['10-19', n => n >= 10 && n <= 19],
  ['20-39', n => n >= 20 && n <= 39],
  ['40+', n => n >= 40],
];
const bucketOf = n => BUCKETS.find(([, f]) => f(n))[0];
const toMs = v => (v ? new Date(v).getTime() : NaN);
const idTime = id => {
  try { return new ObjectId(String(id)).getTimestamp().getTime(); } catch { return NaN; }
};

(async () => {
  const client = new MongoClient(URI, { readPreference: 'secondaryPreferred' });
  await client.connect();
  const db = client.db();
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name);
  const pick = re => names.find(n => re.test(n));
  const usersCol = pick(/^users$/i);
  const closetsCol = pick(/^closets$/i);
  const historyCol = pick(/^outfithistor/i);
  if (!usersCol || !closetsCol) {
    console.error(`Could not find users/closets collections in "${db.databaseName}".`);
    process.exit(1);
  }

  const users = await db.collection(usersCol)
    .find({}, { projection: { createdAt: 1, isPro: 1 } }).toArray();
  const closets = await db.collection(closetsCol).find({}, {
    projection: {
      userId: 1, createdAt: 1,
      'articles._id': 1, 'articles.createdAt': 1, 'articles.imageUrl': 1,
      'articles.topOrBottom': 1, 'articles.clothingType': 1, 'articles.isAccessory': 1,
      'articles.detectedGarmentType': 1, 'articles.identificationConfidence': 1,
    },
  }).toArray();
  const history = historyCol
    ? await db.collection(historyCol).aggregate([
        { $group: { _id: '$userId', n: { $sum: 1 }, last: { $max: '$wornAt' } } },
      ]).toArray()
    : [];
  await client.close();

  // ─── per-account rows ──────────────────────────────────────────────────────
  const histBy = new Map(history.map(h => [String(h._id), h]));
  const rows = new Map();
  for (const u of users) {
    const id = String(u._id);
    if (EXCLUDE.has(id)) continue;
    const signup = Number.isFinite(toMs(u.createdAt)) ? toMs(u.createdAt) : idTime(u._id);
    rows.set(id, { signup, isPro: !!u.isPro, pieces: [], closets: 0, hist: histBy.get(id) });
  }
  let undatedPieces = 0;
  for (const c of closets) {
    const r = rows.get(String(c.userId));
    if (!r) continue;
    r.closets += 1;
    for (const a of c.articles || []) {
      let t = toMs(a.createdAt);
      if (!Number.isFinite(t)) { t = idTime(a._id); undatedPieces += 1; }
      r.pieces.push({
        t,
        photo: !!a.imageUrl,
        tob: a.topOrBottom || '',
        type: a.clothingType || '',
        acc: !!a.isAccessory,
        det: a.detectedGarmentType || null,
        conf: typeof a.identificationConfidence === 'number' ? a.identificationConfidence : null,
      });
    }
  }
  const all = [...rows.values()];
  for (const r of all) r.pieces.sort((a, b) => a.t - b.t);
  const aged = all.filter(r => NOW - r.signup >= 7 * DAY);

  const out = { database: db.databaseName, generatedAt: new Date(NOW).toISOString() };
  const lines = [];
  const say = (s = '') => lines.push(s);

  say(`Closet funnel, database "${db.databaseName}", ${new Date(NOW).toISOString().slice(0, 10)}`);
  say(`Accounts: ${all.length} (${aged.length} at least 7 days old)${EXCLUDE.size ? `, ${EXCLUDE.size} excluded` : ''}`);
  say(`Pieces: ${all.reduce((s, r) => s + r.pieces.length, 0)}${undatedPieces ? ` (${undatedPieces} without createdAt, dated from their id)` : ''}`);
  out.accounts = all.length; out.accountsAged7d = aged.length;

  // 1. How many pieces people have
  const bucketTable = set => BUCKETS.map(([label]) => {
    const n = set.filter(r => bucketOf(r.pieces.length) === label).length;
    return { label, n, share: set.length ? n / set.length : 0 };
  });
  out.bucketsAll = bucketTable(all);
  out.bucketsAged7d = bucketTable(aged);
  say('\n1. Pieces per account');
  say('   bucket    all accounts      7+ days old');
  for (let i = 0; i < BUCKETS.length; i++) {
    const a = out.bucketsAll[i], b = out.bucketsAged7d[i];
    say(`   ${a.label.padEnd(8)}  ${String(a.n).padStart(4)} ${pct(a.n, all.length).padStart(5)}      ${String(b.n).padStart(4)} ${pct(b.n, aged.length).padStart(5)}`);
  }
  const withPieces = aged.filter(r => r.pieces.length > 0);
  const counts = withPieces.map(r => r.pieces.length);
  say(`   7+ day accounts with any piece: median ${fmt(quantile(counts, 0.5))}, p75 ${fmt(quantile(counts, 0.75))}, max ${fmt(quantile(counts, 1))}`);

  // 2. Can the closet dress them?
  const canDress = r => {
    const has = k => r.pieces.some(p => p.tob === k);
    const typeIn = list => r.pieces.some(p => list.includes(p.type));
    const top = has('Top') || typeIn(['Sweater', 'Hoodie']);
    const bottom = has('Bottom');
    const full = has('Full body');
    const feet = has('Footwear');
    return { core: (top && bottom) || full, dressed: ((top && bottom) || full) && feet };
  };
  const coreN = aged.filter(r => canDress(r).core).length;
  const dressedN = aged.filter(r => canDress(r).dressed).length;
  say('\n2. Can the closet make an outfit? (7+ day accounts)');
  say(`   top + bottom (or a dress): ${coreN} of ${aged.length} (${pct(coreN, aged.length)})`);
  say(`   ...and shoes too:          ${dressedN} of ${aged.length} (${pct(dressedN, aged.length)})`);
  out.canDressCore = coreN; out.canDressFull = dressedN;

  // 3. Time from sign-up to first piece
  const firstGaps = withPieces.map(r => r.pieces[0].t - r.signup).filter(Number.isFinite);
  const within = ms => firstGaps.filter(g => g <= ms).length;
  say('\n3. Sign-up to first piece (7+ day accounts)');
  say(`   never: ${aged.length - withPieces.length} (${pct(aged.length - withPieces.length, aged.length)})`);
  say(`   within 1 hour: ${within(3600e3)}, within 1 day: ${within(DAY)}, within 7 days: ${within(7 * DAY)}, later: ${firstGaps.length - within(7 * DAY)}`);
  say(`   median hours to first piece: ${fmt(quantile(firstGaps, 0.5) / 3600e3, 1)}`);
  out.firstPiece = { never: aged.length - withPieces.length, h1: within(3600e3), d1: within(DAY), d7: within(7 * DAY) };

  // 4. Adding sessions
  const sessionsOf = r => {
    const s = [];
    for (const p of r.pieces) {
      const cur = s[s.length - 1];
      if (cur && p.t - cur[cur.length - 1].t <= SESSION_GAP_MS) cur.push(p);
      else s.push([p]);
    }
    return s;
  };
  const sess = withPieces.map(sessionsOf);
  const firstSessionSizes = sess.map(s => s[0].length);
  const allSessionSizes = sess.flat().map(x => x.length);
  const cameBack = sess.filter(s => s.length >= 2);
  const daysToSecond = cameBack.map(s => (s[1][0].t - s[0][0].t) / DAY);
  const piecesInFirst = firstSessionSizes.reduce((a, b) => a + b, 0);
  const piecesTotal = counts.reduce((a, b) => a + b, 0);
  say(`\n4. Adding sessions (a session ends after ${SESSION_GAP_MS / 60000} quiet minutes; accounts with pieces, 7+ days old)`);
  say(`   pieces in the FIRST session: median ${fmt(quantile(firstSessionSizes, 0.5))}, p75 ${fmt(quantile(firstSessionSizes, 0.75))}, max ${fmt(quantile(firstSessionSizes, 1))}`);
  say(`   pieces per session, all sessions: median ${fmt(quantile(allSessionSizes, 0.5))}, p75 ${fmt(quantile(allSessionSizes, 0.75))}`);
  say(`   share of all pieces added in the first session: ${pct(piecesInFirst, piecesTotal)}`);
  say(`   came back for a second session: ${cameBack.length} of ${sess.length} (${pct(cameBack.length, sess.length)}), median ${fmt(quantile(daysToSecond, 0.5), 1)} days later`);
  const sessCountDist = { '1': 0, '2': 0, '3-5': 0, '6+': 0 };
  for (const s of sess) sessCountDist[s.length === 1 ? '1' : s.length === 2 ? '2' : s.length <= 5 ? '3-5' : '6+'] += 1;
  say(`   sessions per account: ${Object.entries(sessCountDist).map(([k, v]) => `${k}: ${v}`).join(', ')}`);
  out.sessions = {
    firstMedian: quantile(firstSessionSizes, 0.5), firstP75: quantile(firstSessionSizes, 0.75),
    perSessionMedian: quantile(allSessionSizes, 0.5), shareInFirst: piecesTotal ? piecesInFirst / piecesTotal : null,
    cameBack: cameBack.length, withPieces: sess.length, dist: sessCountDist,
  };

  // 5. Seconds per piece today (gaps between pieces inside one session)
  const gaps = [];
  for (const s of sess.flat()) for (let i = 1; i < s.length; i++) gaps.push((s[i].t - s[i - 1].t) / 1000);
  const tight = gaps.filter(g => g <= 15 * 60);
  say('\n5. Time between pieces inside a session (the real cost of one piece today)');
  say(`   ${tight.length} gaps: p25 ${fmt(quantile(tight, 0.25))} s, median ${fmt(quantile(tight, 0.5))} s, p75 ${fmt(quantile(tight, 0.75))} s`);
  out.secondsPerPiece = { n: tight.length, p25: quantile(tight, 0.25), median: quantile(tight, 0.5), p75: quantile(tight, 0.75) };

  // 6. When pieces get added, relative to sign-up
  const when = { day0: 0, d1to7: 0, d8to30: 0, after30: 0 };
  for (const r of withPieces) for (const p of r.pieces) {
    const d = (p.t - r.signup) / DAY;
    when[d < 1 ? 'day0' : d <= 7 ? 'd1to7' : d <= 30 ? 'd8to30' : 'after30'] += 1;
  }
  say('\n6. When pieces are added, counted from sign-up');
  say(`   day 0: ${pct(when.day0, piecesTotal)}, days 1-7: ${pct(when.d1to7, piecesTotal)}, days 8-30: ${pct(when.d8to30, piecesTotal)}, after 30: ${pct(when.after30, piecesTotal)}`);
  out.whenAdded = when;

  // 7. Photos and the AI's guess
  const pieces = all.flatMap(r => r.pieces);
  const photo = pieces.filter(p => p.photo);
  const withDet = pieces.filter(p => p.det);
  const kept = withDet.filter(p => AI_TO_FORM[p.det] && AI_TO_FORM[p.det] === p.type);
  const band = (lo, hi) => {
    const b = withDet.filter(p => p.conf != null && p.conf >= lo && p.conf < hi);
    return `${pct(b.filter(p => AI_TO_FORM[p.det] === p.type).length, b.length)} of ${b.length}`;
  };
  say('\n7. Photos and the AI\'s type guess (all pieces)');
  say(`   pieces with a photo: ${photo.length} of ${pieces.length} (${pct(photo.length, pieces.length)})`);
  say(`   pieces carrying an AI guess: ${withDet.length}; saved with the AI's type: ${kept.length} (${pct(kept.length, withDet.length)})`);
  say(`   kept by confidence: under 0.5 ${band(0, 0.5)}, 0.5-0.8 ${band(0.5, 0.8)}, 0.8+ ${band(0.8, 1.01)}`);
  out.photos = { withPhoto: photo.length, pieces: pieces.length, withAiGuess: withDet.length, keptAiType: kept.length };

  // 8. What people add first
  const firstTypes = {};
  for (const r of withPieces) for (const p of r.pieces.slice(0, 5)) {
    const k = p.acc ? 'Accessory' : p.tob || 'Unset';
    firstTypes[k] = (firstTypes[k] || 0) + 1;
  }
  const ftTotal = Object.values(firstTypes).reduce((a, b) => a + b, 0);
  say('\n8. What the first five pieces are');
  say(`   ${Object.entries(firstTypes).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v, ftTotal)}`).join(', ')}`);
  out.firstFiveMix = firstTypes;

  // 9. Do more pieces go with more use?
  say('\n9. Use by closet size (7+ day accounts)');
  say('   bucket   accounts  logged any outfit  median outfits  active last 14 days  Pro');
  out.useByBucket = [];
  for (const [label] of BUCKETS) {
    const set = aged.filter(r => bucketOf(r.pieces.length) === label);
    const logged = set.filter(r => r.hist && r.hist.n > 0);
    const med = quantile(set.map(r => (r.hist ? r.hist.n : 0)), 0.5);
    const active = set.filter(r => {
      const lastPiece = r.pieces.length ? r.pieces[r.pieces.length - 1].t : 0;
      const lastWorn = r.hist && r.hist.last ? toMs(r.hist.last) : 0;
      return NOW - Math.max(lastPiece, lastWorn) <= 14 * DAY;
    });
    const pro = set.filter(r => r.isPro).length;
    say(`   ${label.padEnd(7)}  ${String(set.length).padStart(8)}  ${pct(logged.length, set.length).padStart(17)}  ${fmt(med).padStart(14)}  ${pct(active.length, set.length).padStart(19)}  ${String(pro).padStart(3)}`);
    out.useByBucket.push({ label, accounts: set.length, loggedAny: logged.length, medianOutfits: med, active14d: active.length, pro });
  }

  console.log(lines.join('\n'));
  console.log('\nJSON (paste this back if you want the models recalibrated):');
  console.log(JSON.stringify(out));
})().catch(err => {
  console.error('Failed:', err.message);
  process.exit(1);
});
