// Adds the database indexes the busy queries need. Safe to run any time, as often as you like:
// it only creates indexes that are missing (never changes or deletes data), and MongoDB builds
// them without stopping the site.
//
//   node --env-file=.env.local scripts/db-indexes.mjs            -> create the missing indexes
//   node --env-file=.env.local scripts/db-indexes.mjs --dry-run  -> only list what would be created
//
// Why each one (the query it serves):
//   bookings / deliveries {status, created_at}: the admin's "new" counts (every few seconds) and lists
//   bookings / deliveries {created_at}: the notifications (last 24 hours, newest first)
//   kitchen {started_at} / {completed_at}: the notifications for "started cooking" / "ready"
//   game_claims {redeem_requested_at}: customers claiming on a bill (notifications, first in the list)
//   game_claims {status, expires_at}: Game Claims "Ready to use"
//   orders {source, timestamp}: menu orders in the notifications
import { MongoClient } from "mongodb";

const dryRun = process.argv.includes("--dry-run");
const INDEXES = {
  bookings: [{ status: 1, created_at: -1 }, { created_at: -1 }],
  deliveries: [{ status: 1, created_at: -1 }, { created_at: -1 }],
  kitchen: [{ started_at: -1 }, { completed_at: -1 }],
  game_claims: [{ redeem_requested_at: -1 }, { status: 1, expires_at: 1 }],
  orders: [{ source: 1, timestamp: -1 }],
};

if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI is missing in .env.local");
  process.exit(1);
}
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15_000 });
try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "boat");
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const [name, keys] of Object.entries(INDEXES)) {
    if (!existing.has(name)) {
      console.log(`  ${name}: no such collection yet, skipped`);
      continue;
    }
    const have = new Set((await db.collection(name).indexes()).map((i) => JSON.stringify(i.key)));
    for (const key of keys) {
      const label = `${name} ${JSON.stringify(key)}`;
      if (have.has(JSON.stringify(key))) console.log(`  ${label}: already there`);
      else if (dryRun) console.log(`  ${label}: would be created`);
      else {
        await db.collection(name).createIndex(key);
        console.log(`  ${label}: created`);
      }
    }
  }
  console.log(dryRun ? "\nDry run: nothing was changed." : "\nDone.");
} finally {
  await client.close();
}
