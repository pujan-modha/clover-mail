import { normalizeCompose, scheduleCompose, sendCompose } from "@/lib/mail/compose"
import { accountForUser } from "@/lib/mail/sync"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

export async function POST(request: Request) {
  try {
    const session = await requireSession()
    const input = normalizeCompose(await request.json())
    await accountForUser(session, input.accountId)
    if (input.sendAt && new Date(input.sendAt).getTime() > Date.now() + 30_000) {
      return json({ scheduled: await scheduleCompose(session, input) })
    }
    return json({ message: await sendCompose(session, input) })
  } catch (error) {
    return errorResponse(error)
  }
}
