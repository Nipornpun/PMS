import { ping } from "../../../../lib/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const db = searchParams.get("db") || undefined;
    const res = await ping(db);
    return Response.json({ ok: true, ...res });
  } catch (err: any) {
    console.error("/api/db/ping error:", err);
    return new Response(JSON.stringify({ ok: false, error: err?.message || String(err) }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}
