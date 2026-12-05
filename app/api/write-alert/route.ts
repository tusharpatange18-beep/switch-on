import { WriteAlertRequest } from "@/lib/schemas";
import { resolveAlert } from "@/lib/alert-service";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const req = WriteAlertRequest.safeParse(body);
  if (!req.success) return Response.json({ error: "Invalid request" }, { status: 400 });

  const { matchId, ballIdx, kind, prefs } = req.data;
  const alert = await resolveAlert(matchId, ballIdx, kind, prefs);
  if (!alert) return Response.json({ error: "No such ping" }, { status: 404 });
  return Response.json({ alert });
}
