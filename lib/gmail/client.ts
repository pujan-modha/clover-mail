import { headers } from "next/headers"

import { auth } from "@/lib/auth"

import type {
  GmailLabel,
  GmailListResponse,
  GmailMessage,
  UploadedAttachment,
} from "./types"

const GMAIL_BASE = "https://gmail.googleapis.com/gmail/v1/users/me"
const GMAIL_BATCH_BASE = "https://gmail.googleapis.com/batch/gmail/v1"
const DEFAULT_RETRY_MS = 900
const MESSAGE_FIELDS = "id,threadId,labelIds,snippet,historyId,internalDate,payload,sizeEstimate"

export class GmailApiError extends Error {
  status: number
  retryAfter?: number

  constructor(message: string, status: number, retryAfter?: number) {
    super(message)
    this.status = status
    this.retryAfter = retryAfter
  }
}

export async function getGoogleAccessToken(userId?: string) {
  const result = await auth.api.getAccessToken({
    body: {
      providerId: "google",
      userId,
    },
    headers: await headers(),
  })

  if (!result.accessToken) {
    throw new GmailApiError("Google access token missing", 401)
  }

  return result.accessToken
}

export async function gmailFetch<T>(
  path: string,
  init: RequestInit = {},
  userId?: string
) {
  const token = await getGoogleAccessToken(userId)
  let lastError: GmailApiError | undefined

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${GMAIL_BASE}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip",
        "User-Agent": "Clover Mail (gzip)",
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    })

    if (response.ok) {
      if (response.status === 204) {
        return undefined as T
      }
      return (await response.json()) as T
    }

    const retryAfter = Number(response.headers.get("retry-after") ?? 0)
    const body = await response.text()
    lastError = new GmailApiError(body || response.statusText, response.status, retryAfter)

    if (!isRetryableGmailError(lastError) || attempt === 3) {
      throw lastError
    }

    const delay = retryAfter > 0 ? retryAfter * 1000 : DEFAULT_RETRY_MS * 2 ** attempt
    await sleep(delay)
  }

  throw lastError ?? new GmailApiError("Gmail request failed", 500)
}

export function listMessages(params: {
  labelIds?: string[]
  q?: string
  pageToken?: string
  maxResults?: number
  includeSpamTrash?: boolean
}) {
  const search = new URLSearchParams()
  search.set("maxResults", String(params.maxResults ?? 50))
  search.set("fields", "messages(id,threadId),nextPageToken,resultSizeEstimate")
  for (const labelId of params.labelIds ?? []) {
    search.append("labelIds", labelId)
  }
  if (params.q) search.set("q", params.q)
  if (params.pageToken) search.set("pageToken", params.pageToken)
  if (params.includeSpamTrash) search.set("includeSpamTrash", "true")
  return gmailFetch<GmailListResponse>(`/messages?${search.toString()}`)
}

export function getMessage(id: string, format: "full" | "metadata" | "minimal" = "full") {
  const search = new URLSearchParams({
    format,
    fields: MESSAGE_FIELDS,
  })
  return gmailFetch<GmailMessage>(`/messages/${id}?${search.toString()}`)
}

export async function batchGetMessages(
  ids: string[],
  format: "full" | "metadata" | "minimal" = "full",
  concurrency = 3
) {
  if (ids.length === 0) {
    return []
  }
  if (format !== "full") {
    const batched = await batchGetMessagesViaGmail(ids, format).catch(() => null)
    if (batched?.length === ids.length) {
      return batched
    }
  }

  const results: GmailMessage[] = []
  for (let index = 0; index < ids.length; index += concurrency) {
    const chunk = ids.slice(index, index + concurrency)
    const messages = await Promise.all(chunk.map((id) => getMessage(id, format)))
    results.push(...messages)
    if (index + concurrency < ids.length) {
      await sleep(180)
    }
  }
  return results
}

