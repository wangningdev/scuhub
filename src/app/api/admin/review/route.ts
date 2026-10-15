import { NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
export async function GET() { return NextResponse.json({ mode: "automatic" }, { headers }); }
export async function PATCH() { return NextResponse.json({ error: "manual_review_removed" }, { status: 410, headers }); }
