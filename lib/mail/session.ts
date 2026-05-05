import { headers } from "next/headers"
import { NextResponse } from "next/server"

import { auth, type AuthSession } from "@/lib/auth"

export async function requireSession() {
  const session = (await auth.api.getSession({
    headers: await headers(),
  })) as AuthSession | null

  if (!session?.user?.id) {
    throw new Response("Unauthorized", { status: 401 })
  }

  return session
}

export function json<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init)
}

export function errorResponse(error: unknown) {
  if (error instanceof Response) {
    return error
  }

  const message = error instanceof Error ? error.message : "Unknown error"
  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : 500

  return NextResponse.json({ error: message }, { status })
}
