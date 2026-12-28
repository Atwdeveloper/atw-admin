import javaApi, { unwrap } from "../javaApi";

// Java payroll endpoints — see docs/payroll-api.md. Every money figure in these
// responses is rendered exactly as returned; the frontend never recomputes one.

const repeatParams = { indexes: null };
const get = (url, params, options = {}) =>
  javaApi.get(url, { params, paramsSerializer: repeatParams, signal: options.signal }).then(unwrap);

export const CREDIT_TYPES = ["DAY", "SALARY_DAY", "OVERTIME", "WEEK_OFF_WORK", "FESTIVAL_WORK", "CORRECTION"];
// Nothing produces FESTIVAL_WORK yet — hidden from filters. "Trial" is the separate trial=true/false filter.
export const LIVE_CREDIT_TYPES = ["DAY", "SALARY_DAY", "OVERTIME", "WEEK_OFF_WORK", "CORRECTION"];
export const CREDIT_STATUSES = ["HELD", "PENDING", "RELEASED", "FORFEITED"];
export const RELEASE_KINDS = ["AT_ONCE", "MONTH_RELEASE", "EXIT"];
export const DEDUCTION_APPROVAL_STATUSES = ["NOT_REQUIRED", "PENDING_APPROVAL", "APPROVED", "REJECTED"];
export const ANOMALY_TYPES = [
  "MISSING_UAN",
  "MISSING_ESIC",
  "MISSING_DOB",
  "NEGATIVE_NET",
  "DEDUCTION_CAPPED",
  "CORRECTION_LIMITED",
  "DEDUCTION_OVER_WALL",
  "MONTH_NET_NEGATIVE",
  "RELEASE_SHORTFALL",
  "ARREARS_NOT_AUTOMATIC",
];
// ---- Credits (read-only) + Retry now (the sweep) ----------------------------------
// creditDateFrom / creditDateTo each work on their own.
export const getPayrollCreditsAPI = (params, options) => get("/admin/payroll/credits", params, options);
export const getPayrollCreditAPI = (id) => javaApi.get(`/admin/payroll/credits/${id}`).then(unwrap);
// Platform-wide, synchronous. The nightly job (01:00 IST) runs the same walk; this is optional.
// -> { absencesRecorded, assignmentsVisited, daysProcessed, creditsCreated, assignmentsSettled,
//      problemCount, problems[{ vacancyApplicationId, message }], waitingCount, waiting[{ vacancyApplicationId, date, reason }] }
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

// ---- Month close (per company, per payroll month) — step 1i ---------------------------------
// "Release last month" (close-earnings) releases the month's Salary pay; "Close fully" ends the month.
// All six calls need payroll.close_month. A month with no close row reads as OPEN (200, no id).
const MC = "/admin/payroll/month-close";
// params: { yearMonth (required), state?, page, size } — fixed order (most Pending first), never sorted.
export const getMonthOverviewAPI = (params) => javaApi.get(MC, { params }).then(unwrap);
export const getMonthCloseAPI = (companyId, yearMonth) => javaApi.get(`${MC}/${companyId}/${yearMonth}`).then(unwrap);
// Safe to repeat: a month already released answers 200 with changed: false.
export const releaseMonthAPI = (companyId, yearMonth) => javaApi.post(`${MC}/${companyId}/${yearMonth}/close-earnings`).then(unwrap);
// -> { yearMonth, companiesReleased, companiesAlreadyReleased, creditsReleased, failures[{ id (companyId), reason }] }
export const releaseAllCompaniesAPI = (yearMonth) => javaApi.post(`${MC}/all-companies/${yearMonth}/close-earnings`).then(unwrap);
export const closeFullyAPI = (companyId, yearMonth) => javaApi.post(`${MC}/${companyId}/${yearMonth}/close-fully`).then(unwrap);
export const recordChallanAPI = (companyId, yearMonth, body) =>
  javaApi.post(`${MC}/${companyId}/${yearMonth}/challan-details`, body).then(unwrap);

// ---- Reports (both params always required) ------------------------------------------------------
const R = "/admin/payroll/reports";
export const getPayslipAPI = (workerId, month) => get(`${R}/payslip`, { workerId, month });
export const getEarningCalendarAPI = (workerId, month) => get(`${R}/earning-calendar`, { workerId, month });
export const getSalarySheetAPI = (companyId, month) => get(`${R}/salary-sheet`, { companyId, month });
export const getEcrEsicAPI = (companyId, month) => get(`${R}/ecr-esic-file`, { companyId, month });

// ---- Corrections and late notices (read-only; permission payroll.view_credits) -----------------
// params: { companyId?, month? (yyyy-MM, payroll month), source? ATTENDANCE|LATE_NOTICE, page, size }
// Fixed order: newest posted first (a sort param is ignored).
export const getPayrollCorrectionsAPI = (params, options) => get("/admin/payroll/corrections", params, options);
// Not paginated: every live late notice, newest saved first -> LateNoticeArrearsResponse[]
export const getLateNoticesAPI = () => javaApi.get("/admin/payroll/late-notices").then(unwrap);
export const CORRECTION_SOURCES = ["ATTENDANCE", "LATE_NOTICE"];

