"use client"

import * as React from "react"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useVirtualizer } from "@tanstack/react-virtual"
import Link from "@tiptap/extension-link"
import Placeholder from "@tiptap/extension-placeholder"
import Underline from "@tiptap/extension-underline"
import { EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import {
  RiArchiveLine,
  RiArrowLeftLine,
  RiAttachment2,
  RiBold,
  RiCheckboxBlankCircleLine,
  RiCheckboxCircleLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiErrorWarningLine,
  RiItalic,
  RiInboxLine,
  RiMailLine,
  RiMailOpenLine,
  RiRefreshLine,
  RiSearchLine,
  RiSendPlaneLine,
  RiSpam2Line,
  RiStarFill,
  RiStarLine,
  RiTimeLine,
  RiUnderline,
  type RemixiconComponentType,
} from "@remixicon/react"
import { toast } from "sonner"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { authClient } from "@/lib/auth-client"
import {
  deleteForever,
  getAccounts,
  getLabels,
  getMessage,
  getMessages,
  modifyMessage,
  sendMail,
  syncAccount,
  trashMessage,
  type GmailLabelRecord,
  type MailAccount,
  type MailMessage,
  type MailMessageDetail,
} from "@/lib/mail/api"
import { useMailStore } from "@/lib/stores/mail-store"
import { cn } from "@/lib/utils"
import { ComposeSheet } from "./mail-compose"

const SYSTEM_FOLDERS = [
  { id: "INBOX", name: "Inbox", icon: RiInboxLine },
  { id: "STARRED", name: "Starred", icon: RiStarLine },
  { id: "IMPORTANT", name: "Important", icon: RiErrorWarningLine },
  { id: "SENT", name: "Sent", icon: RiSendPlaneLine },
  { id: "DRAFT", name: "Drafts", icon: RiMailLine },
  { id: "SNOOZED", name: "Snoozed", icon: RiTimeLine },
  { id: "SPAM", name: "Spam", icon: RiSpam2Line },
  { id: "TRASH", name: "Trash", icon: RiDeleteBinLine },
  { id: "ALL", name: "All mail", icon: RiArchiveLine },
]

const autoReadInFlight = new Set<string>()

export function MailApp() {
  const session = authClient.useSession()

  if (session.isPending) {
    return <LoadingScreen />
  }

  if (!session.data) {
    return <LoginScreen />
  }

  return <MailboxShell />
}

function LoginScreen() {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="grid w-full max-w-4xl border bg-card md:grid-cols-[1fr_360px]">
        <section className="flex min-h-[420px] flex-col justify-between p-8">
          <div className="flex flex-col gap-4">
            <Badge variant="outline" className="w-fit">
              Gmail OAuth mailbox
            </Badge>
            <h1 className="font-heading text-5xl font-medium tracking-tight md:text-7xl">
              Clover Mail
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
              A brutal, fast, professional mailbox shell for Gmail. Connect with Google,
              sync recent mail, read, search, star, archive, compose, attach, schedule,
              and keep moving.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
            <span>Read</span>
            <span>/</span>
            <span>Modify</span>
            <span>/</span>
            <span>Compose</span>
            <span>/</span>
            <span>Send</span>
          </div>
        </section>
        <aside className="flex flex-col justify-between border-t p-6 md:border-l md:border-t-0">
          <div className="flex flex-col gap-2">
            <h2 className="font-heading text-xl font-medium">Connect Gmail</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Google restricted scopes required. Use a test user until OAuth verification is complete.
            </p>
          </div>
          <Button
            size="lg"
            onClick={() =>
              authClient.signIn.social({
                provider: "google",
                callbackURL: "/",
              })
            }
          >
            <RiMailLine data-icon="inline-start" />
            Continue with Gmail
          </Button>
        </aside>
      </div>
    </main>
  )
}

function LoadingScreen() {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-md flex-col gap-3">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </main>
  )
}

