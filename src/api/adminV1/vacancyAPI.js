import javaApi, { unwrap } from "../javaApi";

// Java vacancy endpoints (/admin/vacancies/**) — see docs/vacancy-api.md.
// Admin-console only: every write here is an admin acting for a company/worker.
//
// - Lifecycle: only DRAFT -> PUBLISHED exists (POST /{id}/publish). CANCELLED /
//   COMPLETED are real values with no endpoint.
// - PUT /{id} is a FULL replacement — always send every field (see
//   utils/vacancyUtils for the lock tiers it enforces).
// - One vacancy_application row is both "the application" and "the
//   assignment"; still active <=> assignmentEndedAt == null.

const BASE = "/admin/vacancies";
const repeatParams = { indexes: null };

export const VACANCY_STATUSES = ["DRAFT", "PUBLISHED", "CANCELLED", "COMPLETED"];
export const VACANCY_TYPES = ["SALARY", "DAILY", "HOURLY", "PIECE_RATE"];
export const WEEK_DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
export const REMOVAL_REASONS = ["PERFORMANCE", "MISCONDUCT", "ROLE_ENDED", "OTHER"];
export const VACANCY_SORT_FIELDS = ["vacancyCode", "status", "vacancyType", "payRate", "startDate", "endDate", "createdAt"];

// ---- Vacancy CRUD & lifecycle ------------------------------------------------
// params: { status[], vacancyType[], companyId, designationId[], search (vacancyCode),
//           page, size, sort } -> PageResponse<VacancyResponse>
export const getVacanciesAPI = (params = {}, options = {}) =>
  javaApi.get(BASE, { params, paramsSerializer: repeatParams, signal: options.signal }).then(unwrap);
export const getVacancyAPI = (id) => javaApi.get(`${BASE}/${id}`).then(unwrap);
export const createVacancyAPI = (body) => javaApi.post(BASE, body).then(unwrap);
export const updateVacancyAPI = (id, body) => javaApi.put(`${BASE}/${id}`, body).then(unwrap);
// Hard delete, DRAFT only.
export const deleteVacancyAPI = (id) => javaApi.delete(`${BASE}/${id}`).then(unwrap);
// The ONLY response carrying warnings — capture and show them.
export const publishVacancyAPI = (id) => javaApi.post(`${BASE}/${id}/publish`).then(unwrap);
// -> { vacancyId, headcountRequired, locked, quote (VacancyPayQuote), totalForHeadcount }
export const getVacancyCostPreviewAPI = (id) => javaApi.get(`${BASE}/${id}/cost-preview`).then(unwrap);
export const getVacancyStatusHistoryAPI = (id, params = {}) =>
  javaApi.get(`${BASE}/${id}/status-history`, { params }).then(unwrap);

// ---- Vacancy-type field config (restored; reached by URL only: /admin/vacancies/field-config) ----
export const getFieldConfigAPI = () => javaApi.get(`${BASE}/type-field-config`).then(unwrap);
export const updateFieldConfigAPI = (vacancyType, fieldKey, body) =>
  javaApi.put(`${BASE}/type-field-config/${vacancyType}/${fieldKey}`, body).then(unwrap);

// ---- Vacancy type rules (read-only; replaced Field Config) -------------------------
// -> [{ vacancyType, payoutFrequency }] — payout is set by the server from the type: never send it.
export const getVacancyTypeRulesAPI = () => javaApi.get(`${BASE}/type-rules`).then(unwrap);

// ---- Pay (payroll redesign) — docs/payroll-api.md §6.12 ------------------------------
// -> { vacancyType, payStructureVersionId, versionNo, effectiveFrom, overtimeOffered, options[] }
export const getPayOptionsAPI = (vacancyType) => javaApi.get("/admin/payroll/pay-options", { params: { vacancyType } }).then(unwrap);
// body: { vacancyType, companyId, companyAddressId, designationId, payRate, shiftStartTime, shiftEndTime,
//   lunchDurationMinutes, lunchPaid, weekOffDays, overtimeAllowed, payValues, expectedWorkedShifts?, expectedUnits? }
// Always send lunchDurationMinutes, lunchPaid and overtimeAllowed (0 / false included) -> VacancyPayQuote
export const previewVacancyCostAPI = (body, options = {}) =>
  javaApi.post("/admin/payroll/cost-preview", body, { signal: options.signal }).then(unwrap);
// A published vacancy's locked pay terms; 404 for a draft.
export const getVacancyPayTermsAPI = (vacancyId) => javaApi.get(`/admin/payroll/vacancies/${vacancyId}/pay-terms`).then(unwrap);

// ---- Pay terms changes of running vacancies (step 2e, docs/payroll-api.md §6.12.1-6.12.6) ----
// Every one of these is Super Admin only (gate on the superAdmin flag, never on a permission code).
// Move body: { scope: "VACANCY" | "TYPE", vacancyId? (VACANCY only), payStructureVersionId, effectiveFrom, reason? }
// The preview never needs a reason and never blocks a save; a save runs every check again.
export const previewMovePayTermsAPI = (body) => javaApi.post("/admin/payroll/vacancies/pay-terms/move/preview", body).then(unwrap);
export const movePayTermsAPI = (body) => javaApi.post("/admin/payroll/vacancies/pay-terms/move", body).then(unwrap);
// Lock break body: { effectiveFrom, reason?, values: [{ componentId, value, startsAfterHours? }] } (1 to 20 changed values)
export const previewBreakLockAPI = (vacancyId, body) => javaApi.post(`/admin/payroll/vacancies/${vacancyId}/pay-terms/break-lock/preview`, body).then(unwrap);
export const breakLockAPI = (vacancyId, body) => javaApi.post(`/admin/payroll/vacancies/${vacancyId}/pay-terms/break-lock`, body).then(unwrap);
// -> PayChangeView
export const getPayChangeAPI = (changeId) => javaApi.get(`/admin/payroll/vacancies/pay-terms/changes/${changeId}`).then(unwrap);
export const cancelPayChangeAPI = (changeId, reason) => javaApi.post(`/admin/payroll/vacancies/pay-terms/changes/${changeId}/cancel`, { reason }).then(unwrap);

// ---- Applications / assignments -----------------------------------------------
// No default sort on the backend — always pass one.
export const getVacancyApplicationsAPI = (vacancyId, params = {}) =>
  javaApi
    .get(`${BASE}/${vacancyId}/applications`, { params: { sort: "createdAt,desc", ...params } })
    .then(unwrap);
export const assignWorkerAPI = (vacancyId, workerId) =>
  javaApi.post(`${BASE}/${vacancyId}/applications/assign`, { workerId }).then(unwrap);
// body: { workerId, removalReason?, exitRating? (1-5), companyCaused }
export const removeWorkerAPI = (vacancyId, body) =>
  javaApi.post(`${BASE}/${vacancyId}/applications/remove`, body).then(unwrap);

// ---- Auto-refill signals (OPEN only, read-only) --------------------------------
export const getRefillSignalsAPI = (params = {}) =>
  javaApi.get(`${BASE}/refill-signals`, { params }).then(unwrap);
