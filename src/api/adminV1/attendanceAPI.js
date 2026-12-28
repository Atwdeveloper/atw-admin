import javaApi, { unwrap } from "../javaApi";

// Java attendance endpoints — see docs/attendance-api.md. Admin-console only:
// even "online" check-in/out is an admin capturing the worker's photo.
//
// Every decision (manual entry, forgotten check-out, late arrival, normal day,
// overtime, week-off work, units, corrections) is a row in ONE approvals queue
// (maker-checker: a different admin decides). A day row carries approvals[].

const BASE = "/admin/attendance";
const LEAVE = "/admin/leave-applications";

export const ATTENDANCE_STATUSES = ["PRESENT", "ON_LEAVE_PAID", "ABSENT_EXCUSED", "ABSENT_UNEXCUSED", "WEEK_OFF"];
export const APPROVAL_STATUSES = ["PENDING", "APPROVED", "SELF_APPROVED", "SYSTEM_APPROVED", "REJECTED", "CANCELLED"];
export const APPROVAL_SUBJECTS = [
  "MANUAL_ENTRY",
  "FORGOTTEN_CHECKOUT",
  "LATE_ARRIVAL",
  "NORMAL_DAY",
  "OVERTIME",
  "WEEK_OFF_WORK",
  "UNITS",
  "CORRECTION",
];
export const APPROVAL_MODES = ["AUTO", "MANUAL"];

const punch = (path) => (vacancyApplicationId, { file, latitude, longitude, mockLocation, deviceId } = {}) => {
  const form = new FormData();
  form.append("file", file, "capture.jpg");
  if (latitude != null) form.append("latitude", String(latitude));
  if (longitude != null) form.append("longitude", String(longitude));
  form.append("mockLocation", String(!!mockLocation));
  if (deviceId) form.append("deviceId", deviceId);
  return javaApi
    .post(`${BASE}/${vacancyApplicationId}/${path}`, form, { headers: { "Content-Type": "multipart/form-data" } })
    .then(unwrap);
};

// ---- Online punch (multipart; `file` is always required) -----------------------
export const checkInAPI = punch("check-in");
export const checkOutAPI = punch("check-out");
// Raw facts (GPS/face/device) -> AttendanceResponse, incl. recordedByAdminId.
export const getAttendanceAPI = (id) => javaApi.get(`${BASE}/${id}`).then(unwrap);

// ---- Company setting (PUT is SUPER_ADMIN only; effective from tomorrow) ----------
export const getAttendanceSettingAPI = (companyId) => javaApi.get(`${BASE}/settings/${companyId}`).then(unwrap);
export const updateAttendanceSettingAPI = (companyId, body) =>
  javaApi.put(`${BASE}/settings/${companyId}`, body).then(unwrap);

// ---- Manual entry / forgotten checkout / approval -> ManualAttendanceResponse ------
export const recordManualAttendanceAPI = (body) => javaApi.post(`${BASE}/manual-entry`, body).then(unwrap);
// -> BulkActionResult (200 even with per-item failures)
export const recordBulkManualAttendanceAPI = (body) => javaApi.post(`${BASE}/manual-entry/bulk`, body).then(unwrap);
export const markForgottenCheckoutAPI = (id) => javaApi.post(`${BASE}/${id}/forgotten-checkout`).then(unwrap);
export const recordUnitsAPI = (id, unitsCompleted) =>
  javaApi.post(`${BASE}/${id}/units`, { unitsCompleted }).then(unwrap);

// ---- Approvals queue ----------------------------------------------------------------
const APPROVALS = `${BASE}/approvals`;
// params: { status (default PENDING), subject, companyId | vacancyId | vacancyApplicationId,
//           from, to, overdue, page, size, sort } -> PageResponse<AttendanceApprovalQueueItemResponse>
export const getAttendanceApprovalsAPI = (params) => javaApi.get(APPROVALS, { params }).then(unwrap);
// params: { companyId | vacancyId | vacancyApplicationId } -> { pending, overdue, bySubject[{ subject, pending, overdue }] }
export const getAttendanceApprovalSummaryAPI = (params) =>
  javaApi.get(`${APPROVALS}/summary`, { params }).then(unwrap);