function MailboxShell() {
  const queryClient = useQueryClient()
  const {
    activeAccountId,
    activeLabel,
    query,
    selectedMessageId,
    selectedIds,
    commandOpen,
    setActiveAccountId,
    setActiveLabel,
    setQuery,
    setSelectedMessageId,
    clearSelection,
    setCommandOpen,
    openCompose,
  } = useMailStore()
  const [searchValue, setSearchValue] = React.useState(query)

  const accountsQuery = useQuery({
    queryKey: ["mail", "accounts"],
    queryFn: getAccounts,
  })
  const accounts = accountsQuery.data?.accounts ?? []
  const account = accounts.find((item) => item.id === activeAccountId) ?? accounts[0]

  React.useEffect(() => {
    if (!activeAccountId && account?.id) {
      setActiveAccountId(account.id)
    }
  }, [account?.id, activeAccountId, setActiveAccountId])

  const labelsQuery = useQuery({
    queryKey: ["mail", "labels", account?.id],
    queryFn: () => getLabels(account?.id),
    enabled: Boolean(account?.id),
  })

  const messagesQuery = useInfiniteQuery({
    queryKey: ["mail", "messages", account?.id, activeLabel, query],
    queryFn: ({ pageParam, signal }) =>
      getMessages({
        accountId: account?.id,
        label: activeLabel,
        q: query,
        pageToken: pageParam,
      }, signal),
    enabled: Boolean(account?.id),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextPageToken ?? undefined,
  })

  React.useEffect(() => {
    setSearchValue(query)
  }, [query])

  React.useEffect(() => {
    const timeout = window.setTimeout(() => {
      setQuery(searchValue)
    }, 700)
    return () => window.clearTimeout(timeout)
  }, [searchValue, setQuery])

  const syncMutation = useMutation({
    mutationFn: syncAccount,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["mail"] })
      toast.success("Mailbox synced")
    },
    onError: (error) => toast.error(error.message),
  })

  React.useEffect(() => {
    if (!account?.id) return
    const interval = window.setInterval(() => {
      syncMutation.mutate()
    }, 60_000)
    return () => window.clearInterval(interval)
  }, [account?.id, syncMutation])

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isTyping(event.target)) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setCommandOpen(true)
      }
      if (event.key.toLowerCase() === "c") {
        event.preventDefault()
        openCompose("new")
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [openCompose, selectedMessageId, setCommandOpen])

  const messages = messagesQuery.data?.pages.flatMap((page) => page.messages) ?? []
  const labels = labelsQuery.data?.labels ?? []
  const selectedMessage = messages.find((message) => message.id === selectedMessageId)

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground lg:flex">
        <MailboxSidebar
          accounts={accounts}
          labels={labels}
          activeAccountId={account?.id}
          activeLabel={activeLabel}
          syncStatus={account?.syncStatus}
          onAccount={setActiveAccountId}
          onLabel={setActiveLabel}
          onCompose={() => openCompose("new")}
        />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-14 items-center gap-2 border-b px-2 md:px-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <RiSearchLine className="shrink-0 text-muted-foreground" />
            <Input
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder="Search mail, sender, subject, Gmail query..."
              className="h-9 border-0 bg-transparent shadow-none"
            />
          </div>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => syncMutation.mutate()}
                  disabled={syncMutation.isPending}
                />
              }
            >
              <RiRefreshLine />
            </TooltipTrigger>
            <TooltipContent>Refresh</TooltipContent>
          </Tooltip>
          <Button variant="outline" size="sm" className="hidden sm:inline-flex" onClick={() => setCommandOpen(true)}>
            Command <Kbd>⌘K</Kbd>
          </Button>
          <AccountBadge account={account} />
        </header>

        {selectedIds.length > 0 && (
          <BulkToolbar ids={selectedIds} accountId={account?.id} onDone={clearSelection} />
        )}

        <div className="flex gap-2 overflow-x-auto border-b px-2 py-2 lg:hidden">
          {SYSTEM_FOLDERS.map((folder) => {
            const Icon = folder.icon
            return (
              <Button
                key={folder.id}
                variant={activeLabel === folder.id ? "default" : "outline"}
                size="sm"
                onClick={() => setActiveLabel(folder.id)}
              >
                <Icon data-icon="inline-start" className="size-4" />
                {folder.name}
              </Button>
            )
          })}
        </div>

        <div className="min-h-0 flex-1 lg:hidden">
          {selectedMessageId ? (
            <MessageReader
              accountId={account?.id}
              accountEmail={account?.email}
              messageId={selectedMessageId}
              onBack={() => setSelectedMessageId(undefined)}
            />
          ) : (
            <MessageList
              messages={messages}
              loading={messagesQuery.isPending}
              loadingMore={messagesQuery.isFetchingNextPage}
              hasMore={messagesQuery.hasNextPage}
              activeId={selectedMessageId}
              onOpen={setSelectedMessageId}
              onLoadMore={() => messagesQuery.fetchNextPage()}
            />
          )}
        </div>

        <ResizablePanelGroup orientation="horizontal" className="hidden min-h-0 flex-1 lg:flex">
          <ResizablePanel defaultSize={42} minSize={28}>
            <MessageList
              messages={messages}
              loading={messagesQuery.isPending}
              loadingMore={messagesQuery.isFetchingNextPage}
              hasMore={messagesQuery.hasNextPage}
              activeId={selectedMessageId}
              onOpen={setSelectedMessageId}
              onLoadMore={() => messagesQuery.fetchNextPage()}
            />
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize={58} minSize={35}>
            <MessageReader
              accountId={account?.id}
              accountEmail={account?.email}
              messageId={selectedMessageId}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </main>
      <ComposeSheet accountId={account?.id} replyMessageId={selectedMessageId} />
      <CommandMenu
        open={commandOpen}
        onOpenChange={setCommandOpen}
        activeLabel={activeLabel}
        onLabel={setActiveLabel}
        onCompose={() => openCompose("new")}
        onRefresh={() => syncMutation.mutate()}
        selectedMessageId={selectedMessageId}
        selectedMessage={selectedMessage}
        accountId={account?.id}
      />
    </div>
  )
}

