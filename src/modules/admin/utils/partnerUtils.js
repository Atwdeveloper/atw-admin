import Swal from "sweetalert2";
import { Ban, CheckCircle2, RotateCcw, ShieldAlert, XCircle } from "lucide-react";

// Rules mirror the backend's PartnerFieldRules (docs/partner-module-api-reference.md).
export const MOBILE_REGEX = /^[6-9][0-9]{9}$/;
export const AADHAAR_REGEX = /^[0-9]{12}$/;
// An individual's PAN only: the 4th letter is P.
export const PARTNER_PAN_REGEX = /^[A-Z]{3}P[A-Z][0-9]{4}[A-Z]$/;
export const PINCODE_REGEX = /^[0-9]{6}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export const GENDER_OPTIONS = [
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
  { value: "OTHER", label: "Other" },
];

export const cleanAadhaar = (v) => String(v || "").replace(/\s+/g, "");
// "2345 6789 0123" while typing; digits only, at most 12.
export const formatAadhaar = (v) =>
  cleanAadhaar(v)
    .replace(/\D/g, "")
    .slice(0, 12)
    .replace(/(\d{4})(?=\d)/g, "$1 ");

// ---- Status lifecycle (backend's only allowed moves) --------------------------------------
// reason required for REJECTED / SUSPENDED / TERMINATED. Approval needs verified KYC.
export const PARTNER_REASON_REQUIRED = ["REJECTED", "SUSPENDED", "TERMINATED"];
const MOVES = {
  PENDING_APPROVAL: [
    { status: "ACTIVE", label: "Approve", icon: CheckCircle2, tone: "green", text: "The partner becomes Active. Their KYC must already be verified." },
    { status: "REJECTED", label: "Reject", icon: XCircle, tone: "red", text: "The partner is rejected. They can be resubmitted for approval later." },
  ],
  REJECTED: [{ status: "PENDING_APPROVAL", label: "Resubmit for approval", icon: RotateCcw, text: "The partner goes back to Pending approval." }],
  ACTIVE: [
    { status: "SUSPENDED", label: "Suspend", icon: ShieldAlert, tone: "red", text: "The partner is blocked until reinstated." },
    { status: "TERMINATED", label: "Terminate", icon: Ban, tone: "red", text: "Final — a terminated partner can never be changed again. They must hold no companies or workers first." },
  ],
  SUSPENDED: [
    { status: "ACTIVE", label: "Reinstate", icon: CheckCircle2, tone: "green", text: "The partner becomes Active again." },
    { status: "TERMINATED", label: "Terminate", icon: Ban, tone: "red", text: "Final — a terminated partner can never be changed again. They must hold no companies or workers first." },
  ],
  TERMINATED: [],
};
export const partnerMoves = (status) => MOVES[status] || [];

// Confirms a status change; asks for the reason when the backend requires one.
// Resolves { reason } or null when cancelled.
export const confirmPartnerStatus = async ({ move, name = "this partner" }) => {
  const needsReason = PARTNER_REASON_REQUIRED.includes(move.status);
  const result = await Swal.fire({
    title: `${move.label} ${name}?`,
    text: move.text,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: `Yes, ${move.label.toLowerCase()}`,
    confirmButtonColor: move.tone === "red" ? "#d33" : "#2563eb",
    input: "textarea",
    inputLabel: needsReason ? "Reason (required)" : "Reason (optional)",
    inputPlaceholder: "Why is the status changing?",
    inputAttributes: { maxlength: "500" },
    inputValidator: (v) => (needsReason && !v?.trim() ? "A reason is required." : undefined),
  });
  if (!result.isConfirmed) return null;
  return { reason: result.value?.trim() || undefined };
};

// Plain reason prompt (end a link, cancel a scheduled change...). Resolves the trimmed text or null.
export const askReason = async ({ title, text, label = "Reason (required)", confirmText = "Confirm", danger = false, required = true }) => {
  const result = await Swal.fire({
    title,
    text,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: confirmText,
    confirmButtonColor: danger ? "#d33" : "#2563eb",
    input: "textarea",
    inputLabel: label,
    inputAttributes: { maxlength: "500" },
    inputValidator: (v) => (required && !v?.trim() ? "A reason is required." : undefined),
  });
  return result.isConfirmed ? result.value?.trim() || "" : null;
};

// "line1, line2, City, State pincode" from an address with ids + { states, cities } id->name maps.
export const describePartnerAddress = (addr, geo = { states: {}, cities: {} }) => {
  if (!addr) return "";
  return [addr.line1, addr.line2, geo.cities[addr.cityId], [geo.states[addr.stateId], addr.pincode].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
};

export const addressOfType = (partner, type) => (partner?.addresses || []).find((a) => a.addressType === type);

// Address object for the API body, or undefined when the whole block is left empty.
export const addressBody = (a) =>
  a && (a.line1 || a.stateId || a.cityId || a.pincode)
    ? { line1: a.line1.trim(), line2: a.line2?.trim() || undefined, stateId: a.stateId, cityId: a.cityId, pincode: a.pincode.trim() }
    : undefined;

export const EMPTY_ADDRESS = { line1: "", line2: "", stateId: "", cityId: "", pincode: "" };

// Validates one address block. `optional`: an entirely empty block is fine. -> { field: message }
export const validateAddress = (a, optional = true) => {
  const e = {};
  const touched = a.line1 || a.line2 || a.stateId || a.cityId || a.pincode;
  if (optional && !touched) return e;
  if (!a.line1?.trim()) e.line1 = "Address line 1 is required";
  else if (a.line1.trim().length > 255) e.line1 = "At most 255 characters";
  if (a.line2 && a.line2.trim().length > 255) e.line2 = "At most 255 characters";
  if (!a.stateId) e.stateId = "Select a state";
  if (!a.cityId) e.cityId = "Select a city";
  if (!a.pincode?.trim()) e.pincode = "Pincode is required";
  else if (!PINCODE_REGEX.test(a.pincode.trim())) e.pincode = "Pincode must be 6 digits";
  return e;
};

// Age check mirrors the backend (18 or older today). Display-side convenience only; the server decides.
export const isAdult = (isoDate) => {
  if (!isoDate) return false;
  const dob = new Date(`${isoDate}T00:00:00`);
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 18);
  limit.setHours(23, 59, 59, 999);
  return dob <= limit;
};

// Tomorrow as yyyy-MM-dd in the browser's calendar (rule changes are always future-dated).
export const tomorrowISO = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
