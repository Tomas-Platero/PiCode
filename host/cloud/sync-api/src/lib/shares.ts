/*
 * Shared links: the storage half. The policy (types, sizes, headers) is `share-policy.ts`.
 *
 * Firestore holds one record per link and R2 holds the file (`r2.ts`):
 *
 *   shares/{id}                 doc: { uid, name, contentType, size, createdAt, storage: "r2" }
 *   R2: shares/{id}             the bytes
 *
 * Links made before R2, or on a deployment without it, keep the bytes in Firestore and stay
 * readable. Those are moved to R2 a few at a time when their owner lists them
 * (`share-migration.ts`):
 *
 *   shares/{id}                 doc: { uid, name, contentType, size, chunks, createdAt }
 *   shares/{id}/chunks/{n}      doc: { data: Bytes }   (n = 0..chunks-1)
 *
 * Shares sit at the top level, not under the user, because the public link only knows the id.
 * They are not encrypted: a shared file is public by the owner's choice, and anyone with the link
 * reads it. Clients never touch these documents (firestore.rules denies everything); only this
 * API does, through the Admin SDK.
 */

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { HttpError } from "./errors";
import { firestore } from "./firebase-admin";
import { readUserPlan } from "./quota";
import { createR2, r2ConfigFrom, type R2 } from "./r2";
import { moveShareToR2 } from "./share-migration";
import { FREE_SHARES_PER_USER, assertMayShare, freeLimit, isShareId, joinChunks, newShareId, splitChunks, validateComment, validateShare, type CommentInput, type ShareMeta } from "./share-policy";

const SHARES = "shares";
const CHUNKS = "chunks";
const COMMENTS = "comments";
/** How many old links one listing moves, so the request stays short. */
const MOVES_PER_LIST = 5;

function r2(): R2 | null {
  const config = r2ConfigFrom(process.env);
  return config ? createR2(config) : null;
}

/** The R2 of a link that says its file is there: without the variables it cannot be reached. */
function requireR2(): R2 {
  const store = r2();
  if (!store) {
    throw new HttpError(503, "Unavailable", "The file storage is not available. Try again later.");
  }
  return store;
}

const objectKey = (id: string) => `${SHARES}/${id}`;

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
  await moveOldShares(snapshot.docs);
  return snapshot.docs.map(doc => toRecord(doc.id, doc.data())).sort((a, b) => b.createdAt - a.createdAt);
}

async function putOrReport(store: R2, id: string, bytes: Buffer, contentType: string): Promise<boolean> {
  try {
    await store.put(objectKey(id), bytes, contentType);
    return true;
  } catch (error) {
    console.error(`R2 refused shared file ${id}, keeping it in Firestore:`, error);
    return false;
  }
}

/** Best effort: a link that cannot be moved keeps working where it is, and is tried again later. */
async function moveOldShares(docs: FirebaseFirestore.QueryDocumentSnapshot[]): Promise<void> {
  const store = r2();
  if (!store) {
    return;
  }
  for (const doc of docs.filter(doc => doc.get("storage") !== "r2").slice(0, MOVES_PER_LIST)) {
    const key = objectKey(doc.id);
    try {
      await moveShareToR2({
        size: Number(doc.get("size")),
        readOld: () => readChunks(doc.id, Number(doc.get("chunks"))),
        writeNew: bytes => store.put(key, bytes, String(doc.get("contentType"))),
        readNew: () => store.get(key),
        markMoved: async () => { await doc.ref.update({ storage: "r2", chunks: FieldValue.delete() }); },
        removeNew: () => store.remove(key),
        removeOld: () => firestore().recursiveDelete(doc.ref.collection(CHUNKS)),
      });
    } catch (error) {
      console.error(`Could not move shared file ${doc.id} to R2:`, error);
    }
  }
}

export interface Sharer {
  readonly uid: string;
  readonly plan: "free" | "pro";
  readonly emailVerified: boolean;
}

