"use client";

import React, { useCallback, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { MessageSquare, X, Send, Plus, ArrowLeft, Loader2 } from "lucide-react";

interface Conversation {
  id: string;
  subject: string;
  status: string;
  updated_at: string;
}

interface ChatMessage {
  id: string;
  sender_type: string;
  message_body: string;
  is_read: boolean;
  created_at: string;
}

export function WebsiteChatWidget() {
  const [open, setOpen] = useState(false);
  const mounted = useSyncExternalStore(() => () => undefined, () => true, () => false);
  const [authState, setAuthState] = useState<"loading" | "authed" | "unauthed">("loading");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [subject, setSubject] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const loadConversations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meRes = await fetch("/api/auth/supabase/me", { credentials: "include" });
      if (!meRes.ok) {
        setAuthState("unauthed");
        return;
      }
      setAuthState("authed");
      const res = await fetch("/api/communication/conversations", { credentials: "include" });
      if (!res.ok) throw new Error("Unable to load conversations.");
      const json = await res.json();
      setConversations(json.conversations ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chat.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async (convId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/communication/conversations/${convId}/messages`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Unable to load messages.");
      const json = await res.json();
      setMessages(json.messages ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  async function handleToggleOpen() {
    const next = !open;
    setOpen(next);
    if (next) {
      await loadConversations();
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/communication/conversations", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: subject.trim(), message: draft.trim() }),
      });
      if (!res.ok) throw new Error("Failed to start conversation.");
      const json = await res.json();
      setSubject("");
      setDraft("");
      setCreating(false);
      await loadConversations();
      if (json.id) setSelectedId(json.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start conversation.");
    } finally {
      setSending(false);
    }
  }

  async function handleReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/communication/conversations/${selectedId}/messages`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: draft.trim() }),
      });
      if (!res.ok) throw new Error("Failed to send message.");
      setDraft("");
      await loadMessages(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label="Open communication centre"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-current transition hover:bg-white/10"
      >
        <MessageSquare className="h-4 w-4" />
      </button>

      {open && mounted && createPortal(
        <div className="fixed inset-y-0 right-0 z-[100] w-full max-w-md flex w-full max-w-md flex-col border-l border-neutral-200 bg-white text-neutral-900 shadow-2xl dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100">
          <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              {(selectedId || creating) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(null);
                    setCreating(false);
                  }}
                  aria-label="Back"
                  className="rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <h2 className="text-sm font-semibold">Eden Bounty Support</h2>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {error && (
              <div className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                {error}
              </div>
            )}

            {loading && authState === "loading" ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-5 w-5 animate-spin text-neutral-500" />
              </div>
            ) : authState === "unauthed" ? (
              <div className="py-10 text-center">
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  Please sign in to message the Eden Bounty team.
                </p>
                <div className="mt-4 flex justify-center gap-3">
                  <Link
                    href="/login"
                    onClick={() => setOpen(false)}
                    className="rounded-md bg-neutral-900 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-900"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setOpen(false)}
                    className="rounded-md border border-neutral-300 px-4 py-2 text-xs font-medium dark:border-neutral-700"
                  >
                    Register
                  </Link>
                </div>
              </div>
            ) : creating ? (
              <form onSubmit={handleCreate} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium">Subject</label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="How can we help?"
                    className="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Message</label>
                  <textarea
                    required
                    rows={4}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Write your message..."
                    className="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700"
                  />
                </div>
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Start Conversation
                </button>
              </form>
            ) : selectedId ? (
              <div className="space-y-3">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg p-3 text-sm ${
                      (m.sender_type === "CUSTOMER" || m.sender_type === "INVESTOR")
                        ? "ml-6 bg-neutral-900 text-white dark:bg-neutral-800"
                        : "mr-6 bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.message_body}</p>
                    <p className="mt-1 text-[10px] opacity-60">
                      {new Date(m.created_at).toLocaleString()} · {m.is_read ? "Read" : "Unread"}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-neutral-900 px-3 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-900"
                >
                  <Plus className="h-4 w-4" />
                  New Conversation
                </button>
                {conversations.length === 0 ? (
                  <p className="py-8 text-center text-xs text-neutral-500">No conversations yet.</p>
                ) : (
                  conversations.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(c.id);
                        void loadMessages(c.id);
                      }}
                      className="w-full rounded-lg border border-neutral-200 p-3 text-left transition hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">{c.subject}</span>
                        <span className="rounded bg-neutral-100 px-2 py-0.5 text-[10px] font-medium dark:bg-neutral-800">
                          {c.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-neutral-500">
                        {new Date(c.updated_at).toLocaleString()}
                      </p>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {selectedId && authState === "authed" && (
            <form onSubmit={handleReply} className="flex gap-2 border-t border-neutral-200 p-3 dark:border-neutral-800">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type a reply..."
                className="flex-1 rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label="Send reply"
                className="inline-flex items-center justify-center rounded-md bg-neutral-900 px-3 py-2 text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </form>
          )}
        </div>,
        document.body
      )}
    </>
  );
}
