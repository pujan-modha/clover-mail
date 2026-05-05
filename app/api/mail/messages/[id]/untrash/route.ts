import { untrashMessage } from "@/lib/gmail/client"
import { accountForUser, touchMessageFromGmail } from "@/lib/mail/sync"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession()
    const account = await accountForUser(
      session,
      new URL(request.url).searchParams.get("accountId") ?? undefined
    )
    const { id } = await params
    await touchMessageFromGmail(account.id, await untrashMessage(id))
    return json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
