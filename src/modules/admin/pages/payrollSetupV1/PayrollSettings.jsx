"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CalendarClock, ChevronDown, Crown, History, Loader2, Settings2, Trash2 } from "lucide-react";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import {
  cancelPayrollSettingChangeAPI,
  getPayrollSettingHistoryAPI,
  getPayrollSettingsAPI,
  previewPayrollSettingAPI,
  schedulePayrollSettingAPI,
} from "../../../../api/adminV1/payrollSetupAPI";
import { apiError } from "../../../../api/javaApi";
import { useEntityNames } from "../../adminhooks/useEngineData";
import { AccessDenied, Card, Field, ListHeader, Modal, ModalFooter, Notice, PageShell, SelectInput, SubmitButton, TextArea, TextInput, confirmAction, showApiError, toast } from "../../components/engine/ui";
import { fmtDate, todayISO } from "../../utils/engineMeta";

// Payroll Settings (docs/payroll-api.md §6.6): dated, never edited in place. A change is
// scheduled from a future date with a reason, applies to all companies from that date, and can
// be cancelled before it starts. Preview, schedule and cancel are Super Admin only.

const tomorrow = () => {
  const d = new Date(`${todayISO()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

// ---- Value editors, one per setting type ---------------------------------------------------
const ValueEditor = ({ setting, value, onChange, error }) => {
  switch (setting.type) {
    case "CHOICE":
      return <SelectInput value={value ?? ""} onChange={(e) => onChange(e.target.value)} options={(setting.choices || []).map((c) => ({ value: c.value, label: c.label }))} placeholder="Choose" error={error} />;
    case "MONTH_DAYS": {
      const v = value || { mode: "CALENDAR" };
      return (
        <div className="flex flex-wrap items-center gap-3">
          <SelectInput
            className="w-48"
            value={v.mode}
            onChange={(e) => onChange(e.target.value === "FIXED" ? { mode: "FIXED", days: v.days ?? 26 } : { mode: "CALENDAR" })}
            options={[
              { value: "CALENDAR", label: "Calendar (28–31)" },
              { value: "FIXED", label: "Fixed days" },
            ]}
          />
          {v.mode === "FIXED" && <TextInput className="w-24" inputMode="numeric" value={v.days ?? ""} onChange={(e) => /^\d{0,2}$/.test(e.target.value) && onChange({ mode: "FIXED", days: e.target.value === "" ? "" : Number(e.target.value) })} />}
        </div>
      );
    }
    case "TIME_WINDOW": {
      const v = value || { start: "", end: "" };
      return (
        <div className="flex items-center gap-3">
          <TextInput type="time" className="w-36" value={v.start} onChange={(e) => onChange({ ...v, start: e.target.value })} />
          <span className="text-slate-500 text-sm">to</span>
          <TextInput type="time" className="w-36" value={v.end} onChange={(e) => onChange({ ...v, end: e.target.value })} />
        </div>
      );
    }
    case "CANCELLATION_WINDOWS": {
      const rows = Array.isArray(value) ? value : [{ withinHours: null, percent: 0 }];
      const set = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
      return (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
              {i === 0 ? (
                <span className="w-40 text-slate-600">No applicant, or more time left</span>
              ) : (
                <label className="flex items-center gap-2 w-40">
                  Within
                  <TextInput className="w-20" inputMode="numeric" value={r.withinHours ?? ""} onChange={(e) => /^\d{0,3}$/.test(e.target.value) && set(i, { withinHours: e.target.value === "" ? "" : Number(e.target.value) })} />h
                </label>
              )}
              <label className="flex items-center gap-2">
                Percent
                <TextInput className="w-24" inputMode="decimal" value={r.percent ?? ""} onChange={(e) => /^\d{0,3}\.?\d{0,2}$/.test(e.target.value) && set(i, { percent: e.target.value === "" ? "" : e.target.value })} />%
              </label>
              {i > 0 && (
                <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="text-red-500 hover:text-red-700" aria-label="Remove window">
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
          <button type="button" onClick={() => onChange([...rows, { withinHours: "", percent: "" }])} className="text-sm text-blue-600 hover:underline">
            + Add a window
          </button>
        </div>
      );
    }
    default: {
      // NUMBER
      const lim = setting.limits || {};
      return (
        <div className="flex items-center gap-2">
          <TextInput className="w-40" inputMode="decimal" value={value ?? ""} error={error} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && onChange(e.target.value)} />
          {setting.unit && <span className="text-sm text-slate-500">{setting.unit}</span>}
          {(lim.min != null || lim.max != null) && (
            <span className="text-xs text-slate-400">
              {lim.min != null ? `${lim.minExclusive ? "above" : "from"} ${lim.min}` : ""} {lim.max != null ? `to ${lim.max}` : ""}
              {lim.wholeNumber ? " · whole number" : ""}
            </span>
          )}
        </div>
      );
    }
  }
};

// The request wants the value in the key's own JSON shape.
const toRequestValue = (setting, v) => {
  switch (setting.type) {
    case "NUMBER":
      return v === "" || v == null ? null : Number(v);
    case "CANCELLATION_WINDOWS":
      return (v || []).map((r, i) => ({ withinHours: i === 0 ? null : r.withinHours === "" ? null : Number(r.withinHours), percent: r.percent === "" ? null : Number(r.percent) }));
    default:
      return v;
  }
};
const initialValue = (setting) => {
  const cur = setting.current?.value;
  if (cur == null) return setting.type === "CANCELLATION_WINDOWS" ? [{ withinHours: null, percent: 0 }] : "";
  return cur;
};

// ---- Schedule dialog ----------------------------------------------------------------------------
const ScheduleModal = ({ setting, open, onClose, onSaved }) => {
  const [value, setValue] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(tomorrow());
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (open && setting) {
      setValue(initialValue(setting));
      setEffectiveFrom(tomorrow());
      setReason("");
      setPreview(null);
      setErrors({});
    }
  }, [open, setting]);
  if (!setting) return null;

  const body = () => ({ key: setting.key, value: toRequestValue(setting, value), effectiveFrom, reason: reason.trim() });
  const fail = (e, title) => {
    const err = apiError(e);
    setErrors(err.fieldErrors || {});
    showApiError(e, title);
  };
  const doPreview = async () => {
    setBusy("preview");
    setErrors({});
    try {
      setPreview(await previewPayrollSettingAPI(body()));
    } catch (e) {
      setPreview(null);
      fail(e, "Could not preview the change");
    } finally {
      setBusy(null);
    }
  };
  const doSave = async () => {
    setBusy("save");
    setErrors({});
    try {
      const res = await schedulePayrollSettingAPI(body());
      toast(res?.message || "Change scheduled");
      onSaved(res);
      onClose();
    } catch (e) {
      fail(e, "Could not schedule the change");
    } finally {
      setBusy(null);
    }
  };

  const changed = (v) => {
    setValue(v);
    setPreview(null);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={!!busy}
      size="lg"
      icon={CalendarClock}
      title={`Schedule a change: ${setting.label}`}
      subtitle={`Now: ${setting.current?.displayValue ?? "not set"}. It applies to all companies from the date.`}
      footer={
        <ModalFooter onCancel={onClose} busy={!!busy}>
          <SubmitButton tone="outline" busy={busy === "preview"} onClick={doPreview}>
            Preview impact
          </SubmitButton>
          <SubmitButton busy={busy === "save"} onClick={doSave}>
            Schedule change
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-5">
        {setting.usedFor && <p className="text-sm text-slate-600">{setting.usedFor}</p>}
        <Field label="New value" error={errors.value}>
          <ValueEditor setting={setting} value={value} onChange={changed} error={errors.value} />
        </Field>
        <Field
          label="Applies from"
          required
          error={errors.effectiveFrom}
          hint={setting.changesOnlyFromFirstOfMonth ? "This setting changes only from the 1st of a month." : "A future date. Earlier dates keep the old value; closed months never change."}
        >
          <TextInput type="date" className="w-48" min={tomorrow()} value={effectiveFrom} onChange={(e) => (setEffectiveFrom(e.target.value), setPreview(null))} error={errors.effectiveFrom} />
        </Field>
        <Field label="Reason" required error={errors.reason} hint={`${reason.length}/500`}>
          <TextArea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} error={errors.reason} />
        </Field>
        {preview && (
          <div className="space-y-2">
            <Notice tone="info">{preview.text}</Notice>
            {(preview.warnings || []).map((w, i) => (
              <Notice key={i} tone="warning">
                {w}
              </Notice>
            ))}
            <p className="text-xs text-slate-400">Warnings never block the change.</p>
          </div>
        )}
      </div>
    </Modal>
  );
};

// ---- Page -----------------------------------------------------------------------------------------
const PayrollSettings = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const { isSuperAdmin } = useEntityNames({});
  const [list, setList] = useState(null);
  const [open, setOpen] = useState({});
  const [history, setHistory] = useState({});
  const [dialog, setDialog] = useState(null);
  const [savedWarnings, setSavedWarnings] = useState([]); // warnings[] of the change just saved: yellow, never blocking

  const load = useCallback(() => {
    getPayrollSettingsAPI()
      .then((r) => setList(r || []))
      .catch((e) => {
        setList([]);
        showApiError(e, "Failed to load Payroll Settings");
      });
  }, []);
  const allowed = !permLoading && hasPermission("payroll", "setup_view");
  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  const groups = useMemo(() => {
    const m = new Map();
    (list || []).forEach((s) => {
      if (!m.has(s.groupLabel || s.group)) m.set(s.groupLabel || s.group, []);
      m.get(s.groupLabel || s.group).push(s);
    });
    return [...m.entries()];
  }, [list]);

  if (!permLoading && !hasPermission("payroll", "setup_view")) return <AccessDenied icon={Settings2} message="You don't have permission to view Payroll Settings." />;

  const toggleHistory = async (key) => {
    setOpen((p) => ({ ...p, [key]: !p[key] }));
    if (!history[key]) {
      try {
        const h = await getPayrollSettingHistoryAPI(key);
        setHistory((p) => ({ ...p, [key]: h || [] }));
      } catch (e) {
        showApiError(e, "Could not load the history");
      }
    }
  };

  const cancel = async (row) => {
    const ok = await confirmAction({ title: "Cancel this scheduled change?", text: `${row.displayValue} from ${fmtDate(row.effectiveFrom)}. A value already in force can't be cancelled.`, confirmText: "Cancel the change", danger: true });
    if (!ok) return;
    try {
      const res = await cancelPayrollSettingChangeAPI(row.id);
      toast(res?.message || "Cancelled");
      setHistory({});
      load();
    } catch (e) {
      showApiError(e, "Could not cancel");
    }
  };

  return (
    <PageShell>
      <ListHeader title="Payroll Settings" subtitle="Dated values for everything that isn't statutory law. A change is scheduled from a future date and applies to all companies." count={list?.length} countLabel="Settings" countIcon={Settings2} />
      {!isSuperAdmin && (
        <Notice tone="neutral" icon={Crown} className="mb-4">
          Only a Super Admin can schedule or cancel a change. You can read every value and its history.
        </Notice>
      )}
      {list === null ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <motion.div variants={itemVariants} initial="hidden" animate="visible" className="space-y-6">
          {savedWarnings.map((w, i) => (
            <Notice key={i} tone="warning">
              {w}
            </Notice>
          ))}
          {groups.map(([group, items]) => (
            <Card key={group} title={group} icon={<Settings2 className="text-indigo-500" />}>
              <div className="divide-y divide-slate-100">
                {items.map((s) => (
                  <div key={s.key} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 max-w-2xl">
                        <p className="text-sm font-medium text-slate-800">{s.label}</p>
                        <p className="text-[11px] text-slate-400 font-mono">{s.key}</p>
                        {s.changesOnlyFromFirstOfMonth && <p className="text-[11px] text-slate-400">changes only from the 1st of a month</p>}
                        {s.usedFor && <p className="text-xs text-slate-500 mt-0.5">{s.usedFor}</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-semibold text-slate-900">{s.current?.displayValue ?? <span className="text-red-600">Not set</span>}</span>
                        {isSuperAdmin && (
                          <button onClick={() => setDialog(s)} className="px-3 py-1.5 rounded-lg text-xs font-medium border border-blue-300 text-blue-700 hover:bg-blue-50">
                            Schedule change
                          </button>
                        )}
                        <button onClick={() => toggleHistory(s.key)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" title="History">
                          <ChevronDown size={16} className={open[s.key] ? "rotate-180" : ""} />
                        </button>
                      </div>
                    </div>
                    {s.current?.effectiveFrom && <p className="text-[11px] text-slate-400 mt-1">In force since {fmtDate(s.current.effectiveFrom)}</p>}
                    {(s.upcoming || []).map((u) => (
                      <div key={u.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
                        <span>
                          <b>{u.displayValue}</b> from {fmtDate(u.effectiveFrom)} — {u.reason}
                          {u.createdBy?.name ? ` (${u.createdBy.name})` : ""}
                        </span>
                        {isSuperAdmin && (
                          <button onClick={() => cancel(u)} className="text-xs font-medium text-red-600 hover:underline">
                            Cancel
                          </button>
                        )}
                      </div>
                    ))}
                    {open[s.key] && (
                      <div className="mt-3 rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <p className="text-xs font-semibold uppercase text-slate-500 mb-1 flex items-center gap-1">
                          <History size={12} /> History
                        </p>
                        {!history[s.key] ? (
                          <p className="text-xs text-slate-400">Loading…</p>
                        ) : (
                          <ul className="text-xs text-slate-600 space-y-1">
                            {history[s.key].map((h) => (
                              <li key={h.id} className={h.status === "CANCELLED" ? "line-through text-slate-400" : ""}>
                                {fmtDate(h.effectiveFrom)}: <b>{h.displayValue}</b>
                                {h.reason ? ` — ${h.reason}` : ""}
                                {h.createdBy?.name ? ` · ${h.createdBy.name}` : ""}
                                {h.status === "CANCELLED" ? " (cancelled)" : ""}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))}
          <Notice tone="info">
            A lower <b>Forgotten check-out cut-off</b> or a higher <b>Earliest check-in</b> (more hours before the shift start) can leave published vacancies that allow overtime with no time to record it. Then <b>Preview impact</b> and <b>Schedule</b> answer a warning naming them (shown in yellow). It never blocks: the change can still be scheduled.
          </Notice>
        </motion.div>
      )}
      <ScheduleModal
        open={!!dialog}
        setting={dialog}
        onClose={() => setDialog(null)}
        onSaved={(res) => {
          setSavedWarnings((res?.warnings || []).map((w) => (typeof w === "string" ? w : w?.message)).filter(Boolean));
          setHistory({});
          load();
        }}
      />
    </PageShell>
  );
};

export default PayrollSettings;
