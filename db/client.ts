import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"

import { schema } from "@/db/schema"

const url = process.env.DATABASE_URL ?? "file:local.db"

export const client = createClient({
  url,
  authToken: process.env.DATABASE_AUTH_TOKEN,
})

export const db = drizzle(client, { schema })
