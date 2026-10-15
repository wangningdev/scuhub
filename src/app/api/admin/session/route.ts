import { NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
export async function GET() { return NextResponse.json({ mode: "automatic", authenticated: false, configured: false }, { headers }); }
export async function POST() { return NextResponse.json({ error: "manual_review_removed" }, { status: 410, headers }); }
export async function DELETE() {
  const response = NextResponse.json({ authenticated: false }, { headers });
  response.cookies.set("scu24h_admin_review", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
  return response;
}
