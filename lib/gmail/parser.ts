import sanitizeHtml from "sanitize-html"

import type { GmailMessage, GmailMessagePart, ParsedGmailMessage } from "./types"

function decodeBase64Url(value?: string) {
  if (!value) {
    return ""
  }

  const normalized = value.replace(/-/g, "+").replace(/_/g, "/")
  return Buffer.from(normalized, "base64").toString("utf8")
}

function headerMap(part?: GmailMessagePart) {
  const out: Record<string, string> = {}
  for (const header of part?.headers ?? []) {
    out[header.name.toLowerCase()] = header.value
  }
  return out
}

function parseAddressList(value?: string) {
  if (!value) {
    return []
  }
  return value
    .split(",")
    .map((item) => extractEmail(item) ?? item.trim())
    .filter(Boolean)
}

function parseFrom(value?: string) {
  if (!value) {
    return {}
  }
  const match = value.match(/^(.*?)\s*<([^>]+)>$/)
  if (!match) {
    return { fromEmail: extractEmail(value) ?? value, fromName: value }
  }
  return {
    fromName: match[1]?.replace(/^"|"$/g, "").trim() || match[2],
    fromEmail: extractEmail(match[2]) ?? match[2]?.trim(),
  }
}

function extractEmail(value: string) {
  return value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]
}

function isInline(part: GmailMessagePart) {
  const headers = headerMap(part)
  const disposition = headers["content-disposition"] ?? ""
  return disposition.toLowerCase().includes("inline")
}

function contentId(part: GmailMessagePart) {
  const value = headerMap(part)["content-id"]
  return value?.replace(/[<>]/g, "")
}

function walkParts(
  part: GmailMessagePart | undefined,
  state: {
    text: string[]
    html: string[]
    attachments: ParsedGmailMessage["attachments"]
  }
) {
  if (!part) {
    return
  }

  const mimeType = part.mimeType ?? ""
  const filename = part.filename ?? ""
  const body = part.body

  if (filename && body?.attachmentId) {
    state.attachments.push({
      id: body.attachmentId,
      partId: part.partId,
      filename,
      mimeType: mimeType || "application/octet-stream",
      size: body.size ?? 0,
      isInline: isInline(part),
      contentId: contentId(part),
    })
  } else if (mimeType === "text/plain" && body?.data) {
    state.text.push(decodeBase64Url(body.data))
  } else if (mimeType === "text/html" && body?.data) {
    state.html.push(decodeBase64Url(body.data))
  }

  for (const child of part.parts ?? []) {
    walkParts(child, state)
  }
}

export function sanitizeMessageHtml(html?: string) {
  if (!html) {
    return ""
  }

  const withoutComments = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[if[\s\S]*?<!\[endif\]>/gi, "")

  return sanitizeHtml(withoutComments, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      "img",
      "style",
      "table",
      "center",
      "font",
      "thead",
      "tbody",
      "tr",
      "td",
      "th",
      "span",
      "div",
    ]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      a: ["href", "name", "target", "rel"],
      img: ["src", "alt", "title", "width", "height"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
      table: ["align", "border", "cellpadding", "cellspacing", "role", "width"],
      "*": ["align", "bgcolor", "class", "height", "style", "width"],
    },
    allowedSchemes: ["http", "https", "mailto", "cid", "data"],
    allowVulnerableTags: true,
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", {
        rel: "noreferrer noopener",
        target: "_blank",
      }),
    },
  })
}

export function parseGmailMessage(message: GmailMessage): ParsedGmailMessage {
  const headers = headerMap(message.payload)
  const state = { text: [] as string[], html: [] as string[], attachments: [] }
  walkParts(message.payload, state)
  const from = parseFrom(headers.from)

  return {
    id: message.id,
    threadId: message.threadId,
    labelIds: message.labelIds ?? [],
    headers,
    snippet: message.snippet ?? "",
    internalDate: new Date(Number(message.internalDate ?? Date.now())),
    historyId: message.historyId,
    ...from,
    toEmails: parseAddressList(headers.to),
    ccEmails: parseAddressList(headers.cc),
    subject: headers.subject ?? "(no subject)",
    sizeEstimate: message.sizeEstimate ?? 0,
    text: state.text.join("\n\n"),
    html: sanitizeMessageHtml(state.html.join("\n")),
    rawPayload: message.payload,
    attachments: state.attachments,
  }
}

export function labelState(labelIds: string[] = []) {
  return {
    unread: labelIds.includes("UNREAD"),
    starred: labelIds.includes("STARRED"),
    important: labelIds.includes("IMPORTANT"),
    inbox: labelIds.includes("INBOX"),
    sent: labelIds.includes("SENT"),
    draft: labelIds.includes("DRAFT"),
    trash: labelIds.includes("TRASH"),
    spam: labelIds.includes("SPAM"),
  }
}
