import {
  AlertTriangle,
  Ban,
  Bus,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  CalendarX2,
  CheckCircle2,
  CircleDot,
  Clock,
  Clock3,
  Cpu,
  FileClock,
  FilePen,
  FlaskConical,
  HelpCircle,
  Home,
  Hourglass,
  IdCard,
  Lock,
  LogOut,
  MinusCircle,
  PackageCheck,
  PartyPopper,
  PenLine,
  RefreshCw,
  RotateCcw,
  Scissors,
  Settings2,
  ShieldAlert,
  Smartphone,
  Sun,
  Tag,
  Timer,
  TrendingDown,
  Truck,
  User,
  UserCheck,
  UserCog,
  UserMinus,
  UserX,
  Utensils,
  Wallet,
  XCircle,
} from "lucide-react";

// Semantic colour tokens (Frontend Feature Guide §1). Never encode status by
// colour alone — every badge also carries an icon and a text label.
export const TOKENS = {
  success: "bg-[#DCFCE7] text-[#16A34A] border-[#86EFAC]",
  warning: "bg-[#FEF3C7] text-[#D97706] border-[#FCD34D]",
  danger: "bg-[#FEE2E2] text-[#DC2626] border-[#FCA5A5]",
  info: "bg-[#DBEAFE] text-[#2563EB] border-[#93C5FD]",
  progress: "bg-[#EDE9FE] text-[#7C3AED] border-[#C4B5FD]",
  neutral: "bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]",
};

const m = (label, token, icon, hint) => ({ label, token, icon, hint });

// ---- Vacancy ---------------------------------------------------------------
export const VACANCY_STATUS_META = {
  DRAFT: m("Draft", "neutral", FilePen, "Freely editable, not public yet"),
  PUBLISHED: m("Published", "success", CircleDot, "Live — workers can be assigned"),
  CANCELLED: m("Cancelled", "danger", Ban),
  COMPLETED: m("Completed", "neutral", CheckCircle2),
};
export const APPLICATION_STATUS_META = {
  PENDING: m("Pending", "warning", Clock),
  ACCEPTED: m("Accepted", "success", CheckCircle2),
  REJECTED: m("Rejected", "danger", XCircle),
  WITHDRAWN: m("Withdrawn", "neutral", LogOut),
};
export const REFILL_STATUS_META = {
  OPEN: m("Needs refill", "warning", RefreshCw),
  CLOSED: m("Refilled", "success", CheckCircle2),
};
export const ENDED_REASON_META = {
  COMPANY_REMOVAL: m("Removed by company", "neutral", UserMinus),
  EXTENSION_CONFLICT: m("Extension conflict", "neutral", RefreshCw),
  AUTO_EXIT_ABSENCE: m("Auto-exit (absence)", "neutral", UserX),
  DAY1_NO_SHOW: m("Day-1 no-show", "neutral", UserX),
  VACANCY_ENDED: m("Vacancy ended", "neutral", CalendarCheck2),
  VACANCY_CANCELLED: m("Vacancy cancelled", "neutral", Ban),
};
export const REMOVAL_REASON_META = {
  PERFORMANCE: m("Performance", "neutral", TrendingDown),
  MISCONDUCT: m("Misconduct", "neutral", ShieldAlert),
  ROLE_ENDED: m("Role ended", "neutral", CheckCircle2),
  OTHER: m("Other", "neutral", HelpCircle),
};
export const SOURCE_META = {
  WORKER_APPLIED: m("Worker applied", "neutral", User),
  ADMIN_ASSIGNED: m("Admin assigned", "neutral", UserCog),
};