function MailboxSidebar(props: {
  accounts: MailAccount[]
  labels: GmailLabelRecord[]
  activeAccountId?: string
  activeLabel: string
  syncStatus?: string
  onAccount: (id: string) => void
  onLabel: (id: string) => void
  onCompose: () => void
}) {
  const userLabels = props.labels.filter((label) => label.type === "user")
  return (
    <>
      <div className="flex h-14 items-center justify-between border-b px-3">
        <div className="font-heading text-lg font-medium">Clover</div>
        <Badge variant="outline">{props.syncStatus ?? "idle"}</Badge>
      </div>
      <div className="p-3">
        <Button className="w-full" onClick={props.onCompose}>
          <RiMailLine data-icon="inline-start" />
          Compose
        </Button>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 p-2">
          {SYSTEM_FOLDERS.map((folder) => (
            <SidebarButton
              key={folder.id}
              active={props.activeLabel === folder.id}
              icon={folder.icon}
              label={folder.name}
              onClick={() => props.onLabel(folder.id)}
            />
          ))}
          <Separator className="my-2" />
          <div className="px-2 py-1 text-xs uppercase text-muted-foreground">Labels</div>
          {userLabels.map((label) => (
            <SidebarButton
              key={label.id}
              active={props.activeLabel === label.id}
              icon={RiCheckboxBlankCircleLine}
              label={label.name}
              count={label.messagesUnread ?? undefined}
              onClick={() => props.onLabel(label.id)}
            />
          ))}
        </div>
      </ScrollArea>
      <div className="border-t p-2">
        {props.accounts.map((account) => (
          <button
            key={account.id}
            className={cn(
              "flex w-full items-center gap-2 border px-2 py-2 text-left text-xs",
              props.activeAccountId === account.id && "bg-sidebar-accent text-sidebar-accent-foreground"
            )}
            onClick={() => props.onAccount(account.id)}
          >
            <Avatar className="size-7">
              <AvatarImage src={account.avatarUrl ?? undefined} />
              <AvatarFallback>{account.email.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <span className="min-w-0 truncate">{account.email}</span>
          </button>
        ))}
      </div>
    </>
  )
}

function SidebarButton(props: {
  active: boolean
  icon: RemixiconComponentType
  label: string
  count?: number
  onClick: () => void
}) {
  const Icon = props.icon
  return (
    <button
      onClick={props.onClick}
      className={cn(
        "flex items-center gap-2 border border-transparent px-2 py-2 text-left text-sm",
        props.active && "border-border bg-sidebar-accent text-sidebar-accent-foreground"
      )}
    >
      <Icon className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.count ? <Badge variant="secondary">{props.count}</Badge> : null}
    </button>
  )
}

function MessageList(props: {
  messages: MailMessage[]
  loading: boolean
  loadingMore: boolean
  hasMore: boolean
  activeId?: string
  onOpen: (id: string) => void
  onLoadMore: () => void
}) {
  const parentRef = React.useRef<HTMLDivElement>(null)
  const rowVirtualizer = useVirtualizer({
    count: props.messages.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 92,
    overscan: 12,
  })

  if (props.loading) {
    return (
      <div className="flex flex-col gap-2 p-3">
        {Array.from({ length: 10 }).map((_, index) => (
          <Skeleton key={index} className="h-20 w-full" />
        ))}
      </div>
    )
  }

  if (props.messages.length === 0) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>No messages</EmptyTitle>
          <EmptyDescription>Sync or search another label.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div ref={parentRef} className="h-full overflow-auto">
      <div
        className="relative w-full"
        style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
      >
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const message = props.messages[virtualRow.index]
          return (
            <MessageRow
              key={message.id}
              message={message}
              active={props.activeId === message.id}
              onOpen={() => props.onOpen(message.id)}
              style={{
                transform: `translateY(${virtualRow.start}px)`,
                height: virtualRow.size,
              }}
            />
          )
        })}
      </div>
      {props.hasMore ? (
        <div className="border-t p-3">
          <Button
            variant="outline"
            className="w-full"
            onClick={props.onLoadMore}
            disabled={props.loadingMore}
          >
            {props.loadingMore ? "Loading older mail..." : "Load older mail"}
          </Button>
        </div>
      ) : (
        <div className="border-t p-3 text-center text-xs text-muted-foreground">
          End of loaded mailbox
        </div>
      )}
    </div>
  )
}

