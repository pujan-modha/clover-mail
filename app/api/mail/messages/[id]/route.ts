import { accountForUser, messageDetail } from "@/lib/mail/sync"
import { deleteMessage } from "@/lib/gmail/client"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession()
    const { id } = await params
    const account = await accountForUser(
      session,
      new URL(request.url).searchParams.get("accountId") ?? undefined
    )
    return json({ message: await messageDetail(account.id, id) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession()
    await accountForUser(session, new URL(request.url).searchParams.get("accountId") ?? undefined)
    const { id } = await params
    await deleteMessage(id)
    return json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
