"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import Swal from "sweetalert2";
import { AlertTriangle, CalendarClock, CheckCircle2, Copy, Crown, FlaskConical, Layers, Loader2, Pencil, Play, Plus, Trash2, XCircle } from "lucide-react";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { useDebounce } from "../../../../common/hooks/useDebounce";
import {
  activatePayDraftAPI,
  addPayComponentAPI,
  checkPayActivationAPI,
  copyPayStructureDraftAPI,
  deletePayComponentAPI,
  discardPayDraftAPI,
  getPayStructureFormRulesAPI,
  getPayStructureVersionAPI,
  getPayStructureVersionsAPI,
  getPayStructuresAPI,
  getPayrollSettingsAPI,
  setPayComponentStatusAPI,
  setPayStatutorySwitchesAPI,
  startPayStructureDraftAPI,
  tryPayStructureAPI,
  updatePayComponentAPI,
  validatePayComponentAPI,
} from "../../../../api/adminV1/payrollSetupAPI";
import { apiError } from "../../../../api/javaApi";
import { useEntityNames } from "../../adminhooks/useEngineData";
import { AccessDenied, Card, Field, ListHeader, Modal, ModalFooter, Notice, PageShell, PrimaryButton, SelectInput, SubmitButton, TextArea, Tabs, TextInput, Toggle, confirmAction, ActivateIcon, showApiError, statusAction, toast } from "../../components/engine/ui";
import { fmtDate, fmtDateTime, money, todayISO } from "../../utils/engineMeta";

// Pay Structures (docs/payroll-api.md §6.10): ONE global structure per vacancy type. Every change goes
// through the structure's single DRAFT: start it, edit it, activate it from a date. An activated version is
// read-only forever. Reads and Try it need payroll.setup_view; every draft action is Super Admin only.
// Every draft write sends expectedRevision; a 409 reloads and tells the admin: never retried.

