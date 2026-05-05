"use client"

import { create } from "zustand"

type ComposeMode = "new" | "reply" | "replyAll" | "forward"

type MailUiState = {
  activeAccountId?: string
  activeLabel: string
  query: string
  selectedMessageId?: string
  selectedIds: string[]
  commandOpen: boolean
  composeOpen: boolean
  composeMode: ComposeMode
  composeMessageId?: string
  setActiveAccountId: (id?: string) => void
  setActiveLabel: (label: string) => void
  setQuery: (query: string) => void
  setSelectedMessageId: (id?: string) => void
  toggleSelectedId: (id: string) => void
  clearSelection: () => void
  setCommandOpen: (open: boolean) => void
  openCompose: (mode?: ComposeMode, messageId?: string) => void
  closeCompose: () => void
}

export const useMailStore = create<MailUiState>((set) => ({
  activeLabel: "INBOX",
  query: "",
  selectedIds: [],
  commandOpen: false,
  composeOpen: false,
  composeMode: "new",
  setActiveAccountId: (id) => set({ activeAccountId: id }),
  setActiveLabel: (label) =>
    set({ activeLabel: label, selectedMessageId: undefined, selectedIds: [] }),
  setQuery: (query) => set({ query }),
  setSelectedMessageId: (id) => set({ selectedMessageId: id }),
  toggleSelectedId: (id) =>
    set((state) => ({
      selectedIds: state.selectedIds.includes(id)
        ? state.selectedIds.filter((item) => item !== id)
        : [...state.selectedIds, id],
    })),
  clearSelection: () => set({ selectedIds: [] }),
  setCommandOpen: (open) => set({ commandOpen: open }),
  openCompose: (mode = "new", messageId) =>
    set({ composeOpen: true, composeMode: mode, composeMessageId: messageId }),
  closeCompose: () =>
    set({ composeOpen: false, composeMode: "new", composeMessageId: undefined }),
}))