export async function createShare(sharer: Sharer, name: string, bytes: Buffer): Promise<ShareRecord> {
  const { uid, plan } = sharer;
  const existing = await firestore().collection(SHARES).where("uid", "==", uid).get();
  const store = r2();
  assertMayShare({ plan, emailVerified: sharer.emailVerified, hasStore: store !== null, freeLinks: existing.docs.filter(doc => doc.get("free") === true).length });
  const meta = validateShare({ name, size: bytes.length, existing: existing.size });
  // A link made free stays open without Pro.
  const free = plan === "free" ? { free: true } : {};
  const id = newShareId();
  const shareRef = firestore().collection(SHARES).doc(id);
  // The file goes first: a record without its file would be a broken link. When R2 refuses it,
  // the link is still made, in Firestore, and moved later.
  if (store && await putOrReport(store, id, bytes, meta.contentType)) {
    try {
      await shareRef.set({ uid, ...meta, ...free, storage: "r2", createdAt: Timestamp.now() });
    // Several uploads at once all pass the count made before writing. Counted again now that this
    // one is in: whoever finds more than allowed takes theirs back.
    if (plan === "free" && (await firestore().collection(SHARES).where("uid", "==", uid).get()).docs.filter(doc => doc.get("free") === true).length > FREE_SHARES_PER_USER) {
      await shareRef.delete();
      await store.remove(objectKey(id));
      throw freeLimit();
    }
    } catch (error) {
      await store.remove(objectKey(id)).catch(() => undefined);
      throw error;
    }
    return { id, ...meta, createdAt: Date.now() };
  }
  if (plan === "free") {
    throw new HttpError(503, "Unavailable", "The file storage is not available. Try again later.");
  }
  const chunks = splitChunks(bytes);
  const batch = firestore().batch();
  chunks.forEach((chunk, index) => batch.set(shareRef.collection(CHUNKS).doc(String(index)), { data: chunk }));
  // The header goes last in the batch; the batch is atomic, so a half-written share never exists.
  batch.set(shareRef, { uid, ...meta, chunks: chunks.length, createdAt: Timestamp.now() });
  await batch.commit();
  return { id, ...meta, createdAt: Date.now() };
}

/** The owner's link, or the 404 anyone else gets. */
async function ownShare(uid: string, id: string): Promise<FirebaseFirestore.DocumentSnapshot> {
  const snapshot = isShareId(id) ? await firestore().collection(SHARES).doc(id).get() : undefined;
  // Someone else's share answers exactly like a missing one: ids are not confirmed to strangers.
  if (!snapshot?.exists || snapshot.data()?.uid !== uid) {
    throw new HttpError(404, "NotFound", "This link does not exist.");
  }
  return snapshot;
}

/** The same link with a new version of the file. Name and type stay; the bytes change. */
export async function replaceShare(sharer: Sharer, id: string, bytes: Buffer): Promise<ShareRecord> {
  const snapshot = await ownShare(sharer.uid, id);
  if (sharer.plan !== "pro" && snapshot.data()?.free !== true) {
    throw new HttpError(402, "PaymentRequired", "This link is part of PiCode Pro.");
  }
  const meta = validateShare({ name: String(snapshot.data()!.name), size: bytes.length, existing: 0 });
  const shareRef = snapshot.ref;
  if (snapshot.data()?.storage === "r2") {
    await requireR2().put(objectKey(id), bytes, meta.contentType);
    await shareRef.update({ size: meta.size });
  } else {
    await firestore().recursiveDelete(shareRef.collection(CHUNKS));
    const chunks = splitChunks(bytes);
    const batch = firestore().batch();
    chunks.forEach((chunk, index) => batch.set(shareRef.collection(CHUNKS).doc(String(index)), { data: chunk }));
    batch.update(shareRef, { size: meta.size, chunks: chunks.length });
    await batch.commit();
  }
  return { ...toRecord(id, snapshot.data()!), size: meta.size };
}

export interface ShareComment extends CommentInput {
  readonly id: string;
  readonly shareId: string;
  readonly fileName: string;
  readonly createdAt: number;
}

/** Anyone with the link leaves a comment. A link that no longer answers takes none. */
export async function addComment(id: string, input: unknown): Promise<void> {
  await publicShare(id);
  const shareRef = firestore().collection(SHARES).doc(id);
  await firestore().runTransaction(async transaction => {
    const count = Number((await transaction.get(shareRef)).get("commentCount") ?? 0);
    const comment = validateComment(input, count);
    transaction.set(shareRef.collection(COMMENTS).doc(newShareId()), { ...comment, createdAt: Timestamp.now() });
    transaction.update(shareRef, { commentCount: count + 1 });
  });
}

