import { listUserMailAccounts, syncHistory } from "@/lib/mail/sync"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

export async function GET() {
  try {
    const session = await requireSession()
    return json({ accounts: await listUserMailAccounts(session) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST() {
  try {
    const session = await requireSession()
    await syncHistory(session)
    return json({ accounts: await listUserMailAccounts(session) })
  } catch (error) {
    return errorResponse(error)
  }
}
