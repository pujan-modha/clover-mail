import { relations } from "drizzle-orm"
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .$defaultFn(() => false)
    .notNull(),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .$defaultFn(() => new Date())
    .notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .$defaultFn(() => new Date())
    .notNull(),
})

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
})

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", {
    mode: "timestamp",
  }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", {
    mode: "timestamp",
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
})

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
})

export const mailAccounts = sqliteTable(
  "mail_accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("gmail"),
    providerAccountId: text("provider_account_id").notNull(),
    email: text("email").notNull(),
    displayName: text("display_name"),
    avatarUrl: text("avatar_url"),
    scopes: text("scopes"),
    syncStatus: text("sync_status").notNull().default("idle"),
    lastHistoryId: text("last_history_id"),
    nextPageToken: text("next_page_token"),
    lastSyncedAt: integer("last_synced_at", { mode: "timestamp" }),
    syncError: text("sync_error"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => ({
    userProviderIdx: uniqueIndex("mail_accounts_user_provider_idx").on(
      table.userId,
      table.provider,
      table.providerAccountId
    ),
  })
)

export const gmailLabels = sqliteTable(
  "gmail_labels",
  {
    id: text("id").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => mailAccounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type").notNull(),
    messageListVisibility: text("message_list_visibility"),
    labelListVisibility: text("label_list_visibility"),
    color: text("color"),
    messagesTotal: integer("messages_total").default(0),
    messagesUnread: integer("messages_unread").default(0),
    threadsTotal: integer("threads_total").default(0),
    threadsUnread: integer("threads_unread").default(0),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.accountId, table.id] }),
    accountIdx: index("gmail_labels_account_idx").on(table.accountId),
  })
)

export const gmailMessages = sqliteTable(
  "gmail_messages",
  {
    id: text("id").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => mailAccounts.id, { onDelete: "cascade" }),
    threadId: text("thread_id").notNull(),
    labelIds: text("label_ids", { mode: "json" }).$type<string[]>().notNull(),
    headers: text("headers", { mode: "json" })
      .$type<Record<string, string>>()
      .notNull(),
    snippet: text("snippet").notNull().default(""),
    internalDate: integer("internal_date", { mode: "timestamp" }).notNull(),
    historyId: text("history_id"),
    fromEmail: text("from_email"),
    fromName: text("from_name"),
    toEmails: text("to_emails", { mode: "json" }).$type<string[]>(),
    ccEmails: text("cc_emails", { mode: "json" }).$type<string[]>(),
    subject: text("subject"),
    sizeEstimate: integer("size_estimate").default(0),
    hasAttachments: integer("has_attachments", { mode: "boolean" })
      .default(false)
      .notNull(),
    attachmentCount: integer("attachment_count").default(0).notNull(),
    fetchedBodyAt: integer("fetched_body_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.accountId, table.id] }),
    accountDateIdx: index("gmail_messages_account_date_idx").on(
      table.accountId,
      table.internalDate
    ),
    threadIdx: index("gmail_messages_thread_idx").on(
      table.accountId,
      table.threadId
    ),
  })
)

export const gmailMessageBodies = sqliteTable(
  "gmail_message_bodies",
  {
    messageId: text("message_id").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => mailAccounts.id, { onDelete: "cascade" }),
    text: text("text"),
    html: text("html"),
    rawPayload: text("raw_payload", { mode: "json" }).$type<unknown>(),
    fetchedAt: integer("fetched_at", { mode: "timestamp" })
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.accountId, table.messageId] }),
  })
)

export const gmailAttachments = sqliteTable(
  "gmail_attachments",
  {
    id: text("id").notNull(),
    messageId: text("message_id").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => mailAccounts.id, { onDelete: "cascade" }),
    partId: text("part_id"),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").default(0).notNull(),
    isInline: integer("is_inline", { mode: "boolean" }).default(false).notNull(),
    contentId: text("content_id"),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.accountId, table.messageId, table.id] }),
    messageIdx: index("gmail_attachments_message_idx").on(
      table.accountId,
      table.messageId
    ),
  })
)

export const localDrafts = sqliteTable("local_drafts", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => mailAccounts.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  gmailDraftId: text("gmail_draft_id"),
  threadId: text("thread_id"),
  mode: text("mode").notNull().default("new"),
  inReplyToMessageId: text("in_reply_to_message_id"),
  to: text("to", { mode: "json" }).$type<string[]>().notNull(),
  cc: text("cc", { mode: "json" }).$type<string[]>().notNull(),
  bcc: text("bcc", { mode: "json" }).$type<string[]>().notNull(),
  subject: text("subject").notNull().default(""),
  html: text("html").notNull().default(""),
  text: text("text").notNull().default(""),
  attachments: text("attachments", { mode: "json" })
    .$type<UploadedAttachmentRecord[]>()
    .notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .$defaultFn(() => new Date())
    .notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .$defaultFn(() => new Date())
    .notNull(),
})

export const scheduledSends = sqliteTable("scheduled_sends", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => mailAccounts.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  payload: text("payload", { mode: "json" }).$type<unknown>().notNull(),
  sendAt: integer("send_at", { mode: "timestamp" }).notNull(),
  status: text("status").notNull().default("pending"),
  error: text("error"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .$defaultFn(() => new Date())
    .notNull(),
})

export const localSnoozes = sqliteTable(
  "local_snoozes",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => mailAccounts.id, { onDelete: "cascade" }),
    messageId: text("message_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    snoozeUntil: integer("snooze_until", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.accountId, table.messageId] }),
  })
)

export const mailUiPreferences = sqliteTable("mail_ui_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  activeAccountId: text("active_account_id"),
  density: text("density").notNull().default("compact"),
  splitSize: integer("split_size").default(42),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .$defaultFn(() => new Date())
    .notNull(),
})

export type UploadedAttachmentRecord = {
  filename: string
  contentType: string
  data: string
  size: number
}

export const mailAccountRelations = relations(mailAccounts, ({ many }) => ({
  labels: many(gmailLabels),
  messages: many(gmailMessages),
}))

export const schema = {
  user,
  session,
  account,
  verification,
  mailAccounts,
  gmailLabels,
  gmailMessages,
  gmailMessageBodies,
  gmailAttachments,
  localDrafts,
  scheduledSends,
  localSnoozes,
  mailUiPreferences,
}
