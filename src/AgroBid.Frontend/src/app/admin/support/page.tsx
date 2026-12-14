"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  MessageSquare,
  RefreshCw,
  Loader2,
  Send,
  Phone,
} from "lucide-react";
import {
  agrobidApi,
  SupportMessageItem,
  SupportThreadSummary,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";

export default function AdminSupportPage() {
  const [threads, setThreads] = useState<SupportThreadSummary[]>([]);
  const [selectedThread, setSelectedThread] =
    useState<SupportThreadSummary | null>(null);
  const [messages, setMessages] = useState<SupportMessageItem[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadThreads = useCallback(async () => {
    setLoadingThreads(true);
    setError(null);
    try {
      const data = await agrobidApi.getSupportThreads();
      setThreads(data);
      if (data.length > 0 && !selectedThread) {
        setSelectedThread(data[0]);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải danh sách hội thoại hỗ trợ."
      );
    } finally {
      setLoadingThreads(false);
    }
  }, [selectedThread]);

  const loadMessages = useCallback(async (threadId: string) => {
    setLoadingMsgs(true);
    try {
      const data = await agrobidApi.getSupportMessages(threadId);
      setMessages(data);
    } catch {
      setMessages([]);
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (selectedThread) {
      loadMessages(selectedThread.threadId);
    }
  }, [selectedThread, loadMessages]);

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedThread || !replyText.trim()) return;
    setSending(true);
    try {
      const sent = await agrobidApi.sendDirectSupport({
        threadId: selectedThread.threadId,
        customerName: selectedThread.customerName,
        customerPhone: selectedThread.customerPhone,
        senderRole: "Admin",
        messageText: replyText.trim(),
      });
      setMessages((prev) => [...prev, sent]);
      setReplyText("");
      await loadThreads();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gửi phản hồi thất bại."
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Hỗ trợ khách hàng trực tuyến ({threads.length})
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Tiếp nhận và phản hồi trực tiếp các tin nhắn khách hàng gửi từ khung hỗ trợ trên sàn.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            loadThreads();
            if (selectedThread) loadMessages(selectedThread.threadId);
          }}
          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loadingThreads ? "animate-spin" : ""}`}
          />
          Làm mới
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[540px]">
        {/* Thread List */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#DCE3D7] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-100 bg-[#F6F8F4] text-xs font-bold text-stone-700">
            Danh sách hội thoại
          </div>

          {loadingThreads ? (
            <div className="p-8 text-center text-stone-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-[#1F6A43]" />
              Đang tải...
            </div>
          ) : threads.length === 0 ? (
            <div className="p-8 text-center text-stone-400 text-xs space-y-2">
              <MessageSquare className="w-7 h-7 mx-auto opacity-50" />
              <p>Chưa có hội thoại nào từ khách hàng.</p>
            </div>
          ) : (
            <div className="divide-y divide-stone-100 overflow-y-auto flex-1">
              {threads.map((t) => {
                const isSelected = selectedThread?.threadId === t.threadId;
                return (
                  <button
                    key={t.threadId}
                    type="button"
                    onClick={() => setSelectedThread(t)}
                    className={`w-full text-left p-4 transition cursor-pointer ${
                      isSelected ? "bg-emerald-50/80" : "hover:bg-stone-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-[#143D28] truncate">
                        {t.customerName}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 font-semibold shrink-0">
                        {t.totalMessages} tin
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 mt-0.5">
                      {t.customerPhone}
                    </div>
                    <p className="text-xs text-stone-600 truncate mt-1.5">
                      {t.lastMessage}
                    </p>
                    <div className="text-[10px] text-stone-400 mt-1">
                      {formatDateTime(t.lastUpdatedAtUtc)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Conversation Panel */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#DCE3D7] flex flex-col overflow-hidden">
          {!selectedThread ? (
            <div className="flex-1 flex flex-col items-center justify-center text-stone-400 text-xs p-8">
              <MessageSquare className="w-8 h-8 mb-2 opacity-40" />
              <p>Chọn một hội thoại bên trái để xem nội dung và trả lời.</p>
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-stone-100 bg-[#F6F8F4] flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm text-[#143D28]">
                    {selectedThread.customerName}
                  </div>
                  <div className="text-[11px] text-stone-500 inline-flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {selectedThread.customerPhone} • Mã luồng:{" "}
                    <span className="font-mono">{selectedThread.threadId}</span>
                  </div>
                </div>
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[420px] bg-stone-50/40">
                {loadingMsgs ? (
                  <div className="py-10 text-center text-stone-400 text-xs">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto" />
                  </div>
                ) : (
                  messages.map((m) => {
                    const isAdmin = m.senderRole === "Admin";
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          isAdmin ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`max-w-[80%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed ${
                            isAdmin
                              ? "bg-[#1F6A43] text-white rounded-br-sm"
                              : "bg-white border border-stone-200 text-stone-800 rounded-bl-sm"
                          }`}
                        >
                          {m.messageText}
                        </div>
                        <span className="text-[10px] text-stone-400 mt-1 px-1">
                          {isAdmin ? "Quản trị viên" : m.customerName} •{" "}
                          {formatDateTime(m.createdAtUtc)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSendReply}
                className="p-3.5 border-t border-stone-200 bg-white flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Nhập nội dung phản hồi tới khách hàng..."
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-stone-300 text-xs focus:outline-none focus:border-[#1F6A43]"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="px-4 py-2.5 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {sending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Gửi phản hồi</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
