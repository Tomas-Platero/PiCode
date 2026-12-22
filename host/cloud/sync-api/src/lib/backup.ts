/*
 * The weekly copy of the database: every document, in one compressed, encrypted file. The free database plan
 * makes no copies of its own, and paying accounts keep their data here.
 *
 * Sync content is already encrypted in the database, so it travels encrypted. The whole copy is
 * encrypted again, so it is useless without `PICODE_ENCRYPTION_KEY`, which the owner keeps apart.
 *
 * No Firestore import: the database is handed in, so this is tested without credentials.
 */

/** Copies kept: two months of weeks. */
export const BACKUPS_KEPT_DAYS = 56;

export interface BackupDoc {
  readonly path: string;
  readonly data: Record<string, unknown>;
}

export const backupKey = (time: number) => `backups/${new Date(time).toISOString().slice(0, 10)}.bin`;

/** Bytes and dates keep their type through JSON, so a copy can be written back as it was. */
function encode(value: unknown): unknown {
  if (value instanceof Uint8Array) {
    return { $bytes: Buffer.from(value).toString("base64") };
  }
  if (value !== null && typeof value === "object") {
    const date = (value as { toDate?: () => Date }).toDate;
    if (typeof date === "function") {
      return { $time: date.call(value).toISOString() };
    }
    return Array.isArray(value) ? value.map(encode) : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)]));
  }
  return value;
}

function decode(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(decode);
  }
  const record = value as Record<string, unknown>;
  if (typeof record.$bytes === "string") {
    return Buffer.from(record.$bytes, "base64");
  }
  if (typeof record.$time === "string") {
    return new Date(record.$time);
  }
  return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, decode(item)]));
}

/** As text: `encrypt` compresses and seals it. */
export function packBackup(docs: readonly BackupDoc[]): string {
  return JSON.stringify(docs.map(doc => ({ path: doc.path, data: encode(doc.data) })));
}

export function openBackup(text: string): BackupDoc[] {
  return (JSON.parse(text) as BackupDoc[]).map(doc => ({ path: doc.path, data: decode(doc.data) as Record<string, unknown> }));
}
