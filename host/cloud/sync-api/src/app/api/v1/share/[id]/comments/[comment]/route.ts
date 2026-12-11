import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";
import { emptyResponse, errorResponse, operationIdHeaders } from "@/lib/http";
import { deleteComment } from "@/lib/shares";
import { shareCors } from "../../../cors";

export const dynamic = "force-dynamic";

const CORS = shareCors("DELETE");

/** DELETE /api/v1/share/:id/comments/:comment — the owner marks it done. */
export async function DELETE(request: NextRequest, { params }: { params: { id: string; comment: string } }): Promise<NextResponse> {
  try {
    const context = await authenticateRequest(request);
    await deleteComment(context.uid, params.id, params.comment);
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