// body is optional and depends on the subject:
//   OVERTIME { approvedMinutes } | UNITS { approvedUnits } | FORGOTTEN_CHECKOUT { checkOutAt (UTC ISO) }
//   CORRECTION { fingerprint } is required (from the correction preview); other subjects: no body
export const approveAttendanceRequestAPI = (approvalId, body) =>
  javaApi.post(`${APPROVALS}/${approvalId}/approve`, body).then(unwrap);
export const rejectAttendanceRequestAPI = (approvalId, reason) =>
  javaApi.post(`${APPROVALS}/${approvalId}/reject`, { reason }).then(unwrap);
// 1-200 ids -> BulkActionResult { successCount, failures[{ id, reason }] } (always 200)
export const bulkApproveAttendanceAPI = (approvalIds) =>
  javaApi.post(`${APPROVALS}/bulk-approve`, { approvalIds }).then(unwrap);
// -> ManualAttendanceResponse { row, recordedBy, approvalHistory[], adjustments[] }
export const getAttendanceHistoryAPI = (attendanceId) => javaApi.get(`${BASE}/${attendanceId}/history`).then(unwrap);

// ---- Corrections of a credited day (step 2a-2) ---------------------------------------------------
// A credited day is locked; it changes only through a correction request: a maker previews and submits,
// a DIFFERENT admin gets a fresh preview and approves it in the queue (with that preview's fingerprint).
// body: { checkInAt, checkOutAt (UTC ISO) | absent: true, unitsCompleted?, overtimeMinutes?, reason }
// -> AttendanceCorrectionPreviewResponse (writes nothing). Permission attendance.manual_entry.
export const previewAttendanceCorrectionAPI = (assignmentId, date, body) =>
  javaApi.post(`${BASE}/assignments/${assignmentId}/days/${date}/corrections/preview`, body).then(unwrap);
// body: the same fields + fingerprint (the preview's, 64 hex chars) -> the queue item with its correction.
// 409 CONFLICT: the amounts changed since the preview: preview again.
export const submitAttendanceCorrectionAPI = (assignmentId, date, body) =>
  javaApi.post(`${BASE}/assignments/${assignmentId}/days/${date}/corrections`, body).then(unwrap);
// The checker's fresh preview of a pending CORRECTION request (permission attendance.approve).
export const getCorrectionPreviewAPI = (approvalId) => javaApi.get(`${APPROVALS}/${approvalId}/correction-preview`).then(unwrap);

// ---- Reports (never omit the required params — a missing one is a 500) ------------
// params: { attendanceDate (required), vacancyApplicationId?, vacancyId?, companyId?,
//           status?, page, size, sort }  (daily report: sort only by createdAt or checkInAt)
export const getDailyAttendanceAPI = (params) => javaApi.get(`${BASE}/reports/daily`, { params }).then(unwrap);
// params: { month (yyyy-MM, required) + exactly one of vacancyApplicationId / workerId }
export const getMonthlyAttendanceAPI = (params) => javaApi.get(`${BASE}/reports/monthly`, { params }).then(unwrap);

// ---- Leave ---------------------------------------------------------------------------
export const applyLeaveAPI = (body) => javaApi.post(LEAVE, body).then(unwrap);
// Always send `approved` explicitly — an omitted value is silently a rejection.
export const decideLeaveAPI = (id, approved) => javaApi.post(`${LEAVE}/${id}/decide`, { approved: !!approved }).then(unwrap);
export const getLeaveApplicationsAPI = (params) => javaApi.get(LEAVE, { params }).then(unwrap);
export const getElBalanceAPI = (workerId, companyId) =>
  javaApi.get(`${LEAVE}/el-balance`, { params: { workerId, companyId } }).then(unwrap);
export const setElBalanceAPI = (body) => javaApi.put(`${LEAVE}/el-balance`, body).then(unwrap);
