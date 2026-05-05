import { and, eq } from "drizzle-orm"

import { db } from "@/db/client"
import { gmailAttachments } from "@/db/schema"
import { getAttachment } from "@/lib/gmail/client"
import { accountForUser } from "@/lib/mail/sync"
import { errorResponse, requireSession } from "@/lib/mail/session"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; attachmentId: string }> }
) {
  try {
    const session = await requireSession()
    const account = await accountForUser(
      session,
      new URL(request.url).searchParams.get("accountId") ?? undefined
    )
    const { id, attachmentId } = await params
    const [meta] = await db
      .select()
      .from(gmailAttachments)
      .where(
        and(
          eq(gmailAttachments.accountId, account.id),
          eq(gmailAttachments.messageId, id),
          eq(gmailAttachments.id, attachmentId)
        )
      )
      .limit(1)
    const attachment = await getAttachment(id, attachmentId)
    const buffer = Buffer.from(attachment.data.replace(/-/g, "+").replace(/_/g, "/"), "base64")
    return new Response(buffer, {
      headers: {
        "Content-Type": meta?.mimeType ?? "application/octet-stream",
        "Content-Disposition": `attachment; filename="${meta?.filename ?? "attachment"}"`,
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