function MessageRow(props: {
  message: MailMessage
  active: boolean
  onOpen: () => void
  style: React.CSSProperties
}) {
  const { toggleSelectedId, selectedIds } = useMailStore()
  const labels = props.message.labelIds ?? []
  const unread = labels.includes("UNREAD")
  const starred = labels.includes("STARRED")
  const important = labels.includes("IMPORTANT")
  return (
    <div className="absolute left-0 top-0 w-full px-2 py-1" style={props.style}>
      <button
        className={cn(
          "grid h-full w-full grid-cols-[auto_1fr_auto] gap-3 border bg-card p-3 text-left transition-colors",
          props.active && "bg-accent text-accent-foreground",
          unread && "border-foreground"
        )}
        onClick={props.onOpen}
      >
        <span className="flex flex-col items-center gap-2">
          <Checkbox
            checked={selectedIds.includes(props.message.id)}
            onCheckedChange={() => toggleSelectedId(props.message.id)}
            onClick={(event) => event.stopPropagation()}
          />
          {starred ? <RiStarFill className="size-4" /> : <RiStarLine className="size-4 text-muted-foreground" />}
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className={cn("truncate text-sm", unread && "font-medium")}>
              {props.message.fromName || props.message.fromEmail || "Unknown sender"}
            </span>
            {important ? <RiErrorWarningLine className="size-4 shrink-0" /> : null}
            {props.message.hasAttachments ? <RiAttachment2 className="size-4 shrink-0" /> : null}
          </span>
          <span className={cn("block truncate text-sm", unread && "font-medium")}>
            {props.message.subject || "(no subject)"}
          </span>
          <span className="mt-1 block truncate text-xs text-muted-foreground">
            {props.message.snippet}
          </span>
        </span>
        <span className="hidden whitespace-nowrap text-xs text-muted-foreground sm:block">
          {formatDate(props.message.internalDate)}
        </span>
      </button>
    </div>
  )
}

