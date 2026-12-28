import javaApi, { unwrap } from "../javaApi";

// Payroll Setup endpoints (payroll redesign) — see docs/payroll-api.md §6.6-6.12.
// Reads need payroll.setup_view (deduction types: payroll.deduction_type_manage,
// deduction.view or deduction.create). Most writes are Super Admin only: gate them
// on the superAdmin flag, never on a permission code.

const P = "/admin/payroll";

// ---- Payroll Settings (§6.6) --------------------------------------------------------
// -> every key in screen order: { key, group, groupLabel, label, type, unit, usedFor, choices, limits, current, upcoming }
export const getPayrollSettingsAPI = (asOf) => javaApi.get(`${P}/settings`, { params: asOf ? { asOf } : undefined }).then(unwrap);
export const getPayrollSettingHistoryAPI = (key) => javaApi.get(`${P}/settings/${key}/history`).then(unwrap);
// body { key, value, effectiveFrom, reason } -> { key, valueBefore, displayBefore, valueAfter, displayAfter, text, warnings[] }
export const previewPayrollSettingAPI = (body) => javaApi.post(`${P}/settings/preview`, body).then(unwrap);
// -> { setting, message, warnings[] }
export const schedulePayrollSettingAPI = (body) => javaApi.post(`${P}/settings`, body).then(unwrap);
export const cancelPayrollSettingChangeAPI = (id) => javaApi.delete(`${P}/settings/${id}`).then(unwrap);

// ---- Deduction Types (§6.7) -----------------------------------------------------------
// params: { status?: "ACTIVE" | "INACTIVE" } -> DeductionTypeResponse[]
export const getDeductionTypesAPI = (params) => javaApi.get(`${P}/deduction-types`, { params }).then(unwrap);
// body { name, payslipName, needsApproval } -> { deductionType, message }
export const createDeductionTypeAPI = (body) => javaApi.post(`${P}/deduction-types`, body).then(unwrap);
export const updateDeductionTypeAPI = (id, body) => javaApi.put(`${P}/deduction-types/${id}`, body).then(unwrap);
// an explicit target, never a toggle
export const setDeductionTypeStatusAPI = (id, status) => javaApi.patch(`${P}/deduction-types/${id}/status`, { status }).then(unwrap);

// ---- Statutory components (§6.9) ------------------------------------------------------
const SC = `${P}/statutory-categories`;
// params: { asOf? } -> StatutoryCategoryResponse[] { id, code, name, inForce, upcoming[] ... }
export const getStatutoryCategoriesAPI = (asOf) => javaApi.get(SC, { params: asOf ? { asOf } : undefined }).then(unwrap);
export const getStatutoryVersionsAPI = (categoryId) => javaApi.get(`${SC}/${categoryId}/versions`).then(unwrap);
// Super Admin. body { code, name, firstVersion: StatutoryVersionRequest } -> StatutoryChangeResponse
export const createStatutoryCategoryAPI = (body) => javaApi.post(SC, body).then(unwrap);
// Super Admin. A full snapshot of the category's rules and every row, from a date. Saves nothing.
export const previewStatutoryVersionAPI = (categoryId, body, sampleMonthlyBase) =>
  javaApi.post(`${SC}/${categoryId}/versions/preview`, body, { params: sampleMonthlyBase ? { sampleMonthlyBase } : undefined }).then(unwrap);
// -> { categoryId, version, warnings[] }
export const saveStatutoryVersionAPI = (categoryId, body) => javaApi.post(`${SC}/${categoryId}/versions`, body).then(unwrap);
export const cancelStatutoryVersionAPI = (categoryId, versionId) => javaApi.delete(`${SC}/${categoryId}/versions/${versionId}`).then(unwrap);

// ---- Pay Structures (§6.10) -----------------------------------------------------------
// Reads need payroll.setup_view; EVERY draft action below is Super Admin only. Each draft write sends
// expectedRevision; a 409 means someone else changed the draft: reload and tell the admin, never retry.
const PS = `${P}/pay-structures`;
export const getPayStructuresAPI = () => javaApi.get(PS).then(unwrap);
export const getPayStructureFormRulesAPI = (vacancyType) => javaApi.get(`${PS}/form-rules`, { params: { vacancyType } }).then(unwrap);
export const getPayStructureVersionsAPI = (id) => javaApi.get(`${PS}/${id}/versions`).then(unwrap);
export const getPayStructureVersionAPI = (id, versionId) => javaApi.get(`${PS}/${id}/versions/${versionId}`).then(unwrap);
export const startPayStructureDraftAPI = (id, expectedRevision) => javaApi.post(`${PS}/${id}/draft`, { expectedRevision }).then(unwrap);
export const copyPayStructureDraftAPI = (id, sourceId, expectedRevision) => javaApi.post(`${PS}/${id}/draft/copy-from/${sourceId}`, { expectedRevision }).then(unwrap);
export const addPayComponentAPI = (id, body) => javaApi.post(`${PS}/${id}/draft/components`, body).then(unwrap);
export const updatePayComponentAPI = (id, componentId, body) => javaApi.put(`${PS}/${id}/draft/components/${componentId}`, body).then(unwrap);
// "What would Save say?" — read-only; never moves the revision.
export const validatePayComponentAPI = (id, body) => javaApi.post(`${PS}/${id}/draft/components/validate`, body).then(unwrap);
export const deletePayComponentAPI = (id, componentId, expectedRevision) =>
  javaApi.delete(`${PS}/${id}/draft/components/${componentId}`, { params: { expectedRevision } }).then(unwrap);
export const orderPayAllowancesAPI = (id, allowanceIds, expectedRevision) => javaApi.put(`${PS}/${id}/draft/order`, { allowanceIds, expectedRevision }).then(unwrap);
export const setPayStatutorySwitchesAPI = (id, categories, expectedRevision) => javaApi.put(`${PS}/${id}/draft/statutory-categories`, { categories, expectedRevision }).then(unwrap);
export const checkPayActivationAPI = (id, effectiveFrom) => javaApi.post(`${PS}/${id}/draft/activation-check`, { effectiveFrom: effectiveFrom || null }).then(unwrap);
export const activatePayDraftAPI = (id, body) => javaApi.post(`${PS}/${id}/draft/activate`, body).then(unwrap);
export const discardPayDraftAPI = (id, expectedRevision) => javaApi.delete(`${PS}/${id}/draft`, { params: { expectedRevision } }).then(unwrap);
export const setPayComponentStatusAPI = (id, componentId, active, expectedRevision) =>
  javaApi.patch(`${PS}/${id}/draft/components/${componentId}/status`, { active, expectedRevision }).then(unwrap);
// Try it (payroll.setup_view): one sample credit for a draft or an activated version. Saves nothing.
export const tryPayStructureAPI = (versionId, body) => javaApi.post(`${PS}/versions/${versionId}/try`, body).then(unwrap);

// ---- Designation statutory switches and gross pay cap (§6.11) --------------------------------
export const getDesignationStatutoryAPI = (designationId) => javaApi.get(`${P}/designations/${designationId}/statutory`).then(unwrap);
// Super Admin. body { effectiveFrom (future), reason, switches: [{ statutoryCategoryId, enabled }] } -> { ..., message }
export const scheduleDesignationSwitchAPI = (designationId, body) => javaApi.put(`${P}/designations/${designationId}/statutory`, body).then(unwrap);
export const cancelDesignationSwitchAPI = (designationId, switchId) => javaApi.delete(`${P}/designations/${designationId}/statutory/${switchId}`).then(unwrap);
