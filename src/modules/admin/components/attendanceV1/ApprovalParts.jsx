"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Lock, XCircle } from "lucide-react";
import { approveAttendanceRequestAPI, rejectAttendanceRequestAPI } from "../../../../api/adminV1/attendanceAPI";
import { APPROVAL_STATUS_META, APPROVAL_SUBJECT_META, TOKENS, fmtDateTime, fromLocalInput, toLocalInput } from "../../utils/engineMeta";
import { Field, Modal, ModalFooter, Notice, SubmitButton, TextArea, TextInput, showApiError, toast } from "../engine/ui";

// Shared bits of the approvals model (docs/attendance-api.md §2.2, §3.8): the
// per-day chips, the credited lock and the approve / reject dialogs that the
// queue, the day view, the daily report and the register all reuse.

export const approvalOf = (approvals, subject) => (approvals || []).find((a) => a.subject === subject);
export const isSystemDecision = (a) => a?.decidedBy?.userType === "SYSTEM";

// The server's own "who": "System" for SYSTEM_APPROVED, else the admin's name.
export const decidedByName = (a) => (isSystemDecision(a) ? "System" : a?.decidedBy?.name || "—");

// One small badge per current decision: "{subject}: {status}".
export const ApprovalChips = ({ approvals, only, exclude }) => {
  const list = (approvals || []).filter((a) => (!only || only.includes(a.subject)) && (!exclude || !exclude.includes(a.subject)));
  if (!list.length) return <span className="text-gray-400">—</span>;
  return (
    <div className="flex flex-col gap-1">
      {list.map((a) => {
        const st = APPROVAL_STATUS_META[a.status];
        const Icon = st?.icon;
        return (
          <span
            key={a.id}
            title={a.status === "SYSTEM_APPROVED" ? "Approved by the system (billing day)" : st?.hint || st?.label}
            className={`inline-flex items-center gap-1 w-fit rounded-full border text-[11px] px-2 py-0.5 font-medium whitespace-nowrap ${TOKENS[st?.token || "neutral"]}`}
          >
            {Icon && <Icon size={11} />}
            {APPROVAL_SUBJECT_META[a.subject]?.label || a.subject}: {st?.label || a.status}
            {a.overdue && <span className="ml-1 text-[10px] uppercase text-red-600">Overdue</span>}
          </span>
        );
      })}
    </div>
  );
};

// A credited day's attendance is locked; any change is a correction request.
export const CreditedBadge = ({ credited }) =>
  credited ? (
    <span
      title="Credited to payroll — attendance is locked. Overtime or week-off work still waiting can be decided; anything else needs a correction."
      className={`inline-flex items-center gap-1 w-fit rounded-full border text-[11px] px-2 py-0.5 font-medium ${TOKENS.neutral}`}
    >
      <Lock size={11} /> Credited
    </span>
  ) : null;

// Short "what was asked" line for a queue row (display only).
export const askedText = (item) => {
  const a = item.approval;
  switch (a.subject) {
    case "OVERTIME":
      return a.requestedMinutes != null ? `${a.requestedMinutes} min overtime` : "Overtime";
    case "UNITS":
      return a.requestedUnits != null ? `${a.requestedUnits} units` : "Units";
    case "MANUAL_ENTRY":
      return `${fmtDateTime(a.enteredCheckInAt)} → ${a.enteredCheckOutAt ? fmtDateTime(a.enteredCheckOutAt) : "no check-out yet"}`;
    case "FORGOTTEN_CHECKOUT":
      return `Check-out pre-filled at ${fmtDateTime(item.checkOutAt)}`;
    case "LATE_ARRIVAL":
      return `Checked in ${fmtDateTime(item.checkInAt)}`;
    case "NORMAL_DAY":
      return `Day ${fmtDateTime(item.checkInAt)} → ${item.checkOutAt ? fmtDateTime(item.checkOutAt) : "—"}`;
    case "WEEK_OFF_WORK":
      return "Worked on a week-off";
    case "CORRECTION":
      return item.correction?.reason || "Correction request";
    default:
      return "—";
  }
};

