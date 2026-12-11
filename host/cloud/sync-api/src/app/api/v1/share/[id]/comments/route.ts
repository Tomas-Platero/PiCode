import { NextRequest, NextResponse } from "next/server";
import { HttpError, emptyResponse, errorResponse, operationIdHeaders } from "@/lib/http";
import { addComment } from "@/lib/shares";
import { shareCors } from "../../cors";

export const dynamic = "force-dynamic";

const CORS = shareCors("POST");
const MAX_BODY_CHARS = 8000;

/** POST /api/v1/share/:id/comments — public: whoever has the link writes to its owner. */
export async function POST(request: NextRequest, { params }: { params: { id: string } }): Promise<NextResponse> {
  try {
    const body = await request.text();
    if (body.length > MAX_BODY_CHARS) {
      throw new HttpError(413, "TooLarge", "That comment is too long.");
    }
    let input: unknown;
    try {
      input = JSON.parse(body);
    } catch {
      throw new HttpError(400, "BadRequest", "The comment could not be read.");
    }
    await addComment(params.id, input);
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