function MessageReader(props: {
  accountId?: string
  accountEmail?: string
  messageId?: string
  onBack?: () => void
}) {
  const queryClient = useQueryClient()
  const [replyMode, setReplyMode] = React.useState<"reply" | "replyAll" | "forward" | null>(null)
  const messageQuery = useQuery({
    queryKey: ["mail", "message", props.accountId, props.messageId],
    queryFn: () => getMessage(props.messageId!, props.accountId),
    enabled: Boolean(props.accountId && props.messageId),
  })

  const mutate = useMutation({
    mutationFn: (input: { addLabelIds?: string[]; removeLabelIds?: string[] }) =>
      modifyMessage(props.messageId!, { accountId: props.accountId, ...input }),
    onMutate: (input) => {
      if (!props.messageId) return
      updateMessageLabels(queryClient, props.messageId, input.addLabelIds ?? [], input.removeLabelIds ?? [])
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["mail"] })
    },
    onError: (error) => toast.error(error.message),
  })

  const trash = useMutation({
    mutationFn: () => trashMessage(props.messageId!, props.accountId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mail"] }),
  })

  const message = messageQuery.data?.message

  React.useEffect(() => {
    setReplyMode(null)
  }, [props.messageId])

  React.useEffect(() => {
    if (
      !message ||
      !props.messageId ||
      !message.labelIds?.includes("UNREAD") ||
      autoReadInFlight.has(props.messageId)
    ) {
      return
    }
    autoReadInFlight.add(props.messageId)
    mutate.mutate({ removeLabelIds: ["UNREAD"] })
  }, [message, mutate, props.messageId])

  if (!props.messageId) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Select a message</EmptyTitle>
          <EmptyDescription>Open mail, act fast, keep context.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  if (messageQuery.isPending) {
    return (
      <div className="flex h-full flex-col gap-4 p-5">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-80 w-full" />
      </div>
    )
  }

  if (!message) {
    return <Empty className="h-full"><EmptyTitle>Message unavailable</EmptyTitle></Empty>
  }

  const labels = message.labelIds ?? []
  const unread = labels.includes("UNREAD")
  const starred = labels.includes("STARRED")
  const important = labels.includes("IMPORTANT")

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 overflow-x-auto border-b p-2 md:p-3">
        {props.onBack ? (
          <Button variant="ghost" size="icon" onClick={props.onBack}>
            <RiArrowLeftLine className="size-4" />
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="icon"
          onClick={() =>
            mutate.mutate({
              addLabelIds: starred ? [] : ["STARRED"],
              removeLabelIds: starred ? ["STARRED"] : [],
            })
          }
        >
          {starred ? <RiStarFill className="size-4" /> : <RiStarLine className="size-4" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() =>
            mutate.mutate({
              addLabelIds: important ? [] : ["IMPORTANT"],
              removeLabelIds: important ? ["IMPORTANT"] : [],
            })
          }
        >
          <RiErrorWarningLine className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() =>
            mutate.mutate({
              addLabelIds: unread ? [] : ["UNREAD"],
              removeLabelIds: unread ? ["UNREAD"] : [],
            })
          }
        >
          {unread ? <RiMailOpenLine className="size-4" /> : <RiMailLine className="size-4" />}
        </Button>
        <Button variant="ghost" size="icon" onClick={() => trash.mutate()}>
          <RiDeleteBinLine className="size-4" />
        </Button>
        <Separator orientation="vertical" className="mx-1 h-6" />
        <Button size="sm" variant="outline" onClick={() => setReplyMode("reply")}>Reply</Button>
        <Button size="sm" variant="outline" onClick={() => setReplyMode("replyAll")}>Reply all</Button>
        <Button size="sm" variant="outline" onClick={() => setReplyMode("forward")}>Forward</Button>
      </div>
      <ScrollArea className="min-h-0 flex-1 overflow-x-hidden">
        <article className="mx-auto flex max-w-5xl flex-col gap-5 p-4 md:p-6">
          <header className="flex flex-col gap-3 border-b pb-5">
            <h1 className="font-heading text-xl font-medium md:text-3xl">{message.subject || "(no subject)"}</h1>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Avatar className="size-9">
                <AvatarFallback>{(message.fromName || message.fromEmail || "?").slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span>{message.fromName || message.fromEmail}</span>
              <span>to {(message.toEmails ?? []).join(", ") || "me"}</span>
              <span>{formatDate(message.internalDate)}</span>
            </div>
          </header>
          {message.attachments?.length ? (
            <div className="flex flex-wrap gap-2">
              {message.attachments.map((attachment) => (
                <a
                  key={attachment.id}
                  href={`/api/mail/messages/${message.id}/attachments/${attachment.id}?accountId=${message.accountId}`}
                  className="inline-flex items-center gap-2 border px-3 py-2 text-xs"
                >
                  <RiAttachment2 />
                  {attachment.filename}
                </a>
              ))}
            </div>
          ) : null}
          {replyMode ? (
            <InlineReplyEditor
              key={`${message.id}-${replyMode}`}
              accountId={props.accountId}
              accountEmail={props.accountEmail}
              message={message}
              mode={replyMode}
              onCancel={() => setReplyMode(null)}
              onSent={() => {
                setReplyMode(null)
                queryClient.invalidateQueries({ queryKey: ["mail"] })
              }}
            />
          ) : null}
          {message.body?.html ? (
            <EmailHtmlFrame message={message} />
          ) : (
            <pre className="whitespace-pre-wrap font-mono text-sm leading-relaxed">
              {message.body?.text || message.snippet}
            </pre>
          )}
        </article>
      </ScrollArea>
    </div>
  )
}

function EmailHtmlFrame({ message }: { message: MailMessageDetail }) {
  const iframeRef = React.useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = React.useState(480)
  const bodyHtml = React.useMemo(() => {
    const html = rewriteCidSources(message.body?.html ?? "", message)
    return stripLeadingDuplicateSubject(html, message.subject ?? "")
  }, [message])
  const srcDoc = React.useMemo(
    () => `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <base target="_blank" />
    <style>
      html, body {
        height: auto !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        background: transparent;
        color-scheme: light;
        overflow: hidden !important;
      }
      body {
        background: #fff;
        overflow-wrap: anywhere;
        word-break: normal;
      }
      img, video {
        max-width: 100%;
        height: auto;
      }
      table {
        max-width: 100%;
      }
      center {
        max-width: 100%;
      }
      pre {
        white-space: pre-wrap;
      }
    </style>
  </head>
  <body>${bodyHtml}</body>
</html>`,
    [bodyHtml]
  )

  const resize = React.useCallback(() => {
    const doc = iframeRef.current?.contentDocument
    if (!doc) return
    const nextHeight = Math.max(
      560,
      doc.documentElement.scrollHeight,
      doc.body.scrollHeight,
      doc.documentElement.offsetHeight,
      doc.body.offsetHeight
    )
    setHeight(nextHeight)
  }, [])

  React.useEffect(() => {
    const timeouts = [50, 200, 600, 1200].map((delay) => window.setTimeout(resize, delay))
    return () => timeouts.forEach(window.clearTimeout)
  }, [resize, srcDoc])

  return (
    <iframe
      ref={iframeRef}
      title={message.subject || "Email content"}
      srcDoc={srcDoc}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      scrolling="no"
      className="block w-full border bg-white"
      style={{ height, overflow: "hidden" }}
      onLoad={resize}
    />
  )
}

function rewriteCidSources(html: string, message: MailMessageDetail) {
  const cidToAttachment = new Map(
    (message.attachments ?? [])
      .filter((attachment) => attachment.contentId)
      .map((attachment) => [attachment.contentId?.replace(/[<>]/g, ""), attachment.id])
  )

  return html.replace(/src=(["'])cid:([^"']+)\1/gi, (match, quote: string, cid: string) => {
    const cleanCid = decodeURIComponent(cid).replace(/[<>]/g, "")
    const attachmentId = cidToAttachment.get(cleanCid)
    if (!attachmentId) return match
    return `src=${quote}/api/mail/messages/${message.id}/attachments/${attachmentId}?accountId=${encodeURIComponent(message.accountId)}${quote}`
  })
}

function InlineReplyEditor({
  accountId,
  accountEmail,
  message,
  mode,
  onCancel,
  onSent,
}: {
  accountId?: string
  accountEmail?: string
  message: MailMessageDetail
  mode: "reply" | "replyAll" | "forward"
  onCancel: () => void
  onSent: () => void
}) {
  const initialRecipients = React.useMemo(
    () => replyRecipients(message, mode, accountEmail),
    [accountEmail, message, mode]
  )
  const [to, setTo] = React.useState(initialRecipients.to.join(", "))
  const [cc, setCc] = React.useState(initialRecipients.cc.join(", "))
  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder: replyPlaceholder(mode) }),
    ],
    content: "",
    immediatelyRender: false,
  })
  const mutation = useMutation({
    mutationFn: () => {
      return sendMail({
        accountId: accountId!,
        mode,
        threadId: message.threadId,
        inReplyToMessageId: messageHeader(message, "message-id") ?? message.id,
        references: buildReplyReferences(message),
        to: parseRecipientInput(to),
        cc: parseRecipientInput(cc),
        bcc: [],
        subject: replySubject(message.subject ?? "", mode),
        html: editor?.getHTML() ?? "",
        text: editor?.getText() ?? "",
        attachments: [],
      })
    },
    onSuccess: () => {
      toast.success(mode === "forward" ? "Forward sent" : "Reply sent")
      editor?.commands.clearContent()
      onSent()
    },
    onError: (error) => toast.error(error.message),
  })

  return (
    <section className="border bg-card">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <div className="min-w-0 text-sm">
          <span className="font-medium">{replyTitle(mode)}</span>
          <span className="ml-2 text-muted-foreground">{replySubject(message.subject ?? "", mode)}</span>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onCancel}>
          <RiCloseLine />
        </Button>
      </div>
      <div className="grid gap-2 border-b p-3 md:grid-cols-2">
        <Input placeholder="To" value={to} onChange={(event) => setTo(event.target.value)} />
        <Input placeholder="Cc" value={cc} onChange={(event) => setCc(event.target.value)} />
      </div>
      <div className="flex items-center gap-1 border-b p-1">
        <Button variant="ghost" size="icon-sm" onClick={() => editor?.chain().focus().toggleBold().run()}>
          <RiBold />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <RiItalic />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => editor?.chain().focus().toggleUnderline().run()}>
          <RiUnderline />
        </Button>
      </div>
      <div className="min-h-36 p-3">
        <EditorContent editor={editor} className="text-sm leading-relaxed" />
      </div>
      <div className="flex items-center gap-2 border-t p-3">
        <Button
          onClick={() => mutation.mutate()}
          disabled={
            !accountId ||
            mutation.isPending ||
            !editor?.getText().trim() ||
            parseRecipientInput(to).length === 0
          }
        >
          <RiSendPlaneLine data-icon="inline-start" />
          Send
        </Button>
        <Button variant="outline" onClick={onCancel}>
          Discard
        </Button>
      </div>
    </section>
  )
}

