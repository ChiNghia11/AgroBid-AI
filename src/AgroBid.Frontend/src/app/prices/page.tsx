"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  TrendingUp,
  ThermometerSnowflake,
  Download,
  Search,
} from "lucide-react";
import { agrobidApi, CropReferencePrice } from "@/lib/api";
import { formatDateTime, formatNumber, resolveImageUrl } from "@/lib/format";

/**
 * Bảng giá nông sản tham khảo công khai (Chỉ đọc - dành cho Khách vãng lai và người dùng tra cứu).
 * Quyền chỉnh sửa bảng giá được tách riêng sang phân hệ Quản trị (/admin/reference-prices).
 */
export default function ReferencePricesPublicPage() {
  const [items, setItems] = useState<CropReferencePrice[]>([]);
  const [keyword, setKeyword] = useState("");
  const [region, setRegion] = useState("ALL");

  const loadPrices = useCallback(async () => {
    try {
      const data = await agrobidApi.getReferencePrices();
      setItems(data);
    } catch {
      // Backend unreachable
    }
  }, []);

  useEffect(() => {
    loadPrices();
  }, [loadPrices]);

  const filtered = items.filter((item) => {
    const kw = keyword.trim().toLowerCase();
    const matchKw =
      !kw ||
      item.cropName.toLowerCase().includes(kw) ||
      item.qualitySpec.toLowerCase().includes(kw);
    const matchReg =
      region === "ALL" ||
      item.growingRegion.toLowerCase().includes(region.toLowerCase());
    return matchKw && matchReg;
  });

  function exportCsv() {
    if (filtered.length === 0) return;
    const rows = filtered.map(
      (r) =>
        `"${r.cropName}","${r.growingRegion}","${r.qualitySpec}","${r.minPricePerKg}-${r.maxPricePerKg}","${r.requiredColdTempCelsius}C","${r.harvestSeasonInfo}"`
    );
    const csv =
      "\ufeffNông sản,Vùng chuyên canh,Quy cách,Khoảng giá (đ/kg),Nhiệt độ bảo quản,Mùa vụ\n" +
      rows.join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Bang_Gia_Tham_Khao_Nong_San_DBSCL.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-[#1F6A43]">
            Dữ liệu thị trường Hợp tác xã ĐBSCL
          </p>
          <h1 className="text-2xl font-black text-[#143D28] flex items-center gap-2">
            <TrendingUp className="w-6 h-6 text-[#1F6A43]" />
            Bảng Giá Nông Sản Tham Khảo
          </h1>
          <p className="text-xs text-stone-600">
            Khoảng giá thu mua tham khảo tại các vùng chuyên canh để Nhà vườn và
            Thương lái đối chiếu trước khi tham gia đấu giá.
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-bold text-stone-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Xuất file CSV
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-[#DCE3D7] p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm theo tên nông sản hoặc quy cách..."
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-stone-300 text-xs focus:border-[#1F6A43] focus:outline-none"
          />
        </div>
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          className="px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-700"
        >
          <option value="ALL">Tất cả vùng trồng</option>
          <option value="Cai Lậy">Cai Lậy, Tiền Giang</option>
          <option value="Cao Lãnh">Cao Lãnh, Đồng Tháp</option>
          <option value="Chợ Lách">Chợ Lách, Bến Tre</option>
          <option value="Trà Ôn">Trà Ôn, Vĩnh Long</option>
          <option value="Long Mỹ">Long Mỹ, Hậu Giang</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm">
            <thead>
              <tr className="bg-[#EFF3EE] border-b border-stone-200 text-[#143D28] font-bold">
                <th className="py-3.5 px-4">Nông sản chủ lực</th>
                <th className="py-3.5 px-4">Vùng chuyên canh</th>
                <th className="py-3.5 px-4">Quy cách chuẩn</th>
                <th className="py-3.5 px-4">Khoảng giá tham khảo</th>
                <th className="py-3.5 px-4">Bảo quản lạnh</th>
                <th className="py-3.5 px-4">Mùa vụ &amp; Nguồn cập nhật</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-stone-50">
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveImageUrl(item.imageUrl, item.cropName)}
                        alt={item.cropName}
                        className="w-12 h-10 rounded-lg object-cover border border-stone-200 shrink-0 bg-stone-100"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src =
                            resolveImageUrl(null, item.cropName);
                        }}
                      />
                      <strong className="text-[#143D28] font-bold">
                        {item.cropName}
                      </strong>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-stone-700">
                    {item.growingRegion}
                  </td>
                  <td className="py-3.5 px-4 text-stone-600 text-xs">
                    {item.qualitySpec}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[#1F6A43] font-bold whitespace-nowrap tabular-nums">
                      {formatNumber(item.minPricePerKg)} –{" "}
                      {formatNumber(item.maxPricePerKg)} đ/kg
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-semibold text-sky-700">
                    <ThermometerSnowflake className="w-3.5 h-3.5 inline mr-1" />
                    {item.requiredColdTempCelsius}°C
                  </td>
                  <td className="py-3.5 px-4 text-xs text-stone-600">
                    <div className="font-semibold text-stone-800">
                      {item.harvestSeasonInfo}
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {item.cooperativeSource} • {formatDateTime(item.updatedAtUtc)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