/** Every comment waiting on the account's links, newest first. */
export async function listComments(uid: string): Promise<ShareComment[]> {
  const shares = await firestore().collection(SHARES).where("uid", "==", uid).get();
  const perShare = await Promise.all(shares.docs.filter(doc => Number(doc.get("commentCount") ?? 0) > 0).map(async doc => {
    const comments = await doc.ref.collection(COMMENTS).get();
    return comments.docs.map((comment): ShareComment => ({
      id: comment.id,
      shareId: doc.id,
      fileName: String(doc.get("name")),
      text: String(comment.get("text")),
      author: String(comment.get("author") ?? ""),
      x: comment.get("x") ?? null,
      y: comment.get("y") ?? null,
      createdAt: (comment.get("createdAt") as Timestamp | undefined)?.toMillis?.() ?? 0,
    }));
  }));
  return perShare.flat().sort((a, b) => b.createdAt - a.createdAt);
}

/** The owner marks a comment done: it is deleted. */
export async function deleteComment(uid: string, id: string, commentId: string): Promise<void> {
  const shareRef = (await ownShare(uid, id)).ref;
  if (!isShareId(commentId)) {
    throw new HttpError(404, "NotFound", "This comment does not exist.");
  }
  await firestore().runTransaction(async transaction => {
    const commentRef = shareRef.collection(COMMENTS).doc(commentId);
    const [share, comment] = [await transaction.get(shareRef), await transaction.get(commentRef)];
    if (comment.exists) {
      transaction.delete(commentRef);
      transaction.update(shareRef, { commentCount: Math.max(0, Number(share.get("commentCount") ?? 1) - 1) });
    }
  });
}

export async function deleteShare(uid: string, id: string): Promise<void> {
  if (!isShareId(id)) {
    throw new HttpError(404, "NotFound", "This link does not exist.");
  }
  const shareRef = firestore().collection(SHARES).doc(id);
  const snapshot = await shareRef.get();
  // Someone else's share answers exactly like a missing one: ids are not confirmed to strangers.
  if (!snapshot.exists || snapshot.data()?.uid !== uid) {
    throw new HttpError(404, "NotFound", "This link does not exist.");
  }
  // The file goes first: if that fails the record stays and the person can try again.
  if (snapshot.data()?.storage === "r2") {
    await requireR2().remove(objectKey(id));
  }
  await firestore().recursiveDelete(shareRef);
}

/**
 * A share as the public sees it. A link made with Pro stops answering (410) when its owner is no
 * longer Pro, but is kept: renewing Pro brings it back. A link made free stays open.
 */
async function publicShare(id: string): Promise<{ record: ShareRecord; inR2: boolean; chunks: number }> {
  if (!isShareId(id)) {
    throw new HttpError(404, "NotFound", "This link does not exist.");
  }
  const snapshot = await firestore().collection(SHARES).doc(id).get();
  const data = snapshot.data();
  if (!snapshot.exists || !data) {
    throw new HttpError(404, "NotFound", "This link does not exist.");
  }
  if (data.free !== true && await readUserPlan(String(data.uid)) !== "pro") {
    throw new HttpError(410, "Gone", "This link is no longer available.");
  }
  return { record: toRecord(id, data), inR2: data.storage === "r2", chunks: Number(data.chunks ?? 0) };
}

async function readChunks(id: string, chunks: number): Promise<Buffer> {
  const shareRef = firestore().collection(SHARES).doc(id);
  const parts = await Promise.all(Array.from({ length: chunks }, (_, index) => shareRef.collection(CHUNKS).doc(String(index)).get()));
  return joinChunks(parts.map(part => part.get("data") as Uint8Array));
}

export async function readShareInfo(id: string): Promise<ShareRecord> {
  return (await publicShare(id)).record;
}

export async function readShareBytes(id: string): Promise<{ record: ShareRecord; bytes: Buffer }> {
  const { record, inR2, chunks } = await publicShare(id);
  const bytes = inR2 ? await requireR2().get(objectKey(id)) : await readChunks(id, chunks);
  if (bytes.length !== record.size) {
    throw new HttpError(500, "InternalError", "The shared file is incomplete.");
  }
  return { record, bytes };
}