function stripLeadingDuplicateSubject(html: string, subject: string) {
  const normalizedSubject = subject.trim().replace(/\s+/g, " ")
  if (!normalizedSubject) {
    return html
  }
  const normalizedHtml = html.trimStart()
  const escapedSubject = normalizedSubject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const match = normalizedHtml.match(new RegExp(`^\\s*${escapedSubject}\\s*`, "i"))
  if (match) {
    return normalizedHtml.slice(match[0].length).trimStart()
  }
  return html
}

function messageHeader(message: MailMessageDetail, key: string) {
  const headers = message.headers ?? {}
  return headers[key.toLowerCase()] ?? headers[key] ?? null
}

function buildReplyReferences(message: MailMessageDetail) {
  const references = messageHeader(message, "references")
  const messageId = messageHeader(message, "message-id")
  return [references, messageId].filter(Boolean).join(" ") || undefined
}

function replySubject(subject: string, mode: "reply" | "replyAll" | "forward") {
  const prefix = mode === "forward" ? "Fwd:" : "Re:"
  return subject.toLowerCase().startsWith(prefix.toLowerCase()) ? subject : `${prefix} ${subject}`
}

function replyRecipients(
  message: MailMessageDetail,
  mode: "reply" | "replyAll" | "forward",
  accountEmail?: string
) {
  if (mode === "forward") {
    return { to: [], cc: [] }
  }
  const ownEmail = accountEmail?.toLowerCase()
  const replyTo = messageHeader(message, "reply-to")
  const fromHeader = messageHeader(message, "from")
  const fromEmail =
    normalizeEmail(replyTo ?? "") ??
    normalizeEmail(fromHeader ?? "") ??
    normalizeEmail(message.fromEmail ?? "")
  const from = fromEmail ? [fromEmail] : []
  const sentByMe = fromEmail?.toLowerCase() === ownEmail
  if (sentByMe) {
    const sentRecipients = dedupeEmails((message.toEmails ?? []).map((email) => normalizeEmail(email) ?? ""))
    return { to: sentRecipients, cc: [] }
  }
  if (mode === "reply") {
    return { to: from, cc: [] }
  }
  const all = [...from, ...(message.toEmails ?? []).map((email) => normalizeEmail(email) ?? "")]
  const to = dedupeEmails(all).filter((email) => email.toLowerCase() !== ownEmail)
  const cc = dedupeEmails((message.ccEmails ?? []).map((email) => normalizeEmail(email) ?? "")).filter(
    (email) => email.toLowerCase() !== ownEmail
  )
  return { to: to.length ? to : from, cc }
}

