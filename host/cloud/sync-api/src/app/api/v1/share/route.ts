import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";
import { HttpError, errorResponse, jsonResponse, operationIdHeaders } from "@/lib/http";
import { MAX_SHARE_BYTES } from "@/lib/share-policy";
import { createShare, listShares } from "@/lib/shares";
import { shareCors } from "./cors";

export const dynamic = "force-dynamic";

const CORS = shareCors("GET, POST");

/** GET /api/v1/share — the account's shared links, newest first. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const context = await authenticateRequest(request);
    return jsonResponse({ shares: await listShares(context.uid) }, 200, CORS);
  } catch (error) {
    return withCors(errorResponse(error));
  }
}

/**
 * POST /api/v1/share — publish one file. Body: the raw bytes. `X-File-Name`: the file name,
 * URI-encoded. A free account keeps a few links, see `assertMayShare`. Answers `{ id, name, contentType, size, createdAt }`.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const context = await authenticateRequest(request);
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (declared > MAX_SHARE_BYTES) {
      throw new HttpError(413, "TooLarge", `Shared files can be up to ${MAX_SHARE_BYTES / 1024 / 1024} MB.`);
    }
    let name: string;
    try {
      name = decodeURIComponent(request.headers.get("x-file-name") ?? "");
    } catch {
      throw new HttpError(400, "BadRequest", "The file name could not be read.");
    }
    const bytes = Buffer.from(await request.arrayBuffer());
    return jsonResponse(await createShare(context, name, bytes), 201, CORS);
  } catch (error) {
    return withCors(errorResponse(error));
  }
}

export function OPTIONS(): NextResponse {
  return new NextResponse(null, { status: 204, headers: { ...CORS, ...operationIdHeaders() } });
}

function withCors(response: NextResponse): NextResponse {
  for (const [key, value] of Object.entries(CORS)) {
    response.headers.set(key, value);
  }
  return response;
}
