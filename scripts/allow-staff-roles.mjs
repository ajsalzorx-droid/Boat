// Lets the database accept kitchen, reception and weight taker logins (Admin -> Kitchen Logins /
// Reception Logins / Weight Taker Logins).
//
//   node --env-file=.env.local scripts/allow-staff-roles.mjs
//
// The admin_users and sessions collections have a schema (scripts/mongodb-setup.mjs) that allowed
// only the roles "admin" and "seo", so saving a staff login failed with "Document failed
// validation". This adds the staff roles to that rule and changes nothing else: each collection's
// current rule is read, only its "role" list is replaced, and it is written back.
// It also adds the index the weight taker screen's "Weighed" list reads by (bookings, deliveries).
// Safe to run more than once. Needs MONGODB_URI (and optionally MONGODB_DB, default "boat").

import { MongoClient } from "mongodb";

const ROLES = ["admin", "seo", "kitchen", "reception", "weight_taker"];

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is missing in .env.local");
  process.exit(1);
}

const client = new MongoClient(uri);
try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "boat");
  for (const name of ["admin_users", "sessions"]) {
    const [info] = await db.listCollections({ name }).toArray();
    const validator = info?.options?.validator;
    if (!validator?.$jsonSchema?.properties) {
      console.log(`${name}: no schema rule, nothing to change`);
      continue;
    }
    console.log(`${name}: role was ${JSON.stringify(validator.$jsonSchema.properties.role)}`);
    validator.$jsonSchema.properties.role = { enum: ROLES };
    await db.command({
      collMod: name,
      validator,
      validationLevel: info.options.validationLevel ?? "strict",
      validationAction: info.options.validationAction ?? "error",
    });
    console.log(`${name}: role is now ${JSON.stringify({ enum: ROLES })}`);
  }
  for (const name of ["bookings", "deliveries"]) {
    await db.collection(name).createIndex({ "fresh_catch.weighed_at": -1 });
    console.log(`${name}: index on fresh_catch.weighed_at is in place`);
  }
} finally {
  await client.close();
}
