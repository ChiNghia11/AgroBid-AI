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
    const generated = `guest-${Math.random().toString(36).slice(2, 9)}`;
    localStorage.setItem("agrobid_support_thread", generated);
    return generated;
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

  useEffect(() => {
    if (open && mode === "ADMIN") {
      agrobidApi
        .getSupportMessages(threadId)
        .then(setDirectMsgs)
        .catch(() => {});
    }
  }, [open, mode, threadId]);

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
        await agrobidApi.sendDirectSupport({
          threadId,
          customerName: user?.fullName || guestName.trim() || "Khách vãng lai",
          customerPhone: user?.phoneNumber || guestPhone.trim() || "Chưa cung cấp",
          senderRole: "Customer",
          messageText: text,
        });
        const refreshed = await agrobidApi.getSupportMessages(threadId);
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
        className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-full bg-[#143D28] hover:bg-[#1F6A43] text-white font-bold text-xs shadow-lg border border-emerald-700 flex items-center gap-2 transition cursor-pointer"
      >
        <MessageSquare className="w-4 h-4" />
        <span>Hỗ trợ trực tuyến</span>
      </button>

      {open && (
        <div className="fixed bottom-20 right-6 z-50 w-96 max-w-[calc(100vw-2rem)] h-[510px] bg-white rounded-2xl border border-[#DCE3D7] shadow-2xl flex flex-col overflow-hidden">
          <div className="bg-[#143D28] text-white p-4 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">
                Trung tâm Hỗ trợ AgroBid
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 bg-black/25 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMode("BOT")}
                className={`py-1.5 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer ${
                  mode === "BOT" ? "bg-[#1F6A43] text-white" : "text-emerald-200"
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5" /> Giải đáp nhanh
              </button>
              <button
                type="button"
                onClick={() => setMode("ADMIN")}
                className={`py-1.5 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer ${
                  mode === "ADMIN" ? "bg-white text-[#143D28]" : "text-emerald-200"
                }`}
              >
                <Headphones className="w-3.5 h-3.5" /> Nhắn Quản trị viên
              </button>
            </div>
          </div>

          {mode === "ADMIN" && !user && (
            <div className="px-3.5 py-2 bg-stone-50 border-b border-stone-200 grid grid-cols-2 gap-2 shrink-0">
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Họ tên của bạn"
                className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-[11px]"
              />
              <input
                type="text"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="Số điện thoại"
                className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-[11px]"
              />
            </div>
          )}

          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#F8FAF7] text-xs"
          >
            {mode === "BOT" ? (
              <>
                {botMsgs.map((m, i) => (
                  <div
                    key={i}
                    className={
                      m.sender === "user"
                        ? "ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-[#1F6A43] text-white px-3.5 py-2.5"
                        : "max-w-[90%] rounded-2xl rounded-tl-sm bg-white border border-[#DCE3D7] text-stone-800 px-3.5 py-2.5 leading-relaxed"
                    }
                    dangerouslySetInnerHTML={{ __html: m.html }}
                  />
                ))}
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => askBot(p.label, p.key)}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#1F6A43] text-[#143D28] hover:text-white border border-[#DCE3D7] font-medium text-[11px] transition cursor-pointer text-left"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setMode("ADMIN")}
                  className="w-full py-2 px-3 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-950 font-semibold text-[11px] transition cursor-pointer"
                >
                  Cần hỗ trợ chuyên sâu? Chuyển sang nhắn Quản trị viên
                </button>
              </>
            ) : (
              <>
                <div className="rounded-xl bg-white border border-[#DCE3D7] p-3 text-stone-700">
                  Kết nối trực tiếp bộ phận Quản trị sàn (Hotline:{" "}
                  <strong>0917776313</strong>).
                </div>
                {directMsgs.map((m) => (
                  <div
                    key={m.id}
                    className={
                      m.senderRole === "Customer"
                        ? "ml-auto max-w-[85%] rounded-xl bg-[#1F6A43] text-white px-3 py-2"
                        : "max-w-[88%] rounded-xl bg-amber-100 text-amber-950 px-3 py-2"
                    }
                  >
                    <span className="block text-[10px] font-bold opacity-75">
                      {m.senderRole === "Admin" ? "Quản trị viên" : m.customerName}
                    </span>
                    <div>{m.messageText}</div>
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
              className="flex-1 px-3 py-2 rounded-lg border border-stone-300 text-xs focus:outline-none focus:border-[#1F6A43]"
            />
            <button
              type="submit"
              className="p-2.5 rounded-lg bg-[#1F6A43] hover:bg-[#143D28] text-white cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
