import type { ComposeRequest, MessageModifyRequest } from "@/lib/gmail/types"

async function api<T>(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error ?? response.statusText)
  }
  return (await response.json()) as T
}

export function getAccounts() {
  return api<{ accounts: MailAccount[] }>("/api/mail/accounts")
}

export function syncAccount() {
  return api<{ accounts: MailAccount[] }>("/api/mail/accounts/sync", {
    method: "POST",
  })
}

export function getLabels(accountId?: string) {
  const search = new URLSearchParams()
  if (accountId) search.set("accountId", accountId)
  return api<{ labels: GmailLabelRecord[] }>(`/api/mail/labels?${search}`)
}

export function getMessages(params: {
  accountId?: string
  label?: string
  q?: string
  pageToken?: string
}, signal?: AbortSignal) {
  const search = new URLSearchParams()
  if (params.accountId) search.set("accountId", params.accountId)
  if (params.label) search.set("label", params.label)
  if (params.q) search.set("q", params.q)
  if (params.pageToken) search.set("pageToken", params.pageToken)
  return api<{ messages: MailMessage[]; nextPageToken: string | null; source: string }>(
    `/api/mail/messages?${search}`,
    { signal }
  )
}

export function getMessage(id: string, accountId?: string) {
  const search = new URLSearchParams()
  if (accountId) search.set("accountId", accountId)
  return api<{ message: MailMessageDetail }>(`/api/mail/messages/${id}?${search}`)
}

export function modifyMessage(id: string, input: MessageModifyRequest & { accountId?: string }) {
  return api<{ ok: true }>(`/api/mail/messages/${id}/modify`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export function trashMessage(id: string, accountId?: string) {
  const search = new URLSearchParams()
  if (accountId) search.set("accountId", accountId)
  return api<{ ok: true }>(`/api/mail/messages/${id}/trash?${search}`, {
    method: "POST",
  })
}

export function untrashMessage(id: string, accountId?: string) {
  const search = new URLSearchParams()
  if (accountId) search.set("accountId", accountId)
  return api<{ ok: true }>(`/api/mail/messages/${id}/untrash?${search}`, {
    method: "POST",
  })
}

export function deleteForever(id: string, accountId?: string) {
  const search = new URLSearchParams()
  if (accountId) search.set("accountId", accountId)
  return api<{ ok: true }>(`/api/mail/messages/${id}?${search}`, { method: "DELETE" })
}

export function sendMail(input: ComposeRequest) {
  return api<{ message?: unknown; scheduled?: unknown }>("/api/mail/send", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export function saveDraft(input: ComposeRequest) {
  return api<{ draft: { id: string; gmailDraftId: string } }>("/api/mail/drafts", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export type MailAccount = {
  id: string
  email: string
  displayName: string | null
  avatarUrl: string | null
  syncStatus: string
  lastSyncedAt: string | Date | null
  syncError: string | null
}

export type GmailLabelRecord = {
  id: string
  accountId: string
  name: string
  type: "system" | "user"
  messagesUnread?: number | null
}

export type MailMessage = {
  id: string
  accountId: string
  threadId: string
  labelIds: string[]
  headers?: Record<string, string>
  snippet: string
  internalDate: string | Date
  fromEmail: string | null
  fromName: string | null
  toEmails: string[] | null
  ccEmails: string[] | null
  subject: string | null
  sizeEstimate: number | null
  hasAttachments: boolean
  attachmentCount: number
}

export type MailMessageDetail = MailMessage & {
  body?: {
    text: string | null
    html: string | null
  } | null
  attachments?: {
    id: string
    filename: string
    mimeType: string
    size: number
    isInline: boolean
    contentId?: string | null
  }[]
}
