"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  Loader2,
  Pencil,
  CheckCircle2,
  AlertCircle,
  X,
  ThermometerSnowflake,
} from "lucide-react";
import { agrobidApi, CropReferencePrice } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime, formatNumber, resolveImageUrl } from "@/lib/format";

export default function AdminReferencePricesPage() {
  const { user } = useAuth();
  const [prices, setPrices] = useState<CropReferencePrice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [editing, setEditing] = useState<CropReferencePrice | null>(null);
  const [qualitySpec, setQualitySpec] = useState("");
  const [minPrice, setMinPrice] = useState(0);
  const [maxPrice, setMaxPrice] = useState(0);
  const [coldTemp, setColdTemp] = useState(12);
  const [seasonInfo, setSeasonInfo] = useState("");
  const [coopSource, setCoopSource] = useState("");
  const [saving, setSaving] = useState(false);

  const loadPrices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await agrobidApi.getReferencePrices();
      setPrices(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải bảng giá tham khảo từ cơ sở dữ liệu."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPrices();
  }, [loadPrices]);

  function openEditModal(item: CropReferencePrice) {
    setEditing(item);
    setQualitySpec(item.qualitySpec);
    setMinPrice(item.minPricePerKg);
    setMaxPrice(item.maxPricePerKg);
    setColdTemp(item.requiredColdTempCelsius);
    setSeasonInfo(item.harvestSeasonInfo);
    setCoopSource(item.cooperativeSource);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await agrobidApi.updateReferencePrice(editing.id, {
        adminPhone: user?.phoneNumber || "",
        qualitySpec: qualitySpec.trim(),
        minPricePerKg: Number(minPrice),
        maxPricePerKg: Number(maxPrice),
        requiredColdTempCelsius: Number(coldTemp),
        harvestSeasonInfo: seasonInfo.trim(),
        cooperativeSource: coopSource.trim(),
      });
      setFeedback({ type: "success", text: res.message });
      setEditing(null);
      await loadPrices();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Cập nhật giá tham khảo thất bại.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Quản lý bảng giá tham khảo nông sản
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Dữ liệu cập nhật tại đây được đồng bộ ngay lập tức ra trang công khai và trợ lý hỏi đáp giá thị trường.
          </p>
        </div>

        <button
          type="button"
          onClick={loadPrices}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Làm mới
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
          <p className="text-xs font-semibold">Đang tải dữ liệu bảng giá...</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F6F8F4] border-b border-[#DCE3D7] text-stone-600">
                  <th className="py-3 px-4 font-bold">Mặt hàng / Vùng trồng</th>
                  <th className="py-3 px-4 font-bold">Quy cách chuẩn</th>
                  <th className="py-3 px-4 font-bold">Khoảng giá (đ/kg)</th>
                  <th className="py-3 px-4 font-bold">Chuẩn lạnh</th>
                  <th className="py-3 px-4 font-bold">Cập nhật gần nhất</th>
                  <th className="py-3 px-4 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {prices.map((p) => (
                  <tr key={p.id} className="hover:bg-stone-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={resolveImageUrl(p.imageUrl, p.cropName)}
                          alt={p.cropName}
                          className="w-11 h-11 rounded-lg object-cover border border-stone-200 shrink-0"
                        />
                        <div>
                          <div className="font-bold text-[#143D28]">{p.cropName}</div>
                          <div className="text-[11px] text-stone-500">
                            {p.growingRegion}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-stone-600 max-w-xs">
                      <div>{p.qualitySpec}</div>
                      <div className="text-[11px] text-stone-400 mt-0.5">
                        {p.harvestSeasonInfo}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-bold text-[#1F6A43] whitespace-nowrap">
                      {formatNumber(p.minPricePerKg)} – {formatNumber(p.maxPricePerKg)} đ
                    </td>
                    <td className="py-3 px-4 text-sky-700 font-semibold whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <ThermometerSnowflake className="w-3.5 h-3.5" />
                        {p.requiredColdTempCelsius}°C
                      </span>
                    </td>
                    <td className="py-3 px-4 text-stone-500">
                      <div>{p.updatedByAdmin}</div>
                      <div className="text-[11px] text-stone-400">
                        {formatDateTime(p.updatedAtUtc)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="px-3 py-1.5 rounded-lg border border-[#1F6A43] text-[#1F6A43] hover:bg-[#1F6A43] hover:text-white font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Chỉnh sửa</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white rounded-2xl border border-stone-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-[#143D28] text-white flex items-center justify-between">
              <span className="font-bold text-sm">
                Cập nhật giá tham khảo: {editing.cropName}
              </span>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 rounded hover:bg-white/15"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-stone-700 block mb-1">
                    Giá tối thiểu (đ/kg)
                  </label>
                  <input
                    type="number"
                    required
                    min={1000}
                    step={500}
                    value={minPrice}
                    onChange={(e) => setMinPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-stone-700 block mb-1">
                    Giá tối đa (đ/kg)
                  </label>
                  <input
                    type="number"
                    required
                    min={1000}
                    step={500}
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-stone-700 block mb-1">
                    Nhiệt độ lạnh (°C)
                  </label>
                  <input
                    type="number"
                    required
                    step={0.5}
                    value={coldTemp}
                    onChange={(e) => setColdTemp(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-stone-700 block mb-1">
                  Quy cách chất lượng chuẩn
                </label>
                <input
                  type="text"
                  required
                  value={qualitySpec}
                  onChange={(e) => setQualitySpec(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300"
                />
              </div>

              <div>
                <label className="font-bold text-stone-700 block mb-1">
                  Thông tin mùa vụ thu hoạch
                </label>
                <input
                  type="text"
                  required
                  value={seasonInfo}
                  onChange={(e) => setSeasonInfo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300"
                />
              </div>

              <div>
                <label className="font-bold text-stone-700 block mb-1">
                  Nguồn khảo sát / Hợp tác xã
                </label>
                <input
                  type="text"
                  required
                  value={coopSource}
                  onChange={(e) => setCoopSource(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#1F6A43] hover:bg-[#143D28] disabled:opacity-60 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Lưu cập nhật
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
