// =========================================================================
// PHÂN HỆ CHATBOT AI TỰ ĐỘNG & CHAT TRỰC TIẾP VỚI ADMIN NGUYỄN CHÍ NGHĨA
// =========================================================================

const PRESET_QUESTIONS = [
  { key: "PRICE_ALL", label: "💰 Giá tham khảo 5 nông sản hôm nay?" },
  { key: "COLD_TEMP", label: "❄️ Nhiệt độ bảo quản lạnh tiêu chuẩn?" },
  { key: "SEASON_INFO", label: "🌾 Lịch mùa vụ thu hoạch ĐBSCL?" },
  { key: "ESCROW_RULE", label: "🔒 Tiền cọc 10% xử lý thế nào?" },
  { key: "SOFT_CLOSE", label: "⏱️ Luật đấu giá & gia hạn 15s cuối?" },
  { key: "CONTACT_ADMIN", label: "📞 Thông tin liên hệ trực tiếp Admin?" },
];

window.chatbotWidgetState = {
  isOpen: false,
  mode: "BOT", // 'BOT' (Trả lời tự động tức thì) | 'DIRECT_ADMIN' (Chat trực tiếp với Admin)
  threadId:
    localStorage.getItem("agrobid_support_thread") ||
    "thread-" + Math.random().toString(36).substring(2, 9),
  botMessages: [
    {
      sender: "bot",
      html: "👋 Xin chào! Tôi là <b>Trợ lý AI AgroBid</b>.<br/>Bạn có thể <b>chọn câu hỏi mẫu bên dưới</b> để nhận câu trả lời ngay lập tức, hoặc chuyển sang tab <b>'Chat trực tiếp Admin'</b> để gặp Quản trị viên <b>Nguyễn Chí Nghĩa (0917776313)</b>!",
    },
  ],
  directMessages: [],
  adminThreads: [],
  activeAdminThreadId: null,
  unreadCount: 0,
};

localStorage.setItem(
  "agrobid_support_thread",
  window.chatbotWidgetState.threadId,
);

function mountFloatingChatbotWidget() {
  let rootEl = document.getElementById("agrobidChatbotMount");
  if (!rootEl) {
    rootEl = document.createElement("div");
    rootEl.id = "agrobidChatbotMount";
    document.body.appendChild(rootEl);
  }
  renderFloatingChatbotDom();
}

function toggleChatbotWindow(forceMode = null) {
  window.chatbotWidgetState.isOpen = !window.chatbotWidgetState.isOpen;
  if (forceMode) {
    window.chatbotWidgetState.mode = forceMode;
    window.chatbotWidgetState.isOpen = true;
  }
  if (window.chatbotWidgetState.isOpen) {
    window.chatbotWidgetState.unreadCount = 0;
    if (window.chatbotWidgetState.mode === "DIRECT_ADMIN") {
      syncDirectSupportMessages();
    }
  }
  renderFloatingChatbotDom();
}

function switchChatbotMode(newMode) {
  window.chatbotWidgetState.mode = newMode;
  if (newMode === "DIRECT_ADMIN") {
    syncDirectSupportMessages();
  }
  renderFloatingChatbotDom();
}

