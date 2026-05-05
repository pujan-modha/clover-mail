import { describe, expect, it } from "vitest"

import { parseGmailMessage } from "@/lib/gmail/parser"

const encode = (value: string) =>
  Buffer.from(value).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")

describe("parseGmailMessage", () => {
  it("extracts headers, bodies, and attachments from multipart mail", () => {
    const parsed = parseGmailMessage({
      id: "msg_1",
      threadId: "thread_1",
      labelIds: ["INBOX", "UNREAD"],
      snippet: "hello",
      historyId: "42",
      internalDate: String(Date.UTC(2026, 0, 1)),
      payload: {
        headers: [
          { name: "From", value: "Pujan <pujan@example.com>" },
          { name: "To", value: "me@example.com" },
          { name: "Subject", value: "Hello" },
        ],
        mimeType: "multipart/mixed",
        parts: [
          {
            mimeType: "multipart/alternative",
            parts: [
              { mimeType: "text/plain", body: { data: encode("Plain") } },
              { mimeType: "text/html", body: { data: encode("<p>HTML</p><script>bad()</script>") } },
            ],
          },
          {
            partId: "1",
            mimeType: "application/pdf",
            filename: "invoice.pdf",
            body: { attachmentId: "att_1", size: 123 },
          },
        ],
      },
    })

    expect(parsed.fromEmail).toBe("pujan@example.com")
    expect(parsed.subject).toBe("Hello")
    expect(parsed.text).toContain("Plain")
    expect(parsed.html).toContain("HTML")
    expect(parsed.html).not.toContain("script")
    expect(parsed.attachments).toHaveLength(1)
    expect(parsed.attachments[0]?.filename).toBe("invoice.pdf")
  })
})

