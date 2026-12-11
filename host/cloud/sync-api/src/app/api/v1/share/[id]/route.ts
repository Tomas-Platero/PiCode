import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, requirePro } from "@/lib/auth";
import { HttpError, emptyResponse, errorResponse, jsonResponse, operationIdHeaders } from "@/lib/http";
import { MAX_SHARE_BYTES } from "@/lib/share-policy";
import { deleteShare, readShareInfo, replaceShare } from "@/lib/shares";
import { shareCors } from "../cors";

export const dynamic = "force-dynamic";

const CORS = shareCors("GET, PUT, DELETE");

/** GET /api/v1/share/:id — public: what the shared file is (name, type, size, date). */
export async function GET(_request: NextRequest, { params }: { params: { id: string } }): Promise<NextResponse> {
  try {
    const { id, name, contentType, size, createdAt } = await readShareInfo(params.id);
    return jsonResponse({ id, name, contentType, size, createdAt }, 200, { ...CORS, "Cache-Control": "public, max-age=60", "X-Robots-Tag": "noindex" });
  } catch (error) {
    return withCors(errorResponse(error));
  }
}

/** PUT /api/v1/share/:id — a new version of the file under the same link. Body: the raw bytes. */
export async function PUT(request: NextRequest, { params }: { params: { id: string } }): Promise<NextResponse> {
  try {
    const context = await authenticateRequest(request);
    requirePro(context);
    if (Number(request.headers.get("content-length") ?? "0") > MAX_SHARE_BYTES) {
      throw new HttpError(413, "TooLarge", `Shared files can be up to ${MAX_SHARE_BYTES / 1024 / 1024} MB.`);
    }
    return jsonResponse(await replaceShare(context.uid, params.id, Buffer.from(await request.arrayBuffer())), 200, CORS);
  } catch (error) {
    return withCors(errorResponse(error));
  }
}

/** DELETE /api/v1/share/:id — stop sharing. Only the owner; anything else is 404. */
export async function DELETE(request: NextRequest, { params }: { params: { id: string } }): Promise<NextResponse> {
  try {
    const context = await authenticateRequest(request);
    await deleteShare(context.uid, params.id);
    return emptyResponse(204, CORS);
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
