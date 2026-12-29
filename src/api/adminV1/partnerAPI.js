import javaApi, { unwrap } from "../javaApi";

// Java partner endpoints — see ATW-Partner.postman_collection.json and
// docs/partner-module-*.md (backend repo). A partner is an individual who brings
// companies / workers to ATW and earns a % of ATW's service fee (commission rule).
// Admin side of setup only: no commission money is calculated or paid yet.
//
// Null fields are omitted from every response — treat a missing field as null.
// Aadhaar / PAN / account numbers come back masked unless the admin holds
// partner.view_sensitive; the UI shows them exactly as returned.

const BASE = "/admin/partners";
const RULES = "/admin/partner-commission-rules";
const repeatParams = { indexes: null }; // status=A&status=B
const get = (url, params, options = {}) =>
  javaApi.get(url, { params, paramsSerializer: repeatParams, signal: options.signal }).then(unwrap);

export const PARTNER_STATUSES = ["PENDING_APPROVAL", "ACTIVE", "SUSPENDED", "REJECTED", "TERMINATED"];
export const PARTNER_GENDERS = ["MALE", "FEMALE", "OTHER"];
export const PARTNER_ADDRESS_TYPES = ["PERMANENT", "CURRENT"];
export const PARTNER_BANK_VERIFY_METHODS = ["PENNY_DROP", "PASSBOOK"];

// ---- A. Commission rules (reads: partner.view · every write is Super Admin only) ------------
// list params: statuses[], search, sort (name|companySharePercent|workerSharePercent|status|createdAt)
export const getCommissionRulesAPI = (params, options) => get(RULES, params, options);
export const getCommissionRuleAPI = (id) => javaApi.get(`${RULES}/${id}`).then(unwrap);
// body: { name, description?, companySharePercent, workerSharePercent, monthlyCapPerCompany? }
export const createCommissionRuleAPI = (body) => javaApi.post(RULES, body).then(unwrap);
// Only name + description can change; percentages and cap are fixed for life.
export const renameCommissionRuleAPI = (id, body) => javaApi.put(`${RULES}/${id}`, body).then(unwrap);
export const makeCommissionRuleDefaultAPI = (id) => javaApi.post(`${RULES}/${id}/make-default`).then(unwrap);
export const setCommissionRuleStatusAPI = (id, status) => javaApi.post(`${RULES}/${id}/status`, { status }).then(unwrap);
// effectiveFrom: yyyy-MM-dd, tomorrow or later (IST)
export const previewApplyRuleAPI = (id, effectiveFrom) => get(`${RULES}/${id}/impact-preview`, { effectiveFrom });
export const applyRuleToPartnersAPI = (id, body) => javaApi.post(`${RULES}/${id}/apply-to-partners`, body).then(unwrap);

// ---- B. Partners -------------------------------------------------------------------------------
// params: status[], search, kycVerified, createdFrom, createdTo, stateId[], cityId[],
//         sort (fullName|partnerCode|status|workExperienceYears|createdAt)
export const getPartnersAPI = (params, options) => get(BASE, params, options);
export const getPartnerFilterOptionsAPI = () => javaApi.get(`${BASE}/filter-options`).then(unwrap);
export const getPartnerAPI = (id) => javaApi.get(`${BASE}/${id}`).then(unwrap);
export const createPartnerAPI = (body) => javaApi.post(BASE, body).then(unwrap);
export const updatePartnerAPI = (id, body) => javaApi.put(`${BASE}/${id}`, body).then(unwrap);
export const changePartnerStatusAPI = (id, status, reason) =>
  javaApi.post(`${BASE}/${id}/status`, { status, reason: reason || undefined }).then(unwrap);
export const bulkChangePartnerStatusAPI = (ids, status, reason) =>
  javaApi.post(`${BASE}/bulk-status`, { ids, status, reason: reason || undefined }).then(unwrap);
// params: page, size, sort=createdAt,asc|desc
export const getPartnerStatusHistoryAPI = (id, params, options) => get(`${BASE}/${id}/status-history`, params, options);
// Body is required ({} = everyone). `ids` (max 500) wins over the filters. Never contains Aadhaar/PAN/account numbers.
export const exportPartnersAPI = (body = {}) => javaApi.post(`${BASE}/export`, body, { responseType: "blob" }).then((r) => r.data);

