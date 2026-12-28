"use client";

import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import {
  CalendarPlus,
  Camera,
  CheckCircle2,
  Clock3,
  Cpu,
  Fingerprint,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Package,
  PenLine,
  ScanFace,
  Smartphone,
  UserCheck,
} from "lucide-react";
import FaceScanner from "../../../attendance/FaceScanner";
import {
  applyLeaveAPI,
  checkInAPI,
  checkOutAPI,
  getAttendanceAPI,
  getAttendanceHistoryAPI,
  recordBulkManualAttendanceAPI,
  recordManualAttendanceAPI,
  recordUnitsAPI,
} from "../../../../api/adminV1/attendanceAPI";
import { apiError } from "../../../../api/javaApi";
import { showBulkSummary } from "../../utils/workerUtils";
import {
  APPROVAL_STATUS_META,
  APPROVAL_SUBJECT_META,
  ATTENDANCE_STATUS_META,
  ENTRY_METHOD_META,
  fmtDate,
  fmtDateTime,
  fromLocalInput,
  todayISO,
} from "../../utils/engineMeta";
import { AssignmentPicker } from "../engine/pickers";
import { ApprovalChips, CreditedBadge, decidedByName } from "./ApprovalParts";
import { Card, DetailItem, Field, MetaTag, Modal, ModalFooter, Notice, StatusBadge, SubmitButton, TextInput, showApiError } from "../engine/ui";

