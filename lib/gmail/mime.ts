import { randomUUID } from "node:crypto"

import type { ComposeRequest } from "./types"

function base64Url(value: string | Buffer) {
  return Buffer.from(value)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "")
}

function encodeHeader(value: string) {
  return value.replace(/\r?\n/g, " ").trim()
}

function listHeader(items: string[]) {
  return items.map(encodeHeader).join(", ")
}

function htmlToText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim()
}

export function buildRawMime(input: ComposeRequest & { from?: string }) {
  const boundary = `clover_${randomUUID()}`
  const altBoundary = `clover_alt_${randomUUID()}`
  const messageId = `<${randomUUID()}@clover.local>`
  const text = input.text || htmlToText(input.html)
  const references = buildReferences(input.references, input.inReplyToMessageId)
  const headers = [
    `From: ${encodeHeader(input.from ?? "me")}`,
    `To: ${listHeader(input.to)}`,
    input.cc.length ? `Cc: ${listHeader(input.cc)}` : "",
    input.bcc.length ? `Bcc: ${listHeader(input.bcc)}` : "",
    `Subject: ${encodeHeader(input.subject || "(no subject)")}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    "MIME-Version: 1.0",
    input.inReplyToMessageId ? `In-Reply-To: ${input.inReplyToMessageId}` : "",
    references ? `References: ${references}` : "",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ].filter(Boolean)

  const parts = [
    `--${boundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    "",
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(text).toString("base64"),
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(input.html || text.replace(/\n/g, "<br>")).toString("base64"),
    `--${altBoundary}--`,
  ]

  for (const attachment of input.attachments) {
    parts.push(
      `--${boundary}`,
      `Content-Type: ${attachment.contentType}; name="${encodeHeader(attachment.filename)}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${encodeHeader(attachment.filename)}"`,
      "",
      attachment.data
    )
  }

  parts.push(`--${boundary}--`)
  return base64Url(`${headers.join("\r\n")}\r\n\r\n${parts.join("\r\n")}`)
}

function buildReferences(references?: string, inReplyTo?: string) {
  const ids = [references, inReplyTo]
    .filter(Boolean)
    .join(" ")
    .match(/<[^>]+>/g)
  return ids ? [...new Set(ids)].join(" ") : undefined
}
