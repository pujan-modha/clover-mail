import { sendDueScheduled } from "@/lib/mail/compose"
import { errorResponse, json } from "@/lib/mail/session"

export async function POST(request: Request) {
  try {
    const secret = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "")
    if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
      throw new Response("Unauthorized", { status: 401 })
    }
    return json({ results: await sendDueScheduled() })
  } catch (error) {
    return errorResponse(error)
  }
}
