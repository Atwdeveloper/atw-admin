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
export const PAYOUT_FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY"];
export const WAGE_BASES = ["BASIC", "GROSS"];
export const WEEK_DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
export const FIELD_KEYS = [
  "OVERTIME_TERMS",
  "BONUS_PERCENT",
  "EL_AMOUNT",
  "PAYOUT_FREQUENCY",
  "NIGHT_ALLOWANCE",
  "TRIAL_PERIOD",
  "WEEK_OFF_DAYS",
  "LUNCH_TERMS",
];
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
// The ONLY response carrying hourlyEquivalentWageBase / warnings — capture it.
export const publishVacancyAPI = (id) => javaApi.post(`${BASE}/${id}/publish`).then(unwrap);
export const getVacancyCostPreviewAPI = (id) => javaApi.get(`${BASE}/${id}/cost-preview`).then(unwrap);
export const getVacancyStatusHistoryAPI = (id, params = {}) =>
  javaApi.get(`${BASE}/${id}/status-history`, { params }).then(unwrap);

// ---- Vacancy-type field config (32 rows, form metadata only) ------------------
export const getFieldConfigAPI = () => javaApi.get(`${BASE}/type-field-config`).then(unwrap);
export const updateFieldConfigAPI = (vacancyType, fieldKey, body) =>
  javaApi.put(`${BASE}/type-field-config/${vacancyType}/${fieldKey}`, body).then(unwrap);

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
