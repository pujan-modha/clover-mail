import { and, desc, eq, inArray } from "drizzle-orm"

import { db } from "@/db/client"
import {
  account as authAccount,
  gmailAttachments,
  gmailLabels,
  gmailMessageBodies,
  gmailMessages,
  mailAccounts,
  user,
} from "@/db/schema"
import {
  batchGetMessages,
  GmailApiError,
  listHistory,
  listLabels,
  listMessages,
  listSendAs,
} from "@/lib/gmail/client"
import { parseGmailMessage } from "@/lib/gmail/parser"
import type { GmailMessage, ParsedGmailMessage } from "@/lib/gmail/types"
import type { AuthSession } from "@/lib/auth"

const DEFAULT_PULLS = [
  { labelIds: ["INBOX"], maxResults: 25 },
  { labelIds: ["STARRED"], maxResults: 8 },
  { labelIds: ["IMPORTANT"], maxResults: 8 },
  { labelIds: ["SENT"], maxResults: 8 },
  { labelIds: ["DRAFT"], maxResults: 5 },
]

const STALE_SYNC_MS = 2 * 60 * 1000

export async function ensureMailAccount(session: AuthSession) {
  const [googleAccount] = await db
    .select()
    .from(authAccount)
    .where(and(eq(authAccount.userId, session.user.id), eq(authAccount.providerId, "google")))
    .limit(1)

  const providerAccountId = googleAccount?.accountId ?? session.user.id
  const id = `${session.user.id}:gmail:${providerAccountId}`
  const now = new Date()

  await db
    .insert(mailAccounts)
    .values({
      id,
      userId: session.user.id,
      provider: "gmail",
      providerAccountId,
      email: session.user.email,
      displayName: session.user.name,
      avatarUrl: session.user.image ?? null,
      scopes: googleAccount?.scope ?? null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: mailAccounts.id,
      set: {
        email: session.user.email,
        displayName: session.user.name,
        avatarUrl: session.user.image ?? null,
        scopes: googleAccount?.scope ?? null,
        updatedAt: now,
      },
    })

  const [mailAccount] = await db
    .select()
    .from(mailAccounts)
    .where(eq(mailAccounts.id, id))
    .limit(1)

  return mailAccount
}

export async function listUserMailAccounts(session: AuthSession) {
  await ensureMailAccount(session)
  return db
    .select()
    .from(mailAccounts)
    .where(eq(mailAccounts.userId, session.user.id))
    .orderBy(desc(mailAccounts.updatedAt))
}

export async function syncLabels(accountId: string) {
  const response = await listLabels()
  const now = new Date()

  for (const label of response.labels ?? []) {
    await db
      .insert(gmailLabels)
      .values({
        id: label.id,
        accountId,
        name: label.name,
        type: label.type,
        messageListVisibility: label.messageListVisibility,
        labelListVisibility: label.labelListVisibility,
        color: label.color ? JSON.stringify(label.color) : null,
        messagesTotal: label.messagesTotal ?? 0,
        messagesUnread: label.messagesUnread ?? 0,
        threadsTotal: label.threadsTotal ?? 0,
        threadsUnread: label.threadsUnread ?? 0,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [gmailLabels.accountId, gmailLabels.id],
        set: {
          name: label.name,
          type: label.type,
          messageListVisibility: label.messageListVisibility,
          labelListVisibility: label.labelListVisibility,
          color: label.color ? JSON.stringify(label.color) : null,
          messagesTotal: label.messagesTotal ?? 0,
          messagesUnread: label.messagesUnread ?? 0,
          threadsTotal: label.threadsTotal ?? 0,
          threadsUnread: label.threadsUnread ?? 0,
          updatedAt: now,
        },
      })
  }
}

