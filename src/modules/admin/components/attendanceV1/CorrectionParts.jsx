"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import {
  approveAttendanceRequestAPI,
  getAttendanceSettingAPI,
  getCorrectionPreviewAPI,
  previewAttendanceCorrectionAPI,
  submitAttendanceCorrectionAPI,
} from "../../../../api/adminV1/attendanceAPI";
import { apiError } from "../../../../api/javaApi";
import { ATTENDANCE_STATUS_META, CREDIT_STATUS_META, CREDIT_TYPE_META, RELEASE_KIND_META, fmtDate, fmtDateTime, fmtMonth, fromLocalInput, metaLabel, money, toLocalInput } from "../../utils/engineMeta";
import { Field, Modal, ModalFooter, Notice, StatusBadge, SubmitButton, TextArea, TextInput, Toggle, showApiError, toast } from "../engine/ui";

// The correction flow (docs/attendance-api.md §4.8): a credited day changes only through a request.
// Every figure comes from the server's preview; nothing here adds money.

const p6 = (v) => money(v, { precise: true });

const Facts = ({ label, f, units }) =>
  !f ? null : (
    <div className="rounded-lg border border-slate-200 p-3 text-sm space-y-0.5">
      <p className="text-xs uppercase font-semibold text-slate-500">{label}</p>
      <p>{f.status ? <StatusBadge meta={ATTENDANCE_STATUS_META} value={f.status} size="sm" /> : f.absent ? "Absent" : "—"}</p>
      {f.checkInAt && <p>In {fmtDateTime(f.checkInAt)}</p>}
      {f.checkOutAt && <p>Out {fmtDateTime(f.checkOutAt)}</p>}
      {f.units != null && <p>{f.units} units</p>}
      {f.overtimeMinutes != null && <p>Overtime {f.overtimeMinutes} min</p>}
    </div>
  );

