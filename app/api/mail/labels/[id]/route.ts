import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db/client"
import { gmailLabels } from "@/db/schema"
import { deleteLabel, updateLabel } from "@/lib/gmail/client"
import { accountForUser, syncLabels } from "@/lib/mail/sync"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

const updateLabelSchema = z.object({
  accountId: z.string(),
  name: z.string().min(1).max(80).optional(),
})

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession()
    const { id } = await params
    const input = updateLabelSchema.parse(await request.json())
    const account = await accountForUser(session, input.accountId)
    await updateLabel(id, { name: input.name })
    await syncLabels(account.id)
    return json({ ok: true })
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
    const { id } = await params
    const account = await accountForUser(
      session,
      new URL(request.url).searchParams.get("accountId") ?? undefined
    )
    await deleteLabel(id)
    await db
      .delete(gmailLabels)
      .where(and(eq(gmailLabels.accountId, account.id), eq(gmailLabels.id, id)))
    return json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
