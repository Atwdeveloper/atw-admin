import javaApi, { unwrap } from "../javaApi";

// Java uniform / dress-order endpoints — see ATW-Uniform.postman_collection.json
// and docs/uniform-module-guide.md (backend repo). Admin-proxied only: an admin
// places the order and records receipt on the worker's behalf. Money fields are
// NUMERIC(10,2) and rendered exactly as returned — the free/paid split and every
// total are computed by the backend, never here.

const BASE = "/admin/uniform";
const repeatParams = { indexes: null }; // statuses=A&statuses=B
const get = (url, params, options = {}) =>
  javaApi.get(url, { params, paramsSerializer: repeatParams, signal: options.signal }).then(unwrap);

export const UNIFORM_ORDER_STATUSES = ["ORDERED", "APPROVED", "DISPATCHED", "RECEIVED", "CANCELLED"];
export const UNIFORM_SETTING_TYPES = ["MIN_DAYS_WORKED_FOR_FIRST_FREE", "FREE_UNITS_PER_YEAR"];

// ---- Masterdata: dress types + priced catalog items (uniform_catalog.*) -------------------
const catalog = (path) => ({
  list: (params, options) => get(`${BASE}/${path}`, params, options),
  get: (id) => javaApi.get(`${BASE}/${path}/${id}`).then(unwrap),
  create: (body) => javaApi.post(`${BASE}/${path}`, body).then(unwrap),
  update: (id, body) => javaApi.put(`${BASE}/${path}/${id}`, body).then(unwrap),
  setStatus: (id, status) => javaApi.post(`${BASE}/${path}/${id}/status`, { status }).then(unwrap),
  bulkStatus: (ids, status) => javaApi.post(`${BASE}/${path}/bulk-status`, { ids, status }).then(unwrap),
  remove: (id) => javaApi.delete(`${BASE}/${path}/${id}`).then(unwrap),
  bulkDelete: (ids) => javaApi.post(`${BASE}/${path}/bulk-delete`, { ids }).then(unwrap),
});
// list params: statuses[], search, sort (name|status|createdAt)
export const dressTypesAPI = catalog("dress-types");
// list params: dressTypeIds[], statuses[], search, sort (name|price|status|createdAt)
export const uniformItemsAPI = catalog("items");

// ---- Settings (effective-dated, append-only; create/status are Super-Admin only) ----------
export const uniformSettingsAPI = {
  // params: settingTypes[], statuses[], sort (settingType|effectiveFrom|settingValue|status|createdAt)
  list: (params, options) => get(`${BASE}/settings`, params, options),
  // One row per type in force as of `asOf` (yyyy-MM-dd, defaults to today). Plain array.
  current: (asOf) => get(`${BASE}/settings/current`, { asOf: asOf || undefined }),
  get: (id) => javaApi.get(`${BASE}/settings/${id}`).then(unwrap),
  create: (body) => javaApi.post(`${BASE}/settings`, body).then(unwrap),
  setStatus: (id, status) => javaApi.post(`${BASE}/settings/${id}/status`, { status }).then(unwrap),
};

// ---- Orders (uniform_order.*) -----------------------------------------------------------------
// GET with a deliberate side effect: it detects and persists a just-crossed
// days-worked threshold. Idempotent.
export const getUniformEligibilityAPI = (workerId) =>
  javaApi.get(`${BASE}/workers/${workerId}/eligibility`).then(unwrap);
// lines: [{ uniformItemId, size, quantity }]
export const placeUniformOrderAPI = (workerId, lines) =>
  javaApi.post(`${BASE}/workers/${workerId}/orders`, { lines }).then(unwrap);
// params: workerId, statuses[], sort (orderedAt|status|totalAmount|createdAt)
export const getUniformOrdersAPI = (params, options) => get(`${BASE}/orders`, params, options);
export const getUniformOrderAPI = (id) => javaApi.get(`${BASE}/orders/${id}`).then(unwrap);
export const approveUniformOrderAPI = (id) => javaApi.post(`${BASE}/orders/${id}/approve`).then(unwrap);
export const dispatchUniformOrderAPI = (id) => javaApi.post(`${BASE}/orders/${id}/dispatch`).then(unwrap);
export const markUniformOrderReceivedAPI = (id) => javaApi.post(`${BASE}/orders/${id}/mark-received`).then(unwrap);
export const cancelUniformOrderAPI = (id, reason) =>
  javaApi.post(`${BASE}/orders/${id}/cancel`, { reason }).then(unwrap);
