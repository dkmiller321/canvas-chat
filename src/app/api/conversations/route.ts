import { listConversations } from "@/modules/chat/conversations";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await listConversations());
}
