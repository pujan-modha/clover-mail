"use client"

import * as React from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import Link from "@tiptap/extension-link"
import Placeholder from "@tiptap/extension-placeholder"
import Underline from "@tiptap/extension-underline"
import { EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import {
  RiAttachment2,
  RiBold,
  RiCalendarScheduleLine,
  RiCloseLine,
  RiItalic,
  RiSendPlaneLine,
  RiUnderline,
} from "@remixicon/react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { sendMail, saveDraft } from "@/lib/mail/api"
import { useMailStore } from "@/lib/stores/mail-store"

function splitRecipients(value: string) {
  return value
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

async function fileToAttachment(file: File) {
  const buffer = await file.arrayBuffer()
  let binary = ""
  for (const byte of new Uint8Array(buffer)) {
    binary += String.fromCharCode(byte)
  }
  return {
    filename: file.name,
    contentType: file.type || "application/octet-stream",
    data: btoa(binary),
    size: file.size,
  }
}

export function ComposeSheet({
  accountId,
  replyMessageId,
}: {
  accountId?: string
  replyMessageId?: string
}) {
  const queryClient = useQueryClient()
  const { composeOpen, composeMode, closeCompose } = useMailStore()
  const [to, setTo] = React.useState("")
  const [cc, setCc] = React.useState("")
  const [bcc, setBcc] = React.useState("")
  const [subject, setSubject] = React.useState("")
  const [textFallback, setTextFallback] = React.useState("")
  const [sendAt, setSendAt] = React.useState("")
  const [attachments, setAttachments] = React.useState<
    { filename: string; contentType: string; data: string; size: number }[]
  >([])

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder: "Write like a human. Send like a machine." }),
    ],
    content: "",
    immediatelyRender: false,
  })

  const resetCompose = React.useCallback(() => {
    setTo("")
    setCc("")
    setBcc("")
    setSubject("")
    setTextFallback("")
    setSendAt("")
    setAttachments([])
    editor?.commands.clearContent()
  }, [editor])

  const handleClose = React.useCallback(() => {
    resetCompose()
    closeCompose()
  }, [closeCompose, resetCompose])

  const sendMutation = useMutation({
    mutationFn: () =>
      sendMail({
        accountId: accountId!,
        mode: composeMode,
        threadId: undefined,
        inReplyToMessageId: replyMessageId,
        to: splitRecipients(to),
        cc: splitRecipients(cc),
        bcc: splitRecipients(bcc),
        subject,
        html: editor?.getHTML() ?? "",
        text: textFallback || editor?.getText() || "",
        attachments,
        sendAt: sendAt ? new Date(sendAt).toISOString() : undefined,
      }),
    onSuccess: () => {
      toast.success(sendAt ? "Send scheduled" : "Message sent")
      handleClose()
      queryClient.invalidateQueries({ queryKey: ["mail"] })
    },
    onError: (error) => toast.error(error.message),
  })

  const draftMutation = useMutation({
    mutationFn: () =>
      saveDraft({
        accountId: accountId!,
        mode: composeMode,
        threadId: undefined,
        inReplyToMessageId: replyMessageId,
        to: splitRecipients(to),
        cc: splitRecipients(cc),
        bcc: splitRecipients(bcc),
        subject,
        html: editor?.getHTML() ?? "",
        text: textFallback || editor?.getText() || "",
        attachments,
      }),
    onSuccess: () => toast.success("Draft saved"),
    onError: (error) => toast.error(error.message),
  })

  async function onFiles(files: FileList | null) {
    if (!files) return
    const next = await Promise.all(Array.from(files).map(fileToAttachment))
    setAttachments((current) => [...current, ...next])
  }

  return (
    <Sheet open={composeOpen} onOpenChange={(open) => (!open ? handleClose() : null)}>
      <SheetContent className="w-full sm:max-w-3xl" showCloseButton={false}>
        <SheetHeader className="border-b">
          <div className="flex items-center justify-between gap-2">
            <div>
              <SheetTitle>{composeMode === "new" ? "New message" : composeMode}</SheetTitle>
              <SheetDescription>Rich compose, Gmail send, attachment-safe MIME.</SheetDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={handleClose}>
              <RiCloseLine />
            </Button>
          </div>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-2 p-4">
          <Input placeholder="To" value={to} onChange={(event) => setTo(event.target.value)} />
          <div className="grid gap-2 md:grid-cols-2">
            <Input placeholder="Cc" value={cc} onChange={(event) => setCc(event.target.value)} />
            <Input placeholder="Bcc" value={bcc} onChange={(event) => setBcc(event.target.value)} />
          </div>
          <Input
            placeholder="Subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
          <div className="flex items-center gap-1 border p-1">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => editor?.chain().focus().toggleBold().run()}
            >
              <RiBold />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            >
              <RiItalic />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
            >
              <RiUnderline />
            </Button>
            <label className="ml-auto inline-flex cursor-pointer items-center gap-2 px-2 text-xs">
              <RiAttachment2 />
              Attach
              <input
                className="sr-only"
                type="file"
                multiple
                onChange={(event) => onFiles(event.target.files)}
              />
            </label>
          </div>
          <div className="min-h-72 flex-1 overflow-auto border p-3">
            <EditorContent editor={editor} className="max-w-none text-sm leading-relaxed" />
          </div>
          <Textarea
            placeholder="Plain text fallback (optional)"
            value={textFallback}
            onChange={(event) => setTextFallback(event.target.value)}
            className="min-h-20"
          />
          {attachments.length ? (
            <div className="flex flex-wrap gap-2">
              {attachments.map((attachment, index) => (
                <Badge key={`${attachment.filename}-${index}`} variant="secondary">
                  {attachment.filename}
                </Badge>
              ))}
            </div>
          ) : null}
          <div className="flex items-center gap-2">
            <RiCalendarScheduleLine className="text-muted-foreground" />
            <Input
              type="datetime-local"
              value={sendAt}
              onChange={(event) => setSendAt(event.target.value)}
            />
          </div>
        </div>
        <SheetFooter className="border-t sm:flex-row">
          <Button onClick={() => sendMutation.mutate()} disabled={!accountId || sendMutation.isPending}>
            <RiSendPlaneLine data-icon="inline-start" />
            {sendAt ? "Schedule" : "Send"}
          </Button>
          <Button variant="outline" onClick={() => draftMutation.mutate()} disabled={!accountId}>
            Save draft
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
