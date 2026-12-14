// =========================================================================
// PHÂN HỆ NGÂN HÀNG LIÊN KẾT, NẠP TIỀN VIETQR NAPAS 247 & RÚT TIỀN THỰC TẾ
// =========================================================================

const VN_BANKS_CATALOG = [
  { code: "VCB", name: "Vietcombank – NH Ngoại thương Việt Nam" },
  { code: "MB", name: "MB Bank – NH Quân Đội" },
  { code: "VBA", name: "Agribank – NH NN & PTNT Việt Nam" },
  { code: "BIDV", name: "BIDV – NH Đầu tư & Phát triển Việt Nam" },
  { code: "ICB", name: "VietinBank – NH Công thương Việt Nam" },
  { code: "TCB", name: "Techcombank – NH Kỹ thương Việt Nam" },
  { code: "ACB", name: "ACB – NH Á Châu" },
  { code: "VPB", name: "VPBank – NH Việt Nam Thịnh Vượng" },
  { code: "TPB", name: "TPBank – NH Tiên Phong" },
  { code: "STB", name: "Sacombank – NH Sài Gòn Thương Tín" },
];

window.escrowBankingState = {
  activeTab: "DEPOSIT", // 'DEPOSIT' | 'WITHDRAW' | 'BANK_ACCOUNTS'
  linkedBanks: [],
  transactions: [],
  escrowReceivingBank: {
    bankId: "MB",
    bankName: "MB Bank (Ngân hàng Quân Đội)",
    accountNo: "0917776313",
    accountName: "NGUYEN CHI NGHIA",
  },
  activeQrOrder: null,
  selectedDepositAmount: 10000000,
  selectedWithdrawBankId: "",
  isLoading: false,
};

