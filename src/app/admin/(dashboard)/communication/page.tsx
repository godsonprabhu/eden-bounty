"use client";

import React, { useCallback, useEffect, useState } from "react";
import { MessageSquare, Mail, Send, Lock, Loader2, Search } from "lucide-react";

interface Conversation {
  id: string;
  user_id: string | null;
  subject: string;
  channel: "WEBSITE_CHAT" | "EMAIL";
  status: string;
  assigned_admin_id: string | null;
  created_at: string;
  updated_at: string;
}

interface Message {
  id: string;
  sender_type: string;
  message_body: string;
  message_type: string;
  is_internal_only: boolean;
  created_at: string;
}

export default function AdminCommunicationCentrePage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [replyText, setReplyText] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const res = await fetch(`/api/admin/communication/conversations${qs}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load Communication Centre inbox.");
      const json = await res.json();
      setConversations(json.conversations ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load inbox.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    let active = true;
    const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
    fetch(`/api/admin/communication/conversations${qs}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Failed to load Communication Centre inbox."))))
      .then((json) => {
        if (active) setConversations(json.conversations ?? []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load inbox.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter]);

  async function openConversation(conv: Conversation) {
    setSelected(conv);
    setError(null);
    const res = await fetch(`/api/admin/communication/conversations/${conv.id}`, { credentials: "include" });
    if (res.ok) {
      const json = await res.json();
      setMessages(json.messages ?? []);
    }
  }

  async function handleReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !replyText.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/communication/conversations/${selected.id}/reply`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: replyText.trim(), is_internal_only: isInternal }),
      });
      if (!res.ok) throw new Error("Failed to send reply.");
      setReplyText("");
      setIsInternal(false);
      await openConversation(selected);
      await loadInbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send reply.");
    } finally {
      setSending(false);
    }
  }

  async function handleStatusChange(newStatus: string) {
    if (!selected) return;
    const res = await fetch(`/api/admin/communication/conversations/${selected.id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) {
      setSelected({ ...selected, status: newStatus });
      await loadInbox();
    }
  }

  const filtered = conversations.filter((c) =>
    !search.trim() || c.subject.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Communication Centre</h1>
          <p className="text-xs text-neutral-500">Unified inbox for website chat and business email conversations.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subject..."
              className="rounded-md border border-neutral-300 bg-transparent py-1.5 pl-8 pr-3 text-sm dark:border-neutral-700"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-neutral-300 bg-transparent px-3 py-1.5 text-sm dark:border-neutral-700"
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="PENDING">Pending</option>
            <option value="REPLIED">Replied</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-neutral-200 dark:border-neutral-800">
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <p className="p-6 text-center text-xs text-neutral-500">No conversations found.</p>
          ) : (
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {filtered.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void openConversation(c)}
                  className={`w-full p-3 text-left transition hover:bg-neutral-50 dark:hover:bg-neutral-900 ${
                    selected?.id === c.id ? "bg-neutral-100 dark:bg-neutral-900" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium">
                      {c.channel === "EMAIL" ? <Mail className="h-3.5 w-3.5" /> : <MessageSquare className="h-3.5 w-3.5" />}
                      {c.subject}
                    </span>
                    <span className="rounded bg-neutral-200 px-2 py-0.5 text-[10px] font-medium dark:bg-neutral-800">
                      {c.status}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-neutral-500">{new Date(c.updated_at).toLocaleString()}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col rounded-lg border border-neutral-200 dark:border-neutral-800 lg:col-span-2">
          {!selected ? (
            <div className="flex flex-1 items-center justify-center p-12 text-xs text-neutral-500">
              Select a conversation to view history and reply.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
                <div>
                  <h2 className="text-sm font-semibold">{selected.subject}</h2>
                  <p className="text-[11px] text-neutral-500">{selected.channel}</p>
                </div>
                <select
                  value={selected.status}
                  onChange={(e) => void handleStatusChange(e.target.value)}
                  className="rounded border border-neutral-300 bg-transparent px-2 py-1 text-xs dark:border-neutral-700"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="PENDING">PENDING</option>
                  <option value="REPLIED">REPLIED</option>
                  <option value="RESOLVED">RESOLVED</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg p-3 text-sm ${
                      m.is_internal_only
                        ? "border border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
                        : m.sender_type === "ADMIN"
                        ? "ml-8 bg-neutral-900 text-white dark:bg-neutral-800"
                        : "mr-8 bg-neutral-100 dark:bg-neutral-900"
                    }`}
                  >
                    {m.is_internal_only && (
                      <p className="mb-1 inline-flex items-center gap-1 text-[10px] font-semibold uppercase">
                        <Lock className="h-3 w-3" /> Internal Note (Hidden from Customer)
                      </p>
                    )}
                    <p className="whitespace-pre-wrap">{m.message_body}</p>
                    <p className="mt-1 text-[10px] opacity-60">{new Date(m.created_at).toLocaleString()}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={handleReply} className="space-y-2 border-t border-neutral-200 p-3 dark:border-neutral-800">
                <label className="inline-flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={isInternal} onChange={(e) => setIsInternal(e.target.checked)} />
                  Internal Note (hidden from customer)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={isInternal ? "Add internal note..." : "Reply to customer..."}
                    className="flex-1 rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-neutral-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900"
                  >
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Send
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