async function handleSelectPresetQuestion(presetKey, labelText) {
  window.chatbotWidgetState.botMessages.push({
    sender: "user",
    html: labelText,
  });
  renderFloatingChatbotDom();

  try {
    const res = await fetch(`${API_BASE}/api/v1/market-support/chat/auto-ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questionText: labelText,
        selectedPresetKey: presetKey,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      window.chatbotWidgetState.botMessages.push({
        sender: "bot",
        html: data.replyHtml,
      });
    }
  } catch {
    window.chatbotWidgetState.botMessages.push({
      sender: "bot",
      html: "📞 Để được hỗ trợ nhanh nhất, bạn có thể gọi trực tiếp Admin <b>Nguyễn Chí Nghĩa: 0917776313</b>.",
    });
  }
  renderFloatingChatbotDom();
  scrollChatBodyToBottom();
}

async function submitFreeTextBotQuestion(e) {
  e.preventDefault();
  const input = document.getElementById("botFreeTextInput");
  if (!input || !input.value.trim()) return;
  const text = input.value.trim();
  input.value = "";

  await handleSelectPresetQuestion("", text);
}

async function syncDirectSupportMessages() {
  const tid = state.currentUser?.phoneNumber
    ? "user-" + state.currentUser.phoneNumber
    : window.chatbotWidgetState.threadId;
  window.chatbotWidgetState.threadId = tid;

  try {
    const res = await fetch(
      `${API_BASE}/api/v1/market-support/chat/messages/${encodeURIComponent(tid)}`,
    );
    if (res.ok) {
      window.chatbotWidgetState.directMessages = await res.json();
      renderFloatingChatbotDom();
      scrollChatBodyToBottom();
    }
  } catch {}
}

async function submitDirectMessageToAdmin(e) {
  e.preventDefault();
  const input = document.getElementById("directAdminMsgInput");
  if (!input || !input.value.trim()) return;
  const text = input.value.trim();
  input.value = "";

  const nameInput = document.getElementById("directCustomerNameInput");
  const phoneInput = document.getElementById("directCustomerPhoneInput");

  const customerName =
    state.currentUser?.fullName ||
    nameInput?.value.trim() ||
    "Khách hàng ĐBSCL";
  const customerPhone =
    state.currentUser?.phoneNumber ||
    phoneInput?.value.trim() ||
    "Khách vãng lai";
  const tid = state.currentUser?.phoneNumber
    ? "user-" + state.currentUser.phoneNumber
    : window.chatbotWidgetState.threadId;

  try {
    const res = await fetch(`${API_BASE}/api/v1/market-support/chat/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        threadId: tid,
        customerName,
        customerPhone,
        senderRole: "Customer",
        messageText: text,
      }),
    });
    if (res.ok) {
      await syncDirectSupportMessages();
    }
  } catch {
    showToast("⚠️ Không kết nối được máy chủ chat cổng 5278.");
  }
}

function scrollChatBodyToBottom() {
  setTimeout(() => {
    const box = document.getElementById("chatbotScrollContainer");
    if (box) box.scrollTop = box.scrollHeight;
  }, 40);
}