// ---- C. Add a partner via Aadhaar e-KYC (5 steps) ----------------------------------------------------
export const partnerIntakeAPI = {
  sendMobileOtp: (mobileNumber) => javaApi.post(`${BASE}/intake/mobile-otp`, { mobileNumber }).then(unwrap), // { otpId, expiresInSeconds }
  verifyMobileOtp: (otpId, code) => javaApi.post(`${BASE}/intake/mobile-otp/verify`, { otpId, code }).then(unwrap), // no data
  sendAadhaarOtp: (aadhaarNumber, consentGiven) =>
    javaApi.post(`${BASE}/intake/aadhaar-otp`, { aadhaarNumber, consentGiven }).then(unwrap), // { verificationId, expiresInSeconds }
  verifyAadhaarOtp: (verificationId, otp) => javaApi.post(`${BASE}/intake/aadhaar-otp/verify`, { verificationId, otp }).then(unwrap), // pre-fill data
  register: (body) => javaApi.post(`${BASE}/intake/register`, body).then(unwrap),
};

// ---- D. Profile: address, KYC, bank --------------------------------------------------------------------
// 404 RESOURCE_NOT_FOUND when that address was never added.
export const getPartnerAddressAPI = (id, type) => javaApi.get(`${BASE}/${id}/addresses/${type}`).then(unwrap);
export const setPartnerAddressAPI = (id, type, body) => javaApi.put(`${BASE}/${id}/addresses/${type}`, body).then(unwrap);
export const correctPartnerKycAPI = (id, body) => javaApi.put(`${BASE}/${id}/kyc`, body).then(unwrap);
export const verifyPartnerKycAPI = (id) => javaApi.post(`${BASE}/${id}/kyc/verify`).then(unwrap);
export const setPartnerBankAPI = (id, body) => javaApi.put(`${BASE}/${id}/bank-detail`, body).then(unwrap);
export const verifyPartnerBankAPI = (id, method) => javaApi.post(`${BASE}/${id}/bank-detail/verify`, { method }).then(unwrap);

// ---- E. A partner's commission-rule timeline (writes: Super Admin only) ---------------------------------
// Plain array, newest first. Each row has a computed state: CURRENT | UPCOMING | PAST | CANCELLED.
export const getPartnerRuleTimelineAPI = (id) => javaApi.get(`${BASE}/${id}/commission-rules`).then(unwrap);
export const schedulePartnerRuleAPI = (id, body) => javaApi.post(`${BASE}/${id}/commission-rules`, body).then(unwrap);
export const cancelPartnerRuleChangeAPI = (id, assignmentId, reason) =>
  javaApi.post(`${BASE}/${id}/commission-rules/${assignmentId}/cancel`, { reason }).then(unwrap);

// ---- F. Company & worker links (writes: partner.manage_links) ------------------------------------------------
// kind: "company" | "worker". Every change takes effect today (India date).
const linkPath = (kind) => (kind === "company" ? "company-links" : "worker-links");
const linkRoot = (kind) => (kind === "company" ? "partner-company-links" : "partner-worker-links");
export const partnerLinksAPI = (kind) => ({
  // params: current (true|false|absent), sort (effectiveFrom|effectiveTo|createdAt), page, size
  list: (partnerId, params, options) => get(`${BASE}/${partnerId}/${linkPath(kind)}`, params, options),
  onboard: (partnerId, subjectId, note) =>
    javaApi.post(`${BASE}/${partnerId}/${linkPath(kind)}`, { [kind === "company" ? "companyId" : "workerId"]: subjectId, note: note || undefined }).then(unwrap),
  transfer: (linkId, toPartnerId, reason) => javaApi.post(`/admin/${linkRoot(kind)}/${linkId}/transfer`, { toPartnerId, reason }).then(unwrap), // returns the NEW link
  end: (linkId, reason) => javaApi.post(`/admin/${linkRoot(kind)}/${linkId}/end`, { reason }).then(unwrap),
  // One company's / worker's whole partner history. Plain array, not paged.
  history: (subjectId) => get(`/admin/${linkRoot(kind)}`, { [kind === "company" ? "companyId" : "workerId"]: subjectId }),
});
export const transferAllPartnerLinksAPI = (id, toPartnerId, reason) =>
  javaApi.post(`${BASE}/${id}/transfer-all-links`, { toPartnerId, reason }).then(unwrap);
export const endAllPartnerLinksAPI = (id, reason) => javaApi.post(`${BASE}/${id}/end-all-links`, { reason }).then(unwrap);