function dedupeEmails(items: string[]) {
  return [...new Map(items.filter(Boolean).map((item) => [item.toLowerCase(), item])).values()]
}

function parseRecipientInput(value: string) {
  return value
    .split(/[,\s]+/)
    .map(normalizeEmail)
    .filter((item): item is string => Boolean(item))
}

function normalizeEmail(value: string) {
  return value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]
}

function updateMessageLabels(
  queryClient: ReturnType<typeof useQueryClient>,
  messageId: string,
  addLabelIds: string[],
  removeLabelIds: string[]
) {
  const apply = (message: MailMessage) => {
    if (message.id !== messageId) return message
    const labels = new Set(message.labelIds ?? [])
    for (const label of addLabelIds) labels.add(label)
    for (const label of removeLabelIds) labels.delete(label)
    return { ...message, labelIds: [...labels] }
  }

  queryClient.setQueriesData({ queryKey: ["mail", "messages"] }, (data: unknown) => {
    if (!data || typeof data !== "object" || !("pages" in data)) return data
    const paged = data as { pages: { messages: MailMessage[] }[] }
    return {
      ...paged,
      pages: paged.pages.map((page) => ({
        ...page,
        messages: page.messages.map(apply),
      })),
    }
  })

  queryClient.setQueriesData({ queryKey: ["mail", "message"] }, (data: unknown) => {
    if (!data || typeof data !== "object" || !("message" in data)) return data
    const detail = data as { message: MailMessageDetail }
    return { ...detail, message: apply(detail.message) }
  })
}

function replyTitle(mode: "reply" | "replyAll" | "forward") {
  if (mode === "replyAll") return "Reply all"
  if (mode === "forward") return "Forward"
  return "Reply"
}

function replyPlaceholder(mode: "reply" | "replyAll" | "forward") {
  if (mode === "forward") return "Add a note, then choose recipients."
  return "Write your reply..."
}