export async function saveParsedMessage(accountId: string, parsed: ParsedGmailMessage) {
  const now = new Date()

  await db
    .insert(gmailMessages)
    .values({
      id: parsed.id,
      accountId,
      threadId: parsed.threadId,
      labelIds: parsed.labelIds,
      headers: parsed.headers,
      snippet: parsed.snippet,
      internalDate: parsed.internalDate,
      historyId: parsed.historyId,
      fromEmail: parsed.fromEmail,
      fromName: parsed.fromName,
      toEmails: parsed.toEmails,
      ccEmails: parsed.ccEmails,
      subject: parsed.subject,
      sizeEstimate: parsed.sizeEstimate,
      hasAttachments: parsed.attachments.length > 0,
      attachmentCount: parsed.attachments.length,
      fetchedBodyAt: parsed.html || parsed.text ? now : null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [gmailMessages.accountId, gmailMessages.id],
      set: {
        threadId: parsed.threadId,
        labelIds: parsed.labelIds,
        headers: parsed.headers,
        snippet: parsed.snippet,
        internalDate: parsed.internalDate,
        historyId: parsed.historyId,
        fromEmail: parsed.fromEmail,
        fromName: parsed.fromName,
        toEmails: parsed.toEmails,
        ccEmails: parsed.ccEmails,
        subject: parsed.subject,
        sizeEstimate: parsed.sizeEstimate,
        hasAttachments: parsed.attachments.length > 0,
        attachmentCount: parsed.attachments.length,
        fetchedBodyAt: parsed.html || parsed.text ? now : null,
        updatedAt: now,
      },
    })

  if (parsed.html || parsed.text || parsed.rawPayload) {
    await db
      .insert(gmailMessageBodies)
      .values({
        accountId,
        messageId: parsed.id,
        text: parsed.text,
        html: parsed.html,
        rawPayload: parsed.rawPayload,
        fetchedAt: now,
      })
      .onConflictDoUpdate({
        target: [gmailMessageBodies.accountId, gmailMessageBodies.messageId],
        set: {
          text: parsed.text,
          html: parsed.html,
          rawPayload: parsed.rawPayload,
          fetchedAt: now,
        },
      })
  }

  for (const attachment of parsed.attachments) {
    await db
      .insert(gmailAttachments)
      .values({
        accountId,
        messageId: parsed.id,
        id: attachment.id,
        partId: attachment.partId,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        size: attachment.size,
        isInline: attachment.isInline,
        contentId: attachment.contentId,
      })
      .onConflictDoUpdate({
        target: [gmailAttachments.accountId, gmailAttachments.messageId, gmailAttachments.id],
        set: {
          partId: attachment.partId,
          filename: attachment.filename,
          mimeType: attachment.mimeType,
          size: attachment.size,
          isInline: attachment.isInline,
          contentId: attachment.contentId,
        },
      })
  }
}

async function saveMessages(accountId: string, messages: GmailMessage[]) {
  let newestHistoryId: string | undefined
  for (const message of messages) {
    const parsed = parseGmailMessage(message)
    await saveParsedMessage(accountId, parsed)
    newestHistoryId = newestHistoryId ?? parsed.historyId
  }
  return newestHistoryId
}

export async function syncRecentMail(session: AuthSession) {
  const account = await ensureMailAccount(session)
  const now = new Date()

  if (account.syncStatus === "syncing" && account.updatedAt) {
    const updatedAt = new Date(account.updatedAt).getTime()
    if (Date.now() - updatedAt < STALE_SYNC_MS) {
      return account
    }
  }

  await db
    .update(mailAccounts)
    .set({ syncStatus: "syncing", syncError: null, updatedAt: now })
    .where(eq(mailAccounts.id, account.id))

  try {
    await syncLabels(account.id)
    await listSendAs().catch(() => null)

    let newestHistoryId: string | undefined
    for (const pull of DEFAULT_PULLS) {
      const list = await listMessages(pull)
      const ids = [...new Set((list.messages ?? []).map((message) => message.id))]
      const messages = await batchGetMessages(ids, "metadata", 1)
      newestHistoryId = newestHistoryId ?? (await saveMessages(account.id, messages))
    }

    await db
      .update(mailAccounts)
      .set({
        syncStatus: "idle",
        lastHistoryId: newestHistoryId ?? account.lastHistoryId,
        lastSyncedAt: new Date(),
        syncError: null,
        updatedAt: new Date(),
      })
      .where(eq(mailAccounts.id, account.id))
  } catch (error) {
    await db
      .update(mailAccounts)
      .set({
        syncStatus: "error",
        syncError: error instanceof Error ? error.message : "Sync failed",
        updatedAt: new Date(),
      })
      .where(eq(mailAccounts.id, account.id))
    throw error
  }

  return account
}

