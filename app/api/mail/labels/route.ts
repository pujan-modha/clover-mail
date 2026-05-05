import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db/client"
import { gmailLabels } from "@/db/schema"
import { createLabel } from "@/lib/gmail/client"
import { accountForUser, syncLabels } from "@/lib/mail/sync"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

const createLabelSchema = z.object({
  accountId: z.string(),
  name: z.string().min(1).max(80),
})

export async function GET(request: Request) {
  try {
    const session = await requireSession()
    const account = await accountForUser(
      session,
      new URL(request.url).searchParams.get("accountId") ?? undefined
    )
    await syncLabels(account.id).catch(() => null)
    const labels = await db
      .select()
      .from(gmailLabels)
      .where(eq(gmailLabels.accountId, account.id))
    return json({ labels })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession()
    const input = createLabelSchema.parse(await request.json())
    const account = await accountForUser(session, input.accountId)
    const label = await createLabel(input.name)
    await db
      .insert(gmailLabels)
      .values({
        accountId: account.id,
        id: label.id,
        name: label.name,
        type: label.type,
      })
      .onConflictDoUpdate({
        target: [gmailLabels.accountId, gmailLabels.id],
        set: { name: label.name, type: label.type },
      })
    const labels = await db
      .select()
      .from(gmailLabels)
      .where(and(eq(gmailLabels.accountId, account.id)))
    return json({ labels })
  } catch (error) {
    return errorResponse(error)
  }
}