async function batchGetMessagesViaGmail(
  ids: string[],
  format: "metadata" | "minimal"
) {
  const token = await getGoogleAccessToken()
  const chunks: string[][] = []
  for (let index = 0; index < ids.length; index += 50) {
    chunks.push(ids.slice(index, index + 50))
  }

  const results: GmailMessage[] = []
  for (const chunk of chunks) {
    const boundary = `clover_batch_${crypto.randomUUID()}`
    const body = [
      ...chunk.flatMap((id) => {
        const search = new URLSearchParams({ format, fields: MESSAGE_FIELDS })
        return [
          `--${boundary}`,
          "Content-Type: application/http",
          `Content-ID: <${id}>`,
          "",
          `GET /gmail/v1/users/me/messages/${id}?${search.toString()} HTTP/1.1`,
          "",
        ]
      }),
      `--${boundary}--`,
      "",
    ].join("\r\n")

    const response = await fetch(GMAIL_BATCH_BASE, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/mixed; boundary=${boundary}`,
      },
      body,
    })

    if (!response.ok) {
      const retryAfter = Number(response.headers.get("retry-after") ?? 0)
      throw new GmailApiError(await response.text(), response.status, retryAfter)
    }

    results.push(...parseBatchResponse(await response.text()))
  }

  const byId = new Map(results.map((message) => [message.id, message]))
  return ids.map((id) => byId.get(id)).filter((message): message is GmailMessage => Boolean(message))
}

function parseBatchResponse(body: string) {
  const messages: GmailMessage[] = []
  const parts = body.split(/\r?\n--batch_[^\n]+/g)

  for (const part of parts) {
    const jsonStart = part.indexOf("{")
    const jsonEnd = part.lastIndexOf("}")
    if (jsonStart === -1 || jsonEnd === -1 || jsonEnd <= jsonStart) {
      continue
    }
    const parsed = JSON.parse(part.slice(jsonStart, jsonEnd + 1)) as GmailMessage | { error?: unknown }
    if ("id" in parsed && parsed.id) {
      messages.push(parsed)
    }
  }

  return messages
}

export function listLabels() {
  return gmailFetch<{ labels: GmailLabel[] }>("/labels?fields=labels")
}

export function createLabel(name: string) {
  return gmailFetch<GmailLabel>("/labels", {
    method: "POST",
    body: JSON.stringify({ name, labelListVisibility: "labelShow" }),
  })
}

export function updateLabel(id: string, body: Partial<GmailLabel>) {
  return gmailFetch<GmailLabel>(`/labels/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  })
}

export function deleteLabel(id: string) {
  return gmailFetch<void>(`/labels/${id}`, { method: "DELETE" })
}

export function modifyMessage(
  id: string,
  body: { addLabelIds?: string[]; removeLabelIds?: string[] }
) {
  return gmailFetch<GmailMessage>(`/messages/${id}/modify`, {
    method: "POST",
    body: JSON.stringify(body),
  })
}

export function trashMessage(id: string) {
  return gmailFetch<GmailMessage>(`/messages/${id}/trash`, { method: "POST" })
}

export function untrashMessage(id: string) {
  return gmailFetch<GmailMessage>(`/messages/${id}/untrash`, { method: "POST" })
}

export function deleteMessage(id: string) {
  return gmailFetch<void>(`/messages/${id}`, { method: "DELETE" })
}

export function getAttachment(messageId: string, attachmentId: string) {
  return gmailFetch<{ attachmentId: string; size: number; data: string }>(
    `/messages/${messageId}/attachments/${attachmentId}`
  )
}

export function sendRawMessage(raw: string, threadId?: string, userId?: string) {
  return gmailFetch<GmailMessage>("/messages/send", {
    method: "POST",
    body: JSON.stringify({ raw, threadId }),
  }, userId)
}

export function createDraft(raw: string, threadId?: string, userId?: string) {
  return gmailFetch<{ id: string; message: GmailMessage }>("/drafts", {
    method: "POST",
    body: JSON.stringify({ message: { raw, threadId } }),
  }, userId)
}

export function updateDraft(id: string, raw: string, threadId?: string, userId?: string) {
  return gmailFetch<{ id: string; message: GmailMessage }>(`/drafts/${id}`, {
    method: "PUT",
    body: JSON.stringify({ id, message: { raw, threadId } }),
  }, userId)
}

export function sendDraft(id: string, userId?: string) {
  return gmailFetch<GmailMessage>("/drafts/send", {
    method: "POST",
    body: JSON.stringify({ id }),
  }, userId)
}

export function listHistory(startHistoryId: string) {
  const search = new URLSearchParams({
    startHistoryId,
    historyTypes: "messageAdded",
    fields:
      "history(id,messagesAdded(message(id,threadId)),labelsAdded(message(id,threadId),labelIds),labelsRemoved(message(id,threadId),labelIds)),historyId,nextPageToken",
  })
  return gmailFetch<{
    history?: {
      id: string
      messagesAdded?: { message: { id: string; threadId: string } }[]
      labelsAdded?: { message: { id: string; threadId: string }; labelIds: string[] }[]
      labelsRemoved?: { message: { id: string; threadId: string }; labelIds: string[] }[]
    }[]
    historyId?: string
    nextPageToken?: string
  }>(`/history?${search.toString()}`)
}

export function listSendAs() {
  return gmailFetch<{
    sendAs: { sendAsEmail: string; displayName?: string; isPrimary?: boolean }[]
  }>("/settings/sendAs")
}

export function attachmentToBuffer(attachment: UploadedAttachment) {
  return Buffer.from(attachment.data, "base64")
}

function isRetryableGmailError(error: GmailApiError) {
  if (error.status === 429 || error.status === 500 || error.status === 502 || error.status === 503) {
    return true
  }
  if (error.status !== 403) {
    return false
  }
  return /rateLimitExceeded|userRateLimitExceeded|Too many concurrent/i.test(error.message)
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
