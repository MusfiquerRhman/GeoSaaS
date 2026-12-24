import { database } from "~/server/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await database().ready();
    return Response.json({ ready: true });
  } catch {
    return Response.json({ ready: false }, { status: 503 });
  }
}