export async function syncHistory(session: AuthSession) {
  const account = await ensureMailAccount(session)
  if (account.syncStatus === "syncing" && account.updatedAt) {
    const updatedAt = new Date(account.updatedAt).getTime()
    if (Date.now() - updatedAt < STALE_SYNC_MS) {
      return account
    }
  }

  if (!account.lastHistoryId) {
    return syncRecentMail(session)
  }

  try {
    const history = await listHistory(account.lastHistoryId)
    const ids = [
      ...new Set(
        (history.history ?? []).flatMap((item) => [
          ...(item.messagesAdded ?? []).map((entry) => entry.message.id),
          ...(item.labelsAdded ?? []).map((entry) => entry.message.id),
          ...(item.labelsRemoved ?? []).map((entry) => entry.message.id),
        ])
      ),
    ]

    if (ids.length > 0) {
      await saveMessages(account.id, await batchGetMessages(ids, "metadata", 1))
    }

    await syncLabels(account.id)
    await db
      .update(mailAccounts)
      .set({
        lastHistoryId: history.historyId ?? account.lastHistoryId,
        lastSyncedAt: new Date(),
        syncStatus: "idle",
        syncError: null,
        updatedAt: new Date(),
      })
      .where(eq(mailAccounts.id, account.id))
  } catch (error) {
    if (error instanceof GmailApiError && error.status === 404) {
      return syncRecentMail(session)
    }
    throw error
  }

  return account
}

export async function localMessages(params: {
  accountId: string
  label?: string
  q?: string
  limit?: number
}) {
  const limit = params.limit ?? 80
  const base = db
    .select()
    .from(gmailMessages)
    .where(eq(gmailMessages.accountId, params.accountId))
    .orderBy(desc(gmailMessages.internalDate))
    .limit(limit)

  const rows = await base

  return rows.filter((message) => {
    const labels = message.labelIds ?? []
    const label = params.label
    const query = params.q?.trim().toLowerCase()
    if (label && label !== "ALL" && !labels.includes(label)) {
      return false
    }
    if (!query) {
      return true
    }
    return [message.subject, message.fromEmail, message.fromName, message.snippet]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(query)
  })
}

export async function messagesByIds(accountId: string, ids: string[]) {
  if (ids.length === 0) return []
  return db
    .select()
    .from(gmailMessages)
    .where(and(eq(gmailMessages.accountId, accountId), inArray(gmailMessages.id, ids)))
}

export async function accountForUser(session: AuthSession, accountId?: string) {
  const accounts = await listUserMailAccounts(session)
  const selected = accountId
    ? accounts.find((item) => item.id === accountId)
    : accounts[0]

  if (!selected) {
    throw new Response("Mail account not found", { status: 404 })
  }

  return selected
}

export async function messageDetail(accountId: string, messageId: string): Promise<unknown> {
  const [message] = await db
    .select()
    .from(gmailMessages)
    .where(and(eq(gmailMessages.accountId, accountId), eq(gmailMessages.id, messageId)))
    .limit(1)

  if (!message?.fetchedBodyAt) {
    const gmail: unknown = await getAndCacheMessage(accountId, messageId)
    return gmail
  }

  const [body] = await db
    .select()
    .from(gmailMessageBodies)
    .where(
      and(
        eq(gmailMessageBodies.accountId, accountId),
        eq(gmailMessageBodies.messageId, messageId)
      )
    )
    .limit(1)

  const attachments = await db
    .select()
    .from(gmailAttachments)
    .where(
      and(eq(gmailAttachments.accountId, accountId), eq(gmailAttachments.messageId, messageId))
    )

  return { ...message, body, attachments }
}

export async function getAndCacheMessage(
  accountId: string,
  messageId: string
): Promise<unknown> {
  const message = await import("@/lib/gmail/client").then((module) =>
    module.getMessage(messageId, "full")
  )
  await saveParsedMessage(accountId, parseGmailMessage(message))
  return messageDetail(accountId, messageId)
}

export async function touchMessageFromGmail(accountId: string, message: GmailMessage) {
  await saveParsedMessage(accountId, parseGmailMessage(message))
}

export async function databaseHealth() {
  await db.select({ id: user.id }).from(user).limit(1)
}
