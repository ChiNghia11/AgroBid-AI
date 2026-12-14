window.refPriceState = {
  items: [],
  searchKeyword: "",
  regionFilter: "ALL",
  editingItem: null,
  tempUploadedImageBase64: null,
};

async function loadReferencePricesFromDb() {
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/market-support/reference-prices`,
    );
    if (res.ok) {
      window.refPriceState.items = await res.json();
      if (state.page === "prices" || state.page === "guide") render();
    }
  } catch (err) {
    console.error("Không thể tải bảng giá tham khảo:", err);
  }
}

function renderReferencePricesPageModule() {
  const isAdmin =
    state.currentUser &&
    (state.currentUser.role === "Admin" ||
      state.currentUser.phoneNumber === "0917776313");

  const kw = window.refPriceState.searchKeyword.toLowerCase();
  const reg = window.refPriceState.regionFilter;

  const filtered = window.refPriceState.items.filter((item) => {
    const matchKw =
      !kw ||
      item.cropName.toLowerCase().includes(kw) ||
      item.qualitySpec.toLowerCase().includes(kw);
    const matchReg =
      reg === "ALL" ||
      item.growingRegion.toLowerCase().includes(reg.toLowerCase());
    return matchKw && matchReg;
  });

  return `
    <div class="space-y-8">
        <section class="space-y-4">
            <div class="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <span class="text-xs font-extrabold uppercase tracking-wider text-[#80A132]">Cơ sở dữ liệu Giá chuẩn & Hình ảnh ĐBSCL</span>
                    <h1 class="text-2xl md:text-3xl font-black text-[#123824] mt-0.5">Bảng Giá Nông Sản Tham Khảo</h1>
                    <p class="text-xs md:text-sm text-stone-600 mt-0.5">
                        Giá tham khảo cố định tại các Hợp tác xã ĐBSCL (Độc lập với giá đấu giá trực tiếp).
                        ${isAdmin ? `<b class="text-[#1F6A43]">• Quyền Admin (Nguyễn Chí Nghĩa): Bấm '✏️ Sửa giá & Đổi ảnh' để tải ảnh thực tế của bạn lên SQL Server.</b>` : ""}
                    </p>
                </div>
                <div class="flex items-center gap-2">
                    <button onclick="exportDbReferencePricesCsv()" class="px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-bold text-stone-700">
                        ↓ Tải bảng giá CSV
                    </button>
                </div>
            </div>

            <!-- Thanh tìm kiếm & lọc vùng trồng -->
            <div class="flex flex-wrap items-center gap-2.5 bg-white p-3 rounded-2xl border border-[#DCE3D7] shadow-2xs">
                <div class="relative flex-1 min-w-[200px]">
                    <span class="absolute left-3 top-2.5 text-stone-400 text-xs">🔍</span>
                    <input type="text" value="${window.refPriceState.searchKeyword}"
                        oninput="window.refPriceState.searchKeyword=this.value; render()"
                        placeholder="Tìm theo tên nông sản hoặc quy cách..."
                        class="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 bg-stone-50/60 text-xs focus:bg-white focus:border-[#1F6A43] focus:outline-none">
                </div>
                <select onchange="window.refPriceState.regionFilter=this.value; render()"
                    class="px-3.5 py-2 rounded-xl border border-stone-200 bg-white text-xs font-semibold text-stone-700">
                    <option value="ALL" ${reg === "ALL" ? "selected" : ""}>Tất cả vùng trồng</option>
                    <option value="Cai Lậy" ${reg === "Cai Lậy" ? "selected" : ""}>Cai Lậy, Tiền Giang</option>
                    <option value="Cao Lãnh" ${reg === "Cao Lãnh" ? "selected" : ""}>Cao Lãnh, Đồng Tháp</option>
                    <option value="Chợ Lách" ${reg === "Chợ Lách" ? "selected" : ""}>Chợ Lách, Bến Tre</option>
                    <option value="Trà Ôn" ${reg === "Trà Ôn" ? "selected" : ""}>Trà Ôn, Vĩnh Long</option>
                    <option value="Long Mỹ" ${reg === "Long Mỹ" ? "selected" : ""}>Long Mỹ, Hậu Giang</option>
                </select>
            </div>

            <!-- Bảng dữ liệu từ dbo.CropReferencePrices -->
            <div class="bg-white rounded-[22px] border border-[#DCE3D7] overflow-hidden shadow-xs">
                <div class="overflow-x-auto">
                    <table class="w-full text-left border-collapse text-xs md:text-sm">
                        <thead>
                            <tr class="bg-[#EFF3EE] border-b border-stone-200 text-[#143D28] font-extrabold">
                                <th class="py-3.5 px-4">Nông sản chủ lực</th>
                                <th class="py-3.5 px-4">Vùng chuyên canh</th>
                                <th class="py-3.5 px-4">Quy cách chuẩn</th>
                                <th class="py-3.5 px-4">Khoảng giá tham khảo (đ/kg)</th>
                                <th class="py-3.5 px-4">Bảo quản lạnh</th>
                                <th class="py-3.5 px-4">Mùa vụ & Nguồn cập nhật</th>
                                ${isAdmin ? `<th class="py-3.5 px-4 text-right">Quản trị (Admin)</th>` : ""}
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-stone-100">
                            ${
                              filtered.length === 0
                                ? `<tr><td colspan="${isAdmin ? 7 : 6}" class="py-8 text-center text-stone-400">Đang đồng bộ bảng giá tham khảo từ SQL Server...</td></tr>`
                                : filtered
                                    .map(
                                      (item) => `
                                <tr class="hover:bg-emerald-50/40 transition">
                                    <td class="py-3.5 px-4">
                                        <div class="flex items-center gap-3">
                                            <img src="${item.imageUrl}" alt="${item.cropName}"
                                                onerror="this.src='https://placehold.co/120x90/143D28/FFFFFF?text=AgroBid'"
                                                class="w-14 h-10 rounded-lg object-cover border border-stone-200 shrink-0">
                                            <strong class="text-stone-900 font-extrabold">${item.cropName}</strong>
                                        </div>
                                    </td>
                                    <td class="py-3.5 px-4 text-stone-700 font-medium">📍 ${item.growingRegion}</td>
                                    <td class="py-3.5 px-4 text-stone-700">${item.qualitySpec}</td>
                                    <td class="py-3.5 px-4">
                                        <span class="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[#1F6A43] font-black text-sm">
                                            ${formatNumber(item.minPricePerKg)} – ${formatNumber(item.maxPricePerKg)} đ/kg
                                        </span>
                                    </td>
                                    <td class="py-3.5 px-4 font-bold text-sky-800">❄️ ${item.requiredColdTempCelsius}°C</td>
                                    <td class="py-3.5 px-4 text-xs text-stone-600">
                                        <div class="font-semibold text-stone-800">${item.harvestSeasonInfo}</div>
                                        <div class="text-[11px] text-stone-400">${item.cooperativeSource}</div>
                                    </td>
                                    ${
                                      isAdmin
                                        ? `<td class="py-3.5 px-4 text-right whitespace-nowrap">
                                            <button onclick="openEditReferencePriceModal(${item.id})"
                                                class="px-3 py-1.5 rounded-lg bg-[#1F6A43] hover:bg-[#143D28] text-white text-xs font-bold transition">
                                                ✏️ Sửa giá & Đổi ảnh
                                            </button>
                                           </td>`
                                        : ""
                                    }
                                </tr>`,
                                    )
                                    .join("")
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        </section>
    </div>`;
}

// Hộp thoại cho phép Admin Nguyễn Chí Nghĩa chọn ảnh trực tiếp từ máy tính (hoặc nhập đường dẫn ./images/...)
function openEditReferencePriceModal(id) {
  const item = window.refPriceState.items.find((x) => x.id === id);
  if (!item) return;

  window.refPriceState.tempUploadedImageBase64 = item.imageUrl;

  const modal = document.getElementById("appModal");
  document.getElementById("appModalBody").innerHTML = `
    <div class="flex items-center justify-between pb-3 border-b border-stone-200">
        <div>
            <span class="text-[11px] font-bold text-[#1F6A43] uppercase">Quyền Admin: Nguyễn Chí Nghĩa</span>
            <h3 class="text-base font-extrabold text-stone-900">✏️ Sửa Giá & Thay Hình Ảnh Thực Tế: ${item.cropName}</h3>
        </div>
        <button onclick="closeModal()" class="text-stone-500 font-bold">✕</button>
    </div>
    <form onsubmit="submitUpdateReferencePrice(event, ${item.id})" class="space-y-3.5 pt-4 text-xs">
        <!-- Khu vực tải ảnh thực tế từ máy tính -->
        <div class="p-3.5 rounded-xl bg-[#F7F8F3] border border-[#DCE3D7] flex items-center gap-4">
            <img id="editRefPreviewImg" src="${item.imageUrl}"
                onerror="this.src='https://placehold.co/120x90/143D28/FFFFFF?text=Chon+Anh'"
                class="w-20 h-16 rounded-xl object-cover border border-stone-300 bg-white shrink-0">
            <div class="space-y-1.5 flex-1">
                <label class="cursor-pointer inline-block px-3 py-1.5 rounded-lg bg-[#1F6A43] hover:bg-[#143D28] text-white font-extrabold text-xs">
                    📤 Chọn ảnh thực tế từ máy tính
                    <input type="file" accept="image/*" onchange="handleAdminSelectRefCropImage(this)" class="hidden">
                </label>
                <input type="text" id="editRefImageUrlInput" value="${item.imageUrl.startsWith("data:") ? "[Ảnh thực tế đã chọn từ máy tính]" : item.imageUrl}"
                    oninput="if(!this.value.startsWith('[')) { window.refPriceState.tempUploadedImageBase64 = this.value; document.getElementById('editRefPreviewImg').src = this.value; }"
                    placeholder="Hoặc nhập đường dẫn: ./images/saurieng.jpg"
                    class="w-full px-2.5 py-1 rounded border border-stone-300 bg-white text-[11px] text-stone-600">
            </div>
        </div>

        <div>
            <label class="font-bold block mb-1">Quy cách chuẩn</label>
            <input type="text" id="editRefSpec" required value="${item.qualitySpec}" class="w-full px-3 py-2 rounded-lg border border-stone-300 font-semibold">
        </div>
        <div class="grid grid-cols-2 gap-3">
            <div>
                <label class="font-bold block mb-1">Giá tối thiểu (đ/kg)</label>
                <input type="number" id="editRefMinPrice" required step="500" value="${item.minPricePerKg}" class="w-full px-3 py-2 rounded-lg border border-stone-300 font-extrabold text-[#1F6A43]">
            </div>
            <div>
                <label class="font-bold block mb-1">Giá tối đa (đ/kg)</label>
                <input type="number" id="editRefMaxPrice" required step="500" value="${item.maxPricePerKg}" class="w-full px-3 py-2 rounded-lg border border-stone-300 font-extrabold text-[#1F6A43]">
            </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
            <div>
                <label class="font-bold block mb-1">Nhiệt độ bảo quản lạnh (°C)</label>
                <input type="number" id="editRefColdTemp" required step="0.5" value="${item.requiredColdTempCelsius}" class="w-full px-3 py-2 rounded-lg border border-stone-300 font-bold">
            </div>
            <div>
                <label class="font-bold block mb-1">Nguồn HTX cập nhật</label>
                <input type="text" id="editRefSource" required value="${item.cooperativeSource}" class="w-full px-3 py-2 rounded-lg border border-stone-300">
            </div>
        </div>
        <div>
            <label class="font-bold block mb-1">Thông tin Mùa vụ thu hoạch</label>
            <input type="text" id="editRefSeason" required value="${item.harvestSeasonInfo}" class="w-full px-3 py-2 rounded-lg border border-stone-300">
        </div>
        <div class="flex gap-2 pt-2">
            <button type="submit" class="flex-1 py-2.5 rounded-xl btn-agro font-extrabold text-sm">💾 Lưu Giá & Hình Ảnh vào SQL Server</button>
            <button type="button" onclick="closeModal()" class="px-4 py-2.5 rounded-xl border border-stone-300 font-bold">Hủy</button>
        </div>
    </form>`;
  modal.classList.remove("hidden");
}

function handleAdminSelectRefCropImage(input) {
  if (!input.files || input.files.length === 0) return;
  const file = input.files[0];
  const reader = new FileReader();
  reader.onload = (ev) => {
    const dataUrl = ev.target.result;
    window.refPriceState.tempUploadedImageBase64 = dataUrl;
    const previewEl = document.getElementById("editRefPreviewImg");
    if (previewEl) previewEl.src = dataUrl;
    const urlInput = document.getElementById("editRefImageUrlInput");
    if (urlInput) urlInput.value = `[Đã nạp ảnh: ${file.name}]`;
  };
  reader.readAsDataURL(file);
}

async function submitUpdateReferencePrice(e, id) {
  e.preventDefault();
  const payload = {
    adminPhone: state.currentUser?.phoneNumber || "0917776313",
    qualitySpec: document.getElementById("editRefSpec").value,
    minPricePerKg: parseFloat(document.getElementById("editRefMinPrice").value),
    maxPricePerKg: parseFloat(document.getElementById("editRefMaxPrice").value),
    requiredColdTempCelsius: parseFloat(
      document.getElementById("editRefColdTemp").value,
    ),
    harvestSeasonInfo: document.getElementById("editRefSeason").value,
    cooperativeSource: document.getElementById("editRefSource").value,
    imageUrl: window.refPriceState.tempUploadedImageBase64,
  };

  try {
    const res = await fetch(
      `${API_BASE}/api/v1/market-support/reference-prices/${id}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    const data = await res.json();
    if (!res.ok) {
      showToast("⚠️ " + (data.error || "Không thể cập nhật giá"));
      return;
    }
    closeModal();
    await loadReferencePricesFromDb();
    showToast("✅ " + data.message);
  } catch {
    showToast("⚠️ Lỗi kết nối máy chủ cổng 5278.");
  }
}

// Đồng bộ luôn trang "Mùa vụ & hướng dẫn" để hiển thị đúng 5 bức ảnh thực tế của bạn trong SQL Server
window.renderSeasonAndGuidePage = function () {
  const dbItems = window.refPriceState.items || [];
  return `
    <div class="space-y-8">
        <section class="bg-white rounded-2xl border border-[#DCE3D7] p-6 space-y-5">
            <div>
                <span class="text-xs font-extrabold uppercase text-[#80A132]">Mùa vụ & Hướng dẫn Giao dịch</span>
                <h1 class="text-2xl font-extrabold text-[#143D28] mt-0.5">Tiêu Chuẩn 5 Nông Sản Chủ Lực ĐBSCL</h1>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-5 gap-4 text-xs">
                ${Object.values(MEKONG_CROPS)
                  .map((c) => {
                    const matchedDb = dbItems.find((x) =>
                      x.cropName
                        .toLowerCase()
                        .includes(c.category.toLowerCase()),
                    );
                    const realImgUrl = matchedDb?.imageUrl || "";
                    return `
                    <div class="rounded-2xl bg-stone-50 border border-stone-200 overflow-hidden flex flex-col">
                        ${
                          realImgUrl
                            ? `<img src="${realImgUrl}" alt="${c.fullName}" onerror="this.style.display='none'" class="w-full h-32 object-cover border-b border-stone-200">`
                            : ""
                        }
                        <div class="p-4 space-y-2 flex-1">
                            <strong class="text-[#1F6A43] block text-sm">${c.fullName}</strong>
                            <span class="text-[11px] text-stone-500 block">📍 ${c.origin}, ${c.province}</span>
                            <p class="text-[11px] text-stone-700"><b>Đặc điểm:</b> ${c.identificationGuide}</p>
                            <p class="text-[11px] text-emerald-800"><b>Đạt chuẩn:</b> ${c.healthySign}</p>
                        </div>
                    </div>`;
                  })
                  .join("")}
            </div>
        </section>
    </div>`;
};

function exportDbReferencePricesCsv() {
  const rows = window.refPriceState.items;
  if (!rows || rows.length === 0) return;
  const lines = rows.map(
    (r) =>
      `"${r.cropName}","${r.growingRegion}","${r.qualitySpec}","${r.minPricePerKg}-${r.maxPricePerKg}","${r.requiredColdTempCelsius}C","${r.harvestSeasonInfo}"`,
  );
  const csv =
    "\ufeffNông sản,Vùng trồng,Quy cách,Khoảng giá (đ/kg),Nhiệt độ lạnh,Mùa vụ\n" +
    lines.join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8;" }),
  );
  a.download = "Gia_Tham_Khao_5_Nong_San_DBSCL.csv";
  a.click();
}
