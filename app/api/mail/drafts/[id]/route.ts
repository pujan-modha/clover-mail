import { normalizeCompose, saveLocalDraft } from "@/lib/mail/compose"
import { accountForUser } from "@/lib/mail/sync"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

export async function PATCH(request: Request) {
  try {
    const session = await requireSession()
    const input = normalizeCompose(await request.json())
    await accountForUser(session, input.accountId)
    return json({ draft: await saveLocalDraft(session, input) })
  } catch (error) {
    return errorResponse(error)
  }
}
