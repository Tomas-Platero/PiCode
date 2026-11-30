/*
 * Shared links: the Firestore half. The policy (types, sizes, headers) is `share-policy.ts`.
 *
 *   shares/{id}                 doc: { uid, name, contentType, size, chunks, createdAt }
 *   shares/{id}/chunks/{n}      doc: { data: Bytes }   (n = 0..chunks-1)
 *
 * Shares sit at the top level, not under the user, because the public link only knows the id.
 * They are not encrypted: a shared file is public by the owner's choice, and anyone with the link
 * reads it. Clients never touch these documents (firestore.rules denies everything); only this
 * API does, through the Admin SDK.
 */

import { Timestamp } from "firebase-admin/firestore";
import { HttpError } from "./errors";
import { firestore } from "./firebase-admin";
import { readUserPlan } from "./quota";
import { joinChunks, newShareId, splitChunks, validateShare, type ShareMeta } from "./share-policy";

const SHARES = "shares";
const CHUNKS = "chunks";

export interface ShareRecord extends ShareMeta {
  readonly id: string;
  readonly createdAt: number;
}

function toRecord(id: string, data: FirebaseFirestore.DocumentData): ShareRecord {
  const created = data.createdAt as Timestamp | undefined;
  return {
    id,
    name: String(data.name),
    contentType: String(data.contentType),
    size: Number(data.size),
    createdAt: created?.toMillis?.() ?? 0,
  };
}

export async function listShares(uid: string): Promise<ShareRecord[]> {
  const snapshot = await firestore().collection(SHARES).where("uid", "==", uid).get();
  return snapshot.docs.map(doc => toRecord(doc.id, doc.data())).sort((a, b) => b.createdAt - a.createdAt);
}

export async function createShare(uid: string, name: string, bytes: Buffer): Promise<ShareRecord> {
  const existing = await firestore().collection(SHARES).where("uid", "==", uid).count().get();
  const meta = validateShare({ name, size: bytes.length, existing: existing.data().count });
  const id = newShareId();
  const chunks = splitChunks(bytes);
  const shareRef = firestore().collection(SHARES).doc(id);
  const batch = firestore().batch();
  chunks.forEach((chunk, index) => batch.set(shareRef.collection(CHUNKS).doc(String(index)), { data: chunk }));
  // The header goes last in the batch; the batch is atomic, so a half-written share never exists.
  batch.set(shareRef, { uid, ...meta, chunks: chunks.length, createdAt: Timestamp.now() });
  await batch.commit();
  return { id, ...meta, createdAt: Date.now() };
}

export async function deleteShare(uid: string, id: string): Promise<void> {
  const shareRef = firestore().collection(SHARES).doc(id);
  const snapshot = await shareRef.get();
  // Someone else's share answers exactly like a missing one: ids are not confirmed to strangers.
  if (!snapshot.exists || snapshot.data()?.uid !== uid) {
    throw new HttpError(404, "NotFound", "This link does not exist.");
  }
  await firestore().recursiveDelete(shareRef);
}

/** Every link of an account, for when the account is deleted. */
export async function deleteAllShares(uid: string): Promise<void> {
  const snapshot = await firestore().collection(SHARES).where("uid", "==", uid).get();
  await Promise.all(snapshot.docs.map(doc => firestore().recursiveDelete(doc.ref)));
}

/**
 * A share as the public sees it. A link whose owner is no longer Pro stops answering (410), but is
 * kept: renewing Pro brings it back.
 */
async function publicShare(id: string): Promise<{ record: ShareRecord; chunks: number }> {
  if (!/^[A-Za-z0-9_-]{22}$/.test(id)) {
    throw new HttpError(404, "NotFound", "This link does not exist.");
  }
  const snapshot = await firestore().collection(SHARES).doc(id).get();
  const data = snapshot.data();
  if (!snapshot.exists || !data) {
    throw new HttpError(404, "NotFound", "This link does not exist.");
  }
  if (await readUserPlan(String(data.uid)) !== "pro") {
    throw new HttpError(410, "Gone", "This link is no longer available.");
  }
  return { record: toRecord(id, data), chunks: Number(data.chunks) };
}

export async function readShareInfo(id: string): Promise<ShareRecord> {
  return (await publicShare(id)).record;
}

export async function readShareBytes(id: string): Promise<{ record: ShareRecord; bytes: Buffer }> {
  const { record, chunks } = await publicShare(id);
  const shareRef = firestore().collection(SHARES).doc(id);
  const parts = await Promise.all(Array.from({ length: chunks }, (_, index) => shareRef.collection(CHUNKS).doc(String(index)).get()));
  const bytes = joinChunks(parts.map(part => part.get("data") as Uint8Array));
  if (bytes.length !== record.size) {
    throw new HttpError(500, "InternalError", "The shared file is incomplete.");
  }
  return { record, bytes };
}
