import { backendFetch } from "@/lib/backend";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const code = params.get("code");
  const date = params.get("date");
  if (!code || !date) {
    return NextResponse.json({ error: "code and date required" }, { status: 400 });
  }

  try {
    const res = await backendFetch(
      `${process.env.BACKEND_API_URL}/payment/filed-on?code=${encodeURIComponent(code)}&date=${encodeURIComponent(date)}`,
      { cache: "no-store" },
    );
    return NextResponse.json(await res.json(), { status: res.status });
  } catch (err) {
    console.error("Filed-on lookup error", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
