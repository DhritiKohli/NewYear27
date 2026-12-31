import "server-only";
import { GridFSBucket, MongoClient, ObjectId, type Db } from "mongodb";

export interface LetterRecord {
  _id: ObjectId;
  first_name: string;
  last_name: string;
  normalized_first_name: string;
  normalized_last_name: string;
  content: string;
  signature: string;
  audio_url: string | null;
  published: boolean;
  security_enabled?: boolean;
  security_question?: string | null;
  security_answer_hash?: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface GeneralLetterRecord {
  _id: "general";
  content: string;
  signature: string;
  audio_url: string | null;
  updated_at: Date;
}

export interface SiteSettingsRecord {
  _id: "site";
  new_year: number;
  updated_at: Date;
}

export interface LookupRateLimitRecord {
  _id: string;
  request_count: number;
  expires_at: Date;
}

const generalLetter = {
  content:
    "Now that 2027 is here, I hope you can pause and carry forward the moments that made last year yours: the people who showed up, the small joys that found their way into ordinary days, and the strength you discovered along the way. Thank you for being part of this community and for bringing your own light to the people around you. I hope 2027 brings room to grow, reasons to laugh, unexpected kindness, and the courage to begin again whenever you need it. Here's to everything 2027 has in store for you, and to many beautiful memories still to come.",
  signature: "With warmest wishes",
  audio_url: null as string | null,
  updated_at: new Date(),
};

type MongoGlobal = typeof globalThis & {
  mongoClientPromise?: Promise<MongoClient>;
  mongoDatabasePromise?: Promise<Db>;
};

const mongoGlobal = globalThis as MongoGlobal;

export function isMongoConfigured() {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_DB);
}

export function isAdminConfigured() {
  return Boolean(
    process.env.ADMIN_EMAIL &&
      process.env.ADMIN_PASSWORD &&
      process.env.APP_SECRET &&
      Buffer.byteLength(process.env.APP_SECRET) >= 32,
  );
}

export function getAppSecret() {
  const secret = process.env.APP_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error("APP_SECRET must contain at least 32 bytes.");
  }
  return secret;
}

export async function getDatabase(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  const name = process.env.MONGODB_DB;
  if (!uri || !name) {
    throw new Error("MongoDB environment variables are not configured.");
  }

  if (!mongoGlobal.mongoDatabasePromise) {
    const clientPromise =
      mongoGlobal.mongoClientPromise ??
      (mongoGlobal.mongoClientPromise = new MongoClient(uri).connect().catch((error: unknown) => {
        mongoGlobal.mongoClientPromise = undefined;
        throw error;
      }));
    const databasePromise = clientPromise.then(async (client) => {
      const db = client.db(name);
      await Promise.all([
        db.collection("letters").createIndex(
          { normalized_first_name: 1, normalized_last_name: 1 },
          { unique: true, name: "normalized_name_unique" },
        ),
        db.collection("letters").createIndex({ published: 1, last_name: 1, first_name: 1 }),
        db.collection("lookup_rate_limits").createIndex(
          { expires_at: 1 },
          { expireAfterSeconds: 0 },
        ),
        db.collection<GeneralLetterRecord>("general_letters").updateOne(
          { _id: "general" },
          { $setOnInsert: generalLetter },
          { upsert: true },
        ),
        db.collection<SiteSettingsRecord>("site_settings").updateOne(
          { _id: "site" },
          { $setOnInsert: { new_year: 2027, updated_at: new Date() } },
          { upsert: true },
        ),
      ]);
      return db;
    });
    mongoGlobal.mongoDatabasePromise = databasePromise.catch((error: unknown) => {
      mongoGlobal.mongoDatabasePromise = undefined;
      throw error;
    });
  }

  return mongoGlobal.mongoDatabasePromise;
}

export async function getAudioBucket() {
  return new GridFSBucket(await getDatabase(), { bucketName: "letter_audio" });
}

export function isObjectId(value: string): boolean {
  return ObjectId.isValid(value) && new ObjectId(value).toHexString() === value.toLowerCase();
}

export async function deleteAudioFile(id: string) {
  if (!isObjectId(id)) return;
  const bucket = await getAudioBucket();
  const objectId = new ObjectId(id);
  if (await bucket.find({ _id: objectId }).hasNext()) {
    await bucket.delete(objectId);
  }
}
