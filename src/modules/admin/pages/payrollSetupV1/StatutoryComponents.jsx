"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import Swal from "sweetalert2";
import { CalendarClock, ChevronDown, Crown, History, Landmark, Loader2, Plus, Trash2 } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import {
  cancelStatutoryVersionAPI,
  createStatutoryCategoryAPI,
  getStatutoryCategoriesAPI,
  getStatutoryVersionsAPI,
  previewStatutoryVersionAPI,
  saveStatutoryVersionAPI,
} from "../../../../api/adminV1/payrollSetupAPI";
import { apiError } from "../../../../api/javaApi";
import { useEntityNames } from "../../adminhooks/useEngineData";
import { AccessDenied, Card, Field, ListHeader, Modal, ModalFooter, Notice, PageShell, PrimaryButton, SelectInput, SubmitButton, Tabs, TextArea, TextInput, Toggle, confirmAction, showApiError, toast } from "../../components/engine/ui";
import { fmtDate, fmtDateTime, todayISO } from "../../utils/engineMeta";

// Statutory Components (docs/payroll-api.md §6.9): ONE global copy of the statutory law, one tab per
// category. Every change is a new dated version of the whole category (a full snapshot). Reads need
// payroll.setup_view; create, preview, change-from-a-date and cancel are Super Admin only.

