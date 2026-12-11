import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/auth";
import { errorResponse, jsonResponse, operationIdHeaders } from "@/lib/http";
import { listComments } from "@/lib/shares";
import { shareCors } from "../cors";

export const dynamic = "force-dynamic";

const CORS = shareCors("GET");

/** GET /api/v1/share/comments — every comment waiting on the account's links, newest first. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const context = await authenticateRequest(request);
    return jsonResponse({ comments: await listComments(context.uid) }, 200, CORS);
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
