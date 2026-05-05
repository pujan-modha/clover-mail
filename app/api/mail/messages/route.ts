import { listMessages as listGmailMessages, batchGetMessages } from "@/lib/gmail/client"
import { accountForUser, messagesByIds, saveParsedMessage } from "@/lib/mail/sync"
import { parseGmailMessage } from "@/lib/gmail/parser"
import { errorResponse, json, requireSession } from "@/lib/mail/session"

export async function GET(request: Request) {
  try {
    const session = await requireSession()
    const url = new URL(request.url)
    const account = await accountForUser(session, url.searchParams.get("accountId") ?? undefined)
    const label = url.searchParams.get("label") ?? "INBOX"
    const q = url.searchParams.get("q") ?? undefined
    const pageToken = url.searchParams.get("pageToken") ?? undefined
    const trimmedQuery = q?.trim()

    const listed = await listGmailMessages({
      labelIds: label && label !== "ALL" ? [label] : undefined,
      q: trimmedQuery,
      pageToken,
      includeSpamTrash: label === "TRASH" || label === "SPAM" || label === "ALL",
      maxResults: trimmedQuery ? 10 : 25,
    })
    const ids = (listed.messages ?? []).map((message) => message.id)
    const cached = await messagesByIds(account.id, ids)
    const cachedIds = new Set(cached.map((message) => message.id))
    const missingIds = ids.filter((id) => !cachedIds.has(id))

    if (missingIds.length > 0) {
      const gmailMessages = await batchGetMessages(missingIds, "metadata", trimmedQuery ? 3 : 2)
      const parsed = gmailMessages.map(parseGmailMessage)
      for (const message of parsed) {
        await saveParsedMessage(account.id, message)
      }
    }

    const rows = await messagesByIds(account.id, ids)
    const byId = new Map(rows.map((message) => [message.id, message]))
    return json({
      messages: ids.map((id) => byId.get(id)).filter(Boolean),
      nextPageToken: listed.nextPageToken ?? null,
      source: "gmail",
    })
  } catch (error) {
    return errorResponse(error)
  }
}
