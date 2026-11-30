import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/http";
import { rawHeaders } from "@/lib/share-policy";
import { readShareBytes } from "@/lib/shares";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/share/:id/raw — public: the shared file itself, sandboxed (see `rawHeaders`).
 * `?download=1` asks the browser to save it.
 */
export async function GET(request: NextRequest, { params }: { params: { id: string } }): Promise<NextResponse> {
  try {
    const { record, bytes } = await readShareBytes(params.id);
    const download = request.nextUrl.searchParams.get("download") === "1";
    return new NextResponse(new Uint8Array(bytes), { status: 200, headers: { ...rawHeaders(record, download), "Access-Control-Allow-Origin": "*" } });
  } catch (error) {
    return errorResponse(error);
  }
}
