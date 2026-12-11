/*
 * Moving one link made before R2 out of Firestore. The order is the whole point: the old copy goes
 * last, once the new one has been read back and the record says where it is, so a failure at any
 * step leaves a link that still works.
 */

export interface ShareMove {
  readonly size: number;
  readOld(): Promise<Buffer>;
  writeNew(bytes: Buffer): Promise<void>;
  readNew(): Promise<Buffer>;
  /** Point the record at the new copy. Fails when the link has been deleted meanwhile. */
  markMoved(): Promise<void>;
  removeNew(): Promise<void>;
  removeOld(): Promise<void>;
}

export async function moveShareToR2(move: ShareMove): Promise<void> {
  const bytes = await move.readOld();
  if (bytes.length !== move.size) {
    throw new Error("The old copy is incomplete.");
  }
  await move.writeNew(bytes);
  if (!bytes.equals(await move.readNew())) {
    throw new Error("The new copy does not match.");
  }
  try {
    await move.markMoved();
  } catch (error) {
    await move.removeNew();
    throw error;
  }
  await move.removeOld();
}
