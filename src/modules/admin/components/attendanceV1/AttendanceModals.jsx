"use client";

import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import {
  CalendarPlus,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Cpu,
  Fingerprint,
  Loader2,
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
  approveAttendanceAPI,
  applyLeaveAPI,
  approveUnitsAPI,
  checkInAPI,
  checkOutAPI,
  getAttendanceAPI,
  recordBulkManualAttendanceAPI,
  recordManualAttendanceAPI,
  recordUnitsAPI,
} from "../../../../api/adminV1/attendanceAPI";
import { apiError } from "../../../../api/javaApi";
import { useEntityNames } from "../../adminhooks/useEngineData";
import { showBulkSummary } from "../../utils/workerUtils";
import {
  APPROVAL_REASON_META,
  APPROVAL_STATUS_META,
  ATTENDANCE_STATUS_META,
  ENTRY_METHOD_META,
  fmtDate,
  fmtDateTime,
  fromLocalInput,
  toLocalInput,
  todayISO,
} from "../../utils/engineMeta";
import { AssignmentPicker } from "../engine/pickers";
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
        const status = res?.row?.approvalStatus;
        Swal.fire({
          icon: "success",
          title: "Attendance recorded",
          html:
            status === "SELF_APPROVED"
              ? "No other admin holds <b>attendance.approve</b>, so it was <b>self-approved</b> under your name."
              : "It's now <b>pending approval</b> by a different admin.",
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
          A different admin must approve it, unless nobody else holds the approve permission — then it's self-approved immediately. Re-recording an existing day
          corrects it and resets its approval.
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
      const pending = res.approvalStatus === "PENDING_APPROVAL";
      Swal.fire({
        icon: pending ? "info" : "success",
        title: kind === "check-in" ? "Checked in" : "Checked out",
        html: `<div class="text-sm text-gray-700 space-y-1">
          <p>${name} — ${fmtDate(res.attendanceDate)}</p>
          ${res.overtimeMinutes ? `<p>Overtime: <b>${res.overtimeMinutes} min</b></p>` : ""}
          ${pending ? `<p class="text-amber-700">Routed to approval: ${APPROVAL_REASON_META[res.approvalReason]?.label || res.approvalReason}</p>` : ""}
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

// ---- Approve (day-level) ------------------------------------------------------------------------------
// row: AttendanceReportRowResponse. Hides the action for the recorder (maker-checker).
export const ApproveAttendanceModal = ({ row, open, onClose, onSaved }) => {
  const [detail, setDetail] = useState(null);
  const [edited, setEdited] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const names = useEntityNames({ adminIds: [detail?.recordedByAdminId] });

  useEffect(() => {
    if (!open || !row) return;
    setDetail(null);
    setEdited(toLocalInput(row.checkOutAt));
    setError(null);
    getAttendanceAPI(row.id)
      .then(setDetail)
      .catch(() => setDetail({}));
  }, [open, row]);

  if (!row) return null;
  const forgotten = row.approvalReason === "FORGOTTEN_CHECKOUT";
  const recorderIsMe = detail?.recordedByAdminId && detail.recordedByAdminId === names.meId;
  const ceiling = forgotten ? toLocalInput(row.checkOutAt) : undefined;

  const submit = async () => {
    const changed = edited && edited !== toLocalInput(row.checkOutAt);
    if (changed) {
      if (row.checkInAt && edited < toLocalInput(row.checkInAt)) return setError("Check-out can't be before check-in");
      if (forgotten && edited > ceiling) return setError("A forgotten check-out can only move earlier than the scheduled shift-end");
    }
    setBusy(true);
    try {
      await approveAttendanceAPI(row.id, changed ? fromLocalInput(edited) : null);
      Swal.fire({ icon: "success", title: "Attendance approved", timer: 1500, showConfirmButton: false });
      onSaved?.();
      onClose();
    } catch (err) {
      showApiError(err, "Could not approve");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      icon={ClipboardCheck}
      iconTone="bg-green-100 text-green-600"
      title={`Approve ${row.workerName}`}
      subtitle={`${fmtDate(row.attendanceDate)} · ${APPROVAL_REASON_META[row.approvalReason]?.label || "Manual entry"}`}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          {!recorderIsMe && (
            <SubmitButton tone="green" busy={busy} disabled={!detail} onClick={submit}>
              Approve
            </SubmitButton>
          )}
        </ModalFooter>
      }
    >
      {!detail ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <DetailItem label="Check-in" value={fmtDateTime(row.checkInAt)} />
            <DetailItem label={row.checkOutPrefilled ? "Check-out (system-filled)" : "Check-out"} value={fmtDateTime(row.checkOutAt)} />
            <DetailItem label="Recorded by" value={detail.recordedByAdminId ? names.adminName(detail.recordedByAdminId) : "Online punch"} />
            <DetailItem label="Overtime" value={row.overtimeMinutes ? `${row.overtimeMinutes} min` : "None"} />
          </div>
          {recorderIsMe ? (
            <Notice tone="warning">You recorded this entry, so you can't approve it — a different admin must.</Notice>
          ) : (
            <Field
              label="Correct check-out (optional)"
              error={error}
              hint={forgotten ? "Pre-filled from the scheduled shift-end — it can only move earlier, to the real departure time." : "Leave as-is to approve exactly as recorded."}
            >
              <TextInput type="datetime-local" value={edited} max={ceiling} min={toLocalInput(row.checkInAt) || undefined} onChange={(e) => (setEdited(e.target.value), setError(null))} error={error} />
            </Field>
          )}
          <p className="text-xs text-slate-500">Any edit is logged as an adjustment. There is no reject action for attendance.</p>
        </div>
      )}
    </Modal>
  );
};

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
        html: res?.row?.unitsApprovalStatus === "SELF_APPROVED" ? "Self-approved — no other admin can approve." : "Pending approval by a different admin.",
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
      <Field label="Units Completed" required error={error} hint="Re-recording overwrites the figure and sends it back for approval.">
        <TextInput inputMode="decimal" value={units} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && (setUnits(e.target.value), setError(null))} error={error} placeholder="e.g. 48.5" />
      </Field>
      <p className="text-xs text-slate-500 mt-3">A day's payroll credit waits until its units are approved.</p>
    </Modal>
  );
};

export const approveUnits = async (row, onSaved) => {
  const ok = await Swal.fire({
    title: "Approve units?",
    html: `<p class="text-sm">${String(row.workerName).replace(/</g, "")} — <b>${row.unitsCompleted}</b> units on ${fmtDate(row.attendanceDate)}.</p>`,
    icon: "question",
    showCancelButton: true,
    confirmButtonText: "Approve units",
    confirmButtonColor: "#16a34a",
  });
  if (!ok.isConfirmed) return;
  try {
    await approveUnitsAPI(row.id);
    Swal.fire({ icon: "success", title: "Units approved", timer: 1400, showConfirmButton: false });
    onSaved?.();
  } catch (err) {
    showApiError(err, "Could not approve units");
  }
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
export const AttendanceDetailModal = ({ attendanceId, open, onClose }) => {
  const [a, setA] = useState(null);
  const names = useEntityNames({ adminIds: [a?.recordedByAdminId, a?.approvedByAdminId] });
  useEffect(() => {
    if (!open || !attendanceId) return;
    setA(null);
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
      footer={<ModalFooter onCancel={onClose} cancelLabel="Close" left={a && <MetaTag meta={ENTRY_METHOD_META} value={a.entryMethod} />} />}
    >
      {!a ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {side("checkIn", "Check-in", LogIn)}
            {side("checkOut", "Check-out", LogOut)}
          </div>
          <Card title="Approval" icon={<CheckCircle2 className="text-green-500" />}>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <DetailItem label="Day-level status" value={<StatusBadge meta={APPROVAL_STATUS_META} value={a.approvalStatus} />} />
              <DetailItem label="Reason" value={a.approvalReason ? APPROVAL_REASON_META[a.approvalReason]?.label : "—"} />
              <DetailItem label="Overtime" value={a.overtimeMinutes ? `${a.overtimeMinutes} min` : "None"} />
              <DetailItem label="Recorded by" value={a.recordedByAdminId ? names.adminName(a.recordedByAdminId) : "Online punch"} />
              <DetailItem label="Approved by" value={a.approvedByAdminId ? names.adminName(a.approvedByAdminId) : "—"} />
              <DetailItem label="Approved on" value={a.approvedAt ? fmtDateTime(a.approvedAt) : "—"} />
            </div>
          </Card>
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <Cpu size={12} /> GPS, mock-location and device are stored as raw facts — they never block a punch (no geofencing yet).
          </p>
        </div>
      )}
    </Modal>
  );
};
