import javaApi, { unwrap } from "../javaApi";

// Java payroll endpoints — see docs/payroll-api.md. Every money figure in these
// responses is rendered exactly as returned; the frontend never recomputes one.

const repeatParams = { indexes: null };
const get = (url, params, options = {}) =>
  javaApi.get(url, { params, paramsSerializer: repeatParams, signal: options.signal }).then(unwrap);

export const CREDIT_TYPES = ["DAY", "OVERTIME", "WEEK_OFF_WORK", "TRIAL", "FESTIVAL", "CORRECTION"];
// FESTIVAL / CORRECTION are never produced yet — hidden from filters.
export const LIVE_CREDIT_TYPES = ["DAY", "OVERTIME", "WEEK_OFF_WORK", "TRIAL"];
export const CREDIT_STATUSES = ["HELD", "OPEN", "EARNINGS_CLOSED", "PENDING_WALLET_CREDIT", "FORFEITED"];
export const DEDUCTION_TYPES = ["FOOD", "ACCOMMODATION", "TRAVEL", "CUSTOM"];
export const DEDUCTION_APPROVAL_STATUSES = ["NOT_REQUIRED", "PENDING_APPROVAL", "APPROVED", "REJECTED"];
export const ANOMALY_TYPES = ["MISSING_UAN", "MISSING_ESIC", "NEGATIVE_NET", "DEDUCTION_CAPPED"];
export const RATE_TYPES = [
  "EMPLOYEE_PF_PERCENT",
  "EMPLOYER_EPF_PERCENT",
  "EMPLOYER_EPS_PERCENT",
  "EMPLOYER_EDLI_PERCENT",
  "EMPLOYER_PF_ADMIN_PERCENT",
  "PF_WAGE_CEILING",
  "EMPLOYEE_ESIC_PERCENT",
  "EMPLOYER_ESIC_PERCENT",
  "GRATUITY_PERCENT",
  "STATUTORY_MIN_BONUS_PERCENT",
  "BONUS_BASE_CEILING",
  "GST_PERCENT",
  "STANDARD_MONTH_DAYS",
  "NORMAL_WORKING_DAY_HOURS",
  "TRIAL_MAX_DAYS_SALARY",
  "TRIAL_MAX_HOURS_OTHER",
  "AUTO_EXIT_ABSENCE_DAYS",
  "GRACE_PERIOD_DEFAULT_MINUTES",
  "GRACE_PERIOD_MIN_MINUTES",
  "GRACE_PERIOD_MAX_MINUTES",
  "AUTO_REFILL_MIN_DAYS_REMAINING",
  "DEFAULT_BONUS_PERCENT",
  "DEFAULT_EL_PERCENT",
];
export const SETTING_KEYS = { GROSS_PAY_CAP_ENFORCEMENT: ["WARN", "BLOCK"] };
export const STATUTORY_HEADS = ["WAGE_BASE_TEST"];

// ---- Credits (read-only) + the on-demand sweep ------------------------------------
// creditDateFrom/To only apply when BOTH are sent.
export const getPayrollCreditsAPI = (params, options) => get("/admin/payroll/credits", params, options);
export const getPayrollCreditAPI = (id) => javaApi.get(`/admin/payroll/credits/${id}`).then(unwrap);
// Platform-wide, synchronous -> number of working days ingested (0 is normal).
export const runPayrollSweepAPI = () => javaApi.post("/admin/payroll/credits/sweep").then(unwrap);

// ---- Deductions ------------------------------------------------------------------------
// No @PageableDefault on the backend — always pass a sort.
export const getDeductionsAPI = (params, options) =>
  get("/admin/deductions", { sort: "createdAt,desc", ...params }, options);
export const getDeductionAPI = (id) => javaApi.get(`/admin/deductions/${id}`).then(unwrap);
export const createDeductionAPI = (body) => javaApi.post("/admin/deductions", body).then(unwrap);
export const createBulkDeductionAPI = (body) => javaApi.post("/admin/deductions/bulk", body).then(unwrap);
export const decideDeductionAPI = (id, approved) =>
  javaApi.post(`/admin/deductions/${id}/decide`, { approved: !!approved }).then(unwrap);

// ---- Anomalies ----------------------------------------------------------------------------
export const getAnomaliesAPI = (params, options) => get("/admin/payroll/anomalies", params, options);
export const resolveAnomalyAPI = (id, resolutionNote) =>
  javaApi.post(`/admin/payroll/anomalies/${id}/resolve`, { resolutionNote: resolutionNote || null }).then(unwrap);

// ---- Month close (per company, per yyyy-MM) ---------------------------------------------------
const MC = "/admin/payroll/month-close";
export const getMonthCloseAPI = (companyId, yearMonth) => javaApi.get(`${MC}/${companyId}/${yearMonth}`).then(unwrap);
export const closeEarningsAPI = (companyId, yearMonth) =>
  javaApi.post(`${MC}/${companyId}/${yearMonth}/close-earnings`).then(unwrap);
export const closeFullyAPI = (companyId, yearMonth) =>
  javaApi.post(`${MC}/${companyId}/${yearMonth}/close-fully`).then(unwrap);
export const recordChallanAPI = (companyId, yearMonth, body) =>
  javaApi.post(`${MC}/${companyId}/${yearMonth}/challan-details`, body).then(unwrap);

// ---- Reports (both params always required) ------------------------------------------------------
const R = "/admin/payroll/reports";
export const getPayslipAPI = (workerId, month) => get(`${R}/payslip`, { workerId, month });
export const getEarningCalendarAPI = (workerId, month) => get(`${R}/earning-calendar`, { workerId, month });
export const getSalarySheetAPI = (companyId, month) => get(`${R}/salary-sheet`, { companyId, month });
export const getEcrEsicAPI = (companyId, month) => get(`${R}/ecr-esic-file`, { companyId, month });

// ---- Configuration (effective-dated, append-only; status is the only retraction) -----------------
const config = (base) => ({
  list: (params) => get(base, params),
  current: (params) => get(`${base}/current`, params),
  get: (id) => javaApi.get(`${base}/${id}`).then(unwrap),
  create: (body) => javaApi.post(base, body).then(unwrap),
  setStatus: (id, status) => javaApi.post(`${base}/${id}/status`, { status }).then(unwrap),
  bulkStatus: (ids, status) => javaApi.post(`${base}/bulk-status`, { ids, status }).then(unwrap),
});
export const payrollRatesAPI = config("/admin/payroll-rates");
export const payrollSettingsAPI = config("/admin/payroll-settings");
export const payComponentsAPI = config("/admin/pay-components"); // no /current — flat catalog
export const statutoryMappingsAPI = config("/admin/pay-components/statutory-mappings");
