#!/usr/bin/env node
/**
 * Seed a demo account for recording the 1.2.0 video, in the DEV database only.
 *
 * Signs up through the local API (so the password is hashed the normal way),
 * then copies one source account's preferred closet, its wear history and its
 * learned preferences into the new account. The source account is only read.
 *
 *   node scripts/whats-new-video/seed-demo.js <source user id>
 *   node scripts/whats-new-video/seed-demo.js --remove     # delete the demo account and its data
 *
 * Credentials are written to scripts/whats-new-video/demo-account.local.json (gitignored).
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const SERVER = path.resolve(__dirname, '../../server/node_modules');
require(path.join(SERVER, 'dotenv')).config({ path: path.resolve(__dirname, '../../.env') });
const { MongoClient, ObjectId } = require(path.join(SERVER, 'mongodb'));

const API = process.env.DEMO_API || 'http://localhost:4000';
const CREDS = path.join(__dirname, 'demo-account.local.json');
const USERNAME = 'ojo_demo_video';
const EMAIL = 'demo-video@ojo.test';

async function main() {
  const c = new MongoClient(process.env.MONGO_URI);
  await c.connect();
  const db = c.db();
  if (db.databaseName !== 'OjoDevDB') throw new Error(`refusing to run against ${db.databaseName}`);

  if (process.argv[2] === '--remove') {
    const u = await db.collection('users').findOne({ username: USERNAME });
    if (u) {
      for (const col of ['closets', 'outfithistories', 'userpreferences']) {
        const r = await db.collection(col).deleteMany({ userId: u._id });
        console.log(`removed ${r.deletedCount} from ${col}`);
      }
      await db.collection('users').deleteOne({ _id: u._id });
      console.log('removed demo user');
    }
    if (fs.existsSync(CREDS)) fs.unlinkSync(CREDS);
    await c.close();
    return;
  }

  if (process.argv[2] === '--strip-photos') {
    // Clear imageUrl on the given article ids in the DEMO closet only, e.g. photos
    // that show people, which must not appear in public marketing footage.
    const ids = new Set(process.argv[3].split(','));
    const u = await db.collection('users').findOne({ username: USERNAME });
    const cl = await db.collection('closets').findOne({ userId: u._id });
    let n = 0;
    for (const a of cl.articles) if (ids.has(String(a._id)) && a.imageUrl) { a.imageUrl = ''; n++; }
    await db.collection('closets').updateOne({ _id: cl._id }, { $set: { articles: cl.articles } });
    console.log(`cleared ${n} photos in the demo closet`);
    await c.close();
    return;
  }

  if (process.argv[2] === '--spread-history') {
    // DEMO DATA: re-date the demo account's copied outfits across the last ~80
    // days, at most two a day, with a few skipped days, so the Wear Calendar
    // reads like steady use. Same outfits, new dates; the source account is untouched.
    const u = await db.collection('users').findOne({ username: USERNAME });
    const hist = await db.collection('outfithistories').find({ userId: u._id }).sort({ wornAt: 1 }).toArray();
    const gaps = new Set([14, 29, 30, 47, 61, 62, 75, 76]);
    const days = [];
    for (let back = 0; back < 86; back++) if (!gaps.has(back)) days.push(back);
    // newest outfits on the most recent days; days beyond the first (hist - days) get one outfit
    const doubles = hist.length - days.length;
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const slots = [];
    days.forEach((back, i) => {
      const d = new Date(today.getTime() - back * 86400000);
      slots.push(new Date(d.getTime() + 13 * 3600000)); // 8-9 AM US Eastern
      if (back > 0 && i >= days.length - doubles) slots.push(new Date(d.getTime() + 22 * 3600000));
    });
    slots.sort((a, b) => a - b);
    const take = slots.slice(slots.length - hist.length);
    for (let i = 0; i < hist.length; i++) {
      await db.collection('outfithistories').updateOne({ _id: hist[i]._id }, { $set: { wornAt: take[i] } });
    }
    console.log(`spread ${hist.length} outfits from ${take[0].toISOString().slice(0, 10)} to ${take[take.length - 1].toISOString().slice(0, 10)}`);
    await c.close();
    return;
  }

  const sourceId = new ObjectId(process.argv[2]);
  if (await db.collection('users').findOne({ username: USERNAME })) throw new Error('demo account exists; run --remove first');

  const password = crypto.randomBytes(12).toString('base64url');
  const res = await fetch(`${API}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName: 'Demo', lastName: 'Video', username: USERNAME, email: EMAIL, password }),
  });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${await res.text()}`);
  const { user } = await res.json();
  const demoId = new ObjectId(user.id);
  fs.writeFileSync(CREDS, JSON.stringify({ username: USERNAME, email: EMAIL, password, userId: user.id }, null, 2) + '\n');

  const src = await db.collection('closets').findOne({ userId: sourceId, isPreferred: true });
  if (!src) throw new Error('source has no preferred closet');
  const closetId = new ObjectId();
  const now = new Date();
  await db.collection('closets').insertOne({
    _id: closetId, name: src.name, userId: demoId, articles: src.articles, isPreferred: true, createdAt: now, updatedAt: now, __v: 0,
  });

  const hist = await db.collection('outfithistories').find({ userId: sourceId }).toArray();
  if (hist.length) {
    await db.collection('outfithistories').insertMany(
      hist.map(({ _id, ...h }) => ({ ...h, userId: demoId, closetId: String(closetId), closetName: src.name })),
    );
  }

  const pref = await db.collection('userpreferences').findOne({ userId: sourceId });
  if (pref) {
    const { _id, ...p } = pref;
    await db.collection('userpreferences').insertOne({ ...p, userId: demoId });
  }

  console.log(`demo account ${USERNAME}: ${src.articles.length} pieces, ${hist.length} outfits, preferences ${pref ? 'copied' : 'none'}`);
  console.log(`credentials in ${path.relative(process.cwd(), CREDS)}`);
  await c.close();
}

main().catch((e) => { console.error(e.message); process.exit(1); });
