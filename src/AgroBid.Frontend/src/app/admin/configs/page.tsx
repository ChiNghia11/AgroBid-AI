"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  Loader2,
  Save,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { agrobidApi, SystemConfigItem } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

export default function AdminConfigsPage() {
  const [configs, setConfigs] = useState<SystemConfigItem[]>([]);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadConfigs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await agrobidApi.getConfigs();
      setConfigs(data);
      const map: Record<string, string> = {};
      data.forEach((c) => {
        map[c.configKey] = c.configValue;
      });
      setDraftValues(map);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách tham số hệ thống.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfigs();
  }, [loadConfigs]);

  async function handleSave(item: SystemConfigItem) {
    const newValue = (draftValues[item.configKey] ?? "").trim();
    if (!newValue) return;
    setSavingKey(item.configKey);
    setFeedback(null);
    try {
      const res = await agrobidApi.updateConfig(
        item.configKey,
        newValue,
        item.description
      );
      setFeedback({ type: "success", text: res.message });
      await loadConfigs();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Lưu cấu hình thất bại.",
      });
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#143D28] tracking-tight">
            Cấu hình tham số hệ thống
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Điều chỉnh tỷ lệ cọc, hạn mức rút tiền tự động và các tham số vận hành sàn có hiệu lực tức thì.
          </p>
        </div>

        <button
          type="button"
          onClick={loadConfigs}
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

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#1F6A43]" />
          <p className="text-xs font-semibold">Đang tải cấu hình hệ thống...</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#DCE3D7] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F6F8F4] border-b border-[#DCE3D7] text-stone-600">
                  <th className="py-3 px-4 font-bold">Khóa cấu hình</th>
                  <th className="py-3 px-4 font-bold">Mô tả</th>
                  <th className="py-3 px-4 font-bold">Giá trị hiện hành</th>
                  <th className="py-3 px-4 font-bold">Cập nhật gần nhất</th>
                  <th className="py-3 px-4 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {configs.map((c) => {
                  const busy = savingKey === c.configKey;
                  const changed = (draftValues[c.configKey] ?? "") !== c.configValue;
                  return (
                    <tr key={c.configKey} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-[#143D28]">
                        {c.configKey}
                      </td>
                      <td className="py-3 px-4 text-stone-600 max-w-sm">
                        {c.description}
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={draftValues[c.configKey] ?? ""}
                          onChange={(e) =>
                            setDraftValues((prev) => ({
                              ...prev,
                              [c.configKey]: e.target.value,
                            }))
                          }
                          className="w-40 px-3 py-1.5 rounded-lg border border-stone-300 font-mono font-bold text-stone-900 focus:outline-none focus:border-[#1F6A43]"
                        />
                      </td>
                      <td className="py-3 px-4 text-stone-500">
                        {formatDateTime(c.lastUpdatedUtc)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          disabled={busy || !changed}
                          onClick={() => handleSave(c)}
                          className="px-3 py-1.5 rounded-lg bg-[#1F6A43] hover:bg-[#143D28] disabled:bg-stone-200 disabled:text-stone-400 text-white font-bold inline-flex items-center gap-1 transition cursor-pointer"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>Lưu</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
