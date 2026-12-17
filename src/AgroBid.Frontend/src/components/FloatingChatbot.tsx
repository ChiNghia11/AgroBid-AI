"use client";

import React, { useEffect, useRef, useState } from "react";
import { MessageSquare, X, Send, HelpCircle, Headphones } from "lucide-react";
import { agrobidApi, SupportMessageItem } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

const PRESETS = [
  { key: "PRICE_ALL", label: "Bảng giá nông sản tham khảo hôm nay?" },
  { key: "COLD_TEMP", label: "Nhiệt độ bảo quản lạnh tiêu chuẩn?" },
  { key: "ESCROW_RULE", label: "Quy định tạm giữ cọc 10%?" },
  { key: "SOFT_CLOSE", label: "Quy định gia hạn 15 giây cuối?" },
  { key: "CONTACT_ADMIN", label: "Thông tin liên hệ bộ phận quản trị?" },
];

export function FloatingChatbot() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"BOT" | "ADMIN">("BOT");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestThreadId] = useState(() => {
    if (typeof window === "undefined") return "guest-thread";
    const saved = localStorage.getItem("agrobid_support_thread");
    if (saved) return saved;
    const rand =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
        : Math.random().toString(36).slice(2, 12);
    const generated = `guest-${rand}`;
    localStorage.setItem("agrobid_support_thread", generated);
    return generated;
  });
  const [guestThreadToken, setGuestThreadToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("agrobid_support_thread_token");
  });

  const [botMsgs, setBotMsgs] = useState<
    Array<{ sender: "bot" | "user"; html: string }>
  >([
    {
      sender: "bot",
      html: "Xin chào. Bạn có thể chọn câu hỏi thường gặp bên dưới hoặc chuyển sang tab <b>Nhắn trực tiếp Quản trị viên</b> để được hỗ trợ.",
    },
  ]);
  const [directMsgs, setDirectMsgs] = useState<SupportMessageItem[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const threadId = user?.phoneNumber ? `user-${user.phoneNumber}` : guestThreadId;
  const activeThreadToken = user?.phoneNumber ? null : guestThreadToken;

  useEffect(() => {
    if (open && mode === "ADMIN" && (user?.phoneNumber || activeThreadToken)) {
      agrobidApi
        .getSupportMessages(threadId, activeThreadToken)
        .then(setDirectMsgs)
        .catch(() => {});
    }
  }, [open, mode, threadId, user?.phoneNumber, activeThreadToken]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [botMsgs, directMsgs, open, mode]);

  async function askBot(text: string, presetKey?: string) {
    setBotMsgs((prev) => [...prev, { sender: "user", html: text }]);
    try {
      const res = await agrobidApi.askChatbotAuto(text, presetKey);
      setBotMsgs((prev) => [...prev, { sender: "bot", html: res.replyHtml }]);
    } catch {
      setBotMsgs((prev) => [
        ...prev,
        {
          sender: "bot",
          html: "Không thể kết nối bộ phận giải đáp tự động. Vui lòng gọi trực tiếp Quản trị viên: <b>0917776313</b>.",
        },
      ]);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");

    if (mode === "BOT") {
      await askBot(text);
    } else {
      try {
        const sent = await agrobidApi.sendDirectSupport(
          {
            threadId,
            customerName: user?.fullName || guestName.trim() || "Khách vãng lai",
            customerPhone: user?.phoneNumber || guestPhone.trim() || "Chưa cung cấp",
            senderRole: "Customer",
            messageText: text,
            threadToken: activeThreadToken,
          },
          activeThreadToken
        );
        let tokenToUse = activeThreadToken;
        if (!user?.phoneNumber && sent.threadToken) {
          tokenToUse = sent.threadToken;
          setGuestThreadToken(sent.threadToken);
          localStorage.setItem("agrobid_support_thread_token", sent.threadToken);
        }
        const refreshed = await agrobidApi.getSupportMessages(sent.threadId || threadId, tokenToUse);
        setDirectMsgs(refreshed);
      } catch {
        // Ignore transient network errors
      }
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Hỗ trợ trực tuyến AgroBid"
        className="fixed bottom-5 right-5 z-50 w-12 h-12 sm:w-auto sm:h-11 sm:px-4 rounded-full bg-[#143D28] hover:bg-[#1F6A43] text-white font-bold text-sm shadow-lg border border-emerald-700/80 flex items-center justify-center gap-2 transition cursor-pointer"
      >
        <MessageSquare className="w-5 h-5 sm:w-4 sm:h-4 shrink-0" />
        <span className="hidden sm:inline">Hỗ trợ</span>
      </button>

      {open && (
        <div className="fixed bottom-20 right-5 z-50 w-96 max-w-[calc(100vw-2rem)] h-[520px] max-h-[calc(100vh-7rem)] bg-white rounded-2xl border border-[#DCE3D7] shadow-2xl flex flex-col overflow-hidden">
          <div className="bg-[#143D28] text-white p-4 space-y-3 shrink-0">
            <div className="flex items-center justify-between">
              <span className="font-bold text-base">
                Trung tâm Hỗ trợ AgroBid
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng hộp hỗ trợ"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 bg-black/25 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMode("BOT")}
                className={`py-2 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  mode === "BOT" ? "bg-[#1F6A43] text-white" : "text-emerald-200"
                }`}
              >
                <HelpCircle className="w-4 h-4" /> Giải đáp nhanh
              </button>
              <button
                type="button"
                onClick={() => setMode("ADMIN")}
                className={`py-2 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  mode === "ADMIN" ? "bg-white text-[#143D28]" : "text-emerald-200"
                }`}
              >
                <Headphones className="w-4 h-4" /> Nhắn Quản trị
              </button>
            </div>
          </div>

          {mode === "ADMIN" && !user && (
            <div className="px-3.5 py-2.5 bg-stone-50 border-b border-stone-200 grid grid-cols-2 gap-2 shrink-0">
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Họ tên của bạn"
                className="px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs focus:outline-none focus:border-[#1F6A43]"
              />
              <input
                type="text"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="Số điện thoại"
                className="px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs focus:outline-none focus:border-[#1F6A43]"
              />
            </div>
          )}

          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAF7] text-sm"
          >
            {mode === "BOT" ? (
              <>
                {botMsgs.map((m, i) => (
                  <div
                    key={i}
                    className={
                      m.sender === "user"
                        ? "ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-[#1F6A43] text-white px-3.5 py-2.5 leading-relaxed"
                        : "max-w-[92%] rounded-2xl rounded-tl-sm bg-white border border-[#DCE3D7] text-stone-800 px-3.5 py-2.5 leading-relaxed"
                    }
                    dangerouslySetInnerHTML={{ __html: m.html }}
                  />
                ))}
                <div className="flex flex-wrap gap-2 pt-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => askBot(p.label, p.key)}
                      className="px-3 py-2 rounded-xl bg-white hover:bg-[#1F6A43] text-[#143D28] hover:text-white border border-[#DCE3D7] font-medium text-xs transition cursor-pointer text-left"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setMode("ADMIN")}
                  className="w-full py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-950 font-semibold text-xs transition cursor-pointer"
                >
                  Cần hỗ trợ chuyên sâu? Chuyển sang nhắn Quản trị viên
                </button>
              </>
            ) : (
              <>
                <div className="rounded-xl bg-white border border-[#DCE3D7] p-3 text-stone-700 text-xs leading-relaxed">
                  Kết nối trực tiếp bộ phận Quản trị sàn (Hotline:{" "}
                  <strong>0917776313</strong>).
                </div>
                {directMsgs.map((m) => (
                  <div
                    key={m.id}
                    className={
                      m.senderRole === "Customer"
                        ? "ml-auto max-w-[85%] rounded-xl bg-[#1F6A43] text-white px-3.5 py-2.5"
                        : "max-w-[88%] rounded-xl bg-amber-100 text-amber-950 px-3.5 py-2.5"
                    }
                  >
                    <span className="block text-xs font-bold opacity-80 mb-0.5">
                      {m.senderRole === "Admin" ? "Quản trị viên" : m.customerName}
                    </span>
                    <div className="leading-relaxed">{m.messageText}</div>
                  </div>
                ))}
              </>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-3 bg-white border-t border-stone-200 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                mode === "BOT"
                  ? "Nhập câu hỏi về giá, mùa vụ, tiền cọc..."
                  : "Nhập tin nhắn gửi Quản trị viên..."
              }
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-[#1F6A43]"
            />
            <button
              type="submit"
              aria-label="Gửi tin nhắn"
              className="w-10 h-10 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
