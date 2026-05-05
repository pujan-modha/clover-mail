import { normalizeCompose, scheduleCompose } from "@/lib/mail/compose"
import { accountForUser } from "@/lib/mail/sync"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

export async function POST(request: Request) {
  try {
    const session = await requireSession()
    const input = normalizeCompose(await request.json())
    await accountForUser(session, input.accountId)
    return json({ scheduled: await scheduleCompose(session, input) })
  } catch (error) {
    return errorResponse(error)
  }
}
