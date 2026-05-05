import { describe, expect, it } from "vitest"

import { buildRawMime } from "@/lib/gmail/mime"

describe("buildRawMime", () => {
  it("creates base64url raw MIME with reply headers and attachments", () => {
    const raw = buildRawMime({
      accountId: "acc",
      mode: "reply",
      from: "me@example.com",
      to: ["you@example.com"],
      cc: [],
      bcc: [],
      subject: "Re: Hello",
      html: "<p>Hi</p>",
      text: "Hi",
      inReplyToMessageId: "<abc@example.com>",
      attachments: [
        {
          filename: "note.txt",
          contentType: "text/plain",
          data: Buffer.from("hello").toString("base64"),
          size: 5,
        },
      ],
    })

    expect(raw).not.toContain("+")
    expect(raw).not.toContain("/")
    const decoded = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")
    expect(decoded).toContain("In-Reply-To")
    expect(decoded).toContain("note.txt")
    expect(decoded).toContain("multipart/mixed")
  })
})

