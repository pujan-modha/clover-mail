import { randomUUID } from "node:crypto"

import { and, eq, lte } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/db/client"
import { localDrafts, scheduledSends } from "@/db/schema"
import { buildRawMime } from "@/lib/gmail/mime"
import { createDraft, sendRawMessage, updateDraft } from "@/lib/gmail/client"
import { touchMessageFromGmail } from "@/lib/mail/sync"
import type { AuthSession } from "@/lib/auth"
import type { ComposeRequest } from "@/lib/gmail/types"

export const uploadedAttachmentSchema = z.object({
  filename: z.string().min(1),
  contentType: z.string().min(1),
  data: z.string().min(1),
  size: z.number().min(0),
})

export const composeSchema = z.object({
  accountId: z.string(),
  mode: z.enum(["new", "reply", "replyAll", "forward"]).default("new"),
  draftId: z.string().optional(),
  threadId: z.string().optional(),
  inReplyToMessageId: z.string().optional(),
  to: z.array(z.string().email()),
  cc: z.array(z.string().email()).default([]),
  bcc: z.array(z.string().email()).default([]),
  subject: z.string().default(""),
  html: z.string().default(""),
  text: z.string().default(""),
  attachments: z.array(uploadedAttachmentSchema).default([]),
  references: z.string().optional(),
  sendAt: z.string().optional(),
})

export function normalizeCompose(input: unknown): ComposeRequest {
  return composeSchema.parse(input)
}

export async function saveLocalDraft(session: AuthSession, input: ComposeRequest) {
  const id = input.draftId ?? randomUUID()
  const raw = buildRawMime({ ...input, from: session.user.email })
  const remote = input.draftId
    ? await updateDraft(input.draftId, raw, input.threadId)
    : await createDraft(raw, input.threadId)

  await db
    .insert(localDrafts)
    .values({
      id,
      userId: session.user.id,
      accountId: input.accountId,
      gmailDraftId: remote.id,
      threadId: input.threadId,
      mode: input.mode,
      inReplyToMessageId: input.inReplyToMessageId,
      to: input.to,
      cc: input.cc,
      bcc: input.bcc,
      subject: input.subject,
      html: input.html,
      text: input.text,
      attachments: input.attachments,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: localDrafts.id,
      set: {
        gmailDraftId: remote.id,
        threadId: input.threadId,
        mode: input.mode,
        inReplyToMessageId: input.inReplyToMessageId,
        to: input.to,
        cc: input.cc,
        bcc: input.bcc,
        subject: input.subject,
        html: input.html,
        text: input.text,
        attachments: input.attachments,
        updatedAt: new Date(),
      },
    })

  return { id, gmailDraftId: remote.id }
}

export async function sendCompose(session: AuthSession, input: ComposeRequest) {
  const raw = buildRawMime({ ...input, from: session.user.email })
  const sent = await sendRawMessage(raw, input.threadId)
  await touchMessageFromGmail(input.accountId, sent)
  return sent
}

export async function scheduleCompose(session: AuthSession, input: ComposeRequest) {
  const id = randomUUID()
  await db.insert(scheduledSends).values({
    id,
    userId: session.user.id,
    accountId: input.accountId,
    payload: input,
    sendAt: new Date(input.sendAt ?? Date.now()),
    status: "pending",
  })
  return { id }
}

export async function sendDueScheduled() {
  const due = await db
    .select()
    .from(scheduledSends)
    .where(and(eq(scheduledSends.status, "pending"), lte(scheduledSends.sendAt, new Date())))

  const results = []
  for (const item of due) {
    try {
      const input = item.payload as ComposeRequest
      const raw = buildRawMime(input)
      const sent = await sendRawMessage(raw, input.threadId, item.userId)
      await touchMessageFromGmail(item.accountId, sent)
      await db
        .update(scheduledSends)
        .set({ status: "sent" })
        .where(eq(scheduledSends.id, item.id))
      results.push({ id: item.id, status: "sent" })
    } catch (error) {
      await db
        .update(scheduledSends)
        .set({
          status: "error",
          error: error instanceof Error ? error.message : "Send failed",
        })
        .where(eq(scheduledSends.id, item.id))
      results.push({ id: item.id, status: "error" })
    }
  }

  return results
}