// The preview of both the maker (before submit) and the checker (before approve).
export const CorrectionPreviewView = ({ pv }) => {
  if (!pv) return null;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Facts label={`The day as it is (${pv.dayAgeDays} day(s) ago)`} f={pv.prior} />
        <Facts label="The day corrected" f={pv.corrected} />
      </div>
      {(pv.notCorrected || []).map((n, i) => (
        <Notice key={i} tone="warning">
          {n}
        </Notice>
      ))}
      {(pv.newCreditTypes || []).length > 0 && (
        <Notice tone="info">
          The corrected day needs new pay: {pv.newCreditTypes.map((t) => metaLabel(CREDIT_TYPE_META, t)).join(", ")}. Payroll makes it after the approval, so it isn't in the amounts below, and a correction like this is never self-approved.
        </Notice>
      )}
      {(pv.corrections || []).length === 0 ? (
        <Notice tone="neutral">No pay changes.</Notice>
      ) : (
        <div className="rounded-xl border border-slate-200 p-3">
          <p className="text-sm font-medium text-slate-700 mb-2">Pay changes</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1 pr-3 font-medium">Credit</th>
                  <th className="py-1 pr-3 font-medium">Paid in</th>
                  <th className="py-1 pr-3 font-medium">Status</th>
                  <th className="py-1 pr-3 font-medium text-right">Gross</th>
                  <th className="py-1 pr-3 font-medium text-right">Worker statutory</th>
                  <th className="py-1 font-medium text-right">Net</th>
                </tr>
              </thead>
              <tbody>
                {pv.corrections.map((c, i) => (
                  <tr key={i} className="border-t border-slate-100 align-top">
                    <td className="py-1 pr-3">{metaLabel(CREDIT_TYPE_META, c.creditType)}</td>
                    <td className="py-1 pr-3">{fmtMonth(c.payrollMonth)}</td>
                    <td className="py-1 pr-3">
                      <StatusBadge meta={CREDIT_STATUS_META} value={c.status} size="sm" />
                      {c.releaseKind && <span className="block text-[10px] text-slate-400">{metaLabel(RELEASE_KIND_META, c.releaseKind)}</span>}
                    </td>
                    <td className="py-1 pr-3 text-right font-mono">{p6(c.grossChange)}</td>
                    <td className="py-1 pr-3 text-right font-mono">{p6(c.workerStatutoryChange)}</td>
                    <td className={`py-1 text-right font-mono ${Number(c.netChange) < 0 ? "text-red-600" : ""}`}>
                      {p6(c.netChange)}
                      {(c.warnings || []).map((w, j) => (
                        <span key={j} className="block text-[10px] text-amber-700 font-sans">
                          {w}
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm mt-2">
            Total: gross <b className="font-mono">{p6(pv.grossChange)}</b> · net <b className="font-mono">{p6(pv.netChange)}</b>
            {(pv.paidInMonths || []).length > 0 && <span className="text-slate-500"> · paid in {pv.paidInMonths.map(fmtMonth).join(", ")}</span>}
          </p>
          <p className="text-[11px] text-slate-400">A negative change is pay already paid that is owed back ("to recover"). No money moves until the wallet exists.</p>
        </div>
      )}
      {pv.selfApproval && (
        <Notice tone={pv.selfApproval.willSelfApprove ? "info" : "neutral"}>
          {pv.selfApproval.willSelfApprove ? "Submitting approves it at once (no other admin can approve it, and the change is within the limit)." : pv.selfApproval.waitsBecause || "A different admin must approve it."}
        </Notice>
      )}
    </div>
  );
};

// ---- Maker: correct a credited day -------------------------------------------------------------------------
// row: { vacancyApplicationId, attendanceDate, checkInAt, checkOutAt, overtimeMinutes?, unitsCompleted?, workerName }
export const CorrectDayDialog = ({ open, row, companyId, onClose, onDone }) => {
  const [absent, setAbsent] = useState(false);
  const [inAt, setInAt] = useState("");
  const [outAt, setOutAt] = useState("");
  const [units, setUnits] = useState("");
  const [minutes, setMinutes] = useState("");
  const [manualOvertime, setManualOvertime] = useState(null); // null = unknown
  const [reason, setReason] = useState("");
  const [pv, setPv] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!open || !row) return;
    setAbsent(false);
    setInAt(toLocalInput(row.checkInAt));
    setOutAt(toLocalInput(row.checkOutAt));
    setUnits(row.unitsCompleted != null ? String(row.unitsCompleted) : "");
    setMinutes(row.overtimeMinutes ? String(row.overtimeMinutes) : "");
    setReason("");
    setPv(null);
    setErrors({});
    setManualOvertime(null);
    if (companyId) {
      getAttendanceSettingAPI(companyId)
        .then((s) => setManualOvertime(s?.overtimeApprovalMode === "MANUAL"))
        .catch(() => setManualOvertime(null));
    }
  }, [open, row, companyId]);
  if (!row) return null;

  const pieceRate = row.unitsCompleted != null;
  const body = () => ({
    reason: reason.trim(),
    ...(absent
      ? { absent: true }
      : {
          checkInAt: fromLocalInput(inAt),
          checkOutAt: fromLocalInput(outAt),
          ...(pieceRate && units !== "" ? { unitsCompleted: Number(units) } : {}),
          // Overtime minutes only in Manual overtime mode (in Auto mode the server refuses them).
          ...(manualOvertime ? { overtimeMinutes: minutes === "" ? 0 : Number(minutes) } : {}),
        }),
  });
  const edited = () => setPv(null);
  const handle = (e, title) => {
    const err = apiError(e);
    setErrors(err.fieldErrors || {});
    showApiError(e, title);
    return err;
  };

  const preview = async () => {
    if (!reason.trim()) return setErrors({ reason: "A reason is required" });
    if (!absent && (!inAt || !outAt)) return setErrors({ checkInAt: !inAt ? "Required" : undefined, checkOutAt: !outAt ? "Required" : undefined });
    setBusy("preview");
    setErrors({});
    try {
      setPv(await previewAttendanceCorrectionAPI(row.vacancyApplicationId, row.attendanceDate, body()));
    } catch (e) {
      setPv(null);
      handle(e, "Could not preview the correction");
    } finally {
      setBusy(null);
    }
  };
  const submit = async () => {
    setBusy("submit");
    try {
      const item = await submitAttendanceCorrectionAPI(row.vacancyApplicationId, row.attendanceDate, { ...body(), fingerprint: pv.fingerprint });
      const posted = item?.correction?.posted;
      toast(posted ? "Correction approved and posted" : "Correction submitted: a different admin must approve it");
      onDone?.(item);
      window.dispatchEvent(new Event("atw:approvals-changed"));
      onClose();
    } catch (e) {
      const err = handle(e, err409(e) ? "The amounts changed" : "Could not submit the correction");
      if (err.code === "CONFLICT") setPv(null); // preview again, never an automatic retry
    } finally {
      setBusy(null);
    }
  };
  const err409 = (e) => apiError(e).code === "CONFLICT";

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={!!busy}
      size="xl"
      icon={RotateCcw}
      iconTone="bg-orange-100 text-orange-600"
      title="Correct this day"
      subtitle={`${row.workerName || "Worker"} · ${fmtDate(row.attendanceDate)} · already credited to payroll`}
      footer={
        <ModalFooter onCancel={onClose} busy={!!busy}>
          <SubmitButton tone="outline" busy={busy === "preview"} onClick={preview}>
            {pv ? "Preview again" : "Preview the pay change"}
          </SubmitButton>
          {pv && (
            <SubmitButton busy={busy === "submit"} onClick={submit}>
              Submit correction
            </SubmitButton>
          )}
        </ModalFooter>
      }
    >
      <div className="space-y-5">
        <Notice tone="info" icon={AlertTriangle}>
          The day stays paid as it is until a different admin approves the correction. A face-verified time can't change, and a day with a face-verified punch can't become absent. Times are India time.
        </Notice>
        <Toggle checked={absent} onChange={(v) => (setAbsent(v), edited())} label="The day was not worked (mark absent)" hint="Removes the times, units and overtime of the day." />
        {!absent && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Check-in" required error={errors.checkInAt}>
              <TextInput type="datetime-local" value={inAt} onChange={(e) => (setInAt(e.target.value), edited())} error={errors.checkInAt} />
            </Field>
            <Field label="Check-out" required error={errors.checkOutAt}>
              <TextInput type="datetime-local" min={inAt || undefined} value={outAt} onChange={(e) => (setOutAt(e.target.value), edited())} error={errors.checkOutAt} />
            </Field>
            {pieceRate && (
              <Field label="Units completed" error={errors.unitsCompleted} hint="Leave as is to keep the approved units.">
                <TextInput inputMode="decimal" value={units} onChange={(e) => /^\d{0,8}\.?\d{0,2}$/.test(e.target.value) && (setUnits(e.target.value), edited())} error={errors.unitsCompleted} />
              </Field>
            )}
            {!companyId && (
              <div className="flex items-end pb-2">
                <Toggle checked={!!manualOvertime} onChange={(v) => (setManualOvertime(v), edited())} label="This company approves overtime manually" hint="Then the approved overtime minutes are sent; otherwise the times decide them." />
              </div>
            )}
            {manualOvertime && (
              <Field label="Approved overtime minutes" error={errors.overtimeMinutes} hint="Manual overtime mode: the minutes the corrected day is paid for (0 for none).">
                <TextInput inputMode="numeric" value={minutes} onChange={(e) => /^\d{0,4}$/.test(e.target.value) && (setMinutes(e.target.value), edited())} error={errors.overtimeMinutes} />
              </Field>
            )}
          </div>
        )}
        <Field label="Reason" required error={errors.reason} hint={`${reason.length}/500 — it stays on the request, the day's history and the pay slip.`}>
          <TextArea maxLength={500} value={reason} onChange={(e) => (setReason(e.target.value), edited())} error={errors.reason} />
        </Field>
        {busy === "preview" && (
          <div className="flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          </div>
        )}
        <CorrectionPreviewView pv={pv} />
      </div>
    </Modal>
  );
};