// ---- Attendance -----------------------------------------------------------------
export const ATTENDANCE_STATUS_META = {
  PRESENT: m("Present", "success", CheckCircle2),
  ON_LEAVE_PAID: m("On paid leave", "info", CalendarCheck2),
  ABSENT_EXCUSED: m("Absent (excused)", "warning", CalendarOff),
  ABSENT_UNEXCUSED: m("Absent (unexcused)", "danger", CalendarX2),
};
// Used for both the day-level and the PIECE_RATE units track.
export const APPROVAL_STATUS_META = {
  NOT_REQUIRED: m("Not required", "neutral", MinusCircle),
  PENDING_APPROVAL: m("Pending approval", "warning", Clock),
  APPROVED: m("Approved", "success", CheckCircle2, "A different admin signed off"),
  SELF_APPROVED: m("Self-approved", "info", UserCheck, "No other eligible approver existed"),
};
export const APPROVAL_REASON_META = {
  MANUAL_ENTRY: m("Manual entry", "neutral", PenLine),
  FORGOTTEN_CHECKOUT: m("Forgotten check-out", "neutral", Clock3),
  LATE_ARRIVAL_MANUAL_MODE: m("Late arrival", "neutral", Settings2),
  OVERTIME_MANUAL_MODE: m("Overtime", "neutral", Settings2),
  WEEK_OFF_WORK_MANUAL_MODE: m("Week-off work", "neutral", Settings2),
};
export const ENTRY_METHOD_META = {
  ONLINE_PUNCH: m("Online punch", "neutral", Smartphone),
  MANUAL: m("Manual", "neutral", PenLine),
  SYSTEM_DERIVED: m("System", "neutral", Cpu),
};
export const LEAVE_STATUS_META = {
  PENDING: m("Pending", "warning", Clock),
  APPROVED: m("Approved", "success", CheckCircle2),
  REJECTED: m("Rejected", "danger", XCircle),
  SILENTLY_APPROVED: m("Silently approved", "success", Hourglass, "No one decided — the window elapsed"),
};

// ---- Payroll -----------------------------------------------------------------------
export const CREDIT_STATUS_META = {
  HELD: m("Pending trial outcome", "warning", Hourglass, "Withheld until the unpaid trial resolves — not payable"),
  OPEN: m("Open", "info", CircleDot),
  EARNINGS_CLOSED: m("Earnings closed", "progress", FileClock),
  PENDING_WALLET_CREDIT: m("Closed — awaiting disbursement", "success", Wallet, "Final state today; no wallet module exists yet"),
  FORFEITED: m("Forfeited", "danger", Ban, "Unpaid trial failed — never paid"),
};
export const CREDIT_TYPE_META = {
  DAY: m("Day", "neutral", Sun),
  OVERTIME: m("Overtime", "neutral", Timer),
  WEEK_OFF_WORK: m("Week-off work", "neutral", CalendarDays),
  TRIAL: m("Trial", "neutral", FlaskConical),
  FESTIVAL: m("Festival", "neutral", PartyPopper),
  CORRECTION: m("Correction", "neutral", RotateCcw),
};
export const MONTH_CLOSE_META = {
  OPEN: m("Open", "info", CircleDot),
  EARNINGS_CLOSED: m("Earnings closed", "progress", FileClock),
  FULLY_CLOSED: m("Fully closed", "neutral", Lock),
};
export const DEDUCTION_TYPE_META = {
  FOOD: m("Food", "neutral", Utensils),
  ACCOMMODATION: m("Accommodation", "neutral", Home),
  TRAVEL: m("Travel", "neutral", Bus),
  CUSTOM: m("Custom", "neutral", Tag),
};
export const DEDUCTION_APPROVAL_META = {
  NOT_REQUIRED: m("Not required", "neutral", MinusCircle),
  PENDING_APPROVAL: m("Pending approval", "warning", Clock),
  APPROVED: m("Approved", "success", CheckCircle2),
  REJECTED: m("Rejected", "danger", XCircle),
};
export const ANOMALY_TYPE_META = {
  MISSING_UAN: m("Missing UAN", "neutral", IdCard),
  MISSING_ESIC: m("Missing ESIC", "neutral", ShieldAlert),
  NEGATIVE_NET: m("Negative net", "neutral", TrendingDown),
  DEDUCTION_CAPPED: m("Deduction capped", "neutral", Scissors),
};
export const ANOMALY_RESOLVED_META = {
  false: m("Open", "danger", AlertTriangle),
  true: m("Resolved", "neutral", CheckCircle2),
};
// ---- Uniform ---------------------------------------------------------------------------
export const UNIFORM_ORDER_STATUS_META = {
  ORDERED: m("Ordered", "warning", Clock, "Waiting for admin approval"),
  APPROVED: m("Approved", "info", CheckCircle2, "Approved — ready to dispatch"),
  DISPATCHED: m("Dispatched", "progress", Truck, "On its way — can no longer be cancelled"),
  RECEIVED: m("Received", "success", PackageCheck, "Worker confirmed receipt"),
  CANCELLED: m("Cancelled", "danger", Ban),
};
export const UNIFORM_SETTING_META = {
  MIN_DAYS_WORKED_FOR_FIRST_FREE: { label: "Days worked for first free uniform", unit: "days" },
  FREE_UNITS_PER_YEAR: { label: "Free units per calendar year", unit: "units" },
};

