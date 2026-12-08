import { backendFetch } from "@/lib/backend";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const code = params.get("code");
  const propertyId = params.get("propertyId");
  const unitId = params.get("unitId");

  const path = code
    ? `by-code?code=${encodeURIComponent(code)}`
    : propertyId && unitId
      ? `by-unit?houseId=${encodeURIComponent(propertyId)}&unitId=${encodeURIComponent(unitId)}`
      : null;
  if (!path) {
    return NextResponse.json({ error: "code, or propertyId and unitId, required" }, { status: 400 });
  }

  try {
    const res = await backendFetch(`${process.env.BACKEND_API_URL}/landlord/tenancies/${path}`, { cache: "no-store" });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch (err) {
    console.error("Tenancies lookup error", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
