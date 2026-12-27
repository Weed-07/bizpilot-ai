"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Check,
  CheckCircle2,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  UserRound,
  X,
  XCircle,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  AI_LANGUAGES,
  ASSISTANT_STARTERS,
  type AiLanguage,
  type AiPublicStatus,
} from "@/lib/ai/options";
import type {
  AiActionResult,
  AiConversationDetail,
  AiConversationSummary,
  AiStoredMessage,
} from "@/lib/ai/types";
import { cn, formatDate } from "@/lib/utils";
import { AiMarkdown } from "./markdown";

type ChatResponse = {
  conversation: AiConversationSummary;
  userMessage: AiStoredMessage;
  assistantMessage: AiStoredMessage;
};

type ActionResponse = {
  actionResult: AiActionResult;
  toolMessage: AiStoredMessage;
  alreadyProcessed: boolean;
  taskId?: string;
};

type ErrorBody = { error?: string };

export function AssistantChat({
  businessId,
  businessName,
  defaultLanguage,
  aiStatus,
  initialConversations,
  initialDetail,
}: {
  businessId: string;
  businessName: string;
  defaultLanguage: AiLanguage;
  aiStatus: AiPublicStatus;
  initialConversations: AiConversationSummary[];
  initialDetail: AiConversationDetail | null;
}) {
  const base = `/api/businesses/${businessId}/ai`;
  const [conversations, setConversations] = useState<AiConversationSummary[]>(initialConversations);
  const [activeId, setActiveId] = useState<string | null>(initialDetail?.conversation.id ?? null);
  const [messages, setMessages] = useState<AiStoredMessage[]>(initialDetail?.messages ?? []);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [language, setLanguage] = useState<AiLanguage>(defaultLanguage);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [failedAttempt, setFailedAttempt] = useState<{
    message: string;
    language: AiLanguage;
  } | null>(null);
  const [sidebarError, setSidebarError] = useState<string | null>(null);
  const [busyConversation, setBusyConversation] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionResults, setActionResults] = useState<Record<string, AiActionResult>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const requestSeq = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  const starters = ASSISTANT_STARTERS[language];
  const activeConversation = conversations.find((item) => item.id === activeId) ?? null;
  const busyConversationActions = busyConversation !== null;

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages.length, sending, loadingDetail]);

  const pendingActionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const message of messages) {
      if (message.metadata.pendingAction) ids.add(message.metadata.pendingAction.id);
    }
    return ids;
  }, [messages]);

  const visibleMessages = useMemo(
    () =>
      messages.filter((message) => {
        if (message.role !== "tool") return true;
        const result = message.metadata.actionResult;
        if (!result) return true;
        return !pendingActionIds.has(result.actionId);
      }),
    [messages, pendingActionIds],
  );

  function upsertConversation(updated: AiConversationSummary, moveToTop: boolean) {
    setConversations((current) => {
      const rest = current.filter((item) => item.id !== updated.id);
      return moveToTop ? [updated, ...rest] : current.map((item) => (item.id === updated.id ? updated : item));
    });
  }

  function actionResultFor(actionId: string): AiActionResult | undefined {
    if (actionResults[actionId]) return actionResults[actionId];
    for (const message of messages) {
      const result = message.metadata.actionResult;
      if (result && result.actionId === actionId) return result;
    }
    return undefined;
  }

  async function loadConversation(conversationId: string) {
    if (sending) return;
    const seq = ++requestSeq.current;
    setActiveId(conversationId);
    setLoadingDetail(true);
    setDetailError(null);
    setSendError(null);
    setFailedAttempt(null);
    setSidebarError(null);
    setActionErrors({});
    try {
      const response = await fetch(`${base}/conversations/${conversationId}`, { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ErrorBody | null;
        throw new Error(body?.error ?? "Could not load this conversation.");
      }
      const detail = (await response.json()) as AiConversationDetail;
      if (seq !== requestSeq.current) return;
      setMessages(detail.messages ?? []);
      if (detail.conversation) upsertConversation(detail.conversation, false);
      const latestLanguage = [...(detail.messages ?? [])]
        .reverse()
        .find((message) => message.metadata.language)?.metadata.language;
      if (latestLanguage) setLanguage(latestLanguage);
    } catch (caught) {
      if (seq !== requestSeq.current) return;
      setMessages([]);
      setDetailError(caught instanceof Error ? caught.message : "Could not load this conversation.");
    } finally {
      if (seq === requestSeq.current) setLoadingDetail(false);
    }
  }

  async function handleNewConversation() {
    if (sending || busyConversationActions) return;
    setSidebarError(null);
    setBusyConversation("create");
    try {
      const response = await fetch(`${base}/conversations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = (await response.json().catch(() => null)) as
        | ({ conversation?: AiConversationSummary } & ErrorBody)
        | null;
      if (!response.ok || !body?.conversation) {
        throw new Error(body?.error ?? "Could not start a new conversation.");
      }
      requestSeq.current += 1;
      upsertConversation(body.conversation, true);
      setActiveId(body.conversation.id);
      setMessages([]);
      setLoadingDetail(false);
      setDetailError(null);
      setSendError(null);
      setFailedAttempt(null);
      setInput("");
    } catch (caught) {
      setSidebarError(
        caught instanceof Error ? caught.message : "Could not start a new conversation.",
      );
    } finally {
      setBusyConversation(null);
    }
  }

  async function handleDeleteConversation(conversation: AiConversationSummary) {
    if (sending || busyConversationActions) return;
    if (!window.confirm(`Delete "${conversation.title}"? This removes its message history.`)) return;
    setSidebarError(null);
    setBusyConversation(`delete:${conversation.id}`);
    try {
      const response = await fetch(`${base}/conversations/${conversation.id}`, { method: "DELETE" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ErrorBody | null;
        throw new Error(body?.error ?? "Could not delete the conversation.");
      }
      const remaining = conversations.filter((item) => item.id !== conversation.id);
      setConversations(remaining);
      if (renamingId === conversation.id) {
        setRenamingId(null);
        setRenameValue("");
      }
      if (activeId === conversation.id) {
        if (remaining[0]) {
          void loadConversation(remaining[0].id);
        } else {
          requestSeq.current += 1;
          setActiveId(null);
          setMessages([]);
          setDetailError(null);
          setSendError(null);
          setFailedAttempt(null);
          setLoadingDetail(false);
        }
      }
    } catch (caught) {
      setSidebarError(caught instanceof Error ? caught.message : "Could not delete the conversation.");
    } finally {
      setBusyConversation(null);
    }
  }

  async function handleRenameConversation(conversationId: string) {
    if (sending || busyConversationActions) return;
    const title = renameValue.trim();
    if (title.length === 0) {
      setSidebarError("Enter a conversation title.");
      return;
    }
    if (title.length > 160) {
      setSidebarError("Keep the title under 160 characters.");
      return;
    }
    setSidebarError(null);
    setBusyConversation(`rename:${conversationId}`);
    try {
      const response = await fetch(`${base}/conversations/${conversationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const body = (await response.json().catch(() => null)) as
        | ({ conversation?: AiConversationSummary } & ErrorBody)
        | null;
      if (!response.ok || !body?.conversation) {
        throw new Error(body?.error ?? "Could not rename the conversation.");
      }
      upsertConversation(body.conversation, false);
      setRenamingId(null);
      setRenameValue("");
    } catch (caught) {
      setSidebarError(caught instanceof Error ? caught.message : "Could not rename the conversation.");
    } finally {
      setBusyConversation(null);
    }
  }

  async function handleSend(textOverride?: string, languageOverride?: AiLanguage) {
    const text = (textOverride ?? input).trim();
    const messageLanguage = languageOverride ?? language;
    if (text.length === 0 || text.length > 2000 || sending) return;
    if (messageLanguage !== language) setLanguage(messageLanguage);
    setSending(true);
    setSendError(null);
    setFailedAttempt(null);

    const optimisticId = `optimistic-${Date.now()}`;
    const optimisticMessage: AiStoredMessage = {
      id: optimisticId,
      role: "user",
      content: text,
      metadata: { language: messageLanguage },
      createdAt: new Date().toISOString(),
    };
    setMessages((current) => [...current, optimisticMessage]);
    if (!textOverride) setInput("");

    try {
      const response = await fetch(`${base}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeId ?? undefined,
          message: text,
          language: messageLanguage,
        }),
      });
      const body = (await response.json().catch(() => null)) as (ChatResponse & ErrorBody) | null;
      if (!response.ok || !body?.conversation || !body.userMessage || !body.assistantMessage) {
        throw new Error(body?.error ?? "The assistant could not answer right now. Please try again.");
      }
      upsertConversation(body.conversation, true);
      setActiveId(body.conversation.id);
      setMessages((current) => {
        const withoutOptimistic = current.filter((message) => message.id !== optimisticId);
        return [...withoutOptimistic, body.userMessage, body.assistantMessage];
      });
      setInput((current) => (current.trim() === text ? "" : current));
      setSendError(null);
      setFailedAttempt(null);
    } catch (caught) {
      setMessages((current) => current.filter((message) => message.id !== optimisticId));
      const message =
        caught instanceof Error
          ? caught.message
          : "The assistant could not answer right now. Please try again.";
      setSendError(message);
      setFailedAttempt({ message: text, language: messageLanguage });
      setInput((current) => (current.trim().length > 0 ? current : text));
    } finally {
      setSending(false);
    }
  }

  async function submitAction(messageId: string, actionId: string, decision: "confirm" | "cancel") {
    if (!activeId || actionBusy) return;
    setActionBusy(actionId);
    setActionErrors((current) => {
      const next = { ...current };
      delete next[actionId];
      return next;
    });
    try {
      const response = await fetch(`${base}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: activeId, messageId, decision }),
      });
      const body = (await response.json().catch(() => null)) as (ActionResponse & ErrorBody) | null;
      if (!response.ok || !body?.actionResult) {
        throw new Error(body?.error ?? "The action could not be completed. Nothing was changed.");
      }
      setActionResults((current) => ({ ...current, [actionId]: body.actionResult }));
      if (body.toolMessage) {
        const toolMessage = body.toolMessage;
        setMessages((current) => {
          if (current.some((message) => message.id === toolMessage.id)) return current;
          const index = current.findIndex((message) => message.id === messageId);
          const next = [...current];
          if (index >= 0) next.splice(index + 1, 0, toolMessage);
          else next.push(toolMessage);
          return next;
        });
      }
      if (activeConversation) {
        upsertConversation({ ...activeConversation, updatedAt: new Date().toISOString() }, true);
      }
    } catch (caught) {
      setActionErrors((current) => ({
        ...current,
        [actionId]:
          caught instanceof Error ? caught.message : "The action could not be completed. Nothing was changed.",
      }));
    } finally {
      setActionBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <Alert
        variant={aiStatus.configured ? "info" : "warning"}
        title={`AI engine: ${aiStatus.label}`}
        className="bg-white/80"
      >
        <p>{aiStatus.detail}</p>
        {!aiStatus.configured ? (
          <p className="mt-1 text-xs">
            Local mode is active. Add a server-side OPENAI_API_KEY to enable optional wording polish; business
            figures always come from your workspace database.
          </p>
        ) : null}
      </Alert>

      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card className="flex min-h-0 flex-col">
          <CardHeader className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base">Conversations</CardTitle>
                <CardDescription>Private to your account in this workspace.</CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleNewConversation()}
                disabled={sending || busyConversationActions}
                aria-label="Start a new conversation"
              >
                {busyConversation === "create" ? (
                  <Spinner className="h-4 w-4" label="Creating conversation" />
                ) : (
                  <MessageSquarePlus aria-hidden="true" className="h-4 w-4" />
                )}
                New
              </Button>
            </div>
            {sidebarError ? <Alert variant="error">{sidebarError}</Alert> : null}
          </CardHeader>
          <CardContent className="min-h-0 flex-1 space-y-2">
            {conversations.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-3 py-5 text-center text-xs leading-relaxed text-slate-500">
                No conversations yet. Ask a question or start a new chat.
              </p>
            ) : (
              <ul className="max-h-[26rem] space-y-1.5 overflow-y-auto pr-1 lg:max-h-[30rem]">
                {conversations.map((conversation) => {
                  const active = conversation.id === activeId;
                  const isRenaming = renamingId === conversation.id;
                  const busy = busyConversation === `rename:${conversation.id}` || busyConversation === `delete:${conversation.id}`;
                  if (isRenaming) {
                    return (
                      <li
                        key={conversation.id}
                        className="rounded-xl border border-brand-200 bg-brand-50/60 p-2"
                      >
                        <label htmlFor={`rename-${conversation.id}`} className="sr-only">
                          Conversation title
                        </label>
                        <input
                          id={`rename-${conversation.id}`}
                          value={renameValue}
                          onChange={(event) => setRenameValue(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void handleRenameConversation(conversation.id);
                            } else if (event.key === "Escape") {
                              setRenamingId(null);
                              setRenameValue("");
                            }
                          }}
                          maxLength={160}
                          disabled={busy}
                          autoFocus
                          className="block h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-navy-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10 disabled:opacity-60"
                        />
                        <div className="mt-1.5 flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setRenamingId(null);
                              setRenameValue("");
                            }}
                            disabled={busy}
                          >
                            <X aria-hidden="true" className="h-4 w-4" />
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => void handleRenameConversation(conversation.id)}
                            disabled={busy}
                          >
                            {busy ? (
                              <Spinner className="h-4 w-4" label="Saving title" />
                            ) : (
                              <Check aria-hidden="true" className="h-4 w-4" />
                            )}
                            Save
                          </Button>
                        </div>
                      </li>
                    );
                  }
                  return (
                    <li
                      key={conversation.id}
                      className={cn(
                        "group flex items-center gap-1 rounded-xl border px-2 py-2 transition",
                        active
                          ? "border-brand-200 bg-brand-50 text-navy-900"
                          : "border-transparent hover:border-slate-200 hover:bg-slate-50",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (!active) void loadConversation(conversation.id);
                        }}
                        disabled={sending || loadingDetail || busy}
                        aria-current={active ? "true" : undefined}
                        className="min-w-0 flex-1 rounded-lg px-1.5 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-70"
                      >
                        <span className="block truncate text-sm font-medium" title={conversation.title}>
                          {conversation.title}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-slate-500">
                          {formatDate(conversation.updatedAt)}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(conversation.id);
                            setRenameValue(conversation.title);
                            setSidebarError(null);
                          }}
                          disabled={sending || busyConversationActions}
                          aria-label={`Rename ${conversation.title}`}
                          title="Rename conversation"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-navy-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteConversation(conversation)}
                          disabled={sending || busyConversationActions}
                          aria-label={`Delete ${conversation.title}`}
                          title="Delete conversation"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {busyConversation === `delete:${conversation.id}` ? (
                            <Spinner className="h-3.5 w-3.5" label="Deleting conversation" />
                          ) : (
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-600">
              <p className="flex items-center gap-1.5 font-semibold text-navy-900">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-brand-600" />
                Workspace: {businessName}
              </p>
              <p className="mt-1">
                Answers use only records your role can view. Consequential actions always ask for explicit
                confirmation and are logged.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="flex min-h-[34rem] flex-col overflow-hidden">
          <CardHeader className="flex flex-col gap-3 border-b border-slate-200/80 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="truncate text-base">
                {activeConversation?.title ?? "New chat"}
              </CardTitle>
              <CardDescription>
                Ask about sales, profit, products, stock, invoices, expenses, or customers.
              </CardDescription>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <label htmlFor="assistant-language" className="text-xs font-medium text-slate-600">
                Answer language
              </label>
              <Select
                id="assistant-language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as AiLanguage)}
                disabled={sending}
                className="h-9 w-40 text-sm"
              >
                {AI_LANGUAGES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </div>
          </CardHeader>

          <div
            ref={scrollRef}
            className="min-h-[22rem] flex-1 space-y-4 overflow-y-auto bg-slate-50/60 px-4 py-4 sm:px-5"
            aria-live="polite"
            aria-busy={sending || loadingDetail}
          >
            {loadingDetail ? (
              <div className="space-y-4" aria-label="Loading conversation">
                <div className="flex justify-end">
                  <Skeleton className="h-12 w-2/3 max-w-sm rounded-2xl" />
                </div>
                <div className="flex justify-start">
                  <Skeleton className="h-28 w-4/5 max-w-xl rounded-2xl" />
                </div>
                <div className="flex justify-start">
                  <Skeleton className="h-20 w-3/5 max-w-md rounded-2xl" />
                </div>
              </div>
            ) : detailError ? (
              <Alert variant="error" title="Could not load this conversation">
                <p>{detailError}</p>
                {activeId ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => void loadConversation(activeId)}
                  >
                    <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                ) : null}
              </Alert>
            ) : visibleMessages.length === 0 && !sending ? (
              <div className="space-y-4">
                <EmptyState
                  icon={<Bot aria-hidden="true" className="h-5 w-5" />}
                  title={`Ask ${businessName}'s AI assistant`}
                  description="Get answers computed from your workspace's real records. Pick a starter question or type your own below."
                  className="bg-white/80"
                />
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                    Suggested questions ({language.toUpperCase()})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {starters.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => void handleSend(starter, language)}
                        disabled={sending}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-navy-800 shadow-sm transition hover:border-brand-300 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <ul className="space-y-4">
                {visibleMessages.map((message) => {
                  if (message.role === "user") {
                    return (
                      <li key={message.id} className="flex justify-end gap-2.5">
                        <div className="max-w-[88%] sm:max-w-[78%]">
                          <p className="mb-1 text-right text-[11px] font-medium text-slate-500">You</p>
                          <div className="whitespace-pre-wrap break-words rounded-2xl rounded-tr-sm bg-brand-600 px-4 py-2.5 text-sm leading-relaxed text-white shadow-sm">
                            {message.content}
                          </div>
                        </div>
                        <span className="mt-5 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-900 text-white sm:flex">
                          <UserRound aria-hidden="true" className="h-4 w-4" />
                        </span>
                      </li>
                    );
                  }
                  if (message.role === "tool") {
                    const result = message.metadata.actionResult;
                    const confirmed = result?.status === "confirmed";
                    return (
                      <li key={message.id} className="flex justify-center">
                        <div
                          className={cn(
                            "inline-flex max-w-full items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed",
                            confirmed
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-white text-slate-600",
                          )}
                        >
                          {confirmed ? (
                            <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <XCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="break-words">{message.content}</span>
                        </div>
                      </li>
                    );
                  }
                  const pending = message.metadata.pendingAction;
                  const result = pending ? actionResultFor(pending.id) : undefined;
                  const error = pending ? actionErrors[pending.id] : undefined;
                  const actionIsBusy = pending ? actionBusy === pending.id : false;
                  return (
                    <li key={message.id} className="flex gap-2.5">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                        <Bot aria-hidden="true" className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 max-w-[92%] sm:max-w-[84%]">
                        <p className="mb-1 text-[11px] font-medium text-slate-500">BizPilot AI</p>
                        <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 text-sm text-navy-900 shadow-sm">
                          <AiMarkdown content={message.content} />
                          {pending ? (
                            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                              <p className="text-sm font-semibold text-navy-900">{pending.summary}</p>
                              {result ? (
                                <p
                                  className={cn(
                                    "mt-2 flex items-start gap-1.5 text-xs font-medium",
                                    result.status === "confirmed" ? "text-emerald-700" : "text-slate-600",
                                  )}
                                >
                                  {result.status === "confirmed" ? (
                                    <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  ) : (
                                    <XCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  )}
                                  <span>
                                    {result.message ??
                                      (result.status === "confirmed" ? "Action confirmed." : "Action cancelled.")}
                                  </span>
                                </p>
                              ) : (
                                <>
                                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                                    This action will only run after you confirm. Nothing has been changed yet.
                                  </p>
                                  <div className="mt-2.5 flex flex-wrap gap-2">
                                    <Button
                                      size="sm"
                                      onClick={() => void submitAction(message.id, pending.id, "confirm")}
                                      disabled={actionIsBusy || !activeId || sending}
                                    >
                                      {actionIsBusy ? (
                                        <Spinner className="h-3.5 w-3.5" label="Completing action" />
                                      ) : (
                                        <Check aria-hidden="true" className="h-3.5 w-3.5" />
                                      )}
                                      Confirm
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => void submitAction(message.id, pending.id, "cancel")}
                                      disabled={actionIsBusy || !activeId || sending}
                                    >
                                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                                      Cancel
                                    </Button>
                                  </div>
                                </>
                              )}
                              {error ? (
                                <Alert variant="error" className="mt-2 bg-white/80 py-2 text-xs">
                                  {error}
                                </Alert>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px] text-slate-500">
                          {message.metadata.providerLabel ? (
                            <span>{message.metadata.providerLabel}</span>
                          ) : null}
                          {message.metadata.grounded ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                              <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                              Live workspace data
                            </span>
                          ) : null}
                          {message.metadata.language ? (
                            <span className="uppercase">{message.metadata.language}</span>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}

                {sending ? (
                  <li className="flex gap-2.5" aria-label="Assistant is preparing an answer">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                      <Bot aria-hidden="true" className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-slate-500">BizPilot AI</p>
                      <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-sm">
                        <Spinner className="h-4 w-4 text-brand-600" />
                        Reading workspace data…
                      </div>
                    </div>
                  </li>
                ) : null}
              </ul>
            )}
          </div>

          <div className="border-t border-slate-200/80 bg-white px-4 py-3 sm:px-5">
            {sendError ? (
              <Alert variant="error" className="mb-3" title="Message not answered">
                <p>{sendError}</p>
                {failedAttempt ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => void handleSend(failedAttempt.message, failedAttempt.language)}
                    disabled={sending}
                  >
                    <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                ) : null}
              </Alert>
            ) : null}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleSend();
              }}
              className="space-y-2"
            >
              <label htmlFor="assistant-message" className="sr-only">
                Message the AI assistant
              </label>
              <Textarea
                id="assistant-message"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={`Ask about sales, stock, invoices, expenses, or customers in ${language.toUpperCase()}…`}
                rows={2}
                maxLength={2000}
                disabled={sending || loadingDetail}
                className="min-h-[3.25rem] resize-y"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Enter to send · Shift+Enter for a new line · {input.length}/2000
                </p>
                <Button type="submit" disabled={sending || loadingDetail || input.trim().length === 0}>
                  {sending ? (
                    <Spinner className="h-4 w-4 text-white" label="Sending message" />
                  ) : (
                    <Send aria-hidden="true" className="h-4 w-4" />
                  )}
                  Send
                </Button>
              </div>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}