function renderFloatingChatbotDom() {
  const mount = document.getElementById("agrobidChatbotMount");
  if (!mount) return;

  const st = window.chatbotWidgetState;
  const unreadBadge =
    st.unreadCount > 0
      ? `<span class="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">${st.unreadCount}</span>`
      : "";

  mount.innerHTML = `
    <!-- NÚT NỔI MỞ CHATBOT Ở GÓC DƯỚI BÊN PHẢI KHUNG HÌNH -->
    <button onclick="toggleChatbotWindow()" class="agrobid-chatbot-launcher">
        <span class="text-lg">💬</span>
        <span>Hỗ trợ AI & Chat Admin</span>
        ${unreadBadge}
    </button>

    <!-- CỬA SỔ CHATBOT & LIÊN HỆ TRỰC TIẾP ADMIN -->
    <div class="agrobid-chatbot-window ${st.isOpen ? "" : "hidden-widget"}">
        <!-- Header Chatbot kèm Thông tin Liên hệ Admin Nguyễn Chí Nghĩa -->
        <div class="bg-[#143D28] text-white p-4 space-y-2.5 shrink-0">
            <div class="flex items-center justify-between">
                <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full bg-[#A3E635] ai-pulse-dot"></span>
                    <h3 class="font-extrabold text-sm">Trợ lý AgroBid AI & Hỗ trợ Trực tuyến</h3>
                </div>
                <button onclick="toggleChatbotWindow()" class="text-emerald-200 hover:text-white font-bold text-sm">✕</button>
            </div>

            <!-- Thanh Thông tin Liên hệ Trực tiếp Admin cố định trong Chatbot -->
            <div class="p-2.5 rounded-xl bg-white/10 border border-emerald-400/30 text-[11px] space-y-0.5">
                <div class="font-bold text-emerald-200">🛡️ Quản trị viên: Nguyễn Chí Nghĩa</div>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-white">
                    <a href="tel:0917776313" class="hover:underline font-extrabold text-[#A3E635]">📞 0917776313</a>
                    <span>•</span>
                    <a href="mailto:nghia1111646@gmail.com" class="hover:underline text-emerald-100">✉️ nghia1111646@gmail.com</a>
                </div>
            </div>

            <!-- 2 Tab Chuyển đổi: Trả lời tự động vs Chat trực tiếp Admin -->
            <div class="grid grid-cols-2 gap-1.5 bg-black/25 p-1 rounded-xl text-xs font-bold">
                <button onclick="switchChatbotMode('BOT')"
                    class="py-1.5 rounded-lg transition ${st.mode === "BOT" ? "bg-[#1F6A43] text-white shadow-xs" : "text-emerald-200 hover:text-white"}">
                    🤖 Hỏi nhanh AI
                </button>
                <button onclick="switchChatbotMode('DIRECT_ADMIN')"
                    class="py-1.5 rounded-lg transition ${st.mode === "DIRECT_ADMIN" ? "bg-[#80A132] text-[#143D28] font-black shadow-xs" : "text-emerald-200 hover:text-white"}">
                    👨‍💻 Chat trực tiếp Admin
                </button>
            </div>
        </div>

        ${
          st.mode === "BOT"
            ? `
            <!-- CHẾ ĐỘ 1: HỎI ĐÁP TỰ ĐỘNG TỨC THÌ + CÂU HỎI MẶC ĐỊNH -->
            <div id="chatbotScrollContainer" class="flex-1 p-3.5 overflow-y-auto space-y-3 bg-[#F9FAF8]">
                ${st.botMessages
                  .map(
                    (m) => `
                    <div class="${m.sender === "user" ? "chat-bubble-user" : "chat-bubble-bot"}">
                        ${m.html}
                    </div>
                `,
                  )
                  .join("")}

                <!-- Danh sách câu hỏi mặc định cho người dùng bấm chọn -->
                <div class="pt-1 space-y-1.5">
                    <span class="text-[10.5px] font-extrabold uppercase text-stone-400 block">Chọn câu hỏi để xem trả lời ngay:</span>
                    <div class="flex flex-wrap gap-1.5">
                        ${PRESET_QUESTIONS.map(
                          (q) => `
                            <button type="button" onclick="handleSelectPresetQuestion('${q.key}', '${q.label}')" class="chatbot-chip-btn">
                                ${q.label}
                            </button>
                        `,
                        ).join("")}
                    </div>
                </div>

                <!-- Đường dẫn chuyển sang hỏi trực tiếp Admin -->
                <div class="pt-2">
                    <button type="button" onclick="switchChatbotMode('DIRECT_ADMIN')"
                        class="w-full py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-extrabold text-xs flex items-center justify-between transition">
                        <span>💬 Cần giải đáp riêng? Chat trực tiếp Admin</span>
                        <span>→</span>
                    </button>
                </div>
            </div>

            <form onsubmit="submitFreeTextBotQuestion(event)" class="p-3 bg-white border-t border-stone-200 flex items-center gap-2 shrink-0">
                <input type="text" id="botFreeTextInput" placeholder="Nhập câu hỏi (VD: giá sầu riêng, nhiệt độ xoài...)"
                    class="flex-1 px-3 py-2 rounded-xl border border-stone-300 text-xs focus:border-[#1F6A43] focus:outline-none">
                <button type="submit" class="px-3.5 py-2 rounded-xl btn-agro text-xs font-extrabold">Gửi</button>
            </form>
        `
            : `
            <!-- CHẾ ĐỘ 2: HỎI TRỰC TIẾP ADMIN (KẾT NỐI THẲNG VỚI HỘP THƯ ADMIN NGUYỄN CHÍ NGHĨA) -->
            ${
              !state.currentUser
                ? `
                <div class="px-3.5 py-2 bg-stone-100 border-b border-stone-200 grid grid-cols-2 gap-2 shrink-0">
                    <input type="text" id="directCustomerNameInput" placeholder="Tên của bạn" class="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-[11px]">
                    <input type="text" id="directCustomerPhoneInput" placeholder="Số điện thoại liên hệ" class="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-[11px]">
                </div>`
                : ""
            }
            <div id="chatbotScrollContainer" class="flex-1 p-3.5 overflow-y-auto space-y-2.5 bg-[#F9FAF8]">
                <div class="chat-bubble-bot">
                    👋 Bạn đang kết nối trực tiếp với <b>Admin Nguyễn Chí Nghĩa (0917776313)</b>. Hãy để lại câu hỏi, Admin sẽ phản hồi trực tiếp tại đây!
                </div>
                ${st.directMessages
                  .map(
                    (m) => `
                    <div class="${m.senderRole === "Customer" ? "chat-bubble-user" : "chat-bubble-admin"}">
                        <span class="block text-[10px] font-extrabold opacity-75 mb-0.5">
                            ${m.senderRole === "Admin" ? "🛡️ Admin Nguyễn Chí Nghĩa" : m.customerName}
                        </span>
                        <div>${m.messageText}</div>
                    </div>
                `,
                  )
                  .join("")}
            </div>

            <form onsubmit="submitDirectMessageToAdmin(event)" class="p-3 bg-white border-t border-stone-200 flex items-center gap-2 shrink-0">
                <input type="text" id="directAdminMsgInput" required placeholder="Nhập tin nhắn gửi trực tiếp cho Admin..."
                    class="flex-1 px-3 py-2 rounded-xl border border-stone-300 text-xs focus:border-[#1F6A43] focus:outline-none">
                <button type="submit" class="px-3.5 py-2 rounded-xl btn-agro text-xs font-extrabold">Gửi Admin</button>
            </form>
        `
        }
    </div>`;
}

