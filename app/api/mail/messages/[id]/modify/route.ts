import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db/client"
import { gmailMessages, localSnoozes } from "@/db/schema"
import { modifyMessage } from "@/lib/gmail/client"
import { accountForUser, touchMessageFromGmail } from "@/lib/mail/sync"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

const schema = z.object({
  accountId: z.string().optional(),
  addLabelIds: z.array(z.string()).optional(),
  removeLabelIds: z.array(z.string()).optional(),
  localSnoozeUntil: z.string().nullable().optional(),
})

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession()
    const { id } = await params
    const input = schema.parse(await request.json())
    const account = await accountForUser(session, input.accountId)

    if (input.localSnoozeUntil !== undefined) {
      if (input.localSnoozeUntil) {
        await db
          .insert(localSnoozes)
          .values({
            accountId: account.id,
            messageId: id,
            userId: session.user.id,
            snoozeUntil: new Date(input.localSnoozeUntil),
          })
          .onConflictDoUpdate({
            target: [localSnoozes.accountId, localSnoozes.messageId],
            set: { snoozeUntil: new Date(input.localSnoozeUntil) },
          })
      } else {
        await db
          .delete(localSnoozes)
          .where(and(eq(localSnoozes.accountId, account.id), eq(localSnoozes.messageId, id)))
      }
    }

    if (input.addLabelIds?.length || input.removeLabelIds?.length) {
      const gmail = await modifyMessage(id, {
        addLabelIds: input.addLabelIds,
        removeLabelIds: input.removeLabelIds,
      })
      await touchMessageFromGmail(account.id, gmail)
    } else {
      await db
        .update(gmailMessages)
        .set({ updatedAt: new Date() })
        .where(and(eq(gmailMessages.accountId, account.id), eq(gmailMessages.id, id)))
    }

    return json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
