export type GmailMessage = {
  id: string
  threadId: string
  labelIds?: string[]
  snippet?: string
  historyId?: string
  internalDate?: string
  payload?: GmailMessagePart
  sizeEstimate?: number
  raw?: string
}

export type GmailMessagePart = {
  partId?: string
  mimeType?: string
  filename?: string
  headers?: GmailHeader[]
  body?: GmailMessagePartBody
  parts?: GmailMessagePart[]
}

export type GmailMessagePartBody = {
  attachmentId?: string
  size?: number
  data?: string
}

export type GmailHeader = {
  name: string
  value: string
}

export type GmailLabel = {
  id: string
  name: string
  type: "system" | "user"
  messageListVisibility?: string
  labelListVisibility?: string
  color?: unknown
  messagesTotal?: number
  messagesUnread?: number
  threadsTotal?: number
  threadsUnread?: number
}

export type GmailListResponse = {
  messages?: { id: string; threadId: string }[]
  nextPageToken?: string
  resultSizeEstimate?: number
}

export type ParsedAttachment = {
  id: string
  partId?: string
  filename: string
  mimeType: string
  size: number
  isInline: boolean
  contentId?: string
}

export type ParsedGmailMessage = {
  id: string
  threadId: string
  labelIds: string[]
  headers: Record<string, string>
  snippet: string
  internalDate: Date
  historyId?: string
  fromEmail?: string
  fromName?: string
  toEmails: string[]
  ccEmails: string[]
  subject: string
  sizeEstimate: number
  text?: string
  html?: string
  rawPayload?: GmailMessagePart
  attachments: ParsedAttachment[]
}

export type UploadedAttachment = {
  filename: string
  contentType: string
  data: string
  size: number
}

export type ComposeRequest = {
  accountId: string
  mode: "new" | "reply" | "replyAll" | "forward"
  draftId?: string
  threadId?: string
  inReplyToMessageId?: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  html: string
  text: string
  attachments: UploadedAttachment[]
  references?: string
  sendAt?: string
}

export type MessageModifyRequest = {
  addLabelIds?: string[]
  removeLabelIds?: string[]
  localSnoozeUntil?: string | null
}