function BulkToolbar(props: { ids: string[]; accountId?: string; onDone: () => void }) {
  const queryClient = useQueryClient()
  const action = useMutation({
    mutationFn: async (op: "archive" | "read" | "unread" | "star" | "trash" | "delete") => {
      await Promise.all(
        props.ids.map((id) => {
          if (op === "trash") return trashMessage(id, props.accountId)
          if (op === "delete") return deleteForever(id, props.accountId)
          if (op === "archive") {
            return modifyMessage(id, { accountId: props.accountId, removeLabelIds: ["INBOX"] })
          }
          if (op === "read") {
            return modifyMessage(id, { accountId: props.accountId, removeLabelIds: ["UNREAD"] })
          }
          if (op === "unread") {
            return modifyMessage(id, { accountId: props.accountId, addLabelIds: ["UNREAD"] })
          }
          return modifyMessage(id, { accountId: props.accountId, addLabelIds: ["STARRED"] })
        })
      )
    },
    onMutate: (op) => {
      for (const id of props.ids) {
        if (op === "archive") updateMessageLabels(queryClient, id, [], ["INBOX"])
        if (op === "read") updateMessageLabels(queryClient, id, [], ["UNREAD"])
        if (op === "unread") updateMessageLabels(queryClient, id, ["UNREAD"], [])
        if (op === "star") updateMessageLabels(queryClient, id, ["STARRED"], [])
        if (op === "trash") updateMessageLabels(queryClient, id, ["TRASH"], ["INBOX"])
      }
    },
    onSuccess: () => {
      props.onDone()
      queryClient.invalidateQueries({ queryKey: ["mail"] })
    },
  })
  return (
    <div className="flex items-center gap-2 border-b bg-muted px-3 py-2 text-xs">
      <span>{props.ids.length} selected</span>
      <Button size="sm" variant="outline" onClick={() => action.mutate("archive")}>Archive</Button>
      <Button size="sm" variant="outline" onClick={() => action.mutate("read")}>Read</Button>
      <Button size="sm" variant="outline" onClick={() => action.mutate("unread")}>Unread</Button>
      <Button size="sm" variant="outline" onClick={() => action.mutate("star")}>Star</Button>
      <Button size="sm" variant="outline" onClick={() => action.mutate("trash")}>Trash</Button>
      <Button size="sm" variant="ghost" onClick={props.onDone}>
        <RiCloseLine />
      </Button>
    </div>
  )
}

function CommandMenu(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeLabel: string
  onLabel: (id: string) => void
  onCompose: () => void
  onRefresh: () => void
  selectedMessageId?: string
  selectedMessage?: MailMessage
  accountId?: string
}) {
  const queryClient = useQueryClient()
  const action = useMutation({
    mutationFn: (input: { addLabelIds?: string[]; removeLabelIds?: string[] }) =>
      modifyMessage(props.selectedMessageId!, { accountId: props.accountId, ...input }),
    onMutate: (input) => {
      if (!props.selectedMessageId) return
      updateMessageLabels(
        queryClient,
        props.selectedMessageId,
        input.addLabelIds ?? [],
        input.removeLabelIds ?? []
      )
      props.onOpenChange(false)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mail"] }),
    onError: (error) => toast.error(error.message),
  })
  const labels = props.selectedMessage?.labelIds ?? []
  const starred = labels.includes("STARRED")
  const unread = labels.includes("UNREAD")

  return (
    <CommandDialog open={props.open} onOpenChange={props.onOpenChange}>
      <Command>
        <CommandInput placeholder="Command or folder..." />
        <CommandList>
          <CommandEmpty>No command found.</CommandEmpty>
          <CommandGroup heading="Actions">
            <CommandItem onSelect={props.onCompose}>
              Compose <CommandShortcut>C</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={props.onRefresh}>
              Refresh <CommandShortcut>R</CommandShortcut>
            </CommandItem>
            {props.selectedMessageId ? (
              <>
                <CommandItem
                  onSelect={() =>
                    action.mutate({
                      addLabelIds: starred ? [] : ["STARRED"],
                      removeLabelIds: starred ? ["STARRED"] : [],
                    })
                  }
                >
                  {starred ? "Unstar message" : "Star message"}
                  <CommandShortcut>S</CommandShortcut>
                </CommandItem>
                <CommandItem
                  onSelect={() =>
                    action.mutate({
                      addLabelIds: unread ? [] : ["UNREAD"],
                      removeLabelIds: unread ? ["UNREAD"] : [],
                    })
                  }
                >
                  {unread ? "Mark read" : "Mark unread"}
                  <CommandShortcut>U</CommandShortcut>
                </CommandItem>
              </>
            ) : null}
          </CommandGroup>
          <CommandGroup heading="Folders">
            {SYSTEM_FOLDERS.map((folder) => (
              <CommandItem key={folder.id} onSelect={() => props.onLabel(folder.id)}>
                {props.activeLabel === folder.id ? <RiCheckboxCircleLine /> : <RiCheckboxBlankCircleLine />}
                {folder.name}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}

function AccountBadge({ account }: { account?: MailAccount }) {
  if (!account) return null
  return (
    <div className="hidden items-center gap-2 border px-2 py-1 text-xs lg:flex">
      <Avatar className="size-6">
        <AvatarImage src={account.avatarUrl ?? undefined} />
        <AvatarFallback>{account.email.slice(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>
      <span className="max-w-40 truncate">{account.email}</span>
    </div>
  )
}

function formatDate(value: string | Date) {
  const date = new Date(value)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" })
}

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  )
}
