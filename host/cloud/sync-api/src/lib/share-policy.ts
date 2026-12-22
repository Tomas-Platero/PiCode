/*
 * Shared links: the POLICY, with no Firestore in it.
 *
 * A Pro account publishes one file pi made (a document, a page, a picture) and gets a link anyone
 * can open. What may be shared, how big, how many per account, how the bytes are split to fit
 * Firestore (no Cloud Storage on this project's plan, and a document holds at most ~1 MiB) and the
 * headers the raw bytes are served with all live here, so they are tested without credentials.
 *
 * The raw bytes are someone's file served from our own domain, so they never run as our site:
 * `Content-Security-Policy: sandbox` gives them an opaque origin (no cookies, no storage, no
 * script reaching getpicode.app) and `nosniff` stops a browser from guessing a more dangerous type.
 */

import { randomBytes } from "node:crypto";
import { HttpError } from "./errors";

/** The request body ceiling of the host (Vercel functions take ~4.5 MB): the whole file goes in one call. */
export const MAX_SHARE_BYTES = 4 * 1024 * 1024;
/** Enough for anything a person shares by hand; a ceiling so a script cannot fill the store. */
export const MAX_SHARES_PER_USER = 200;
/** Under Firestore's 1,048,487-byte document limit with room for the other fields. */
export const SHARE_CHUNK_BYTES = 900_000;

const TYPES: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".markdown": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export interface ShareMeta {
  readonly name: string;
  readonly contentType: string;
  readonly size: number;
}

/** The file name alone: no folders, no control characters, at most 120 characters. */
function cleanName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const last = name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f"]/g, "").trim();
  return last.slice(-120);
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot).toLowerCase();
}

/** Throws the HttpError to answer, or returns what will be stored. */
export function validateShare(input: { name: string; size: number; existing: number }): ShareMeta {
  const name = cleanName(input.name);
  if (!name) {
    throw new HttpError(400, "BadRequest", "The file needs a name.");
  }
  const contentType = TYPES[extensionOf(name)];
  if (!contentType) {
    throw new HttpError(415, "UnsupportedMediaType", "Only documents, pages and pictures can be shared.");
  }
  if (!Number.isSafeInteger(input.size) || input.size <= 0) {
    throw new HttpError(400, "BadRequest", "The file is empty.");
  }
  if (input.size > MAX_SHARE_BYTES) {
    throw new HttpError(413, "TooLarge", `Shared files can be up to ${MAX_SHARE_BYTES / 1024 / 1024} MB.`);
  }
  if (input.existing >= MAX_SHARES_PER_USER) {
    throw new HttpError(429, "TooManyShares", `You can keep up to ${MAX_SHARES_PER_USER} shared links. Stop sharing one to add another.`);
  }
  return { name, contentType, size: input.size };
}

/** Links a free account keeps at once. */
export const FREE_SHARES_PER_USER = 3;

/**
 * Who may publish one more link. Pro always may (its ceiling is checked with the file). A free
 * account keeps a few, needs a verified address (a page anyone can open on our domain is worth a
 * real person behind it) and needs the file storage: the database is too small for free files.
 */
export function assertMayShare(input: { plan: "free" | "pro"; emailVerified: boolean; hasStore: boolean; freeLinks: number }): void {
  if (input.plan === "pro") {
    return;
  }
  if (!input.hasStore) {
    throw new HttpError(402, "PaymentRequired", "Sharing is part of PiCode Pro.");
  }
  if (!input.emailVerified) {
    throw new HttpError(403, "EmailNotVerified", "Confirm your email address first: we sent you a message when you signed up.");
  }
  if (input.freeLinks >= FREE_SHARES_PER_USER) {
    throw freeLimit();
  }
}

export function freeLimit(): HttpError {
  return new HttpError(429, "FreeLimit", `A free account keeps ${FREE_SHARES_PER_USER} shared links. Stop sharing one, or get Pro for more.`);
}

/** A link takes this many comments; the owner makes room by marking them done. */
export const MAX_COMMENTS_PER_SHARE = 100;
const MAX_COMMENT_CHARS = 1000;
const MAX_AUTHOR_CHARS = 60;

export interface CommentInput {
  readonly text: string;
  readonly author: string;
  /** Where on the file the person tapped, from 0 to 1 across and down. */
  readonly x: number | null;
  readonly y: number | null;
}

/** Anyone with the link may write, so everything is checked. Throws the HttpError to answer. */
export function validateComment(input: unknown, existing: number): CommentInput {
  const body = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  // eslint-disable-next-line no-control-regex
  const clean = (value: unknown) => (typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim() : "");
  const text = clean(body.text);
  if (!text) {
    throw new HttpError(400, "BadRequest", "Write your comment first.");
  }
  if (text.length > MAX_COMMENT_CHARS) {
    throw new HttpError(413, "TooLarge", `Comments can be up to ${MAX_COMMENT_CHARS} characters.`);
  }
  if (existing >= MAX_COMMENTS_PER_SHARE) {
    throw new HttpError(429, "TooManyComments", "This file has too many comments waiting. Try again later.");
  }
  const point = (value: unknown) => (typeof value === "number" && value >= 0 && value <= 1 ? value : null);
  const x = point(body.x);
  const y = point(body.y);
  return {
    text,
    author: clean(body.author).replace(/\s+/g, " ").slice(0, MAX_AUTHOR_CHARS),
    x: x === null || y === null ? null : x,
    y: x === null || y === null ? null : y,
  };
}

/** What a share id looks like: anything else is answered as a missing link. */
export function isShareId(id: string): boolean {
  return /^[A-Za-z0-9_-]{22}$/.test(id);
}

/** 128 random bits, URL-safe: the link is the only key, so it must not be guessable. */
export function newShareId(): string {
  return randomBytes(16).toString("base64url");
}

export function splitChunks(bytes: Buffer): Buffer[] {
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < bytes.length; offset += SHARE_CHUNK_BYTES) {
    chunks.push(bytes.subarray(offset, offset + SHARE_CHUNK_BYTES));
  }
  return chunks;
}

export function joinChunks(chunks: readonly Uint8Array[]): Buffer {
  return Buffer.concat(chunks.map(chunk => Buffer.from(chunk)));
}

/** Headers for the public raw bytes. `download` asks the browser to save instead of show. */
export interface RawHeaders extends Record<string, string> {
  "Content-Type": string;
  "Content-Disposition": string;
  "Content-Security-Policy": string;
  "X-Content-Type-Options": string;
  "X-Robots-Tag": string;
}

export function rawHeaders(meta: ShareMeta, download: boolean): RawHeaders {
  const ascii = meta.name.replace(/[^\x20-\x7e]/g, "_");
  return {
    "Content-Type": meta.contentType,
    "Content-Length": String(meta.size),
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(meta.name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    // A PDF needs the browser's own viewer, which a sandboxed document cannot load; it gets no
    // script of ours and no sniffing instead. Everything else is a sandboxed, opaque origin.
    "Content-Security-Policy": meta.contentType === "application/pdf"
      ? "default-src 'none'; object-src 'self'"
      // The origin is opaque, so a page may load what pages pi builds usually do (a CDN's styles,
      // scripts and fonts) without reaching anything of ours.
      : "sandbox allow-scripts allow-popups allow-forms; default-src 'self' https: data: blob: 'unsafe-inline'; img-src * data: blob:",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Cache-Control": "public, max-age=60",
  };
}