// ---- Approve --------------------------------------------------------------------------------
// item: AttendanceApprovalQueueItemResponse. CORRECTION is approved from its own
// review dialog (it needs the checker's preview fingerprint), never from here.
export const ApproveDialog = ({ item, open, onClose, onDone }) => {
  const [value, setValue] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const a = item?.approval;

  useEffect(() => {
    if (!open || !a) return;
    setError(null);
    if (a.subject === "OVERTIME") setValue(String(a.requestedMinutes ?? ""));
    else if (a.subject === "UNITS") setValue(String(a.requestedUnits ?? ""));
    else if (a.subject === "FORGOTTEN_CHECKOUT") setValue(toLocalInput(item.checkOutAt));
    else setValue("");
  }, [open, a, item]);

  if (!item || !a) return null;
  const subjectLabel = APPROVAL_SUBJECT_META[a.subject]?.label || a.subject;
  const forgotten = a.subject === "FORGOTTEN_CHECKOUT";

  const submit = async () => {
    // Only send a body for the subjects that take one, and only when it differs.
    let body;
    if (a.subject === "OVERTIME") {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n > a.requestedMinutes) return setError(`Enter whole minutes from 1 to ${a.requestedMinutes}`);
      if (n !== a.requestedMinutes) body = { approvedMinutes: n };
    } else if (a.subject === "UNITS") {
      if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return setError("Up to 8 digits and 2 decimals");
      const n = Number(value);
      if (n > a.requestedUnits) return setError(`Can't be more than the ${a.requestedUnits} recorded`);
      if (n !== Number(a.requestedUnits)) body = { approvedUnits: n };
    } else if (forgotten) {
      if (value && value !== toLocalInput(item.checkOutAt)) {
        if (item.checkInAt && value < toLocalInput(item.checkInAt)) return setError("Check-out can't be before check-in");
        if (value > toLocalInput(item.checkOutAt)) return setError("A forgotten check-out can only move earlier than the pre-filled time");
        body = { checkOutAt: fromLocalInput(value) }; // UTC instant
      }
    }
    setBusy(true);
    try {
      await approveAttendanceRequestAPI(a.id, body);
      toast("Approved");
      onDone?.();
      onClose();
    } catch (err) {
      showApiError(err, "Could not approve");
      // Someone else may have decided it meanwhile, or the day got credited: refresh.
      onDone?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      icon={CheckCircle2}
      iconTone="bg-green-100 text-green-600"
      title={`Approve ${subjectLabel.toLowerCase()}`}
      subtitle={`${item.workerName} · ${item.attendanceDate}`}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton tone="green" busy={busy} onClick={submit}>
            Approve
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        {a.subject === "OVERTIME" && (
          <Field label="Minutes to approve" error={error} hint={`${a.requestedMinutes} min were recorded. Leave as is to approve them all; to pay none, reject instead.`}>
            <TextInput inputMode="numeric" value={value} onChange={(e) => /^\d*$/.test(e.target.value) && (setValue(e.target.value), setError(null))} error={error} />
          </Field>
        )}
        {a.subject === "UNITS" && (
          <Field label="Units to approve" error={error} hint={`${a.requestedUnits} units were recorded. Leave as is to approve them all; a lower figure pays fewer.`}>
            <TextInput inputMode="decimal" value={value} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && (setValue(e.target.value), setError(null))} error={error} />
          </Field>
        )}
        {forgotten && (
          <Field
            label="Real check-out time (optional)"
            error={error}
            hint="Pre-filled from the shift end. It can only move earlier, to when the worker really left."
          >
            <TextInput
              type="datetime-local"
              value={value}
              min={toLocalInput(item.checkInAt) || undefined}
              max={toLocalInput(item.checkOutAt) || undefined}
              onChange={(e) => (setValue(e.target.value), setError(null))}
              error={error}
            />
          </Field>
        )}
        {!["OVERTIME", "UNITS", "FORGOTTEN_CHECKOUT"].includes(a.subject) && <p className="text-sm text-slate-600">It will be approved exactly as it stands.</p>}
        <Notice tone="info">A decided request never changes again. A forgotten check-out can't be rejected, only approved.</Notice>
      </div>
    </Modal>
  );
};

// ---- Reject ---------------------------------------------------------------------------------
export const RejectDialog = ({ item, open, onClose, onDone }) => {
  const [reason, setReason] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setReason("");
      setError(null);
    }
  }, [open]);
  if (!item) return null;
  const a = item.approval;

  const submit = async () => {
    const r = reason.trim();
    if (!r) return setError("A reason is required");
    if (r.length > 500) return setError("At most 500 characters");
    setBusy(true);
    try {
      await rejectAttendanceRequestAPI(a.id, r);
      toast("Rejected");
      onDone?.();
      onClose();
    } catch (err) {
      showApiError(err, "Could not reject");
      onDone?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      icon={XCircle}
      iconTone="bg-red-100 text-red-600"
      title={`Reject ${(APPROVAL_SUBJECT_META[a.subject]?.label || a.subject).toLowerCase()}`}
      subtitle={`${item.workerName} · ${item.attendanceDate}`}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton tone="red" busy={busy} onClick={submit}>
            Reject
          </SubmitButton>
        </ModalFooter>
      }
    >
      <Field label="Reason" required error={error} hint={`${reason.trim().length}/500 — the reason stays on the request.`}>
        <TextArea value={reason} maxLength={600} onChange={(e) => (setReason(e.target.value), setError(null))} error={error} />
      </Field>
    </Modal>
  );
};
