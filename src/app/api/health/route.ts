export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { ok: true, service: "scu24h", checkedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