const tomorrow = () => {
  const d = new Date(`${todayISO()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
const ROUNDING = [
  { value: "UP", label: "Up to the next rupee" },
  { value: "NEAREST", label: "Nearest rupee" },
  { value: "NONE", label: "To the paisa" },
];
const pct = (v) => (v == null ? "—" : `${v}%`);
const rupee = (v) => (v == null ? "—" : `₹${v}`);

// A version as a request body, from the version in force (or blank for a new category).
const toForm = (v) => ({
  effectiveFrom: tomorrow(),
  lateNotice: false,
  reason: "",
  categoryActive: v?.categoryActive ?? true,
  eligibilityRule: v?.eligibilityRule || "EVERYONE",
  wageLimit: v?.wageLimit != null ? String(v.wageLimit) : "",
  eligibilityPeriod: v?.eligibilityPeriod || "MONTH",
  applyFiftyPercentRule: v?.applyFiftyPercentRule ?? true,
  rows: (v?.rows || []).map((r) => ({
    componentId: r.componentId,
    name: r.name,
    paidBy: r.paidBy,
    reportField: r.reportField || "",
    active: r.active,
    ratePercent: r.ratePercent != null ? String(r.ratePercent) : "",
    wageCeiling: r.wageCeiling != null ? String(r.wageCeiling) : "",
    stopAtAge: r.stopAtAge != null ? String(r.stopAtAge) : "",
    moveToComponentId: r.moveToComponentId || "",
    rounding: r.rounding || "UP",
  })),
});
const num = (v) => (v === "" || v == null ? null : Number(v));
const toBody = (f) => ({
  effectiveFrom: f.effectiveFrom,
  lateNotice: !!f.lateNotice,
  reason: f.reason.trim(),
  categoryActive: !!f.categoryActive,
  eligibilityRule: f.eligibilityRule,
  wageLimit: f.eligibilityRule === "WAGE_LIMIT" ? num(f.wageLimit) : null,
  eligibilityPeriod: f.eligibilityPeriod,
  applyFiftyPercentRule: !!f.applyFiftyPercentRule,
  rows: f.rows.map((r) => ({
    ...(r.componentId ? { componentId: r.componentId } : {}),
    name: r.name,
    paidBy: r.paidBy,
    reportField: r.reportField,
    active: !!r.active,
    ratePercent: num(r.ratePercent),
    wageCeiling: num(r.wageCeiling),
    stopAtAge: num(r.stopAtAge),
    moveToComponentId: r.moveToComponentId || null,
    rounding: r.rounding,
  })),
});

// ---- The editor (one version = a full snapshot) --------------------------------------------------
const VersionEditor = ({ form, setForm, errors, showDate = true }) => {
  const set = (patch) => setForm((p) => ({ ...p, ...patch }));
  const setRow = (i, patch) => setForm((p) => ({ ...p, rows: p.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const decimal = (re) => (v) => re.test(v);
  return (
    <div className="space-y-5">
      {showDate && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Applies from" required error={errors.effectiveFrom} hint={form.lateNotice ? "A date that has already started (a late government notice)." : "From tomorrow (IST) onwards."}>
            <TextInput type="date" value={form.effectiveFrom} min={form.lateNotice ? undefined : tomorrow()} onChange={(e) => set({ effectiveFrom: e.target.value })} error={errors.effectiveFrom} />
          </Field>
          <div className="flex items-end pb-2">
            <Toggle checked={form.lateNotice} onChange={(v) => set({ lateNotice: v })} label="Late government notice" hint="For a date that has already started. When only rates change, payroll posts arrears for credits already made." />
          </div>
          {errors.lateNotice && <p className="text-xs text-red-600 md:col-span-2">{errors.lateNotice}</p>}
        </div>
      )}
      <Field label="Reason" required error={errors.reason} hint={`${form.reason.length}/500`}>
        <TextArea value={form.reason} maxLength={500} onChange={(e) => set({ reason: e.target.value })} error={errors.reason} />
      </Field>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Field label="Who is eligible" error={errors.eligibilityRule}>
          <SelectInput value={form.eligibilityRule} onChange={(e) => set({ eligibilityRule: e.target.value })} options={[{ value: "EVERYONE", label: "Everyone" }, { value: "WAGE_LIMIT", label: "Wages up to a limit" }]} />
        </Field>
        {form.eligibilityRule === "WAGE_LIMIT" && (
          <Field label="Wage limit (₹)" error={errors.wageLimit}>
            <TextInput inputMode="decimal" value={form.wageLimit} onChange={(e) => decimal(/^\d*\.?\d*$/)(e.target.value) && set({ wageLimit: e.target.value })} error={errors.wageLimit} />
          </Field>
        )}
        <Field label="Eligibility period" error={errors.eligibilityPeriod}>
          <SelectInput value={form.eligibilityPeriod} onChange={(e) => set({ eligibilityPeriod: e.target.value })} options={[{ value: "MONTH", label: "Month" }, { value: "HALF_YEAR", label: "Half-year (Apr–Sep, Oct–Mar)" }]} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-6">
        <Toggle checked={form.applyFiftyPercentRule} onChange={(v) => set({ applyFiftyPercentRule: v })} label="Apply the 50% wages rule" />
        <Toggle checked={form.categoryActive} onChange={(v) => set({ categoryActive: v })} label="Category active" hint="Off makes the whole category inactive from the date." />
      </div>
      {errors.rows && <Notice tone="danger">{errors.rows}</Notice>}
      <div className="space-y-3">
        <p className="text-sm font-medium text-slate-700">Rows</p>
        {form.rows.map((r, i) => (
          <div key={r.componentId || `new-${i}`} className={`rounded-xl border p-3 space-y-3 ${r.active ? "border-slate-200" : "border-slate-200 bg-slate-50 opacity-80"}`}>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <Field label="Name" error={errors[`rows[${i}].name`]}>
                <TextInput value={r.name} maxLength={100} onChange={(e) => setRow(i, { name: e.target.value })} error={errors[`rows[${i}].name`]} />
              </Field>
              <Field label="Paid by">
                <SelectInput value={r.paidBy} onChange={(e) => setRow(i, { paidBy: e.target.value })} options={[{ value: "WORKER", label: "Worker" }, { value: "COMPANY", label: "Company" }]} />
              </Field>
              <Field label="Rate (%)" error={errors[`rows[${i}].ratePercent`]}>
                <TextInput inputMode="decimal" value={r.ratePercent} onChange={(e) => decimal(/^\d{0,3}\.?\d{0,4}$/)(e.target.value) && setRow(i, { ratePercent: e.target.value })} error={errors[`rows[${i}].ratePercent`]} />
              </Field>
              <Field label="Wage ceiling (₹)" error={errors[`rows[${i}].wageCeiling`]} hint="Empty for none">
                <TextInput inputMode="decimal" value={r.wageCeiling} onChange={(e) => decimal(/^\d*\.?\d*$/)(e.target.value) && setRow(i, { wageCeiling: e.target.value })} error={errors[`rows[${i}].wageCeiling`]} />
              </Field>
              <Field label="Report field" error={errors[`rows[${i}].reportField`]} hint='Write "Not in any file" if none'>
                <TextInput value={r.reportField} onChange={(e) => setRow(i, { reportField: e.target.value })} error={errors[`rows[${i}].reportField`]} />
              </Field>
              <Field label="Rounding">
                <SelectInput value={r.rounding} onChange={(e) => setRow(i, { rounding: e.target.value })} options={ROUNDING} />
              </Field>
              <Field label="Stops at age" error={errors[`rows[${i}].stopAtAge`]}>
                <TextInput inputMode="numeric" value={r.stopAtAge} onChange={(e) => decimal(/^\d{0,3}$/)(e.target.value) && setRow(i, { stopAtAge: e.target.value })} error={errors[`rows[${i}].stopAtAge`]} />
              </Field>
              <Field label="…then moves to" error={errors[`rows[${i}].moveToComponentId`]}>
                <SelectInput
                  value={r.moveToComponentId}
                  onChange={(e) => setRow(i, { moveToComponentId: e.target.value })}
                  placeholder="No age rule"
                  options={form.rows.filter((x) => x.componentId && x.componentId !== r.componentId).map((x) => ({ value: x.componentId, label: x.name }))}
                />
              </Field>
            </div>
            <div className="flex items-center justify-between">
              <Toggle checked={r.active} onChange={(v) => setRow(i, { active: v })} label="Row active" hint="To stop a row, switch it off: never leave it out." />
              {!r.componentId && (
                <button type="button" onClick={() => setForm((p) => ({ ...p, rows: p.rows.filter((_, j) => j !== i) }))} className="text-red-500 hover:text-red-700 text-sm flex items-center gap-1">
                  <Trash2 size={14} /> Remove new row
                </button>
              )}
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setForm((p) => ({ ...p, rows: [...p.rows, { componentId: null, name: "", paidBy: "COMPANY", reportField: "", active: true, ratePercent: "", wageCeiling: "", stopAtAge: "", moveToComponentId: "", rounding: "UP" }] }))}
          className="text-sm text-blue-600 hover:underline"
        >
          + Add a row
        </button>
      </div>
    </div>
  );
};

// ---- Preview result -----------------------------------------------------------------------------------
const PreviewBox = ({ preview }) => {
  if (!preview) return null;
  const s = preview.sample;
  return (
    <div className="space-y-3">
      {(preview.changes || []).length > 0 && (
        <Notice tone="info">
          <ul className="list-disc pl-5 space-y-0.5">
            {preview.changes.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </Notice>
      )}
      {(preview.warnings || []).map((w, i) => (
        <Notice key={i} tone="warning">
          {w}
        </Notice>
      ))}
      {s && (
        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <p className="font-medium text-slate-700 mb-2">Sample on a monthly base of {rupee(s.monthlyBase)}</p>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-3 font-medium">Row</th>
                <th className="py-1 pr-3 font-medium">Paid by</th>
                <th className="py-1 pr-3 font-medium text-right">Before</th>
                <th className="py-1 font-medium text-right">After</th>
              </tr>
            </thead>
            <tbody>
              {(s.rows || []).map((r, i) => (
                <tr key={r.componentId || i} className="border-t border-slate-100">
                  <td className="py-1 pr-3">{r.name}</td>
                  <td className="py-1 pr-3">{r.paidByBefore === r.paidByAfter ? r.paidByAfter : `${r.paidByBefore} → ${r.paidByAfter}`}</td>
                  <td className="py-1 pr-3 text-right font-mono">{rupee(r.amountBefore)}</td>
                  <td className="py-1 text-right font-mono">{rupee(r.amountAfter)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid grid-cols-2 gap-3 mt-3 text-xs">
            <p>
              Worker deduction: {rupee(s.workerDeductionBefore)} → <b>{rupee(s.workerDeductionAfter)}</b>
            </p>
            <p>
              Company cost: {rupee(s.companyCostBefore)} → <b>{rupee(s.companyCostAfter)}</b>
            </p>
          </div>
          {(s.notes || []).map((n, i) => (
            <p key={i} className="text-[11px] text-slate-400 mt-1">
              {n}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};

// ---- Change / new category dialog -------------------------------------------------------------------------
const ChangeModal = ({ open, category, onClose, onSaved }) => {
  const isNew = !category;
  const [form, setForm] = useState(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [base, setBase] = useState("10000");
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    if (open) {
      setForm(toForm(isNew ? null : category.inForce));
      setCode("");
      setName("");
      setBase("10000");
      setPreview(null);
      setErrors({});
    }
  }, [open, category, isNew]);
  if (!form) return null;

  const body = () => (isNew ? { code, name, firstVersion: toBody(form) } : toBody(form));
  const fail = (e, title) => {
    const err = apiError(e);
    // A new category nests its version under firstVersion.
    const fe = {};
    Object.entries(err.fieldErrors || {}).forEach(([k, v]) => (fe[k.replace(/^firstVersion\./, "")] = v));
    setErrors(fe);
    showApiError(e, title);
  };
  const doPreview = async () => {
    setBusy("preview");
    setErrors({});
    try {
      setPreview(await previewStatutoryVersionAPI(category.id, toBody(form), Number(base) > 0 ? base : undefined));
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
      const res = isNew ? await createStatutoryCategoryAPI(body()) : await saveStatutoryVersionAPI(category.id, body());
      const late = form.lateNotice;
      onSaved({ late, warnings: res?.warnings || [], from: form.effectiveFrom });
      onClose();
    } catch (e) {
      fail(e, "Could not save");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={!!busy}
      size="xl"
      icon={CalendarClock}
      title={isNew ? "New statutory category" : `Change ${category.name} from a date`}
      subtitle={isNew ? "It starts OFF in every Pay Structure: switch it on in a new Pay Structure version." : "A full snapshot: every existing row is listed once. To stop a row, switch it off."}
      footer={
        <ModalFooter onCancel={onClose} busy={!!busy} left={!isNew && <span className="flex items-center gap-2 text-xs">Sample base ₹<TextInput className="w-24 !py-1" inputMode="decimal" value={base} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setBase(e.target.value)} /></span>}>
          {!isNew && (
            <SubmitButton tone="outline" busy={busy === "preview"} onClick={doPreview}>
              Preview impact
            </SubmitButton>
          )}
          <SubmitButton busy={busy === "save"} onClick={doSave}>
            {isNew ? "Create category" : "Save the change"}
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-5">
        {isNew && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Code" required error={errors.code} hint="Capital letters, digits and _, starting with a letter. Never changes.">
              <TextInput value={code} maxLength={30} onChange={(e) => setCode(e.target.value.toUpperCase())} error={errors.code} />
            </Field>
            <Field label="Name" required error={errors.name}>
              <TextInput value={name} maxLength={100} onChange={(e) => setName(e.target.value)} error={errors.name} />
            </Field>
          </div>
        )}
        <VersionEditor form={form} setForm={(f) => { setForm(f); setPreview(null); }} errors={errors} />
        <PreviewBox preview={preview} />
      </div>
    </Modal>
  );
};

// ---- Page ----------------------------------------------------------------------------------------------------------
const StatutoryComponents = () => {
  const navigate = useNavigate();
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const { isSuperAdmin } = useEntityNames({});
  const [cats, setCats] = useState(null);
  const [tab, setTab] = useState(null);
  const [history, setHistory] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [dialog, setDialog] = useState(null); // { category } | { create: true }

  const allowed = !permLoading && hasPermission("payroll", "setup_view");
  const load = useCallback(() => {
    getStatutoryCategoriesAPI()
      .then((r) => {
        setCats(r || []);
        setTab((t) => t || r?.[0]?.id || null);
      })
      .catch((e) => {
        setCats([]);
        showApiError(e, "Failed to load statutory components");
      });
  }, []);
  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);
  useEffect(() => {
    setHistory(null);
    setShowHistory(false);
  }, [tab]);

  if (!permLoading && !hasPermission("payroll", "setup_view")) return <AccessDenied icon={Landmark} message="You don't have permission to view statutory components." />;

  const cat = (cats || []).find((c) => c.id === tab);
  const v = cat?.inForce;
  const openHistory = async () => {
    setShowHistory((s) => !s);
    if (!history && cat) {
      try {
        setHistory((await getStatutoryVersionsAPI(cat.id)) || []);
      } catch (e) {
        showApiError(e, "Could not load the history");
      }
    }
  };
  const cancel = async (ver) => {
    const ok = await confirmAction({ title: "Cancel this scheduled change?", text: `The version from ${fmtDate(ver.effectiveFrom)} never takes effect. Its date becomes free again.`, confirmText: "Cancel the change", danger: true });
    if (!ok) return;
    try {
      const res = await cancelStatutoryVersionAPI(cat.id, ver.id);
      toast("Scheduled change cancelled. It never took effect.");
      if ((res?.warnings || []).length) Swal.fire({ icon: "warning", title: "Note", html: res.warnings.map((w) => `<p class="text-sm">${String(w).replace(/</g, "&lt;")}</p>`).join("") });
      setHistory(null);
      load();
    } catch (e) {
      showApiError(e, "Could not cancel");
    }
  };

  return (
    <PageShell>
      <ListHeader title="Statutory Components" subtitle="One global copy of the statutory law. Every change is a new version of the whole category from a date." count={cats?.length} countLabel="Categories" countIcon={Landmark}>
        {isSuperAdmin && (
          <PrimaryButton icon={Plus} onClick={() => setDialog({ create: true })}>
            New category
          </PrimaryButton>
        )}
      </ListHeader>
      {!isSuperAdmin && (
        <Notice tone="neutral" icon={Crown} className="mb-4">
          Only a Super Admin can change the law here. You can read every category and its history.
        </Notice>
      )}
      {cats === null ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : cats.length === 0 ? (
        <Notice tone="neutral">No statutory category yet.</Notice>
      ) : (
        <>
          <Tabs tabs={cats.map((c) => ({ key: c.id, label: `${c.name}${!c.inForce ? " (starts later)" : c.inForce.categoryActive === false ? " (inactive)" : ""}`, icon: Landmark }))} value={tab} onChange={setTab} />
          {cat && (
            <motion.div variants={itemVariants} initial="hidden" animate="visible" className="space-y-5">
              {!v ? (
                <Notice tone="warning">{cat.name} starts later: see the scheduled versions below.</Notice>
              ) : (
                <Card
                  title={`In force since ${fmtDate(v.effectiveFrom)}`}
                  icon={<Landmark className="text-indigo-500" />}
                  right={
                    isSuperAdmin && (
                      <PrimaryButton tone="outline" icon={CalendarClock} onClick={() => setDialog({ category: cat })}>
                        Change from a date…
                      </PrimaryButton>
                    )
                  }
                >
                  {!v.categoryActive && <Notice tone="danger" className="mb-3">The whole category is inactive on this date.</Notice>}
                  <p className="text-sm text-slate-600 mb-3">
                    Eligible: {v.eligibilityRule === "WAGE_LIMIT" ? `wages up to ${rupee(v.wageLimit)}` : "everyone"} · period: {v.eligibilityPeriod === "HALF_YEAR" ? "half-year" : "month"} · 50% rule {v.applyFiftyPercentRule ? "on" : "off"}
                    {v.reason ? ` · ${v.reason}` : ""}
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                          <th className="py-1.5 pr-3 font-medium">Row</th>
                          <th className="py-1.5 pr-3 font-medium">Paid by</th>
                          <th className="py-1.5 pr-3 font-medium text-right">Rate</th>
                          <th className="py-1.5 pr-3 font-medium text-right">Wage ceiling</th>
                          <th className="py-1.5 pr-3 font-medium">Age rule</th>
                          <th className="py-1.5 pr-3 font-medium">Rounding</th>
                          <th className="py-1.5 pr-3 font-medium">Report field</th>
                          <th className="py-1.5 font-medium">State</th>
                        </tr>
                      </thead>
                      <tbody>
                        {v.rows.map((r) => (
                          <tr key={r.componentId} className={`border-b border-slate-100 last:border-0 ${r.active ? "" : "opacity-60"}`}>
                            <td className="py-1.5 pr-3 font-medium text-slate-800">{r.name}</td>
                            <td className="py-1.5 pr-3">{r.paidBy === "COMPANY" ? "Company" : "Worker"}</td>
                            <td className="py-1.5 pr-3 text-right">{pct(r.ratePercent)}</td>
                            <td className="py-1.5 pr-3 text-right">{rupee(r.wageCeiling)}</td>
                            <td className="py-1.5 pr-3">{r.stopAtAge ? `At ${r.stopAtAge} → ${r.moveToName || "—"}` : "—"}</td>
                            <td className="py-1.5 pr-3 text-xs">{(ROUNDING.find((o) => o.value === r.rounding) || {}).label || r.rounding || "—"}</td>
                            <td className="py-1.5 pr-3 text-xs text-slate-500">{r.reportField}</td>
                            <td className="py-1.5">{r.active ? "Active" : "Off"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
              <Notice tone="info">
                When does {cat.name} apply to a credit? All four must be true: (1) active in the law on that date, (2) switched on in the vacancy's Pay Structure version, (3) switched on for the vacancy's designation on that date, (4) the worker is eligible
                {v?.eligibilityRule === "WAGE_LIMIT" ? ` (inside the wage limit for that ${v.eligibilityPeriod === "HALF_YEAR" ? "half-year" : "month"})` : ""}.
              </Notice>
              {(cat.upcoming || []).map((u) => (
                <Card key={u.id} title={`Scheduled from ${fmtDate(u.effectiveFrom)}`} icon={<CalendarClock className="text-amber-500" />} right={isSuperAdmin && <button onClick={() => cancel(u)} className="text-sm text-red-600 hover:underline">Cancel</button>}>
                  <p className="text-sm text-slate-600 mb-2">
                    {u.reason}
                    {u.lateNotice ? " · late notice" : ""} · {u.createdBy?.name || "—"}
                  </p>
                  <ul className="text-sm text-slate-700 space-y-0.5">
                    {u.rows.map((r) => (
                      <li key={r.componentId}>
                        {r.name}: {r.active ? `${pct(r.ratePercent)} (${r.paidBy === "COMPANY" ? "company" : "worker"})` : "off"}
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
              <button onClick={openHistory} className="flex items-center gap-1 text-sm text-slate-600 hover:text-slate-800">
                <History size={14} /> History <ChevronDown size={14} className={showHistory ? "rotate-180" : ""} />
              </button>
              {showHistory && (
                <Card title="History" icon={<History className="text-amber-500" />}>
                  {!history ? (
                    <p className="text-sm text-slate-500">Loading…</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {history.map((h) => (
                        <li key={h.id} className={`rounded-lg border border-slate-200 p-2 ${h.status === "CANCELLED" ? "opacity-60" : ""}`}>
                          <p className="font-medium text-slate-800">
                            From {fmtDate(h.effectiveFrom)}
                            {h.status === "CANCELLED" && <span className="ml-2 text-xs text-red-600">Cancelled</span>}
                            {h.lateNotice && <span className="ml-2 text-xs text-amber-700">Late notice</span>}
                          </p>
                          <p className="text-xs text-slate-500">
                            {h.reason} · {h.createdBy?.name || "System"} · {fmtDateTime(h.createdAt)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              )}
            </motion.div>
          )}
        </>
      )}
      <ChangeModal
        open={!!dialog}
        category={dialog?.category}
        onClose={() => setDialog(null)}
        onSaved={async ({ late, warnings, from }) => {
          setHistory(null);
          load();
          const warn = warnings.length ? `<ul class="text-left text-sm list-disc pl-5 mt-3">${warnings.map((w) => `<li>${String(w).replace(/</g, "&lt;")}</li>`).join("")}</ul>` : "";
          const r = await Swal.fire({
            icon: warnings.length ? "warning" : "success",
            title: "Saved",
            html: `<p class="text-sm">${late ? "Payroll works out the arrears for credits already made in the background." : `From ${fmtDate(from)} credits use the new version; earlier credits keep the old one.`}</p>${warn}`,
            showCancelButton: late,
            confirmButtonText: "OK",
            cancelButtonText: "View late notices",
            reverseButtons: true,
          });
          if (late && r.dismiss === Swal.DismissReason.cancel) navigate("/admin/payroll/corrections");
        }}
      />
    </PageShell>
  );
};

export default StatutoryComponents;