async function loadWalletBankingOverview() {
  if (!state.currentUser) return;
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/wallet-payment/${state.currentUser.id}/overview`,
    );
    if (res.ok) {
      const data = await res.json();
      state.wallet.availableBalance = data.availableBalance;
      state.wallet.lockedBalance = data.lockedBalance;
      window.escrowBankingState.linkedBanks = data.linkedBankAccounts || [];
      window.escrowBankingState.transactions = data.transactions || [];
      if (data.escrowReceivingBank) {
        window.escrowBankingState.escrowReceivingBank =
          data.escrowReceivingBank;
      }
      if (
        window.escrowBankingState.linkedBanks.length > 0 &&
        !window.escrowBankingState.selectedWithdrawBankId
      ) {
        window.escrowBankingState.selectedWithdrawBankId =
          window.escrowBankingState.linkedBanks[0].id;
      }
      if (state.page === "wallet") render();
      renderHeader();
    }
  } catch (err) {
    console.error("Lỗi đồng bộ dữ liệu ngân hàng:", err);
  }
}

// Ghi đè hàm renderWalletPage() mặc định bằng Cổng Ngân hàng & VietQR Thực tế
window.renderWalletPage = function () {
  if (!state.currentUser) return renderLoginPage();

  const bState = window.escrowBankingState;
  const totalBalance =
    (state.wallet.availableBalance || 0) + (state.wallet.lockedBalance || 0);

  return `
    <div class="max-w-5xl mx-auto space-y-6">
        <!-- 1. THẺ TỔNG QUAN SỐ DƯ VÍ KÝ QUỸ ESCROW -->
        <div class="bg-white rounded-[26px] border border-[#DCE3D7] p-6 md:p-8 space-y-6 shadow-xs">
            <div class="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-4">
                <div>
                    <span class="px-3 py-1 rounded-full bg-emerald-50 text-[#1F6A43] border border-emerald-200 text-xs font-extrabold">
                        🔒 Cổng Thanh Toán VietQR NAPAS 247 & Liên Kết Ngân Hàng
                    </span>
                    <h1 class="text-2xl md:text-3xl font-black text-[#143D28] mt-1.5">
                        Ví Ký Quỹ Escrow & Tài Khoản Ngân Hàng Cá Nhân
                    </h1>
                </div>
                <div class="text-right">
                    <span class="block text-xs font-bold text-stone-500">Chủ tài khoản Ví</span>
                    <span class="text-sm font-extrabold text-[#1F6A43]">${state.currentUser.fullName} (${state.currentUser.phoneNumber})</span>
                </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div class="p-5 rounded-2xl bg-gradient-to-br from-[#143D28] to-[#1F6A43] text-white shadow-sm">
                    <span class="text-xs text-emerald-200 font-semibold block">Số dư Khả dụng (Có thể đặt giá / rút):</span>
                    <span class="text-2xl md:text-3xl font-black block my-1.5">${formatVnd(state.wallet.availableBalance)}</span>
                    <span class="text-[11px] text-emerald-100/80">✓ Sẵn sàng khóa cọc 10% hoặc rút 24/7</span>
                </div>

                <div class="p-5 rounded-2xl bg-amber-50 border border-amber-200">
                    <span class="text-xs text-amber-900 font-bold block">Tiền cọc 10% Đang tạm khóa (BR-02):</span>
                    <span class="text-2xl md:text-3xl font-black text-amber-800 block my-1.5">${formatVnd(state.wallet.lockedBalance)}</span>
                    <span class="text-[11px] text-amber-700">⚡ Tự động hoàn trả ngay khi có người trả cao hơn</span>
                </div>

                <div class="p-5 rounded-2xl bg-[#F7F8F3] border border-[#DCE3D7]">
                    <span class="text-xs text-stone-500 font-bold block">Tổng tài sản ròng trên sàn:</span>
                    <span class="text-2xl md:text-3xl font-black text-[#143D28] block my-1.5">${formatVnd(totalBalance)}</span>
                    <span class="text-[11px] text-stone-500">🏦 Đã liên kết: <b>${bState.linkedBanks.length} tài khoản ngân hàng</b></span>
                </div>
            </div>

            <!-- THANH CHUYỂN ĐỔI 3 NGHIỆP VỤ NGÂN HÀNG -->
            <div class="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
                <button onclick="switchBankingTab('DEPOSIT')"
                    class="px-5 py-2.5 rounded-xl text-xs font-extrabold transition ${bState.activeTab === "DEPOSIT" ? "bg-[#1F6A43] text-white shadow-xs" : "bg-stone-100 text-stone-700 hover:bg-emerald-50"}">
                    📲 1. Nạp tiền thật qua VietQR 24/7
                </button>
                <button onclick="switchBankingTab('WITHDRAW')"
                    class="px-5 py-2.5 rounded-xl text-xs font-extrabold transition ${bState.activeTab === "WITHDRAW" ? "bg-[#1F6A43] text-white shadow-xs" : "bg-stone-100 text-stone-700 hover:bg-emerald-50"}">
                    🏦 2. Rút tiền về Tài khoản Ngân hàng
                </button>
                <button onclick="switchBankingTab('BANK_ACCOUNTS')"
                    class="px-5 py-2.5 rounded-xl text-xs font-extrabold transition ${bState.activeTab === "BANK_ACCOUNTS" ? "bg-[#1F6A43] text-white shadow-xs" : "bg-stone-100 text-stone-700 hover:bg-emerald-50"}">
                    💳 3. Quản lý TK Ngân hàng Liên kết (${bState.linkedBanks.length})
                </button>
            </div>

            <!-- NỘI DUNG TỪNG TAB -->
            ${
              bState.activeTab === "DEPOSIT"
                ? renderVietQrDepositTab(bState)
                : bState.activeTab === "WITHDRAW"
                  ? renderWithdrawToBankTab(bState)
                  : renderLinkedBanksManagementTab(bState)
            }
        </div>

        <!-- 2. BẢNG SAO KÊ LỊCH SỬ GIAO DỊCH NẠP / RÚT NGÂN HÀNG THỰC TẾ -->
        <div class="bg-white rounded-[26px] border border-[#DCE3D7] p-6 space-y-4 shadow-xs">
            <div class="flex items-center justify-between">
                <div>
                    <h2 class="text-lg font-black text-[#143D28]">📋 Sao Kê Giao Dịch Nạp / Rút Ngân Hàng</h2>
                    <p class="text-xs text-stone-500">Lưu trữ vĩnh viễn trên SQL Server (<code>dbo.WalletTransactions</code>)</p>
                </div>
                <button onclick="loadWalletBankingOverview()" class="px-3.5 py-2 rounded-xl border border-stone-300 text-xs font-bold hover:bg-stone-50">
                    ↻ Làm mới sao kê
                </button>
            </div>

            <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse text-xs">
                    <thead>
                        <tr class="bg-[#EFF3EE] border-b border-stone-200 text-[#143D28] font-extrabold">
                            <th class="py-3 px-3.5">Mã GD</th>
                            <th class="py-3 px-3.5">Loại giao dịch</th>
                            <th class="py-3 px-3.5">Tài khoản Ngân hàng</th>
                            <th class="py-3 px-3.5">Số tiền</th>
                            <th class="py-3 px-3.5">Nội dung / Tham chiếu</th>
                            <th class="py-3 px-3.5">Trạng thái</th>
                            <th class="py-3 px-3.5">Thời gian</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-stone-100">
                        ${
                          bState.transactions.length === 0
                            ? `<tr><td colspan="7" class="py-8 text-center text-stone-400">Chưa có phát sinh giao dịch nạp/rút ngân hàng nào.</td></tr>`
                            : bState.transactions
                                .map((tx) => {
                                  const isDeposit =
                                    tx.txType === "DEPOSIT_VIETQR";
                                  return `
                                <tr class="hover:bg-stone-50">
                                    <td class="py-3 px-3.5 font-mono font-bold text-stone-900">${tx.transactionCode}</td>
                                    <td class="py-3 px-3.5">
                                        <span class="px-2 py-0.5 rounded font-bold ${isDeposit ? "bg-emerald-100 text-[#1F6A43]" : "bg-amber-100 text-amber-900"}">
                                            ${isDeposit ? "↓ Nạp VietQR 24/7" : "↑ Rút về Ngân hàng"}
                                        </span>
                                    </td>
                                    <td class="py-3 px-3.5">
                                        <div class="font-bold text-stone-800">${tx.bankName}</div>
                                        <div class="text-[11px] text-stone-500">${tx.accountNumber} • ${tx.accountHolderName}</div>
                                    </td>
                                    <td class="py-3 px-3.5 font-black text-sm ${isDeposit ? "text-[#1F6A43]" : "text-rose-700"}">
                                        ${isDeposit ? "+" : "-"}${formatVnd(tx.amount)}
                                    </td>
                                    <td class="py-3 px-3.5 text-stone-600">${tx.transferContent}</td>
                                    <td class="py-3 px-3.5">
                                        ${
                                          tx.status === "Completed"
                                            ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[11px]">✓ Hoàn tất</span>`
                                            : `<button onclick="confirmVietQrDepositOrder('${tx.id}')" class="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-500 text-[#143D28] font-black text-[11px]">⚡ Xác nhận đã chuyển</button>`
                                        }
                                    </td>
                                    <td class="py-3 px-3.5 text-stone-500">${new Date(tx.createdAtUtc).toLocaleString("vi-VN")}</td>
                                </tr>`;
                                })
                                .join("")
                        }
                    </tbody>
                </table>
            </div>
        </div>
    </div>`;
};

function renderVietQrDepositTab(bState) {
  const presetAmounts = [
    2000000, 5000000, 10000000, 20000000, 50000000, 100000000,
  ];
  const qrOrder = bState.activeQrOrder;

  return `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2">
        <!-- Cột trái: Nhập số tiền & Tạo lệnh VietQR -->
        <div class="lg:col-span-6 bg-[#F7F8F3] rounded-2xl border border-[#DCE3D7] p-5 space-y-4">
            <h3 class="text-base font-extrabold text-[#143D28]">1. Nhập số tiền cần nạp vào Ví Escrow</h3>

            <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">Chọn nhanh mệnh giá nạp:</label>
                <div class="grid grid-cols-3 gap-2">
                    ${presetAmounts
                      .map(
                        (amt) => `
                        <button type="button" onclick="window.escrowBankingState.selectedDepositAmount=${amt}; render()"
                            class="py-2 px-2.5 rounded-xl border text-xs font-extrabold transition ${bState.selectedDepositAmount === amt ? "border-[#1F6A43] bg-emerald-50 text-[#1F6A43]" : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"}">
                            ${formatNumber(amt)} đ
                        </button>
                    `,
                      )
                      .join("")}
                </div>
            </div>

            <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">Hoặc nhập số tiền tùy chọn (VNĐ):</label>
                <input type="number" id="depositAmountInput" value="${bState.selectedDepositAmount}" min="10000" step="50000"
                    oninput="window.escrowBankingState.selectedDepositAmount = parseFloat(this.value || 0)"
                    class="w-full px-4 py-3 rounded-xl border border-stone-300 bg-white text-lg font-black text-[#1F6A43] focus:border-[#1F6A43] focus:outline-none">
            </div>

            <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">Tài khoản nguồn đối ứng của bạn (Tùy chọn):</label>
                <select id="depositSourceBankSelect" class="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-stone-800">
                    <option value="">-- Quét từ bất kỳ App Ngân hàng / VietQR nào --</option>
                    ${bState.linkedBanks
                      .map(
                        (b) =>
                          `<option value="${b.id}">${b.bankName} • STK: ${b.accountNumber} (${b.accountHolderName})</option>`,
                      )
                      .join("")}
                </select>
            </div>

            <button type="button" onclick="generateVietQrDepositCode()"
                class="w-full py-3.5 rounded-xl btn-agro text-sm font-extrabold shadow-sm">
                📲 Tạo Mã QR Chuyển Khoản Ngân Hàng (VietQR 24/7)
            </button>
        </div>

        <!-- Cột phải: Hiển thị Mã QR Ngân hàng Động (VietQR NAPAS 247) -->
        <div class="lg:col-span-6 bg-white rounded-2xl border-2 border-[#1F6A43] p-5 space-y-4 text-center">
            ${
              !qrOrder
                ? `
                <div class="py-12 px-4 space-y-3 text-stone-500">
                    <div class="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#1F6A43] flex items-center justify-center mx-auto text-2xl">
                        📲
                    </div>
                    <h4 class="text-sm font-extrabold text-[#143D28]">Mã VietQR NAPAS 247 Tự Động</h4>
                    <p class="text-xs max-w-sm mx-auto leading-relaxed">
                        Chọn số tiền bên trái và bấm <b>"Tạo Mã QR Chuyển Khoản"</b>. Hệ thống sẽ tạo mã VietQR thật để bạn mở App Ngân hàng trên điện thoại quét trực tiếp.
                    </p>
                </div>`
                : `
                <div class="space-y-3">
                    <div class="flex items-center justify-between border-b border-stone-100 pb-2 text-xs">
                        <span class="font-extrabold text-[#1F6A43]">● MÃ VIETQR NAPAS 247</span>
                        <span class="font-mono font-bold text-stone-600">Mã GD: ${qrOrder.transactionCode}</span>
                    </div>

                    <div class="bg-[#F7F8F3] p-3 rounded-2xl border border-stone-200 inline-block mx-auto">
                        <img src="${qrOrder.vietQrImageUrl}" alt="VietQR NAPAS 247" class="w-56 h-auto mx-auto rounded-lg">
                    </div>

                    <div class="text-left bg-stone-50 p-3.5 rounded-xl border border-stone-200 text-xs space-y-1.5">
                        <div class="flex justify-between"><span class="text-stone-500">Ngân hàng thụ hưởng:</span><b class="text-stone-900">${qrOrder.receivingBankName}</b></div>
                        <div class="flex justify-between"><span class="text-stone-500">Số tài khoản nhận:</span><b class="text-[#1F6A43] font-mono">${qrOrder.receivingAccountNo}</b></div>
                        <div class="flex justify-between"><span class="text-stone-500">Chủ tài khoản:</span><b class="text-stone-900">${qrOrder.receivingAccountName}</b></div>
                        <div class="flex justify-between"><span class="text-stone-500">Số tiền chuyển:</span><b class="text-base text-[#1F6A43]">${formatVnd(qrOrder.amount)}</b></div>
                        <div class="flex justify-between"><span class="text-stone-500">Nội dung bắt buộc:</span><b class="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-mono">${qrOrder.transferContent}</b></div>
                    </div>

                    <div class="pt-1 space-y-2">
                        <button type="button" onclick="confirmVietQrDepositOrder('${qrOrder.transactionId}')"
                            class="w-full py-3 rounded-xl bg-[#80A132] hover:bg-[#6e8c28] text-white font-black text-xs shadow-sm transition">
                            ✅ Tôi đã chuyển khoản trên App Ngân hàng (Xác nhận & Cộng tiền ngay)
                        </button>
                        <p class="text-[11px] text-stone-400">
                            Hệ thống tự động đối soát theo mã nội dung <b>${qrOrder.transactionCode}</b> và cộng ngay vào Số dư khả dụng.
                        </p>
                    </div>
                </div>`
            }
        </div>
    </div>`;
}

function renderWithdrawToBankTab(bState) {
  return `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2">
        <div class="lg:col-span-7 bg-[#F7F8F3] rounded-2xl border border-[#DCE3D7] p-6 space-y-4">
            <h3 class="text-base font-extrabold text-[#143D28]">🏦 Lệnh Rút Tiền Về Tài Khoản Ngân Hàng Cá Nhân</h3>

            ${
              bState.linkedBanks.length === 0
                ? `
                <div class="p-6 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-3">
                    <p class="font-bold">⚠️ Bạn chưa liên kết tài khoản ngân hàng cá nhân nào để nhận tiền rút!</p>
                    <button type="button" onclick="switchBankingTab('BANK_ACCOUNTS')" class="px-4 py-2 rounded-lg btn-agro font-bold text-xs">
                        + Liên kết Tài khoản Ngân hàng ngay →
                    </button>
                </div>`
                : `
                <form onsubmit="submitWithdrawToPersonalBank(event)" class="space-y-4 text-xs">
                    <div>
                        <label class="font-bold block mb-1.5 text-stone-700">1. Chọn Tài khoản Ngân hàng nhận tiền của bạn:</label>
                        <select id="withdrawBankSelect" required class="w-full px-3.5 py-3 rounded-xl border border-stone-300 bg-white text-xs font-extrabold text-[#143D28]">
                            ${bState.linkedBanks
                              .map(
                                (b) => `
                                <option value="${b.id}" ${b.id === bState.selectedWithdrawBankId ? "selected" : ""}>
                                    🏦 ${b.bankName} — STK: ${b.accountNumber} (${b.accountHolderName})
                                </option>
                            `,
                              )
                              .join("")}
                        </select>
                    </div>

                    <div>
                        <div class="flex justify-between mb-1">
                            <label class="font-bold text-stone-700">2. Số tiền muốn rút (VNĐ):</label>
                            <button type="button" onclick="document.getElementById('withdrawAmountInput').value = ${state.wallet.availableBalance}"
                                class="text-[#1F6A43] font-extrabold hover:underline">
                                Rút tối đa (${formatVnd(state.wallet.availableBalance)})
                            </button>
                        </div>
                        <input type="number" id="withdrawAmountInput" required min="50000" max="${Math.max(50000, state.wallet.availableBalance)}" step="50000" value="${Math.min(5000000, state.wallet.availableBalance || 5000000)}"
                            class="w-full px-4 py-3 rounded-xl border border-stone-300 bg-white text-lg font-black text-rose-700 focus:border-[#1F6A43] focus:outline-none">
                    </div>

                    <div>
                        <label class="font-bold block mb-1 text-stone-700">3. Ghi chú lệnh rút (Tùy chọn):</label>
                        <input type="text" id="withdrawNoteInput" placeholder="VD: Rút tiền bán nông sản / Rút tiền cọc dư về tài khoản cá nhân"
                            class="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-xs">
                    </div>

                    <button type="submit" class="w-full py-3.5 rounded-xl btn-agro text-sm font-extrabold">
                        ↓ Xác Nhận Chuyển Khoản Về Ngân Hàng Cá Nhân
                    </button>
                </form>`
            }
        </div>

        <div class="lg:col-span-5 bg-white rounded-2xl border border-stone-200 p-5 space-y-3 text-xs text-stone-600">
            <h4 class="text-sm font-extrabold text-[#143D28]">🔒 Quy tắc Bảo vệ Tài khoản & Ký quỹ</h4>
            <p>• <b>Chuyển khoản nhanh NAPAS 247:</b> Lệnh rút tiền được xử lý trực tiếp về số tài khoản ngân hàng chính chủ bạn đã liên kết.</p>
            <p>• <b>Bảo vệ tiền cọc đấu giá (BR-02):</b> Bạn có thể rút toàn bộ <b>Số dư khả dụng (${formatVnd(state.wallet.availableBalance)})</b> bất cứ lúc nào. Phần tiền cọc 10% đang khóa trong phiên đấu giá (${formatVnd(state.wallet.lockedBalance)}) sẽ tự động mở khóa ngay khi có người trả giá cao hơn.</p>
        </div>
    </div>`;
}

function renderLinkedBanksManagementTab(bState) {
  return `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2">
        <!-- Cột trái: Form thêm tài khoản ngân hàng cá nhân -->
        <div class="lg:col-span-6 bg-[#F7F8F3] rounded-2xl border border-[#DCE3D7] p-6 space-y-4">
            <h3 class="text-base font-extrabold text-[#143D28]">+ Liên Kết Tài Khoản Ngân Hàng Chính Chủ Mới</h3>
            <form onsubmit="submitAddLinkedBankAccount(event)" class="space-y-3.5 text-xs">
                <div>
                    <label class="font-bold block mb-1 text-stone-700">Ngân hàng tại Việt Nam</label>
                    <select id="newBankSelect" required class="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white font-bold text-stone-800">
                        ${VN_BANKS_CATALOG.map(
                          (b) =>
                            `<option value="${b.code}|${b.name}">${b.name}</option>`,
                        ).join("")}
                    </select>
                </div>
                <div>
                    <label class="font-bold block mb-1 text-stone-700">Số tài khoản ngân hàng</label>
                    <input type="text" id="newBankAccNo" required pattern="[0-9]{6,19}" placeholder="Nhập chính xác số tài khoản (VD: 0917776313)"
                        class="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white font-mono font-bold text-sm">
                </div>
                <div>
                    <label class="font-bold block mb-1 text-stone-700">Tên chủ tài khoản (In hoa không dấu)</label>
                    <input type="text" id="newBankHolder" required value="${(state.currentUser.fullName || "").toUpperCase()}" placeholder="VD: NGUYEN CHI NGHIA"
                        class="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white uppercase font-bold">
                </div>
                <button type="submit" class="w-full py-3 rounded-xl btn-agro text-sm font-extrabold">
                    💳 Lưu Liên Kết Tài Khoản Ngân Hàng
                </button>
            </form>
        </div>

        <!-- Cột phải: Danh sách thẻ ngân hàng đã liên kết -->
        <div class="lg:col-span-6 space-y-3">
            <h3 class="text-base font-extrabold text-[#143D28]">Danh sách Tài khoản đã liên kết (${bState.linkedBanks.length})</h3>
            ${
              bState.linkedBanks.length === 0
                ? `<div class="p-8 rounded-2xl border border-dashed border-stone-300 text-center text-xs text-stone-400">Chưa có tài khoản ngân hàng nào được liên kết.</div>`
                : bState.linkedBanks
                    .map(
                      (b) => `
                    <div class="p-4 rounded-2xl bg-gradient-to-r from-[#143D28] to-[#1F6A43] text-white flex items-center justify-between gap-3 shadow-xs">
                        <div class="space-y-1">
                            <span class="px-2 py-0.5 rounded bg-white/15 text-[10px] font-bold uppercase">${b.bankCode} • NAPAS 247</span>
                            <h4 class="text-sm font-extrabold pt-0.5">${b.bankName}</h4>
                            <div class="font-mono text-base font-black text-[#A3E635] tracking-wider">${b.accountNumber}</div>
                            <div class="text-[11px] text-emerald-100 uppercase font-semibold">Chủ TK: ${b.accountHolderName}</div>
                        </div>
                        <button onclick="removeLinkedBankAccount('${b.id}')" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-rose-600 text-white text-xs font-bold transition">
                            Gỡ
                        </button>
                    </div>`,
                    )
                    .join("")
            }
        </div>
    </div>`;
}

function switchBankingTab(tabName) {
  window.escrowBankingState.activeTab = tabName;
  render();
}

async function submitAddLinkedBankAccount(e) {
  e.preventDefault();
  const rawBank = document.getElementById("newBankSelect").value.split("|");
  const bankCode = rawBank[0];
  const bankName = rawBank[1];
  const accountNumber = document.getElementById("newBankAccNo").value.trim();
  const accountHolderName = document
    .getElementById("newBankHolder")
    .value.trim();

  try {
    const res = await fetch(
      `${API_BASE}/api/v1/wallet-payment/${state.currentUser.id}/bank-accounts`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankCode,
          bankName,
          accountNumber,
          accountHolderName,
          isDefault: true,
        }),
      },
    );
    const data = await res.json();
    if (!res.ok) {
      showToast("⚠️ " + (data.error || "Không thể liên kết ngân hàng"));
      return;
    }
    showToast("✅ " + data.message);
    await loadWalletBankingOverview();
  } catch {
    showToast("⚠️ Không kết nối được máy chủ cổng 5278.");
  }
}

async function removeLinkedBankAccount(accountId) {
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/wallet-payment/${state.currentUser.id}/bank-accounts/${accountId}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      showToast("🗑️ Đã gỡ tài khoản ngân hàng liên kết.");
      await loadWalletBankingOverview();
    }
  } catch {}
}

async function generateVietQrDepositCode() {
  const amtInput = document.getElementById("depositAmountInput");
  const amount = amtInput
    ? parseFloat(amtInput.value)
    : window.escrowBankingState.selectedDepositAmount;
  const srcBankId =
    document.getElementById("depositSourceBankSelect")?.value || null;

  if (!amount || amount < 10000) {
    showToast("⚠️ Số tiền nạp tối thiểu là 10.000 VNĐ.");
    return;
  }

  try {
    const res = await fetch(
      `${API_BASE}/api/v1/wallet-payment/${state.currentUser.id}/deposit/create-qr`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount,
          sourceBankAccountId: srcBankId ? srcBankId : null,
        }),
      },
    );
    const data = await res.json();
    if (!res.ok) {
      showToast("⚠️ " + (data.error || "Không tạo được mã VietQR"));
      return;
    }
    window.escrowBankingState.activeQrOrder = data;
    await loadWalletBankingOverview();
    showToast(
      `📲 Đã tạo mã VietQR NAPAS 247 cho giao dịch ${data.transactionCode}!`,
    );
  } catch {
    showToast("⚠️ Không kết nối được máy chủ cổng 5278.");
  }
}