export const ACTIVE_STATUS_META = {
  ACTIVE: m("Active", "success", CheckCircle2),
  INACTIVE: m("Inactive", "neutral", MinusCircle),
};

// ---- Labels ----------------------------------------------------------------------------
export const humanizeEnum = (v) =>
  v ? String(v).toLowerCase().split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : "—";
export const metaLabel = (map, v) => map?.[v]?.label || humanizeEnum(v);
export const VACANCY_TYPE_LABELS = { SALARY: "Salary", DAILY: "Daily", HOURLY: "Hourly", PIECE_RATE: "Piece rate" };
export const PAY_RATE_UNIT = { SALARY: "/ month", DAILY: "/ day", HOURLY: "/ hour", PIECE_RATE: "/ piece" };

// ---- Formatters (display only — never compute money) ------------------------------------
const inr = (min, max) => new Intl.NumberFormat("en-IN", { minimumFractionDigits: min, maximumFractionDigits: max });
const INR2 = inr(2, 2);
const INR6 = inr(2, 6);

// null/undefined -> "N/A" (not applicable), never "₹0.00".
export const money = (v, { precise = false, na = "N/A" } = {}) =>
  v === null || v === undefined || v === "" ? na : `₹${(precise ? INR6 : INR2).format(Number(v))}`;
export const num = (v, na = "—") => (v === null || v === undefined || v === "" ? na : String(v));
export const percent = (v, na = "—") => (v === null || v === undefined ? na : `${v}%`);

export const fmtDate = (v) =>
  v ? new Date(v.length === 10 ? `${v}T00:00:00` : v).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
export const fmtDateTime = (v) =>
  v
    ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
    : "—";
export const fmtTime = (v) => (v ? new Date(v).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—");
// "09:00:00" -> "9:00 AM"
export const fmtClock = (hhmm) => {
  if (!hhmm) return "—";
  const [h, mm] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h, mm, 0, 0);
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
};
export const fmtMonth = (ym) =>
  ym ? new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : "—";

// Display-only elapsed time (allowed by the standing rule — not a money figure).
export const ageing = (from) => {
  if (!from) return "—";
  const mins = Math.max(0, Math.floor((Date.now() - new Date(from).getTime()) / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
};

// Local calendar helpers (IST browser clock) for form defaults/limits.
const pad = (n) => String(n).padStart(2, "0");
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const currentMonth = () => todayISO().slice(0, 7);
export const monthRange = (ym) => {
  const [y, mo] = ym.split("-").map(Number);
  const last = new Date(y, mo, 0).getDate();
  return { from: `${ym}-01`, to: `${ym}-${pad(last)}` };
};
// <input type="datetime-local"> value <-> ISO instant.
export const toLocalInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
