import { eq } from "drizzle-orm"

import { db } from "@/db/client"
import { localDrafts } from "@/db/schema"
import { sendDraft } from "@/lib/gmail/client"
import { accountForUser, touchMessageFromGmail } from "@/lib/mail/sync"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession()
    const { id } = await params
    const [draft] = await db.select().from(localDrafts).where(eq(localDrafts.id, id)).limit(1)
    if (!draft?.gmailDraftId) {
      throw new Response("Draft not found", { status: 404 })
    }
    await accountForUser(session, draft.accountId)
    const sent = await sendDraft(draft.gmailDraftId)
    await touchMessageFromGmail(draft.accountId, sent)
    await db.delete(localDrafts).where(eq(localDrafts.id, id))
    return json({ message: sent })
  } catch (error) {
    return errorResponse(error)
  }
}