// ---- Checker: review a pending correction in the queue ------------------------------------------------------------
export const ReviewCorrectionDialog = ({ item, open, canApprove, onClose, onDone, onReject }) => {
  const [pv, setPv] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const approvalId = item?.approval?.id;
  const load = () => {
    setPv(null);
    setError(null);
    getCorrectionPreviewAPI(approvalId)
      .then(setPv)
      .catch((e) => setError(apiError(e).message));
  };
  useEffect(() => {
    if (open && approvalId) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, approvalId]);
  if (!item) return null;
  const c = item.correction;

  const approve = async () => {
    setBusy(true);
    try {
      await approveAttendanceRequestAPI(approvalId, { fingerprint: pv.fingerprint });
      toast("Correction approved and posted");
      onDone?.();
      onClose();
    } catch (e) {
      const err = apiError(e);
      showApiError(e, err.code === "CONFLICT" ? "The amounts changed" : "Could not approve");
      // 409: review again with a fresh preview — never retried automatically.
      if (err.code === "CONFLICT") load();
      else onDone?.();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="xl"
      icon={RotateCcw}
      iconTone="bg-orange-100 text-orange-600"
      title="Review the correction"
      subtitle={`${item.workerName} · ${fmtDate(item.attendanceDate)}`}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          {canApprove && (
            <SubmitButton tone="red" busy={false} disabled={busy} onClick={() => onReject(item)}>
              Reject…
            </SubmitButton>
          )}
          {canApprove && (
            <SubmitButton tone="green" busy={busy} disabled={!pv} onClick={approve}>
              <CheckCircle2 size={14} /> Approve with this preview
            </SubmitButton>
          )}
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        {c && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-sm">
            <p className="text-xs uppercase font-semibold text-slate-500">Reason (from {item.approval.requestedBy?.name || "the maker"})</p>
            <p className="text-slate-800">{c.reason}</p>
            {c.previewGrossChange != null && (
              <p className="text-xs text-slate-500 mt-1">
                The maker's preview: gross {p6(c.previewGrossChange)}, net {p6(c.previewNetChange)}. The fresh preview below is what you approve.
              </p>
            )}
          </div>
        )}
        {error ? (
          <Notice tone="danger">{error}</Notice>
        ) : !pv ? (
          <div className="flex justify-center py-6">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          </div>
        ) : (
          <CorrectionPreviewView pv={pv} />
        )}
      </div>
    </Modal>
  );
};
