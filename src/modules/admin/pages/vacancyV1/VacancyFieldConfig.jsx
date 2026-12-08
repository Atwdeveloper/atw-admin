"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Eye, EyeOff, Loader2, SlidersHorizontal } from "lucide-react";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getFieldConfigAPI, updateFieldConfigAPI, VACANCY_TYPES } from "../../../../api/adminV1/vacancyAPI";
import { AccessDenied, ListHeader, Notice, PageLoader, PageShell, showApiError, toast } from "../../components/engine/ui";
import { FIELD_KEY_LABELS } from "../../utils/vacancyUtils";
import { VACANCY_TYPE_LABELS } from "../../utils/engineMeta";

// 32 fixed rows (4 types × 8 field groups). Purely form metadata — the backend
// never enforces `visible`; it decides what the vacancy form shows/pre-fills.
const VacancyFieldConfig = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [rows, setRows] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(null);
  const allowed = hasPermission("vacancy", "manage_field_config");

  useEffect(() => {
    if (!allowed) return;
    getFieldConfigAPI()
      .then((r) => setRows(r || []))
      .catch((e) => {
        showApiError(e, "Failed to load field config");
        setRows([]);
      });
  }, [allowed]);

  if (permLoading) return <PageLoader />;
  if (!allowed) return <AccessDenied icon={SlidersHorizontal} message="You don't have permission to manage vacancy field configuration." />;
  if (!rows) return <PageLoader />;

  const key = (r) => `${r.vacancyType}:${r.fieldKey}`;
  const save = async (r, patch) => {
    const body = { visible: patch.visible ?? r.visible, defaultValue: (patch.defaultValue ?? r.defaultValue ?? "").trim() || null };
    setSaving(key(r));
    try {
      const updated = await updateFieldConfigAPI(r.vacancyType, r.fieldKey, body);
      setRows((prev) => prev.map((x) => (key(x) === key(r) ? updated : x)));
      setDrafts((d) => {
        const n = { ...d };
        delete n[key(r)];
        return n;
      });
      toast("Saved");
    } catch (e) {
      showApiError(e, "Could not save");
    } finally {
      setSaving(null);
    }
  };

  return (
    <PageShell>
      <ListHeader title="Vacancy Field Config" subtitle="Which optional field groups the vacancy form shows for each vacancy type, and what a hidden group pre-fills." />
      <Notice tone="info" className="mb-4">
        This only shapes the form — the backend still accepts a hidden field's value. Defaults are text (e.g. <code>0.00</code>, <code>WEEKLY</code>, <code>SUNDAY</code>, <code>30</code>).
      </Notice>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {VACANCY_TYPES.map((type) => (
          <motion.div key={type} variants={itemVariants} className="bg-white rounded-[22px] border border-[#DDDDDD] shadow-sm overflow-hidden">
            <div className="bg-[#F9F9F9] border-b border-[#DDDDDD] px-6 py-4 font-semibold text-slate-700 flex items-center gap-2">
              <SlidersHorizontal size={18} className="text-blue-600" /> {VACANCY_TYPE_LABELS[type]}
            </div>
            <div className="divide-y divide-gray-100">
              {rows
                .filter((r) => r.vacancyType === type)
                .map((r) => {
                  const k = key(r);
                  const draft = drafts[k] ?? r.defaultValue ?? "";
                  return (
                    <div key={k} className="px-6 py-3 flex items-center gap-4">
                      <button
                        onClick={() => save(r, { visible: !r.visible })}
                        disabled={saving === k}
                        className={`flex items-center gap-1.5 w-28 px-2.5 py-1 rounded-full text-xs font-medium border ${r.visible ? "bg-[#DCFCE7] text-[#16A34A] border-[#86EFAC]" : "bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]"}`}
                        title="Toggle visibility"
                      >
                        {saving === k ? <Loader2 size={12} className="animate-spin" /> : r.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                        {r.visible ? "Visible" : "Hidden"}
                      </button>
                      <span className="flex-1 text-sm text-slate-800">{FIELD_KEY_LABELS[r.fieldKey] || r.fieldKey}</span>
                      <input
                        value={draft}
                        maxLength={255}
                        onChange={(e) => setDrafts((d) => ({ ...d, [k]: e.target.value }))}
                        onBlur={() => draft !== (r.defaultValue ?? "") && save(r, { defaultValue: draft })}
                        placeholder="Default when hidden"
                        className="w-44 px-2.5 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  );
                })}
            </div>
          </motion.div>
        ))}
      </div>
    </PageShell>
  );
};

export default VacancyFieldConfig;
