import { NextRequest, NextResponse } from "next/server";
import { BACKUPS_KEPT_DAYS, backupKey, packBackup, type BackupDoc } from "@/lib/backup";
import { HttpError, errorResponse, jsonResponse } from "@/lib/http";
import { encrypt } from "@/lib/crypto";
import { firestore } from "@/lib/firebase-admin";
import { createR2, r2ConfigFrom } from "@/lib/r2";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Every document, including those under a parent that does not exist itself. */
async function read(collection: FirebaseFirestore.CollectionReference, docs: BackupDoc[]): Promise<void> {
  for (const ref of await collection.listDocuments()) {
    const snapshot = await ref.get();
    if (snapshot.exists) {
      docs.push({ path: ref.path, data: snapshot.data()! });
    }
    for (const child of await ref.listCollections()) {
      await read(child, docs);
    }
  }
}

/** GET /api/cron/backup — Vercel's weekly call, with `CRON_SECRET`. Writes the copy to R2. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
      throw new HttpError(404, "NotFound", "Not found.");
    }
    const config = r2ConfigFrom(process.env);
    if (!config) {
      throw new HttpError(503, "Unavailable", "The file storage is not configured.");
    }
    // Never a readable copy of the database.
    if (!process.env.PICODE_ENCRYPTION_KEY) {
      throw new HttpError(503, "Unavailable", "The encryption key is not configured.");
    }
    const docs: BackupDoc[] = [];
    for (const collection of await firestore().listCollections()) {
      await read(collection, docs);
    }
    const store = createR2(config);
    const now = Date.now();
    // Encrypted like the synced content: the copy also carries addresses and account records.
    const file = encrypt(packBackup(docs));
    await store.put(backupKey(now), file, "application/octet-stream");
    // A window, not one day: a week that did not run, or a run by hand, is cleared too.
    for (let day = BACKUPS_KEPT_DAYS; day < BACKUPS_KEPT_DAYS + 35; day++) {
      await store.remove(backupKey(now - day * 86_400_000));
    }
    return jsonResponse({ documents: docs.length, bytes: file.length }, 200);
  } catch (error) {
    return errorResponse(error);
  }
}
