"use client";

import { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { ArrowRightLeft, Loader2, Lock, LockOpen, Eye, XCircle } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import {
  breakLockAPI,
  cancelPayChangeAPI,
  getPayChangeAPI,
  movePayTermsAPI,
  previewBreakLockAPI,
  previewMovePayTermsAPI,
} from "../../../../api/adminV1/vacancyAPI";
import { getPayStructureVersionsAPI, getPayStructuresAPI } from "../../../../api/adminV1/payrollSetupAPI";
import { apiError } from "../../../../api/javaApi";
import { useEntityNames } from "../../adminhooks/useEngineData";
import { VACANCY_TYPE_LABELS, fmtDate, fmtDateTime, money, todayISO } from "../../utils/engineMeta";
import QuotePanel from "./QuotePanel";
import { Card, EmptyState, Field, Modal, ModalFooter, Notice, PrimaryButton, SubmitButton, TextArea, TextInput, SelectInput, showApiError, toast } from "../engine/ui";

// Vacancy pay terms (docs/payroll-api.md §6.12). A vacancy's pay is locked at publish. Since step 2e a
// Super Admin can MOVE running vacancies to a newer Pay Structure version, or BREAK THE LOCK on company
// values of one vacancy, from tomorrow or later. Every figure, text, skip reason and warning comes from the
// API and is shown as sent. The preview never blocks a save; a save runs every check again.

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const latestOf = (a, b) => (a > b ? a : b);
const tomorrow = () => addDays(todayISO(), 1);

const CHANGE_KIND = { PUBLISH: "Published", MOVE: "Moved", LOCK_BREAK: "Lock break" };
const STATUS_TAG = {
  ENDED: ["Ended", "bg-slate-100 text-slate-600"],
  IN_FORCE: ["In force", "bg-green-100 text-green-700"],
  SCHEDULED: ["Scheduled", "bg-amber-100 text-amber-700"],
};
// Suggested labels only; the codes and every sentence (skipText, blocks, warnings) are the API's.
const SKIP_LABEL = {
  NOT_RUNNING: "Not running",
  NO_PAY_TERMS: "No pay terms",
  ALREADY_ON_VERSION: "Already on the version",
  OTHER_STRUCTURE: "Another Pay Structure",
  DATE_NOT_AFTER_CURRENT: "Terms start on or after the date",
  CHANGE_ALREADY_SCHEDULED: "Change already saved",
  BLOCKED: "Blocked by a check",
  QUOTE_REFUSED: "Can't be quoted",
  CHANGED_WHILE_SAVING: "Changed while saving",
};
const VALUE_REASON = {
  NEW_DEFAULT: "new default",
  OUT_OF_LIMITS: "outside the new limits: new default",
  UNIT_CHANGED: "unit changed: new default",
  NOW_FIXED: "now fixed",
  FIXED_VALUE_CHANGED: "fixed value changed",
  NEW_COMPONENT: "new component",
  DROPPED: "dropped",
  BROKEN: "lock break",
};
const signed = (x) => (x == null ? "—" : `${Number(x) > 0 ? "+" : ""}${money(x)}`);
const fmtv = (v) => (v == null ? "none" : String(Math.round(Number(v) * 10000) / 10000));

const Tag = ({ cls, children }) => <span className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${cls}`}>{children}</span>;

// ---- What a preview or a save answered ---------------------------------------------------------------------------------------
const ValueChange = ({ c }) => (
  <p className="text-xs text-slate-700">
    {c.name}: {fmtv(c.before)} → {fmtv(c.after)} {c.unitLabel}
    {c.startsAfterBefore != null || c.startsAfterAfter != null ? ` · starts after ${fmtv(c.startsAfterBefore)} → ${fmtv(c.startsAfterAfter)} h` : ""}
    <span className="text-slate-400"> ({VALUE_REASON[c.reason] || c.reason})</span>
  </p>
);

const PayChangePreview = ({ p }) => {
  const I = p.impact || {};
  const M = p.money || {};
  return (
    <div className="space-y-4 mt-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Impact preview · {p.kind === "MOVE" ? `move to ${VACANCY_TYPE_LABELS[p.target?.vacancyType] || p.target?.vacancyType} v${p.target?.versionNo} (${p.scope})` : "lock break"} from {fmtDate(p.effectiveFrom)}
      </p>
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
        <p className="font-medium">Expected impact · counted for {fmtDate(I.countedOn)}</p>
        <div className="grid grid-cols-3 gap-3 mt-2 text-center">
          {[["Vacancies", I.vacancies], ["Workers", I.workers], ["Companies", I.companies]].map(([l, v]) => (
            <div key={l} className="rounded-lg bg-white/70 py-2">
              <p className="text-lg font-semibold">{v ?? 0}</p>
              <p className="text-xs text-blue-700">{l}</p>
            </div>
          ))}
        </div>
        {I.scope && <p className="text-xs mt-2">{I.scope}</p>}
        <p className="mt-1">{I.companies > 1 ? `Saving emails the owner of each of these ${I.companies} companies.` : I.companies ? "Saving emails the owner of this company." : "No company is emailed now."}</p>
        {(I.topCompanies || []).length > 0 && (
          <table className="w-full text-xs mt-2">
            <thead>
              <tr className="text-left text-blue-700">
                <th className="py-1">Company</th>
                <th>Vacancies</th>
                <th>Workers</th>
              </tr>
            </thead>
            <tbody>
              {I.topCompanies.map((c) => (
                <tr key={c.companyId || c.companyName} className="border-t border-blue-100">
                  <td className="py-1">{c.companyName}</td>
                  <td>{c.vacancies}</td>
                  <td>{c.workers}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(I.notes || []).map((n, i) => (
          <p key={i} className="text-xs text-blue-700 mt-1">{n}</p>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 p-3 text-sm">
        <p className="font-medium text-slate-700 mb-2">Money per day</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
            <p className="text-xs text-slate-500">Companies' bills change by (GST included)</p>
            <p className="font-mono font-semibold">{signed(M.companyBillChangePerDay)}</p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
            <p className="text-xs text-slate-500">Workers' wages change by (the lines that count as wages, not in-hand pay)</p>
            <p className="font-mono font-semibold">{signed(M.workerWagesChangePerDay)}</p>
          </div>
        </div>
        <p className="text-xs text-slate-500 mt-2">
          Worked out for {M.vacanciesQuoted ?? 0} {M.vacanciesQuoted === 1 ? "vacancy" : "vacancies"}
          {M.vacanciesNotQuoted ? `, ${M.vacanciesNotQuoted} left out` : ""}
        </p>
        {(M.notes || []).map((n, i) => (
          <p key={i} className="text-xs text-slate-400 mt-1">{n}</p>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 p-3 text-sm">
        <p className="font-medium text-slate-700">
          Vacancies: {p.toChange} to change · {p.skipped} skipped · {p.workersToNotify} workers to tell
          {(p.skippedByReason || []).map((x) => ` · ${SKIP_LABEL[x.reason] || x.reason}: ${x.count}`).join("")}
        </p>
        <div className="overflow-x-auto mt-2">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-2">Vacancy</th>
                <th className="pr-2">Company</th>
                <th className="pr-2">Workers</th>
                <th className="pr-2">Version</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {(p.vacancies || []).map((r) => (
                <tr key={r.vacancyId || r.vacancyCode} className="border-t border-slate-100 align-top">
                  <td className="py-1.5 pr-2 font-medium">{r.vacancyCode}</td>
                  <td className="pr-2">{r.companyName}</td>
                  <td className="pr-2">{r.workers}</td>
                  <td className="pr-2 whitespace-nowrap">{r.fromVersionNo != null ? `v${r.fromVersionNo} → v${r.toVersionNo}` : "—"}</td>
                  <td>
                    {r.outcome === "CHANGE" ? <Tag cls="bg-green-100 text-green-700">Changes</Tag> : <><Tag cls="bg-slate-100 text-slate-600">Skipped</Tag> <span className="text-slate-600">{r.skipText}</span></>}
                    {(r.valueChanges || []).map((c) => (
                      <ValueChange key={c.componentId} c={c} />
                    ))}
                    {(r.blocks || []).map((b, i) => (
                      <p key={`b${i}`} className="mt-1 rounded bg-red-50 border border-red-200 text-red-700 px-2 py-1">{b}</p>
                    ))}
                    {(r.warnings || []).map((w, i) => (
                      <p key={`w${i}`} className="mt-1 rounded bg-amber-50 border border-amber-200 text-amber-800 px-2 py-1">{w}</p>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {p.vacanciesCut && <p className="text-xs text-slate-500 mt-2">Only the first 200 vacancies are listed; the counts cover them all.</p>}
      </div>
      {(p.notes || []).map((n, i) => (
        <p key={i} className="text-xs text-slate-500">{n}</p>
      ))}
    </div>
  );
};

const afterSave = (res, what) => {
  toast(what);
  const notes = (res?.notes || []).filter(Boolean);
  if (notes.length) Swal.fire({ icon: "info", title: "Saved", html: `<ul class="text-left text-sm list-disc pl-5">${notes.map((n) => `<li>${String(n).replace(/</g, "&lt;")}</li>`).join("")}</ul>` });
};

// ---- Move to a newer version ------------------------------------------------------------------------------------------------------
const MoveDialog = ({ vacancy, last, onClose, onSaved }) => {
  const navigate = useNavigate();
  const [versions, setVersions] = useState(undefined);
  const [scope, setScope] = useState("VACANCY");
  const [versionId, setVersionId] = useState("");
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const typeLabel = VACANCY_TYPE_LABELS[vacancy.vacancyType] || vacancy.vacancyType;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await getPayStructuresAPI();
        const s = (list || []).find((x) => x.vacancyType === vacancy.vacancyType);
        const vs = s ? await getPayStructureVersionsAPI(s.id) : [];
        // Only ACTIVE versions newer than the vacancy's last period.
        const newer = (vs || []).filter((v) => v.state === "ACTIVE" && v.versionNo > last.versionNo).sort((a, b) => a.versionNo - b.versionNo);
        if (!alive) return;
        setVersions(newer);
        if (newer[0]) setVersionId(newer[0].versionId);
      } catch (e) {
        if (alive) {
          setVersions([]);
          showApiError(e, "Could not load the Pay Structure versions");
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [vacancy.vacancyType, last.versionNo]);

  const picked = (versions || []).find((v) => v.versionId === versionId);
  // From tomorrow, after the latest period starts, and not before the version's own start.
  const minDate = useMemo(() => {
    let m = tomorrow();
    if (picked?.effectiveFrom) m = latestOf(m, picked.effectiveFrom);
    return latestOf(m, addDays(last.effectiveFrom, 1));
  }, [picked, last.effectiveFrom]);
  useEffect(() => {
    setDate((d) => (!d || d < minDate ? latestOf(minDate, addDays(todayISO(), 14)) : d));
    setPreview(null);
  }, [minDate]);

  const body = (withReason) => ({
    scope,
    ...(scope === "VACANCY" ? { vacancyId: vacancy.id } : {}),
    payStructureVersionId: versionId,
    effectiveFrom: date,
    ...(withReason ? { reason } : {}),
  });
  const run = async (save) => {
    setBusy(true);
    try {
      if (save) {
        const res = await movePayTermsAPI(body(true));
        afterSave(res, `Moved ${res.changed} ${res.changed === 1 ? "vacancy" : "vacancies"} to ${typeLabel} v${picked?.versionNo} from ${fmtDate(res.effectiveFrom)}${res.skipped ? ` (${res.skipped} skipped)` : ""}.`);
        onSaved();
        onClose();
      } else setPreview(await previewMovePayTermsAPI(body(false)));
    } catch (e) {
      setPreview(null);
      showApiError(e, apiError(e).code === "CONFLICT" ? "The pay terms changed: preview again" : save ? "Could not save the move" : "Could not preview the move");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="xl"
      icon={ArrowRightLeft}
      title="Move to a newer version"
      subtitle="Only the Pay Structure version and the company values change, from the date. Days before it keep the old terms."
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <PrimaryButton tone="outline" disabled={busy || !versionId || !date} onClick={() => run(false)}>
            Preview impact
          </PrimaryButton>
          <SubmitButton busy={busy} disabled={!versionId || !date} onClick={() => run(true)}>
            Move
          </SubmitButton>
        </ModalFooter>
      }
    >
      {versions === undefined ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        </div>
      ) : versions.length === 0 ? (
        <Notice tone="warning">
          There is no newer <b>active</b> {typeLabel} version yet. In Payroll Setup → Pay Structures, open the {typeLabel} type and activate the draft first.
          <button className="block mt-2 text-blue-700 underline text-sm" onClick={() => navigate("/admin/payroll-setup/pay-structures")}>
            Go to Pay Structures
          </button>
        </Notice>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            A value the company really chose stays where the new version still allows it; otherwise the new version's default applies. The date must be tomorrow or later, after this vacancy's latest period starts ({fmtDate(last.effectiveFrom)}), and not before the version's own start.
          </p>
          <Field label="Which vacancies?">
            <div className="flex flex-col gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" checked={scope === "VACANCY"} onChange={() => { setScope("VACANCY"); setPreview(null); }} /> Only this vacancy ({vacancy.vacancyCode || "VACANCY"})
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={scope === "TYPE"} onChange={() => { setScope("TYPE"); setPreview(null); }} /> Every running {typeLabel} vacancy, with or without workers (TYPE)
              </label>
            </div>
          </Field>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Move to" required>
              <SelectInput value={versionId} onChange={(e) => setVersionId(e.target.value)} options={versions.map((v) => ({ value: v.versionId, label: `${typeLabel} v${v.versionNo} (from ${fmtDate(v.effectiveFrom)})` }))} />
            </Field>
            <Field label="From (the first day of the new terms)" required>
              <TextInput type="date" min={minDate} value={date} onChange={(e) => { setDate(e.target.value); setPreview(null); }} />
            </Field>
          </div>
          <Field label="Reason" hint="Needed to save, not to preview. Saved with the change; never emailed.">
            <TextArea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {preview && <PayChangePreview p={preview} />}
        </div>
      )}
    </Modal>
  );
};

// ---- Break a lock ----------------------------------------------------------------------------------------------------------------------
const BreakLockDialog = ({ vacancy, last, onClose, onSaved }) => {
  const breakable = (last.values || []).filter((v) => v.breakable);
  const [date, setDate] = useState(latestOf(tomorrow(), addDays(last.effectiveFrom, 1)) > addDays(todayISO(), 7) ? latestOf(tomorrow(), addDays(last.effectiveFrom, 1)) : addDays(todayISO(), 7));
  const [reason, setReason] = useState("");
  const [edits, setEdits] = useState(() => Object.fromEntries(breakable.map((v) => [v.componentId, { value: String(v.value), hours: v.startsAfterMin != null ? String(v.startsAfterHours ?? "") : "" }])));
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const minDate = latestOf(tomorrow(), addDays(last.effectiveFrom, 1));

  const changed = breakable.filter((v) => {
    const e = edits[v.componentId];
    return e && (Number(e.value) !== Number(v.value) || (v.startsAfterMin != null && e.hours !== "" && Number(e.hours) !== Number(v.startsAfterHours)));
  });
  const body = (withReason) => ({
    effectiveFrom: date,
    ...(withReason ? { reason } : {}),
    values: changed.map((v) => {
      const e = edits[v.componentId];
      return { componentId: v.componentId, value: Number(e.value), ...(v.startsAfterMin != null && e.hours !== "" ? { startsAfterHours: Number(e.hours) } : {}) };
    }),
  });
  const run = async (save) => {
    if (!changed.length) return Swal.fire({ icon: "info", title: "Nothing changed", text: "Change at least one value first." });
    setBusy(true);
    try {
      if (save) {
        const res = await breakLockAPI(vacancy.id, body(true));
        afterSave(res, `Lock broken from ${fmtDate(res.effectiveFrom)}.`);
        onSaved();
        onClose();
      } else setPreview(await previewBreakLockAPI(vacancy.id, body(false)));
    } catch (e) {
      setPreview(null);
      showApiError(e, apiError(e).code === "CONFLICT" ? "The pay terms changed: preview again" : save ? "Could not break the lock" : "Could not preview the lock break");
    } finally {
      setBusy(false);
    }
  };
  const setE = (id, patch) => {
    setEdits((p) => ({ ...p, [id]: { ...p[id], ...patch } }));
    setPreview(null);
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="xl"
      icon={LockOpen}
      title="Break a lock"
      subtitle="Sets company values of this one vacancy on its own version, inside the version's company limits, from a date."
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <PrimaryButton tone="outline" disabled={busy} onClick={() => run(false)}>
            Preview impact
          </PrimaryButton>
          <SubmitButton tone="red" busy={busy} onClick={() => run(true)}>
            Break the lock
          </SubmitButton>
        </ModalFooter>
      }
    >
      {breakable.length === 0 ? (
        <Notice tone="warning">No value of this vacancy can be broken: its Pay Structure version fixes every value.</Notice>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Only values the company may choose are offered (never a fixed value or Festival Pay). To go outside the limits, activate a new Pay Structure version and move the vacancy. Company owners are emailed; the vacancy's workers are recorded, not messaged yet.
          </p>
          <div className="space-y-3">
            {breakable.map((v) => {
              const e = edits[v.componentId] || {};
              return (
                <div key={v.componentId} className="rounded-xl border border-slate-200 p-3">
                  <p className="text-sm font-medium text-slate-800">
                    {v.name} <span className="text-xs font-normal text-slate-400">{v.unitLabel}</span>
                  </p>
                  <p className="text-xs text-slate-500 mb-2">
                    Now {fmtv(v.value)} · company limits {fmtv(v.companyMin)} – {fmtv(v.companyMax)}
                    {v.startsAfterMin != null ? ` · starts after ${v.startsAfterHours ?? "—"} h (allowed ${v.startsAfterMin}–${v.startsAfterMax} h)` : ""}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="New value">
                      <TextInput inputMode="decimal" value={e.value ?? ""} onChange={(ev) => /^\d*\.?\d{0,4}$/.test(ev.target.value) && setE(v.componentId, { value: ev.target.value })} />
                    </Field>
                    {v.startsAfterMin != null && (
                      <Field label="Starts after (h)">
                        <TextInput inputMode="numeric" value={e.hours ?? ""} onChange={(ev) => /^\d{0,2}$/.test(ev.target.value) && setE(v.componentId, { hours: ev.target.value })} />
                      </Field>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="From (the first day of the new values)" required>
              <TextInput type="date" min={minDate} value={date} onChange={(ev) => { setDate(ev.target.value); setPreview(null); }} />
            </Field>
          </div>
          <Field label="Reason" hint="Needed to save, not to preview. Saved with the change; never emailed.">
            <TextArea rows={2} maxLength={500} value={reason} onChange={(ev) => setReason(ev.target.value)} />
          </Field>
          {preview && <PayChangePreview p={preview} />}
        </div>
      )}
    </Modal>
  );
};

// ---- A saved change, and cancelling it --------------------------------------------------------------------------------------
const ChangeDialog = ({ changeId, onClose, onSaved }) => {
  const [c, setC] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getPayChangeAPI(changeId).then(setC).catch((e) => { showApiError(e, "Could not load the change"); onClose(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changeId]);
  const canCancel = c && c.status === "SAVED" && c.effectiveFrom > todayISO();
  const cancel = async () => {
    setBusy(true);
    try {
      const res = await cancelPayChangeAPI(changeId, reason);
      setC(res);
      toast("Pay terms change cancelled. It never took effect; the companies told about it are emailed that it is withdrawn.");
      onSaved();
      onClose();
    } catch (e) {
      showApiError(e, "Could not cancel the change");
    } finally {
      setBusy(false);
    }
  };
  const d = c?.details || {};
  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="lg"
      icon={Lock}
      title="Pay terms change"
      footer={
        <ModalFooter onCancel={onClose} cancelLabel="Close" busy={busy}>
          {canCancel && (
            <SubmitButton tone="red" busy={busy} onClick={cancel}>
              Cancel this change
            </SubmitButton>
          )}
        </ModalFooter>
      }
    >
      {!c ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <dl className="grid grid-cols-[150px_1fr] gap-y-1.5">
            <dt className="text-slate-500">What</dt>
            <dd>{c.kind === "MOVE" ? `Move to ${VACANCY_TYPE_LABELS[c.vacancyType] || c.vacancyType} v${c.versionNo} (scope ${c.scope})` : "Lock break (scope VACANCY)"}</dd>
            <dt className="text-slate-500">From</dt>
            <dd>{fmtDate(c.effectiveFrom)}</dd>
            <dt className="text-slate-500">Reason</dt>
            <dd>{c.reason}</dd>
            <dt className="text-slate-500">By</dt>
            <dd>{c.changedBy?.name} · {fmtDateTime(c.createdAt)}</dd>
            <dt className="text-slate-500">Vacancies</dt>
            <dd>{c.vacanciesChanged} changed, {c.vacanciesSkipped} skipped, {c.workersToNotify} workers to tell</dd>
            <dt className="text-slate-500">Status</dt>
            <dd>
              {c.status === "SAVED" ? <Tag cls="bg-green-100 text-green-700">Saved</Tag> : <Tag cls="bg-slate-100 text-slate-600">Cancelled</Tag>}
              {c.status === "CANCELLED" && <span className="block text-xs text-slate-500 mt-1">{fmtDateTime(c.cancelledAt)} by {c.cancelledBy?.name}: {c.cancelReason}</span>}
            </dd>
          </dl>
          {(d.changed || []).length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Changed</p>
              {d.changed.map((r) => (
                <div key={r.vacancyId} className="py-1.5 border-b border-slate-100 last:border-0">
                  <p className="text-xs font-medium">{r.vacancyCode}: v{r.fromVersionNo} → v{r.toVersionNo}, {r.workers} workers</p>
                  {(r.valueChanges || []).map((v) => (
                    <ValueChange key={v.componentId} c={v} />
                  ))}
                  {(r.warnings || []).map((w, i) => (
                    <p key={i} className="text-xs text-amber-700">{w}</p>
                  ))}
                </div>
              ))}
            </div>
          )}
          {(d.skipped || []).length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Skipped</p>
              {d.skipped.map((r) => (
                <p key={r.vacancyId} className="text-xs text-slate-600">{r.vacancyCode}: {r.text}</p>
              ))}
            </div>
          )}
          {canCancel && (
            <Field label="Why cancel it?" required hint="Its periods are deleted (the date is still ahead) and the change stays, Cancelled. The companies told about it are emailed that it is withdrawn.">
              <TextArea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}
          {c.status === "SAVED" && !canCancel && <p className="text-xs text-slate-500">It has started, so it can't be cancelled: make a new change instead.</p>}
        </div>
      )}
    </Modal>
  );
};

// ---- The card ---------------------------------------------------------------------------------------------------------------------------
const PayTermsCard = ({ vacancy, payTerms, onChanged }) => {
  const { isSuperAdmin } = useEntityNames({});
  const [dialog, setDialog] = useState(null); // { type: move | break | change | quote, ... }
  const periods = payTerms?.periods || [];
  const last = periods[periods.length - 1];
  const typeLabel = VACANCY_TYPE_LABELS[vacancy.vacancyType] || vacancy.vacancyType;

  return (
    <Card title="Pay Terms" icon={<Lock className="text-cyan-500" />}>
      {payTerms === undefined ? (
        <div className="flex justify-center py-4">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        </div>
      ) : payTerms === null ? (
        <EmptyState icon={Lock} text="No pay terms yet: the vacancy isn't published. Publishing locks them." />
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-slate-600">
            Locked when the vacancy was published: the Pay Structure version, the complete values and the quote. A later Pay Structure change never touches it by itself; only a Super Admin's move or lock break does, from tomorrow or later.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">From</th>
                  <th className="pr-3">To</th>
                  <th className="pr-3">Status</th>
                  <th className="pr-3">Version</th>
                  <th className="pr-3">Why</th>
                  <th className="pr-3">Reason</th>
                  <th className="pr-3">By</th>
                  <th>Saved quote</th>
                </tr>
              </thead>
              <tbody>
                {periods.map((per) => {
                  const backfilled = per.quoteSnapshot?.backfilled;
                  const [sl, sc] = STATUS_TAG[per.status] || [per.status, "bg-slate-100 text-slate-600"];
                  return (
                    <tr key={per.id} className="border-t border-slate-100 align-top">
                      <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(per.effectiveFrom)}</td>
                      <td className="pr-3 whitespace-nowrap">{per.effectiveTo ? fmtDate(per.effectiveTo) : <span className="text-slate-400">—</span>}</td>
                      <td className="pr-3">{per.status ? <Tag cls={sc}>{sl}</Tag> : null}</td>
                      <td className="pr-3 whitespace-nowrap">{typeLabel} v{per.versionNo}</td>
                      <td className="pr-3">
                        {CHANGE_KIND[per.changeKind] || per.changeKind}
                        {per.changeId && isSuperAdmin && (
                          <button onClick={() => setDialog({ type: "change", id: per.changeId })} className="block text-xs text-blue-700 hover:underline">
                            View change
                          </button>
                        )}
                      </td>
                      <td className="pr-3 max-w-[220px]">{per.reason || <span className="text-slate-400">—</span>}</td>
                      <td className="pr-3 whitespace-nowrap">{per.changedBy?.name || "—"}</td>
                      <td>
                        {backfilled ? (
                          <span className="text-xs text-slate-400">Backfilled at migration: no quote</span>
                        ) : per.quoteSnapshot ? (
                          <button onClick={() => setDialog({ type: "quote", period: per })} className="flex items-center gap-1 text-xs text-blue-700 hover:underline">
                            <Eye size={13} /> View
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {periods[0]?.quoteSnapshot?.backfilled && (
            <p className="text-xs text-slate-500">
              The first period was backfilled when pay terms were introduced, with the Pay Structure's default values. It starts on the vacancy's first day (the earliest of its start date, its first attendance day and its publish day), so it can start before the vacancy was published.
            </p>
          )}

          {last && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Values in the latest period</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase text-slate-500">
                      <th className="py-2 pr-3">Component</th>
                      <th className="pr-3">Value</th>
                      <th className="pr-3">Overtime starts after</th>
                      <th className="pr-3">Company limits</th>
                      <th>Lock break</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(last.values || []).map((x) => (
                      <tr key={x.componentId} className="border-t border-slate-100">
                        <td className="py-1.5 pr-3">{x.name || <span className="text-slate-400">(missing component)</span>}</td>
                        <td className="pr-3">
                          {fmtv(x.value)} <span className="text-slate-400">{x.unitLabel}</span>
                        </td>
                        <td className="pr-3">{x.startsAfterHours != null ? `${x.startsAfterHours} h` : <span className="text-slate-400">—</span>}</td>
                        <td className="pr-3">
                          {x.companyMin == null || x.companyMax == null
                            ? <span className="text-slate-400">—</span>
                            : `${x.companyMin === x.companyMax ? `Fixed at ${fmtv(x.companyMin)}` : `${fmtv(x.companyMin)} – ${fmtv(x.companyMax)}`}${x.startsAfterMin != null ? ` · starts after ${x.startsAfterMin}–${x.startsAfterMax} h` : ""}`}
                        </td>
                        <td>{x.breakable ? "Can be broken" : <span className="text-slate-400">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-400 mt-2">Published {fmtDateTime(vacancy.publishedAt)}. The locked terms are what payroll and attendance use from then on.</p>
            </div>
          )}

          {isSuperAdmin && last && vacancy.status === "PUBLISHED" && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 max-w-xl">
                  <p className="text-sm font-semibold text-slate-800">Change the pay terms</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Super Admin only. A change starts tomorrow or later and adds a period: only the Pay Structure version and the company values change, never the pay rate or another vacancy field. Preview it first. A saved change can be cancelled before its date (View change).
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <PrimaryButton tone="outline" icon={LockOpen} onClick={() => setDialog({ type: "break" })}>
                    Break a lock…
                  </PrimaryButton>
                  <PrimaryButton icon={ArrowRightLeft} onClick={() => setDialog({ type: "move" })}>
                    Move to a newer version…
                  </PrimaryButton>
                </div>
              </div>
            </div>
          )}

          {dialog?.type === "move" && <MoveDialog vacancy={vacancy} last={last} onClose={() => setDialog(null)} onSaved={onChanged} />}
          {dialog?.type === "break" && <BreakLockDialog vacancy={vacancy} last={last} onClose={() => setDialog(null)} onSaved={onChanged} />}
          {dialog?.type === "change" && <ChangeDialog changeId={dialog.id} onClose={() => setDialog(null)} onSaved={onChanged} />}
          {dialog?.type === "quote" && (
            <Modal open onClose={() => setDialog(null)} size="lg" icon={Lock} title={dialog.period.changeKind === "PUBLISH" ? "Quote saved at publish" : "Quote saved with this change"} subtitle="Shown exactly as it was saved; never worked out again." footer={<ModalFooter onCancel={() => setDialog(null)} cancelLabel="Close" />}>
              <QuotePanel quote={dialog.period.quoteSnapshot} />
            </Modal>
          )}
        </div>
      )}
    </Card>
  );
};

export default PayTermsCard;
