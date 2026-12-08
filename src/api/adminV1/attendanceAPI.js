import javaApi, { unwrap } from "../javaApi";

// Java attendance endpoints — see docs/attendance-api.md. Admin-console only:
// even "online" check-in/out is an admin capturing the worker's photo.
//
// Two independent approval tracks live on one attendance row:
//   day-level  -> approvalStatus / approvalReason   (POST /{id}/approve)
//   PIECE_RATE -> unitsCompleted / unitsApprovalStatus (POST /{id}/units/approve)
// Neither has a reject action.

const BASE = "/admin/attendance";
const LEAVE = "/admin/leave-applications";

export const ATTENDANCE_STATUSES = ["PRESENT", "ON_LEAVE_PAID", "ABSENT_EXCUSED", "ABSENT_UNEXCUSED"];
export const APPROVAL_STATUSES = ["NOT_REQUIRED", "PENDING_APPROVAL", "APPROVED", "SELF_APPROVED"];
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
// The body is required ({} = approve as recorded).
export const approveAttendanceAPI = (id, editedCheckOutAt) =>
  javaApi.post(`${BASE}/${id}/approve`, { editedCheckOutAt: editedCheckOutAt || null }).then(unwrap);
export const recordUnitsAPI = (id, unitsCompleted) =>
  javaApi.post(`${BASE}/${id}/units`, { unitsCompleted }).then(unwrap);
export const approveUnitsAPI = (id) => javaApi.post(`${BASE}/${id}/units/approve`).then(unwrap);

// ---- Reports (never omit the required params — a missing one is a 500) ------------
// params: { attendanceDate (required), vacancyApplicationId?, vacancyId?, companyId?,
//           status?, approvalStatus?, page, size, sort }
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