const tomorrow = () => {
  const d = new Date(`${todayISO()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
const NEW_KIND = { PAY_RATE_BREAKUP: "ALLOWANCE", BENEFITS: "OTHER_BENEFIT", EXTRA_PAY: "OTHER_EXTRA_PAY" };
const m6 = (v) => money(v, { precise: true });

// ---- Problems (rule checker output) ------------------------------------------------------------
const Problems = ({ blocks = [], warnings = [] }) => (
  <>
    {blocks.length > 0 && (
      <Notice tone="danger" icon={XCircle}>
        <p className="font-semibold mb-1">Activate is blocked until these are fixed:</p>
        <ul className="list-disc pl-5 space-y-0.5">
          {blocks.map((b, i) => (
            <li key={i}>{b.message}</li>
          ))}
        </ul>
      </Notice>
    )}
    {warnings.length > 0 && (
      <Notice tone="warning" icon={AlertTriangle}>
        <ul className="list-disc pl-5 space-y-0.5">
          {warnings.map((w, i) => (
            <li key={i}>{w.message}</li>
          ))}
        </ul>
      </Notice>
    )}
  </>
);

// ---- Component dialog (add / edit) --------------------------------------------------------------------
const ComponentModal = ({ open, onClose, structure, version, rules, component, section, onSaved, onConflict }) => {
  const isNew = !component;
  const kind = component?.kind || NEW_KIND[section];
  const kindRule = (rules?.kinds || []).find((k) => k.kind === kind) || {};
  const sectionRule = (rules?.sections || []).find((s) => s.code === (component ? sectionOf(version, component.componentId) : section)) || {};
  const [form, setForm] = useState(null);
  const [val, setVal] = useState(null); // validate response
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false); // live validation hints stay quiet until Save/Add is clicked
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const [cancelWindows, setCancelWindows] = useState("");
  useEffect(() => {
    if (!open || kind !== "CANCELLATION_COMPENSATION") return;
    getPayrollSettingsAPI()
      .then((r) => {
        const s = (r || []).find((x) => x.key === "CANCELLATION_WINDOWS");
        setCancelWindows(s?.current?.displayValue || "");
      })
      .catch(() => {});
  }, [open, kind]);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSubmitted(false);
    setVal(null);
    const c = component;
    setForm({
      name: c?.name || "",
      payslipName: c && c.payslipName !== c.name ? c.payslipName || "" : "",
      calculationMethod: c?.calculationMethod || "",
      value: c?.value != null ? String(c.value) : "",
      insidePayRate: !!c?.insidePayRate,
      companyMin: c?.companyMin != null ? String(c.companyMin) : "",
      companyMax: c?.companyMax != null ? String(c.companyMax) : "",
      countsAsWages: !!c?.countsAsWages,
      statutoryCategoryIds: c?.statutoryCategoryIds || [],
      baseComponentIds: (c?.baseComponents || []).map((b) => b.componentId),
      applyBonusCeiling: !!c?.applyBonusCeiling,
      paidWhen: c?.paidWhen || "",
      saDefault: c?.startsAfterHours ? String(c.startsAfterHours.defaultHours) : "",
      saMin: c?.startsAfterHours ? String(c.startsAfterHours.minHours) : "",
      saMax: c?.startsAfterHours ? String(c.startsAfterHours.maxHours) : "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, component]);

  const num = (v) => (v === "" || v == null ? null : Number(v));
  const body = useCallback(
    (extra = {}) =>
      form && {
        ...(isNew ? { section } : {}),
        name: form.name,
        payslipName: form.payslipName,
        calculationMethod: form.calculationMethod || null,
        value: num(form.value),
        insidePayRate: !!form.insidePayRate,
        companyMin: num(form.companyMin),
        companyMax: num(form.companyMax),
        countsAsWages: !!form.countsAsWages,
        statutoryCategoryIds: form.statutoryCategoryIds,
        baseComponentIds: needsBase ? form.baseComponentIds : [],
        applyBonusCeiling: !!form.applyBonusCeiling,
        paidWhen: form.paidWhen || null,
        ...(kindRule.hasStartsAfter ? { startsAfterHours: { defaultHours: num(form.saDefault), minHours: num(form.saMin), maxHours: num(form.saMax) } } : {}),
        ...extra,
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form, isNew, section, kindRule.hasStartsAfter],
  );

  // "What would Save say?": debounced, answers for older keystrokes are ignored.
  const debounced = useDebounce(form, 500);
  useEffect(() => {
    if (!open || !debounced) return;
    const requestId = `v${++seq.current}`;
    validatePayComponentAPI(structure.id, { ...body(), ...(component ? { componentId: component.componentId } : {}), requestId })
      .then((r) => {
        if (r?.requestId === requestId) setVal(r);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, open]);

  // The server may suggest a method (effectiveMethod). Adopt it into the form once, so what the
  // dropdown shows is exactly what gets validated and saved (no phantom "method required").
  const suggested = val?.effectiveMethod;
  useEffect(() => {
    if (suggested) setForm((p) => (p && !p.calculationMethod ? { ...p, calculationMethod: suggested } : p));
  }, [suggested]);

  if (!form) return null;
  const set = (patch) => {
    setForm((p) => ({ ...p, ...patch }));
    // A server error from a failed Save belongs to the old value; drop it once the field is edited.
    setErrors((e) => (Object.keys(patch).some((k) => e[k]) ? Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))) : e));
  };
  const fieldProblem = (f) => (submitted ? (val?.problems || []).filter((p) => p.field === f).map((p) => p.message).join(" ") : "") || errors[f];
  const generalProblems = submitted ? (val?.problems || []).filter((p) => !p.field) : [];
  const methods = val?.methods || [];
  const chosenMethod = form.calculationMethod || val?.effectiveMethod || "";
  // Keep the currently chosen method in the list even when the server narrows the allowed ones,
  // otherwise the dropdown blanks itself while the form still holds the old value.
  // Offer every method the kind allows (by where it sits), plus whatever the server's validate answer adds.
  const kindCodes = (list) => (Array.isArray(list) ? list.map((m) => (typeof m === "string" ? m : m?.code)).filter(Boolean) : null);
  const kindAllowed = kindCodes(form.insidePayRate ? kindRule.methodsIncluded : kindRule.methodsNotIncluded);
  const methodOptions = (rules?.methods || [])
    .filter((m) => m.code === chosenMethod || methods.includes(m.code) || (kindAllowed ? kindAllowed.includes(m.code) : methods.length === 0))
    .map((m) => ({ value: m.code, label: m.label }));
  const chosenRule = (rules?.methods || []).find((m) => m.code === chosenMethod) || {};
  const methodLabel = chosenRule.label || "";
  // "% of Pay Rate" is worked out on the pay rate itself, so there is no component base to pick.
  const onPayRate = chosenMethod === "PCT_OF_PAY_RATE" || /^%\s*of\s*pay\s*rate/i.test(methodLabel);
  // "% of Other Components" and "Multiple of Rate" (Overtime) are worked out on components the admin ticks.
  const needsBase = !onPayRate && (chosenRule.needsBase ?? (/%/.test(methodLabel) || chosenMethod === "PCT_OF_COMPONENTS" || chosenMethod === "MULTIPLE_OF_RATE"));
  const hasMethod = kindRule.hasMethod !== false && kind !== "BALANCE_OF_PAY_RATE" && kind !== "CANCELLATION_COMPENSATION";
  const events = (rules?.events || []).filter((e) => e.pickable);
  // An Included benefit may use % only: when its sit changes, keep the method if it still fits, else take the kind's default.
  const switchInside = (v) => {
    const allowed = v ? kindRule.methodsIncluded : kindRule.methodsNotIncluded;
    const def = v ? kindRule.defaultMethodIncluded : kindRule.defaultMethodNotIncluded;
    const codes = Array.isArray(allowed) ? allowed.map((m) => (typeof m === "string" ? m : m?.code)) : null;
    set({ insidePayRate: v, ...(codes && form.calculationMethod && !codes.includes(form.calculationMethod) ? { calculationMethod: def || codes[0] || "" } : {}) });
  };
  const toggleIn = (k, id) => set({ [k]: form[k].includes(id) ? form[k].filter((x) => x !== id) : [...form[k], id] });

  const save = async () => {
    setSubmitted(true);
    setBusy(true);
    setErrors({});
    try {
      const res = isNew
        ? await addPayComponentAPI(structure.id, body({ expectedRevision: version.revision }))
        : await updatePayComponentAPI(structure.id, component.componentId, body({ expectedRevision: version.revision }));
      toast(res?.message || "Saved");
      if ((res?.warnings || []).length && !String(res?.message || "").includes("⚠️")) {
        Swal.fire({ icon: "warning", title: "Saved, with notes", html: `<ul class="text-left text-sm list-disc pl-5">${res.warnings.map((w) => `<li>${String(w.message).replace(/</g, "&lt;")}</li>`).join("")}</ul>` });
      }
      onSaved(res);
      onClose();
    } catch (e) {
      const err = apiError(e);
      if (err.code === "CONFLICT") {
        showApiError(e, "Someone else changed the draft");
        onConflict();
        onClose();
      } else {
        setErrors(err.fieldErrors || {});
        showApiError(e, "Could not save");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      icon={Layers}
      title={isNew ? `Add to ${sectionRule.title || "the draft"}` : `Edit ${component.name}`}
      subtitle={`${structure.label} draft v${version.versionNo}${kindRule.label ? ` · ${kindRule.label}` : ""}`}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={save}>
            {isNew ? "Add component" : "Save changes"}
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        {sectionRule.description && (
          <Notice tone="info">
            Section: <b>{sectionRule.shortTitle || sectionRule.title}</b>. {sectionRule.description}
          </Notice>
        )}
        {kindRule.rule && (
          <p className="text-sm text-slate-700">
            {kindRule.builtIn && <b>Built-in rule: </b>}
            {kindRule.rule}
          </p>
        )}
        {kind === "BALANCE_OF_PAY_RATE" && <Notice tone="info">No method and no value: this row takes whatever is left of the pay rate after Basic, the allowances and the Included benefits, so the parts always add up to the rate. It is always last and always active. You may rename it and tick it like any other row.</Notice>}
        {kind === "CANCELLATION_COMPENSATION" && (
          <Notice tone="info">
            No method and no value here: its notice windows and the Piece Rate one-day wage live in Payroll Settings → Cancellation and follow the date. It is not wages, so its statutory ticks are locked off.
            {cancelWindows && <span className="block mt-1 font-medium">Now: {cancelWindows}</span>}
          </Notice>
        )}
        {generalProblems.map((p, i) => (
          <Notice key={i} tone="danger">
            {p.message}
          </Notice>
        ))}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Name" required error={fieldProblem("name")}>
            <TextInput value={form.name} maxLength={100} error={fieldProblem("name")} onChange={(e) => set({ name: e.target.value })} placeholder={sectionRule.namePlaceholder} />
          </Field>
          <Field label="Payslip name" error={fieldProblem("payslipName")} hint="Blank uses the name.">
            <TextInput value={form.payslipName} maxLength={100} error={fieldProblem("payslipName")} onChange={(e) => set({ payslipName: e.target.value })} />
          </Field>
          {hasMethod && (
            <Field label="Method" required error={fieldProblem("calculationMethod")}>
              <SelectInput value={chosenMethod} onChange={(e) => set({ calculationMethod: e.target.value })} options={methodOptions} placeholder="Pick a method" error={fieldProblem("calculationMethod")} />
            </Field>
          )}
          {hasMethod && (
            <Field label={`Value ${val?.unitLabel || ""}`} required error={fieldProblem("value")}>
              <TextInput inputMode="decimal" value={form.value} error={fieldProblem("value")} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && set({ value: e.target.value })} />
            </Field>
          )}
        </div>
        {sectionRule.hasInsideChoice && (
          <Field label="Where does it sit?" hint="Included sits inside the pay rate (percent only). Not included is paid on top.">
            <div className="flex flex-col sm:flex-row gap-3 text-sm">
              {[[true, "Included (inside the pay rate, % only)"], [false, "Not included (on top)"]].map(([v, label]) => (
                <label key={String(v)} className="flex items-center gap-2">
                  <input type="radio" checked={form.insidePayRate === v} onChange={() => switchInside(v)} /> {label}
                </label>
              ))}
            </div>
          </Field>
        )}
        {kindRule.hasPaidWhen && (
          <Field label="Paid when" required error={fieldProblem("paidWhen")}>
            <SelectInput value={form.paidWhen} onChange={(e) => set({ paidWhen: e.target.value })} options={events.map((e) => ({ value: e.code, label: e.label }))} placeholder="Pick the event" error={fieldProblem("paidWhen")} />
          </Field>
        )}
        {(kindRule.hasCompanyLimits ?? sectionRule.hasCompanyLimits) && hasMethod && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="Company lower limit" error={fieldProblem("companyMin")} hint="Empty = the value">
              <TextInput inputMode="decimal" value={form.companyMin} error={fieldProblem("companyMin")} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && set({ companyMin: e.target.value })} />
            </Field>
            <Field label="Company upper limit" error={fieldProblem("companyMax")} hint="Empty = the value">
              <TextInput inputMode="decimal" value={form.companyMax} error={fieldProblem("companyMax")} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && set({ companyMax: e.target.value })} />
            </Field>
          </div>
        )}
        {kindRule.hasStartsAfter && (
          <div className="grid grid-cols-3 gap-4">
            {[["saDefault", "defaultHours", "Starts after: default (h)"], ["saMin", "minHours", "Lower (h)"], ["saMax", "maxHours", "Upper (h)"]].map(([k, f, label]) => (
              <Field key={k} label={label} error={fieldProblem(`startsAfterHours.${f}`)}>
                <TextInput inputMode="numeric" value={form[k]} error={fieldProblem(`startsAfterHours.${f}`)} onChange={(e) => /^\d{0,2}$/.test(e.target.value) && set({ [k]: e.target.value })} />
              </Field>
            ))}
          </div>
        )}
        {kindRule.hasCeilingTick && <Toggle checked={form.applyBonusCeiling} onChange={(v) => set({ applyBonusCeiling: v })} label={kindRule.ceilingLabel || "Apply the bonus ceiling"} />}
        {hasMethod && needsBase && val && (val.baseCandidates || []).length === 0 && <Notice tone="neutral">No component is available to work this out on yet: add Basic Pay or another component earlier in the structure.</Notice>}
        {hasMethod && needsBase && (val?.baseCandidates || []).length > 0 && (
          <Field label="Of which components?" error={fieldProblem("baseComponentIds")} hint={kindRule.baseHint || "Tick what this is worked out on. Only components worked out before this one are offered; several are worked out on their total."}>
            <div className="flex flex-wrap gap-2">
              {val.baseCandidates.map((b) => (
                <label key={b.componentId} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm cursor-pointer ${form.baseComponentIds.includes(b.componentId) ? "bg-blue-50 border-blue-400 text-blue-800" : "border-slate-300 text-slate-700"}`}>
                  <input type="checkbox" className="sr-only" checked={form.baseComponentIds.includes(b.componentId)} onChange={() => toggleIn("baseComponentIds", b.componentId)} />
                  {b.label || b.name}
                </label>
              ))}
            </div>
            {(val.droppedBaseItems || []).length > 0 && <p className="text-xs text-amber-700 mt-1">Saving removes: {val.droppedBaseItems.map((d) => d.name).join(", ")} (not offered here).</p>}
          </Field>
        )}
        <div className="space-y-2">
          <p className="text-sm text-slate-600">Statutory categories this counts towards</p>
          <div className="flex flex-wrap gap-2">
            {(rules?.statutoryCategories || []).map((c) => (
              <label key={c.statutoryCategoryId} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm ${kindRule.ticksLocked ? "opacity-60" : "cursor-pointer"} ${form.statutoryCategoryIds.includes(c.statutoryCategoryId) ? "bg-emerald-50 border-emerald-400 text-emerald-800" : "border-slate-300 text-slate-700"}`}>
                <input type="checkbox" className="sr-only" disabled={!!kindRule.ticksLocked} checked={form.statutoryCategoryIds.includes(c.statutoryCategoryId)} onChange={() => toggleIn("statutoryCategoryIds", c.statutoryCategoryId)} />
                {c.name}
              </label>
            ))}
          </div>
          {fieldProblem("statutoryCategoryIds") && <p className="text-xs text-red-600">{fieldProblem("statutoryCategoryIds")}</p>}
          <Toggle checked={form.countsAsWages} onChange={(v) => set({ countsAsWages: v })} label="Counts as wages" disabled={!!kindRule.ticksLocked} />
        </div>
        {(val?.formulaText || val?.limitsText || val?.pctUse) && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm text-slate-700 space-y-1">
            {val.formulaText && <p>{val.formulaText}</p>}
            {val.limitsText && <p className="text-slate-500">Company can choose: {val.limitsText}</p>}
            {val.pctUse?.barText && <p className="text-xs text-slate-500">{val.pctUse.barText}</p>}
          </div>
        )}
        {(val?.warnings || []).map((w, i) => (
          <Notice key={i} tone="warning">
            {w.message}
          </Notice>
        ))}
      </div>
    </Modal>
  );
};

const sectionOf = (version, componentId) => version?.sections?.find((s) => s.components.some((c) => c.componentId === componentId))?.code;

// ---- Activate dialog -----------------------------------------------------------------------------------------
const ActivateModal = ({ open, onClose, structure, version, onDone, onConflict }) => {
  const [date, setDate] = useState(tomorrow());
  const [note, setNote] = useState("");
  const [check, setCheck] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setDate(tomorrow());
      setNote("");
      setCheck(null);
    }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setCheck(null);
    checkPayActivationAPI(structure.id, date)
      .then((c) => alive && setCheck(c))
      .catch((e) => alive && showApiError(e, "Could not run the activation check"));
    return () => {
      alive = false;
    };
  }, [open, date, structure?.id]);
  if (!structure) return null;
  const activate = async () => {
    setBusy(true);
    try {
      const res = await activatePayDraftAPI(structure.id, { effectiveFrom: date, note: note.trim() || null, expectedRevision: check?.revision ?? version.revision });
      toast(res?.message || "Activated");
      if ((res?.warnings || []).length) Swal.fire({ icon: "warning", title: "Activated, with notes", html: `<ul class="text-left text-sm list-disc pl-5">${res.warnings.map((w) => `<li>${String(w.message).replace(/</g, "&lt;")}</li>`).join("")}</ul>` });
      onDone();
      onClose();
    } catch (e) {
      if (apiError(e).code === "CONFLICT") {
        showApiError(e, "Someone else changed the draft");
        onConflict();
        onClose();
      } else showApiError(e, "Could not activate");
    } finally {
      setBusy(false);
    }
  };
  const icon = { OK: <CheckCircle2 size={14} className="text-green-600 shrink-0 mt-0.5" />, WARN: <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />, BLOCK: <XCircle size={14} className="text-red-600 shrink-0 mt-0.5" /> };
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      icon={ActivateIcon}
      title={`Activate ${structure.label} v${version?.versionNo}`}
      subtitle="After activation this version is read-only forever. Vacancies published on or after the date get it. Running vacancies keep their version until a Super Admin moves them: Vacancy pay terms → “Move to a newer version…”."
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton tone="green" busy={busy} disabled={!check?.canActivate} onClick={activate}>
            Activate from {fmtDate(date)}
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Effective from" required hint="Today or later, and after every activated version's date.">
            <TextInput type="date" value={date} min={todayISO()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Note" hint="Optional, up to 500 characters">
            <TextInput value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        {!check ? (
          <div className="flex justify-center py-6">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-sm font-medium text-slate-700 mb-2">
              {check.blockCount} block(s) · {check.warnCount} warning(s)
            </p>
            <ul className="space-y-1.5 text-sm">
              {check.items.map((it, i) => (
                <li key={i} className="flex gap-2">
                  {icon[it.status]}
                  <span className={it.status === "BLOCK" ? "text-red-700" : it.status === "WARN" ? "text-amber-800" : "text-slate-700"}>{it.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
};

// ---- Try it (inline, like the mockup) ------------------------------------------------------------------------------
// The sample is worked out by the API's engine (POST …/versions/{id}/try) about 500 ms after the last keystroke:
// every figure is the server's, the browser never works out money.
const SECTION_LABEL = { PAY_RATE_BREAKUP: "Pay Rate Breakup", BENEFITS: "Benefits", EXTRA_PAY: "Extra Pay" };
const fmtAmt = (v, d) => (v == null ? "—" : `${Number(v) < 0 && Math.round(Math.abs(Number(v)) * 10 ** d) !== 0 ? "−" : ""}₹${Math.abs(Number(v)).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}`);

const TryPanel = ({ structure, version, rules }) => {
  const fields = rules?.tryIt?.fields || [];
  const [vals, setVals] = useState({});
  const [choices, setChoices] = useState({});
  const [res, setRes] = useState(null);
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const d = structure.vacancyType === "HOURLY" ? 3 : 2;

  // Company choices: Active Benefits and Extra Pay whose lower limit is below the upper one.
  const choiceList = useMemo(
    () =>
      (version?.sections || [])
        .filter((s) => s.code !== "PAY_RATE_BREAKUP")
        .flatMap((s) => s.components)
        .filter((c) => c.active && c.kind !== "CANCELLATION_COMPENSATION" && c.companyMin != null && c.companyMax != null && Number(c.companyMin) < Number(c.companyMax)),
    [version],
  );
  useEffect(() => {
    setVals(Object.fromEntries(fields.map((f) => [f.key, f.inputType === "CHECKBOX" ? !!f.defaultChecked : String(f.defaultValue ?? "")])));
    setChoices(Object.fromEntries(choiceList.map((c) => [c.componentId, String(c.value ?? "")])));
    setRes(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules, version?.versionId]);

  const body = useMemo(() => {
    const b = Object.fromEntries(fields.map((f) => [f.key, f.inputType === "CHECKBOX" ? !!vals[f.key] : vals[f.key] === "" || vals[f.key] == null ? null : Number(vals[f.key])]));
    const cv = {};
    choiceList.forEach((c) => {
      const v = choices[c.componentId];
      if (v !== "" && v != null) cv[c.componentId] = Number(v);
    });
    return { ...b, companyValues: cv };
  }, [fields, vals, choices, choiceList]);
  const debounced = useDebounce(body, 500);

  useEffect(() => {
    if (!version?.versionId || !fields.length || !Object.keys(vals).length) return;
    const my = ++seq.current;
    setLoading(true);
    tryPayStructureAPI(version.versionId, debounced)
      .then((r) => {
        if (my !== seq.current) return;
        setRes(r);
        setErrors({});
        setProblem("");
      })
      .catch((e) => {
        if (my !== seq.current) return;
        const err = apiError(e);
        setErrors(err.fieldErrors || {});
        setProblem(err.message);
        setRes(null);
      })
      .finally(() => my === seq.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, version?.versionId]);

  const t = res?.totals;
  const worker = (res?.statutoryRows || []).filter((r) => r.paidBy === "WORKER");
  const company = (res?.statutoryRows || []).filter((r) => r.paidBy === "COMPANY");
  const per = structure.vacancyType === "SALARY" ? "month (full month, full attendance)" : structure.vacancyType === "HOURLY" ? `${res?.inputsUsed?.hours ?? 1} h` : "day";
  const Row = ({ label, sub, amount, bold }) => (
    <div className={`flex justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0 text-sm ${bold ? "font-semibold bg-slate-50 px-2 -mx-2" : ""}`}>
      <span className="text-slate-700">
        {label}
        {sub && <span className="block text-xs font-normal text-slate-400">{sub}</span>}
      </span>
      <span className="font-mono text-xs whitespace-nowrap pt-0.5">{fmtAmt(amount, d)}</span>
    </div>
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[290px_minmax(0,1fr)] gap-5">
      <div className="space-y-3">
        {fields.map((f) =>
          f.inputType === "CHECKBOX" ? (
            <Toggle key={f.key} checked={!!vals[f.key]} onChange={(v) => setVals((p) => ({ ...p, [f.key]: v }))} label={f.label} />
          ) : (
            <Field key={f.key} label={f.label} error={errors[f.key]}>
              <TextInput inputMode="decimal" value={vals[f.key] ?? ""} error={errors[f.key]} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setVals((p) => ({ ...p, [f.key]: e.target.value }))} />
            </Field>
          ),
        )}
        {choiceList.length > 0 && (
          <>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 pt-2">Company's choices</p>
            {choiceList.map((c) => (
              <Field key={c.componentId} label={`${c.name} (${c.limitsText ? c.limitsText.split(" · ")[0] : `${c.companyMin} – ${c.companyMax}`})`} error={errors[`companyValues[${c.componentId}]`]}>
                <TextInput inputMode="decimal" value={choices[c.componentId] ?? ""} error={errors[`companyValues[${c.componentId}]`]} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setChoices((p) => ({ ...p, [c.componentId]: e.target.value }))} />
              </Field>
            ))}
          </>
        )}
      </div>

      <div className="min-w-0 space-y-4">
        {loading && !res && (
          <div className="flex justify-center py-8">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          </div>
        )}
        {problem && <Notice tone="danger">{problem}</Notice>}
        {res && (
          <>
            {(res.notes || []).map((n, i) => (
              <Notice key={i} tone={n.kind === "WARN" ? "warning" : "info"}>
                {n.text}
              </Notice>
            ))}
            <div className={`grid grid-cols-1 lg:grid-cols-2 gap-4 ${loading ? "opacity-60" : ""}`}>
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Worker side, per {per}</p>
                {["PAY_RATE_BREAKUP", "BENEFITS", "EXTRA_PAY"].map((sec) => {
                  const ls = res.lines.filter((l) => l.section === sec);
                  if (!ls.length) return null;
                  return (
                    <div key={sec}>
                      <p className="text-[11px] font-semibold uppercase text-slate-400 mt-2">{SECTION_LABEL[sec]}</p>
                      {ls.map((l, i) => (
                        <Row
                          key={`${l.componentId}-${i}`}
                          label={
                            <>
                              {l.name}
                              {sec === "BENEFITS" && <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded ${l.insidePayRate ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"}`}>{l.insidePayRate ? "inside" : "on top"}</span>}
                              {l.goesTo === "FUND" && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">→ fund</span>}
                            </>
                          }
                          sub={l.formulaText}
                          amount={l.amount}
                        />
                      ))}
                    </div>
                  );
                })}
                {Number(res.minWageTopUp) > 0 && <p className="text-xs text-slate-500 mt-1">of which Minimum-wage top-up (billed to the company): {fmtAmt(res.minWageTopUp, d)}</p>}
                <Row label="Gross for the worker" amount={t?.total} bold />
                {worker.map((s, i) => (
                  <Row key={i} label={`− ${s.name} ${s.ratePercent}% of ${fmtAmt(s.base, d)}`} sub={s.note} amount={-Number(s.amount)} />
                ))}
                {Number(t?.fund) > 0 && <Row label="− Benefits held in their funds" amount={-Number(t.fund)} />}
                <Row label="Net to wallet" amount={t?.wallet} bold />
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Company bill</p>
                <Row label="Worker earnings" sub="everything on the left, including the worker's own PF/ESIC" amount={t?.total} />
                {company.map((s, i) => (
                  <Row key={i} label={`${s.name} ${s.ratePercent}%`} sub={s.note} amount={s.amount} />
                ))}
                <Row label="Company payroll cost" amount={t?.companyCost} bold />
                <Row label={`Service fee ${res.serviceFeePercent}%`} amount={t?.fee} />
                <Row label={`GST ${res.gstPercent}%`} amount={t?.gst} />
                <Row label="Total bill" amount={t?.grandTotal} bold />
              </div>
            </div>

            {(res.paidPerEvent || []).length > 0 && (
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Paid per event (Extra Pay)</p>
                <p className="text-xs text-slate-400 mb-2">Week-off work, festival work, overtime and cancellations are their own credits: this is what each one pays.</p>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      <th className="py-1">Item</th>
                      <th>Paid when</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.paidPerEvent.map((x) => (
                      <tr key={x.componentId} className="border-t border-slate-100 align-top">
                        <td className="py-1.5">
                          {x.name}
                          <span className="block text-xs text-slate-400">{x.how}</span>
                        </td>
                        <td>
                          {x.eventLabel}{" "}
                          <span className={`text-[10px] px-1.5 py-0.5 rounded ${x.inSample ? "bg-slate-100 text-slate-600" : "bg-blue-100 text-blue-700"}`}>{x.inSample ? "in the sample above" : "own credit"}</span>
                        </td>
                        <td className="text-right font-mono text-xs whitespace-nowrap">{x.amount == null ? <span className="text-slate-400">see Settings</span> : `${fmtAmt(x.amount, d)} per ${x.unit}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 p-3 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Behind this sample</p>
              <dl className="grid grid-cols-[210px_1fr] gap-y-1">
                <dt className="text-slate-500">Read for the date (asOf)</dt>
                <dd>{fmtDate(res.asOf)}</dd>
                <dt className="text-slate-500">Statutory versions used</dt>
                <dd>{(res.statutoryVersionsUsed || []).length ? res.statutoryVersionsUsed.map((s) => `${s.name} (version from ${fmtDate(s.effectiveFrom)})`).join(" · ") : "none"}</dd>
                <dt className="text-slate-500">Earning (before statutory)</dt>
                <dd>{fmtAmt(res.earning, d)}</dd>
                <dt className="text-slate-500">Minimum wage the sample must reach</dt>
                <dd>{fmtAmt(res.minimumWageFloor, d)}</dd>
                <dt className="text-slate-500">Low-earning day</dt>
                <dd>{res.lowDay ? "Yes" : "No"}</dd>
                <dt className="text-slate-500">A line below 0</dt>
                <dd>{res.belowZero ? <b className="text-red-600">Yes: Activate will block this version</b> : "No"}</dd>
              </dl>
              {(res.assumptions || []).length > 0 && (
                <>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mt-3 mb-1">Assumptions (Try it can't change these)</p>
                  {res.assumptions.map((a, i) => (
                    <div key={i} className="flex justify-between gap-3 py-1 border-t border-slate-100 first:border-0">
                      <span>
                        {a.label}
                        {a.note && <span className="block text-xs text-slate-400">{a.note}</span>}
                      </span>
                      <span className="font-mono text-xs whitespace-nowrap">{a.value}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// ---- History -------------------------------------------------------------------------------------------------------------
const HistoryModal = ({ structure, versions, onClose }) => (
  <Modal open onClose={onClose} size="lg" icon={Layers} title={`History: ${structure.label} Pay Structure`} subtitle="Activated versions are read-only forever. Each vacancy remembers the version it was published with." footer={<ModalFooter onCancel={onClose} cancelLabel="Close" />}>
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-slate-500">
            <th className="py-2 pr-3">Version</th>
            <th className="pr-3">State</th>
            <th className="pr-3">Effective from</th>
            <th className="pr-3">By</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {versions.map((v) => (
            <tr key={v.versionId} className="border-t border-slate-100 align-top">
              <td className="py-2 pr-3 font-medium">v{v.versionNo}</td>
              <td className="pr-3">{v.state === "DRAFT" ? <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Draft</span> : <span className="text-[11px] px-2 py-0.5 rounded-full bg-green-100 text-green-700">Active</span>}</td>
              <td className="pr-3 whitespace-nowrap">{fmtDate(v.effectiveFrom)}</td>
              <td className="pr-3">{v.state === "DRAFT" ? v.createdBy?.name || "—" : v.activatedBy?.name || "—"}</td>
              <td>{v.note || ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </Modal>
);

// ---- Copy from another type ------------------------------------------------------------------------------------
const CopyModal = ({ structure, others, hasDraft, onClose, onCopy }) => {
  const [src, setSrc] = useState(others[0]?.id || "");
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      icon={Copy}
      title="Copy from another vacancy type"
      footer={
        <ModalFooter onCancel={onClose}>
          <SubmitButton disabled={!src} onClick={() => onCopy(src)}>
            Copy into draft
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <p>
          Copies every component and its settings from the other type's highest activated version (even one that starts later) into the <b>{structure.label}</b> draft. {hasDraft ? <b>This replaces the current draft.</b> : "A new draft is created."}
        </p>
        <p className="text-xs text-slate-500">Matching components keep this type's own identity (built-ins by kind, others by name), so company values and reports stay linked. Overtime is never copied into Piece Rate. A base item this type can't use is dropped: the answer's warnings list them.</p>
        <Field label="Copy from">
          <SelectInput value={src} onChange={(e) => setSrc(e.target.value)} options={others.map((s) => ({ value: s.id, label: `${s.label}${s.inForce ? ` (v${s.inForce.versionNo})` : ""}` }))} />
        </Field>
      </div>
    </Modal>
  );
};

// ---- A section's components, as the mockup's table ---------------------------------------------------------
const Pill = ({ cls, title, children }) => (
  <span title={title} className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded ${cls}`}>
    {children}
  </span>
);
const Tick = ({ on, dim }) => <span className={`${dim ? "opacity-40" : ""} ${on ? "text-green-600 font-bold" : "text-slate-300"}`}>{on ? "✓" : "·"}</span>;

const SectionTable = ({ sec, rule, version, rules, canEdit, busy, onAdd, onEdit, onStatus, onRemove }) => {
  const cats = version.statutoryCategories || [];
  const isBenefits = sec.code === "BENEFITS";
  const isBreakup = sec.code === "PAY_RATE_BREAKUP";
  const ruleOf = (kind) => (rules?.kinds || []).find((k) => k.kind === kind) || {};
  return (
    <Card
      title={sec.title}
      icon={<Layers className="text-indigo-500" />}
      right={
        canEdit ? (
          <PrimaryButton tone="outline" icon={Plus} disabled={busy} onClick={onAdd}>
            {rule.addLabel || "Add"}
          </PrimaryButton>
        ) : (
          <span className="text-xs text-slate-400">🔒 read-only</span>
        )
      }
    >
      {rule.description && <p className="text-sm text-slate-600 mb-3">{rule.description}</p>}
      {sec.pctUse && (
        <div className="mb-4">
          <div className="h-2.5 rounded-full overflow-hidden bg-slate-200 max-w-xl" title={sec.pctUse.barText}>
            <div className={sec.pctUse.over ? "h-full bg-red-500" : "h-full bg-blue-500"} style={{ width: `${Math.min(100, Math.max(0, Number(sec.pctUse.used) || 0))}%` }} />
          </div>
          <p className={`text-xs mt-1 ${sec.pctUse.over ? "text-red-600" : "text-slate-500"}`}>
            {sec.pctUse.over ? "⛔ " : ""}
            {sec.pctUse.barText}
            {sec.pctUse.over ? " · over 100%: Save and Activate are blocked" : ""}
          </p>
          {sec.pctUse.rowsText && <p className="text-xs text-slate-400">{sec.pctUse.rowsText}</p>}
        </div>
      )}
      <div className="overflow-x-auto -mx-2">
        <table className="w-full text-sm min-w-[880px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="px-2 py-2">Component</th>
              <th className="px-2">How it is worked out</th>
              {isBenefits && <th className="px-2">Inside / On top</th>}
              {!isBreakup && <th className="px-2">Company can choose</th>}
              {cats.map((c) => (
                <th key={c.statutoryCategoryId} className="px-2 text-center">
                  {c.name}
                </th>
              ))}
              <th className="px-2 text-center">Counts as wages</th>
              <th className="px-2">Status</th>
              {canEdit && <th className="px-2" />}
            </tr>
          </thead>
          <tbody>
            {sec.components.length === 0 && (
              <tr>
                <td colSpan={14} className="px-2 py-4 text-slate-500">
                  No components yet.
                </td>
              </tr>
            )}
            {sec.components.map((c) => {
              const act = statusAction(c.active);
              const ActIcon = act.icon;
              const kr = ruleOf(c.kind);
              // Basic Pay, the balance, Statutory Bonus and Earned Leave are always on (law needs a minimum bonus and leave).
              const locked = c.active && (c.canBeInactive === false || kr.canBeInactive === false || ["STATUTORY_BONUS", "EARNED_LEAVE"].includes(c.kind));
              const cancel = c.kind === "CANCELLATION_COMPENSATION";
              return (
                <tr key={c.componentId} className={`border-t border-slate-100 align-top ${c.active ? "" : "bg-slate-50 opacity-60"}`}>
                  <td className="px-2 py-3 max-w-[260px]">
                    <p className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                      {c.name}
                      {c.builtIn && (
                        <Pill cls="bg-blue-100 text-blue-700" title={kr.rule}>
                          Built-in
                        </Pill>
                      )}
                      {c.kind === "BALANCE_OF_PAY_RATE" && <Pill cls="bg-slate-100 text-slate-600">takes the balance</Pill>}
                      {c.draftChange && <Pill cls="bg-amber-100 text-amber-700">{c.draftChange === "NEW" ? "New in draft" : "Changed in draft"}</Pill>}
                    </p>
                    <p className="text-xs text-slate-400">
                      Payslip: {c.payslipName}
                      {c.event ? ` · paid when: ${String(c.event.label).toLowerCase()}` : ""}
                    </p>
                    {c.builtIn && (c.ruleShort || kr.ruleShort) && <p className="text-xs text-slate-400">{c.ruleShort || kr.ruleShort}</p>}
                  </td>
                  <td className="px-2 py-3 text-slate-700">
                    {c.formulaText || "—"}
                    {c.rowNote && <p className="text-xs text-amber-700 mt-1">⚠️ {c.rowNote}</p>}
                  </td>
                  {isBenefits && (
                    <td className="px-2 py-3">
                      <Pill cls={c.insidePayRate ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"}>{c.insidePayRate ? "Inside (Included)" : "On top (Not included)"}</Pill>
                    </td>
                  )}
                  {!isBreakup && <td className="px-2 py-3 text-slate-700">{cancel ? <span className="text-xs text-slate-400">From Payroll Settings → Cancellation</span> : c.limitsText || <span className="text-slate-400">—</span>}</td>}
                  {cats.map((cat) => (
                    <td key={cat.statutoryCategoryId} className="px-2 py-3 text-center">
                      <Tick on={(c.statutoryCategoryIds || []).includes(cat.statutoryCategoryId)} dim={!cat.enabled} />
                    </td>
                  ))}
                  <td className="px-2 py-3 text-center">
                    <Tick on={c.countsAsWages} />
                  </td>
                  <td className="px-2 py-3">{c.active ? <Pill cls="bg-green-100 text-green-700">Active</Pill> : <Pill cls="bg-slate-200 text-slate-600">Inactive</Pill>}</td>
                  {canEdit && (
                    <td className="px-2 py-3">
                      <div className="flex flex-wrap items-center gap-1.5 justify-end">
                        <button disabled={busy} onClick={() => onEdit(c)} title="Edit" aria-label="Edit" className="p-1.5 rounded-lg text-gray-700 border border-gray-200 hover:bg-gray-50">
                          <Pencil size={14} />
                        </button>
                        <button disabled={busy || locked} onClick={() => onStatus(c)} title={locked ? kr.cannotBeInactiveTitle || "Always needed" : act.label} aria-label={act.label} className={`p-1.5 rounded-lg text-gray-700 border border-gray-200 disabled:opacity-40 ${act.hover}`}>
                          <ActIcon size={14} />
                        </button>
                        {c.canDelete && (
                          <button disabled={busy} onClick={() => onRemove(c)} title="Delete" aria-label="Delete" className="p-1.5 rounded-lg text-red-600 border border-red-200 hover:bg-red-50">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
};

// ---- Page ---------------------------------------------------------------------------------------------------------------------
const PayStructures = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const { isSuperAdmin } = useEntityNames({});
  const [list, setList] = useState(null);
  const [selId, setSelId] = useState(null);
  const [versions, setVersions] = useState([]);
  const [versionId, setVersionId] = useState(null);
  const [version, setVersion] = useState(null);
  const [rules, setRules] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null); // { type: component | activate | history | copy, ... }

  const allowed = !permLoading && hasPermission("payroll", "setup_view");
  const sel = (list || []).find((s) => s.id === selId);

  const loadList = useCallback(async () => {
    try {
      const r = await getPayStructuresAPI();
      setList(r || []);
      setSelId((cur) => cur || r?.[0]?.id || null);
      return r || [];
    } catch (e) {
      setList([]);
      showApiError(e, "Failed to load the Pay Structures");
      return [];
    }
  }, []);
  useEffect(() => {
    if (allowed) loadList();
  }, [allowed, loadList]);

  // Versions and form rules of the chosen structure; the draft opens first when there is one.
  const loadStructure = useCallback(async (s, keepVersion) => {
    if (!s) return;
    try {
      const [vs, fr] = await Promise.all([getPayStructureVersionsAPI(s.id), getPayStructureFormRulesAPI(s.vacancyType)]);
      setVersions(vs || []);
      setRules(fr);
      const draft = (vs || []).find((v) => v.state === "DRAFT");
      const inForce = (vs || []).find((v) => v.inForce);
      const pick = (keepVersion && (vs || []).find((v) => v.versionId === keepVersion)?.versionId) || draft?.versionId || inForce?.versionId || vs?.[0]?.versionId;
      setVersionId(pick || null);
    } catch (e) {
      showApiError(e, "Failed to load the structure");
    }
  }, []);
  useEffect(() => {
    if (sel) loadStructure(sel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId]);
  useEffect(() => {
    if (!sel || !versionId) return setVersion(null);
    let alive = true;
    getPayStructureVersionAPI(sel.id, versionId)
      .then((v) => alive && setVersion(v))
      .catch((e) => alive && showApiError(e, "Failed to load the version"));
    return () => {
      alive = false;
    };
  }, [sel?.id, versionId]);

  const reloadAll = useCallback(async () => {
    const r = await loadList();
    const s = r.find((x) => x.id === selId);
    await loadStructure(s, versionId);
    if (s && versionId) getPayStructureVersionAPI(s.id, versionId).then(setVersion).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadList, loadStructure, selId, versionId]);

  const reloadAfter = async (res) => {
    const r = await loadList();
    const s = r.find((x) => x.id === selId);
    if (res?.draft?.versionId) {
      // A draft write answers with the draft after the change: use it, and refresh the history.
      setVersion(res.draft);
      setVersionId(res.draft.versionId);
      getPayStructureVersionsAPI(s.id).then((vs) => setVersions(vs || [])).catch(() => {});
    } else await loadStructure(s);
  };

  // Every draft write goes through here: a 409 reloads and tells the admin; never a blind retry.
  const write = async (fn, { reload = true } = {}) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res?.message) toast(res.message);
      const w = (res?.warnings || []).filter(Boolean);
      if (w.length && !String(res?.message || "").includes("⚠️")) Swal.fire({ icon: "warning", title: "Saved, with notes", html: `<ul class="text-left text-sm list-disc pl-5">${w.map((x) => `<li>${String(x.message || x).replace(/</g, "&lt;")}</li>`).join("")}</ul>` });
      if (reload) await reloadAfter(res);
      return res;
    } catch (e) {
      const err = apiError(e);
      showApiError(e, err.code === "CONFLICT" ? "Someone else changed the draft" : "Could not save the change");
      if (err.code === "CONFLICT") await reloadAll();
      return null;
    } finally {
      setBusy(false);
    }
  };

  if (!permLoading && !hasPermission("payroll", "setup_view")) return <AccessDenied icon={Layers} message="You don't have permission to view Pay Structures." />;

  const isDraft = version?.state === "DRAFT";
  const canEdit = isSuperAdmin && isDraft;
  const rev = isDraft ? version.revision : sel?.revision;
  const draftExists = !!sel?.draft;
  const blocks = version?.checks?.blocks || [];

  const startDraft = () => write(() => startPayStructureDraftAPI(sel.id, sel.revision));
  const copyFrom = async (srcId) => {
    setDialog(null);
    // A draft may not exist yet: the API starts it from the copy.
    await write(() => copyPayStructureDraftAPI(sel.id, srcId, rev));
  };
  const discard = async () => {
    const ok = await confirmAction({ title: "Discard the draft?", text: "The draft and its changes are thrown away. Active versions are not touched.", confirmText: "Discard draft", danger: true });
    if (!ok) return;
    const res = await write(() => discardPayDraftAPI(sel.id, rev), { reload: false });
    if (res) await reloadAll();
  };
  const setStatus = (c) => write(() => setPayComponentStatusAPI(sel.id, c.componentId, !c.active, rev));
  const remove = async (c) => {
    const ok = await confirmAction({ title: `Delete ${c.name}?`, text: "It was never in an activated version, so it is removed from this draft for good. Nothing else changes.", confirmText: "Delete", danger: true });
    if (ok) write(() => deletePayComponentAPI(sel.id, c.componentId, rev));
  };
  const toggleSwitch = (cat) => write(() => setPayStatutorySwitchesAPI(sel.id, [{ statutoryCategoryId: cat.statutoryCategoryId, enabled: !cat.enabled }], rev));

  const sectionRule = (code) => (rules?.sections || []).find((x) => x.code === code) || {};
  // The chip word comes from the API's inForce / upcoming flags.
  const chipWord = (v) => (v.state === "DRAFT" ? "DRAFT" : v.inForce ? `ACTIVE since ${fmtDate(v.effectiveFrom)}` : v.upcoming ? `ACTIVE from ${fmtDate(v.effectiveFrom)}` : `ACTIVE ${fmtDate(v.effectiveFrom)} (replaced)`);

  return (
    <PageShell>
      <ListHeader title="Pay Structures" subtitle="How each vacancy type's pay rate is split, and what is added on top. One page per type, three sections. Only a Super Admin can change this screen." />
      {!isSuperAdmin && (
        <Notice tone="neutral" icon={Crown} className="mb-4">
          You can read every version and use Try it. Only a Super Admin can edit a draft.
        </Notice>
      )}
      {list === null ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="space-y-4">
          <Tabs tabs={list.map((x) => ({ key: x.id, label: x.label }))} value={selId} onChange={setSelId} />

          {sel && (
            <motion.div variants={itemVariants} initial="hidden" animate="visible" className="space-y-4">
              {/* Version bar */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                <span className="text-xs text-slate-500">Version</span>
                {versions.map((v) => (
                  <button key={v.versionId} onClick={() => setVersionId(v.versionId)} className={`px-2.5 py-1 rounded-lg border text-sm font-medium transition ${v.versionId === versionId ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"}`}>
                    v{v.versionNo} · {chipWord(v)}
                  </button>
                ))}
                <span className="flex-1" />
                <PrimaryButton tone="outline" className="!py-1.5 !px-3 !text-xs" onClick={() => setDialog({ type: "history" })}>
                  History
                </PrimaryButton>
                {isSuperAdmin && (
                  <PrimaryButton tone="outline" icon={Copy} className="!py-1.5 !px-3 !text-xs" disabled={busy} onClick={() => setDialog({ type: "copy" })}>
                    Copy from another type
                  </PrimaryButton>
                )}
                {isSuperAdmin &&
                  (draftExists ? (
                    <>
                      <PrimaryButton tone="outline" icon={Trash2} className="!py-1.5 !px-3 !text-xs !text-red-600 !border-red-200" disabled={busy || !isDraft} onClick={discard}>
                        Discard draft
                      </PrimaryButton>
                      <PrimaryButton tone="green" icon={ActivateIcon} className="!py-1.5 !px-3 !text-xs" disabled={busy || !isDraft} onClick={() => setDialog({ type: "activate" })}>
                        Activate…
                      </PrimaryButton>
                    </>
                  ) : (
                    <PrimaryButton icon={Pencil} className="!py-1.5 !px-3 !text-xs" disabled={busy} onClick={startDraft}>
                      Start a draft
                    </PrimaryButton>
                  ))}
              </div>

              {version &&
                (isDraft ? (
                  <Notice tone="info">
                    You are editing <b>v{version.versionNo} (draft)</b>. Nothing changes for anyone until you Activate it from a date, and running vacancies keep their own version.
                    {version.note && <span className="block text-xs mt-1">Draft note: {version.note}</span>}
                  </Notice>
                ) : (
                  <Notice tone="info">
                    You are looking at <b>v{version.versionNo}</b>, which is read-only (activated versions never change). {draftExists ? "Click the DRAFT chip to edit." : isSuperAdmin ? "Click “Start a draft” to make changes." : ""}
                  </Notice>
                ))}

              {!version ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
                </div>
              ) : (
                <>
                  {/* Statutory switches */}
                  <Card title={`Statutory that applies to ${sel.label} workers`} icon={<Layers className="text-emerald-500" />}>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      {(version.statutoryCategories || []).map((c) => {
                        const canOn = (rules?.statutoryCategories || []).find((x) => x.statutoryCategoryId === c.statutoryCategoryId)?.canBeSwitchedOn ?? c.activeInLaw;
                        const lock = !canEdit || busy || (!c.enabled && !canOn);
                        return (
                          <label key={c.statutoryCategoryId} title={canEdit && !c.enabled && !canOn ? `${c.name} is inactive in the law, so it can't be switched on.` : undefined} className={`flex items-center gap-2 text-sm ${lock ? "opacity-70" : "cursor-pointer"}`}>
                            <input type="checkbox" checked={!!c.enabled} disabled={lock} onChange={() => toggleSwitch(c)} />
                            {c.name}
                            {!c.activeInLaw && <Pill cls="bg-slate-100 text-slate-600">inactive in law</Pill>}
                          </label>
                        );
                      })}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">Category level. Locked per vacancy through the version. A new category starts OFF.</p>
                  </Card>

                  <Notice tone="info">
                    <b>Built-in</b> = created by the system once in every Pay Structure; it brings a rule (hover the badge to read it). You can rename it and change its numbers, but you can't add a second copy. <b>+ Add</b> makes a plain component.
                  </Notice>

                  {isDraft && blocks.length + (version.checks?.warnings || []).length > 0 && <Problems blocks={blocks} warnings={version.checks?.warnings} />}

                  {version.sections.map((sec) => (
                    <SectionTable
                      key={sec.code}
                      sec={sec}
                      rule={sectionRule(sec.code)}
                      version={version}
                      rules={rules}
                      canEdit={canEdit}
                      busy={busy}
                      onAdd={() => setDialog({ type: "component", section: sec.code })}
                      onEdit={(c) => setDialog({ type: "component", section: sec.code, component: c })}
                      onStatus={setStatus}
                      onRemove={remove}
                    />
                  ))}

                  {version.fixedValuesNote && <Notice tone="info">{version.fixedValuesNote}</Notice>}

                  <Card title={version.statutoryHeading || `Statutory in words, for ${sel.label}`} icon={<Layers className="text-emerald-500" />}>
                    <p className="text-sm text-slate-600 mb-3">One base per category = the components ticked in that column, plus the automatic 50% add-back. The rows come from the Statutory Components screen (one global copy of the law, which follows the date).</p>
                    <div className="space-y-2 text-sm text-slate-700">
                      {(version.statutoryText || []).map((t) => (
                        <div key={t.statutoryCategoryId}>
                          <p>{t.text}</p>
                          {t.allOn && <p className="text-xs text-slate-400">all on: {Array.isArray(t.allOn) ? t.allOn.join(" + ") : String(t.allOn)}</p>}
                        </div>
                      ))}
                    </div>
                  </Card>

                  <Card title="Try it" icon={<FlaskConical className="text-blue-500" />}>
                    <p className="text-sm text-slate-600 mb-4">
                      Type a sample. Every line is worked out by the same engine that real payroll uses, so this preview always equals real payroll. Showing one normal {sel.vacancyType === "SALARY" ? "month" : "day"} for {sel.label} v{version.versionNo}
                      {isDraft ? " (draft)" : ""}. The sample includes the Extra Pay paid on every worked shift or a night shift; the “Paid per event” table shows what each of the others pays.
                    </p>
                    <TryPanel structure={sel} version={version} rules={rules} />
                  </Card>
                </>
              )}
            </motion.div>
          )}
        </div>
      )}

      {dialog?.type === "component" && <ComponentModal open structure={sel} version={version} rules={rules} component={dialog.component} section={dialog.section} onClose={() => setDialog(null)} onSaved={(res) => reloadAfter(res)} onConflict={reloadAll} />}
      {dialog?.type === "activate" && <ActivateModal open structure={sel} version={version} onClose={() => setDialog(null)} onDone={reloadAll} onConflict={reloadAll} />}
      {dialog?.type === "history" && <HistoryModal structure={sel} versions={versions} onClose={() => setDialog(null)} />}
      {dialog?.type === "copy" && <CopyModal structure={sel} others={(list || []).filter((s) => s.id !== sel.id)} hasDraft={draftExists} onClose={() => setDialog(null)} onCopy={copyFrom} />}
    </PageShell>
  );
};

export default PayStructures;