// =========================================================================
// GIAO DIỆN HỘP THƯ GIẢI ĐÁP KHÁCH HÀNG DÀNH RIÊNG CHO ADMIN NGUYỄN CHÍ NGHĨA
// =========================================================================
async function loadAdminSupportThreads() {
  try {
    const res = await fetch(`${API_BASE}/api/v1/market-support/chat/threads`);
    if (res.ok) {
      window.chatbotWidgetState.adminThreads = await res.json();
      if (
        window.chatbotWidgetState.adminThreads.length > 0 &&
        !window.chatbotWidgetState.activeAdminThreadId
      ) {
        window.chatbotWidgetState.activeAdminThreadId =
          window.chatbotWidgetState.adminThreads[0].threadId;
      }
      if (window.chatbotWidgetState.activeAdminThreadId) {
        await loadAdminSelectedThreadMessages(
          window.chatbotWidgetState.activeAdminThreadId,
        );
      } else if (state.page === "workspace") {
        render();
      }
    }
  } catch {}
}

window.adminActiveThreadMessages = [];

async function loadAdminSelectedThreadMessages(threadId) {
  window.chatbotWidgetState.activeAdminThreadId = threadId;
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/market-support/chat/messages/${encodeURIComponent(threadId)}`,
    );
    if (res.ok) {
      window.adminActiveThreadMessages = await res.json();
      if (state.page === "workspace") render();
    }
  } catch {}
}

async function submitAdminReplyToCustomer(e) {
  e.preventDefault();
  const tid = window.chatbotWidgetState.activeAdminThreadId;
  const input = document.getElementById("adminReplyInput");
  if (!tid || !input || !input.value.trim()) return;
  const text = input.value.trim();
  input.value = "";

  const threadObj = window.chatbotWidgetState.adminThreads.find(
    (x) => x.threadId === tid,
  );

  try {
    const res = await fetch(`${API_BASE}/api/v1/market-support/chat/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        threadId: tid,
        customerName: threadObj?.customerName || "Khách hàng",
        customerPhone: threadObj?.customerPhone || "",
        senderRole: "Admin",
        messageText: text,
      }),
    });
    if (res.ok) {
      await loadAdminSelectedThreadMessages(tid);
      showToast("✅ Đã gửi phản hồi tới khách hàng!");
    }
  } catch {}
}