// ---- Manual entry (single or bulk) ---------------------------------------------------
// preset: { company, vacancy, assignmentIds } to skip the picker (from Manage Workers).
export const ManualEntryModal = ({ open, onClose, preset, bulk = false, onSaved }) => {
  const [pick, setPick] = useState(preset || {});
  const [form, setForm] = useState({ attendanceDate: todayISO(), checkIn: "", checkOut: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setPick(preset || {});
      setForm({ attendanceDate: todayISO(), checkIn: "", checkOut: "" });
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (patch) => {
    setForm((p) => ({ ...p, ...patch }));
    setErrors((p) => {
      const n = { ...p };
      Object.keys(patch).forEach((k) => delete n[k]);
      return n;
    });
  };

  const validate = () => {
    const e = {};
    if (!preset) {
      if (!pick.company) e.company = "Select a company";
      if (!pick.vacancy) e.vacancy = "Select a vacancy";
    }
    if (!pick.assignmentIds?.length) e.assignment = bulk ? "Select at least one worker" : "Select a worker";
    if (!form.attendanceDate) e.attendanceDate = "Date is required";
    else if (form.attendanceDate > todayISO()) e.attendanceDate = "Attendance can't be recorded for a future date";
    if (!form.checkIn) e.checkIn = "Check-in time is required";
    if (form.checkOut && form.checkIn && form.checkOut < form.checkIn) e.checkOut = "Check-out can't be before check-in";
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async () => {
    if (!validate()) return;
    setBusy(true);
    const base = { attendanceDate: form.attendanceDate, checkInAt: fromLocalInput(form.checkIn), checkOutAt: fromLocalInput(form.checkOut) };
    try {
      if (bulk) {
        const result = await recordBulkManualAttendanceAPI({ ...base, vacancyApplicationIds: pick.assignmentIds });
        const names = Object.fromEntries((pick.assignments || []).map((a) => [a.id, a.worker?.name]));
        showBulkSummary({ title: "Bulk Manual Entry", verb: "recorded", result, nameOf: (id) => names[id] || id, noun: ["day", "days"] });
      } else {
        const res = await recordManualAttendanceAPI({ ...base, vacancyApplicationId: pick.assignmentIds[0] });
        const entries = (res?.row?.approvals || []).filter((a) => ["MANUAL_ENTRY", "OVERTIME", "WEEK_OFF_WORK"].includes(a.subject) && a.status !== "CANCELLED");
        const allSelf = entries.length > 0 && entries.every((a) => a.status === "SELF_APPROVED");
        Swal.fire({
          icon: "success",
          title: "Attendance recorded",
          html: allSelf
            ? "Recorded and <b>self-approved</b> (no other admin could approve it)."
            : "Recorded. <b>Another admin must approve it</b> in Attendance → Approvals.",
        });
      }
      onSaved?.();
      onClose();
    } catch (error) {
      const err = apiError(error);
      if (Object.keys(err.fieldErrors).length) setErrors((p) => ({ ...p, ...err.fieldErrors }));
      showApiError(error, "Could not record attendance");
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
      icon={PenLine}
      title={bulk ? "Bulk Manual Attendance" : "Record Manual Attendance"}
      subtitle="For a day that couldn't be punched online. A manual entry always records the worker as Present."
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={submit}>
            {bulk ? `Record for ${pick.assignmentIds?.length || 0} worker(s)` : "Record Attendance"}
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-5">
        {preset ? (
          <Notice tone="neutral" icon={UserCheck}>
            {preset.label}
          </Notice>
        ) : (
          <AssignmentPicker value={pick} onChange={setPick} multiple={bulk} errors={errors} />
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="Attendance Date" required error={errors.attendanceDate}>
            <TextInput type="date" max={todayISO()} value={form.attendanceDate} onChange={(e) => set({ attendanceDate: e.target.value })} error={errors.attendanceDate} />
          </Field>
          <Field label="Check-in" required error={errors.checkIn}>
            <TextInput type="datetime-local" value={form.checkIn} onChange={(e) => set({ checkIn: e.target.value })} error={errors.checkIn} />
          </Field>
          <Field label="Check-out" error={errors.checkOut} hint="Leave empty if the shift is still ongoing.">
            <TextInput type="datetime-local" min={form.checkIn || undefined} value={form.checkOut} onChange={(e) => set({ checkOut: e.target.value })} error={errors.checkOut} />
          </Field>
        </div>
        <Notice tone="info">
          A different admin must approve it, unless nobody else holds the approve permission — then it's self-approved immediately. Re-recording a day that
          isn't credited yet replaces it. A day already credited to payroll is locked: change it with a correction request.
        </Notice>
      </div>
    </Modal>
  );
};

// ---- Face-verified online punch ---------------------------------------------------------------
const getPosition = () =>
  new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      () => resolve(null),
      { timeout: 6000, maximumAge: 60000 },
    );
  });

// assignment: a vacancy application row ({ id, worker }). kind: "check-in" | "check-out".
export const FacePunch = ({ assignment, kind, onClose, onDone }) => {
  const [coords, setCoords] = useState(null);
  useEffect(() => {
    getPosition().then(setCoords);
  }, []);
  const name = assignment?.worker?.name || "the worker";
  const handleCapture = async (blob) => {
    try {
      const call = kind === "check-in" ? checkInAPI : checkOutAPI;
      const res = await call(assignment.id, { file: blob, ...(coords || {}), mockLocation: false, deviceId: "admin-console" });
      onClose();
      const pendingList = (res.approvals || []).filter((a) => a.status === "PENDING");
      const pending = pendingList.length > 0;
      Swal.fire({
        icon: pending ? "info" : "success",
        title: kind === "check-in" ? "Checked in" : "Checked out",
        html: `<div class="text-sm text-gray-700 space-y-1">
          <p>${name} — ${fmtDate(res.attendanceDate)}</p>
          ${res.overtimeMinutes ? `<p>Overtime: <b>${res.overtimeMinutes} min</b></p>` : ""}
          ${pendingList.map((a) => `<p class="text-amber-700">Routed to approval: ${APPROVAL_SUBJECT_META[a.subject]?.label || a.subject}</p>`).join("")}
        </div>`,
      });
      onDone?.(res);
      return { success: true };
    } catch (error) {
      const err = apiError(error, "That punch couldn't be recorded. Please try again.");
      // Face mismatch / quality is retryable from the live camera; other rules aren't.
      const retryable = err.code === "NETWORK_ERROR" || /face/i.test(err.message);
      return { success: false, message: err.message, retryable };
    }
  };
  return (
    <FaceScanner
      challenge={false}
      onCapture={handleCapture}
      onClose={onClose}
      labels={{
        submitting: kind === "check-in" ? `Verifying ${name} for check-in…` : `Verifying ${name} for check-out…`,
        success: kind === "check-in" ? "Checked in ✓" : "Checked out ✓",
        failure: "Face verification failed. Please try again.",
      }}
    />
  );
};

export const confirmPunch = async (assignment, kind) =>
  (
    await Swal.fire({
      title: kind === "check-in" ? "Record check-in" : "Record check-out",
      html: `<p class="text-sm text-gray-700">Record ${kind} for <b>${String(assignment?.worker?.name || "this worker").replace(/</g, "")}</b>. The worker must be present — their live photo is 1:1 matched against their enrolled face. GPS is stored as a raw fact only.</p>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Open Camera",
      confirmButtonColor: "#2563eb",
    })
  ).isConfirmed;

// ---- PIECE_RATE units -------------------------------------------------------------------------------
export const RecordUnitsModal = ({ row, open, onClose, onSaved }) => {
  const [units, setUnits] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open && row) {
      setUnits(row.unitsCompleted != null ? String(row.unitsCompleted) : "");
      setError(null);
    }
  }, [open, row]);
  if (!row) return null;
  const submit = async () => {
    if (units === "") return setError("Enter the units completed (0 is allowed)");
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(units)) return setError("Up to 8 digits and 2 decimals");
    setBusy(true);
    try {
      const res = await recordUnitsAPI(row.id, Number(units));
      Swal.fire({
        icon: "success",
        title: "Units recorded",
        html: (res?.row?.approvals || []).find((a) => a.subject === "UNITS")?.status === "SELF_APPROVED" ? "Self-approved — no other admin can approve." : "Pending approval by a different admin, in Attendance → Approvals.",
      });
      onSaved?.();
      onClose();
    } catch (err) {
      showApiError(err, "Could not record units");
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
      icon={Package}
      title="Record Units Completed"
      subtitle={`${row.workerName} · ${fmtDate(row.attendanceDate)} · piece-rate only`}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={submit}>
            Save Units
          </SubmitButton>
        </ModalFooter>
      }
    >
      <Field label="Units Completed" required error={error} hint="Re-recording replaces the figure and sends it back for approval. Not possible once the day is credited.">
        <TextInput inputMode="decimal" value={units} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && (setUnits(e.target.value), setError(null))} error={error} placeholder="e.g. 48.5" />
      </Field>
      <p className="text-xs text-slate-500 mt-3">A day's payroll credit waits until its units are approved.</p>
    </Modal>
  );
};

// ---- Leave ------------------------------------------------------------------------------------------
export const ApplyLeaveModal = ({ open, onClose, preset, onSaved }) => {
  const [pick, setPick] = useState(preset || {});
  const [date, setDate] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setPick(preset || {});
      setDate("");
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const submit = async () => {
    const e = {};
    if (!preset) {
      if (!pick.company) e.company = "Select a company";
      if (!pick.vacancy) e.vacancy = "Select a vacancy";
    }
    if (!pick.assignmentIds?.length) e.assignment = "Select a worker";
    if (!date) e.date = "Leave date is required";
    else if (date <= todayISO()) e.date = "Leave can only be applied for a future date";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await applyLeaveAPI({ vacancyApplicationId: pick.assignmentIds[0], leaveDate: date });
      Swal.fire({ icon: "success", title: "Leave applied", text: "It's pending a decision.", timer: 1800, showConfirmButton: false });
      onSaved?.(pick.assignmentIds[0]);
      onClose();
    } catch (err) {
      showApiError(err, "Could not apply leave");
    } finally {
      setBusy(false);
    }
  };
  const minDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  })();
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      icon={CalendarPlus}
      title="Apply for Leave"
      subtitle="Recorded on the worker's behalf, for one future day."
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={submit}>
            Apply Leave
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-5">
        {preset ? (
          <Notice tone="neutral" icon={UserCheck}>
            {preset.label}
          </Notice>
        ) : (
          <AssignmentPicker value={pick} onChange={setPick} errors={errors} />
        )}
        <Field label="Leave Date" required error={errors.date}>
          <TextInput type="date" min={minDate} value={date} onChange={(e) => (setDate(e.target.value), setErrors((p) => ({ ...p, date: undefined })))} error={errors.date} />
        </Field>
        <Notice tone="warning">
          Only one application per worker per date — even a rejected one blocks re-applying for that date. Approving it doesn't by itself mark the attendance grid as
          excused; that's done by a separate close-out process.
        </Notice>
      </div>
    </Modal>
  );
};

// ---- Raw-facts detail ----------------------------------------------------------------------------------
// The day view: raw facts, every decision, the changes, and (credited) the lock with "Correct this day".
// onCorrect(row) opens the correction dialog; the day is re-read on demand because crediting runs
// in the background a moment after a day becomes final.
export const AttendanceDetailModal = ({ attendanceId, open, onClose, onCorrect }) => {
  const [a, setA] = useState(null);
  // Who decided what comes in the payload (decidedBy.name): no id -> name lookups.
  const [history, setHistory] = useState(null); // { row, recordedBy, approvalHistory[], adjustments[] }
  const refreshHistory = () =>
    getAttendanceHistoryAPI(attendanceId)
      .then(setHistory)
      .catch(() => setHistory({ approvalHistory: [], adjustments: [] }));
  useEffect(() => {
    if (!open || !attendanceId) return;
    setA(null);
    setHistory(null);
    refreshHistory();
    getAttendanceAPI(attendanceId)
      .then(setA)
      .catch((e) => {
        showApiError(e, "Could not load attendance");
        onClose();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, attendanceId]);
  const side = (prefix, label, Icon) => (
    <Card title={label} icon={<Icon className="text-blue-500" />}>
      <div className="grid grid-cols-2 gap-4">
        <DetailItem icon={<Clock3 size={16} />} label="Time" value={a[`${prefix}At`] ? fmtDateTime(a[`${prefix}At`]) : null} />
        <DetailItem
          icon={<ScanFace size={16} />}
          label="Face Verified"
          value={a[`${prefix}FaceVerified`] == null ? null : `${a[`${prefix}FaceVerified`] ? "Yes" : "No"}${a[`${prefix}FaceScore`] != null ? ` · score ${a[`${prefix}FaceScore`]}` : ""}`}
        />
        <DetailItem
          icon={<MapPin size={16} />}
          label="GPS (unvalidated)"
          value={a[`${prefix}Latitude`] != null ? `${a[`${prefix}Latitude`]}, ${a[`${prefix}Longitude`]}${a[`${prefix}MockLocation`] ? " · mock location!" : ""}` : null}
        />
        <DetailItem icon={<Smartphone size={16} />} label="Device" value={a[`${prefix}DeviceId`]} mono />
      </div>
    </Card>
  );
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      icon={Fingerprint}
      title="Attendance Record"
      subtitle={a ? fmtDate(a.attendanceDate) : undefined}
      badge={a && <StatusBadge meta={ATTENDANCE_STATUS_META} value={a.status} />}
      footer={
        <ModalFooter onCancel={onClose} cancelLabel="Close" left={a && <MetaTag meta={ENTRY_METHOD_META} value={a.entryMethod} />}>
          {a && (
            <button onClick={refreshHistory} className="px-3 py-2 text-sm text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50" title="Payroll credits a day a moment after it becomes final">
              Refresh
            </button>
          )}
          {history?.row?.credited && onCorrect && (
            <button onClick={() => (onClose(), onCorrect(history.row))} className="px-4 py-2 text-sm rounded-lg bg-orange-500 text-white hover:bg-orange-600">
              Correct this day
            </button>
          )}
        </ModalFooter>
      }
    >
      {!a ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="space-y-5">
          {history?.row?.credited && (
            <Notice tone="neutral" icon={Lock}>
              <b>Credited to payroll.</b> This day's attendance is locked. Overtime or week-off work still waiting can be decided; anything else changes only through a correction request, which a different admin approves.
            </Notice>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {side("checkIn", "Check-in", LogIn)}
            {side("checkOut", "Check-out", LogOut)}
          </div>
          <Card title="Decisions" icon={<CheckCircle2 className="text-green-500" />} right={<CreditedBadge credited={history?.row?.credited} />}>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-4">
              <DetailItem label="Current decisions" value={<ApprovalChips approvals={history?.row?.approvals ?? a.approvals} />} />
              <DetailItem label="Overtime" value={history?.row?.overtimeMinutes ? `${history.row.overtimeMinutes} min` : "None"} />
              <DetailItem label="Entered by" value={history?.recordedBy?.name || (a.entryMethod === "ONLINE_PUNCH" ? "Online punch" : "—")} />
            </div>
            {!history ? (
              <p className="text-xs text-slate-400">Loading history…</p>
            ) : history.approvalHistory?.length ? (
              <ul className="space-y-2">
                {history.approvalHistory.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center gap-2 text-sm border border-slate-100 rounded-lg px-3 py-2">
                    <StatusBadge meta={APPROVAL_STATUS_META} value={h.status} size="sm" />
                    <span className="font-medium text-slate-700">{APPROVAL_SUBJECT_META[h.subject]?.label || h.subject}</span>
                    <span className="text-xs text-slate-500">
                      asked {fmtDateTime(h.requestedAt)}
                      {h.requestedBy?.name ? ` by ${h.requestedBy.name}` : ""}
                    </span>
                    {h.decidedAt && (
                      <span className="text-xs text-slate-500">
                        · {h.status === "CANCELLED" ? "cancelled" : "decided"} {fmtDateTime(h.decidedAt)}
                        {h.status !== "CANCELLED" && ` by ${decidedByName(h)}`}
                      </span>
                    )}
                    {h.approvedMinutes != null && <span className="text-xs text-slate-500">· {h.approvedMinutes} of {h.requestedMinutes} min</span>}
                    {h.approvedUnits != null && <span className="text-xs text-slate-500">· {h.approvedUnits} of {h.requestedUnits} units</span>}
                    {h.rejectReason && <span className="text-xs text-red-600">· {h.rejectReason}</span>}
                    {h.supersededAt && <span className="text-[11px] text-slate-400">· replaced</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-400">No decisions were needed for this day.</p>
            )}
            {history?.adjustments?.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-500 uppercase mb-1">Changes</p>
                <ul className="space-y-1 text-xs text-slate-600">
                  {history.adjustments.map((j) => (
                    <li key={j.id}>
                      {j.fieldName}: {j.oldValue ?? "—"} → {j.newValue ?? "—"} · {j.changedBy?.name || "—"} · {fmtDateTime(j.createdAt)}
                      {j.reason ? ` · ${j.reason}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <Cpu size={12} /> GPS, mock-location and device are stored as raw facts — they never block a punch (no geofencing yet).
          </p>
        </div>
      )}
    </Modal>
  );
};