async function confirmVietQrDepositOrder(txId) {
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/wallet-payment/deposit/${txId}/confirm`,
      { method: "POST" },
    );
    const data = await res.json();
    if (!res.ok) {
      showToast("⚠️ " + (data.error || "Lỗi xác nhận giao dịch"));
      return;
    }
    window.escrowBankingState.activeQrOrder = null;
    await loadWalletBankingOverview();
    await syncFromBackend(false);
    showToast("🎉 " + data.message);
  } catch {
    showToast("⚠️ Không kết nối được máy chủ cổng 5278.");
  }
}

async function submitWithdrawToPersonalBank(e) {
  e.preventDefault();
  const bankId = document.getElementById("withdrawBankSelect")?.value;
  const amount = parseFloat(
    document.getElementById("withdrawAmountInput")?.value || 0,
  );
  const note = document.getElementById("withdrawNoteInput")?.value || "";

  if (!bankId) {
    showToast("⚠️ Vui lòng chọn tài khoản ngân hàng nhận tiền.");
    return;
  }

  try {
    const res = await fetch(
      `${API_BASE}/api/v1/wallet-payment/${state.currentUser.id}/withdraw`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount,
          linkedBankAccountId: bankId,
          note,
        }),
      },
    );
    const data = await res.json();
    if (!res.ok) {
      showToast("⚠️ " + (data.error || "Không thể thực hiện lệnh rút tiền"));
      return;
    }
    await loadWalletBankingOverview();
    await syncFromBackend(false);
    showToast("🏦 " + data.message);
  } catch {
    showToast("⚠️ Không kết nối được máy chủ cổng 5278.");
  }
}

// Tự động tải dữ liệu ngân hàng khi người dùng mở tab Ví Escrow
const _origNavigate = window.navigate;
window.navigate = function (page, sessionId = null) {
  if (page === "wallet") {
    loadWalletBankingOverview();
  }
  if (typeof _origNavigate === "function") {
    _origNavigate(page, sessionId);
  }
};