function renderAdminLiveSupportSection() {
  const threads = window.chatbotWidgetState.adminThreads || [];
  const activeTid = window.chatbotWidgetState.activeAdminThreadId;
  const msgs = window.adminActiveThreadMessages || [];

  return `
    <div class="bg-white rounded-2xl border border-stone-200 p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
            <div>
                <span class="px-2.5 py-1 rounded bg-emerald-100 text-[#143D28] text-xs font-bold">Kết nối trực tiếp từ Chatbot Khách hàng</span>
                <h2 class="text-xl font-extrabold text-stone-900 mt-1">💬 Trung Tâm Giải Đáp Thắc Mắc Khách Hàng (${threads.length} hội thoại)</h2>
            </div>
            <button onclick="loadAdminSupportThreads()" class="px-3.5 py-2 rounded-lg border border-stone-300 text-xs font-bold">↻ Làm mới tin nhắn</button>
        </div>

        ${
          threads.length === 0
            ? `<div class="p-8 rounded-xl bg-stone-50 border border-stone-200 text-center text-xs text-stone-500">Hiện chưa có tin nhắn hỏi trực tiếp nào từ khách hàng.</div>`
            : `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <!-- Danh sách người hỏi bên trái -->
                <div class="lg:col-span-4 space-y-2 max-h-80 overflow-y-auto pr-1">
                    ${threads
                      .map(
                        (t) => `
                        <button type="button" onclick="loadAdminSelectedThreadMessages('${t.threadId}')"
                            class="w-full text-left p-3.5 rounded-xl border transition ${t.threadId === activeTid ? "border-[#1F6A43] bg-emerald-50/70" : "border-stone-200 bg-stone-50 hover:bg-white"}">
                            <div class="flex items-center justify-between text-xs font-extrabold text-stone-900">
                                <span>👤 ${t.customerName}</span>
                                <span class="px-2 py-0.5 rounded-full bg-emerald-200 text-[#143D28] text-[10px]">${t.totalMessages} tin</span>
                            </div>
                            <div class="text-[11px] text-[#1F6A43] font-semibold mt-0.5">📞 ${t.customerPhone}</div>
                            <p class="text-[11px] text-stone-600 truncate mt-1">${t.lastMessage}</p>
                        </button>
                    `,
                      )
                      .join("")}
                </div>

                <!-- Khung nội dung hội thoại & trả lời bên phải -->
                <div class="lg:col-span-8 rounded-2xl border border-stone-200 bg-[#F9FAF8] flex flex-col h-80 overflow-hidden">
                    <div class="flex-1 p-4 overflow-y-auto space-y-2.5">
                        ${msgs
                          .map(
                            (m) => `
                            <div class="${m.senderRole === "Admin" ? "chat-bubble-user" : "chat-bubble-bot"}">
                                <span class="block text-[10px] font-extrabold opacity-75 mb-0.5">
                                    ${m.senderRole === "Admin" ? "🛡️ Admin Nguyễn Chí Nghĩa" : `👤 ${m.customerName} (${m.customerPhone})`}
                                </span>
                                <div>${m.messageText}</div>
                            </div>
                        `,
                          )
                          .join("")}
                    </div>
                    <form onsubmit="submitAdminReplyToCustomer(event)" class="p-3 bg-white border-t border-stone-200 flex items-center gap-2">
                        <input type="text" id="adminReplyInput" required placeholder="Nhập câu trả lời giải đáp cho khách hàng..."
                            class="flex-1 px-3.5 py-2 rounded-xl border border-stone-300 text-xs focus:border-[#1F6A43] focus:outline-none">
                        <button type="submit" class="px-5 py-2 rounded-xl btn-agro text-xs font-extrabold">Gửi phản hồi</button>
                    </form>
                </div>
            </div>`
        }
    </div>`;
}
