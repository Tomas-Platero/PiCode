import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";
import { emptyResponse, errorResponse, jsonResponse, operationIdHeaders } from "@/lib/http";
import { deleteShare, readShareInfo } from "@/lib/shares";
import { shareCors } from "../cors";

export const dynamic = "force-dynamic";

const CORS = shareCors("GET, DELETE");

/** GET /api/v1/share/:id — public: what the shared file is (name, type, size, date). */
export async function GET(_request: NextRequest, { params }: { params: { id: string } }): Promise<NextResponse> {
  try {
    const { id, name, contentType, size, createdAt } = await readShareInfo(params.id);
    return jsonResponse({ id, name, contentType, size, createdAt }, 200, { ...CORS, "Cache-Control": "public, max-age=60", "X-Robots-Tag": "noindex" });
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
