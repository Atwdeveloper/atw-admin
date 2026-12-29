import {
  AlertTriangle,
  Ban,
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
  HelpCircle,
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
  WEEK_OFF: m("Week-off", "neutral", CalendarDays, "A rostered day off"),
};
// One entry of a day's approvals[] / one queue row (docs/attendance-api.md).
export const APPROVAL_STATUS_META = {
  PENDING: m("Pending", "warning", Clock, "Waiting for a different admin"),
  APPROVED: m("Approved", "success", CheckCircle2, "A different admin signed off"),
  SELF_APPROVED: m("Self-approved", "info", UserCheck, "No other eligible approver existed"),
  SYSTEM_APPROVED: m("System-approved", "info", Cpu, "Approved by the system (billing day)"),
  REJECTED: m("Rejected", "danger", XCircle),
  CANCELLED: m("Cancelled", "neutral", Ban, "Withdrawn — the request no longer applies"),
};
export const APPROVAL_SUBJECT_META = {
  MANUAL_ENTRY: m("Manual entry", "neutral", PenLine, "Entered by an admin"),
  FORGOTTEN_CHECKOUT: m("Forgotten check-out", "neutral", Clock3, "No check-out was recorded"),
  LATE_ARRIVAL: m("Late arrival", "neutral", Timer, "Checked in after the grace period"),
  NORMAL_DAY: m("Normal day", "neutral", Sun, "Normal-day approval is set to Manual"),
  OVERTIME: m("Overtime", "neutral", Hourglass, "Extra minutes beyond the shift"),
  WEEK_OFF_WORK: m("Week-off work", "neutral", CalendarDays, "Worked on a rostered day off"),
  UNITS: m("Units", "neutral", PackageCheck, "Pieces completed (Piece Rate)"),
  CORRECTION: m("Correction", "neutral", RotateCcw, "A change to a day already credited to payroll"),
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
// Step 1i: a credit's status is its money state. Daily / Hourly / Piece Rate pay is
// Released at once; Salary pay waits as Pending until its payroll month is released.
export const CREDIT_STATUS_META = {
  HELD: m("Held (trial)", "neutral", Hourglass, "Withheld until the unpaid trial is passed — not payable yet"),
  PENDING: m("Pending", "warning", Clock, "Salary pay waiting for its payroll month to be released"),
  RELEASED: m("Released", "success", CheckCircle2, "Released for payment — no money moves until the wallet exists"),
  FORFEITED: m("Forfeited", "danger", Ban, "Unpaid trial failed — never paid"),
};
export const RELEASE_KIND_META = {
  AT_ONCE: m("At once", "neutral", CheckCircle2, "Released the moment it was credited"),
  MONTH_RELEASE: m("With the month", "neutral", CalendarCheck2, "Released with its payroll month"),
  EXIT: m("At exit", "neutral", LogOut, "Released when the worker left"),
};
export const CREDIT_TYPE_META = {
  DAY: m("Day", "neutral", Sun),
  SALARY_DAY: m("Salary day", "neutral", CalendarDays),
  OVERTIME: m("Overtime", "neutral", Timer),
  WEEK_OFF_WORK: m("Week-off work", "neutral", CalendarDays),
  FESTIVAL_WORK: m("Festival work", "neutral", PartyPopper),
  CORRECTION: m("Correction", "neutral", RotateCcw),
};
// Credit detail line kinds (step 2a-2 / 2a-3).
export const EARNING_LINE_KIND_META = {
  COMPONENT: m("Component", "neutral", Tag),
  MONTH_END_ADJUSTMENT: m("Month-end adjustment", "neutral", CalendarCheck2),
  ARREARS: m("Arrears", "neutral", RotateCcw, "A correction's change on a component"),
};
export const STATUTORY_LINE_KIND_META = {
  CALCULATED: m("Calculated", "neutral", Tag),
  CORRECTION: m("Correction", "neutral", RotateCcw, "A correction's change on this row"),
  ARREARS: m("Arrears", "neutral", RotateCcw, "A late notice's rate change on this row (base 0)"),
};
// Step 2a-3: where a correction credit came from, and a late notice's progress.
export const CORRECTION_SOURCE_META = {
  ATTENDANCE: m("Attendance", "neutral", CalendarCheck2, "An approved correction request"),
  LATE_NOTICE: m("Late notice", "neutral", FileClock, "Arrears posted by payroll"),
};
export const LATE_NOTICE_STATUS_META = {
  NOT_STARTED: m("Not started", "neutral", MinusCircle),
  PENDING: m("In progress", "warning", Clock),
  DONE: m("Done", "success", CheckCircle2),
  NOT_AUTOMATIC: m("Settle by hand", "danger", AlertTriangle),
};
export const SWEEP_WAITING_REASON_META = {
  ATTENDANCE_MISSING: m("Attendance missing", "neutral", CalendarX2),
  APPROVAL_PENDING: m("Approval pending", "warning", Clock),
  CHECKOUT_MISSING: m("Check-out missing", "warning", Clock3),
  UNITS_PENDING: m("Units pending", "warning", PackageCheck),
  FIRST_DAY_PENDING: m("First day pending", "neutral", CalendarDays),
};
export const EARNING_SECTION_META = {
  PAY_RATE_BREAKUP: m("Pay rate breakup", "neutral", Tag),
  BENEFITS: m("Benefits", "neutral", Tag),
  EXTRA_PAY: m("Extra pay", "neutral", Tag),
};
// EARNINGS_CLOSED is shown as "Released" since step 1i (the month's Salary pay is released).
export const MONTH_CLOSE_META = {
  OPEN: m("Open", "info", CircleDot, "Salary pay is still Pending"),
  EARNINGS_CLOSED: m("Released", "progress", FileClock, "Salary pay released. No money moves until the wallet exists"),
  FULLY_CLOSED: m("Fully closed", "neutral", Lock, "Final: nothing more of this company counts in this month"),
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
  MISSING_DOB: m("Missing date of birth", "neutral", IdCard),
  CORRECTION_LIMITED: m("Correction limited", "neutral", Scissors),
  DEDUCTION_OVER_WALL: m("Deduction over wall", "neutral", Scissors),
  MONTH_NET_NEGATIVE: m("Month net negative", "neutral", TrendingDown, "Resolves by itself"),
  RELEASE_SHORTFALL: m("Release shortfall", "neutral", TrendingDown),
  ARREARS_NOT_AUTOMATIC: m("Arrears — settle by hand", "neutral", FileClock),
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

// ---- Partner ---------------------------------------------------------------------------
export const PARTNER_STATUS_META = {
  PENDING_APPROVAL: m("Pending approval", "warning", Clock, "Registered — KYC must be verified before approval"),
  ACTIVE: m("Active", "success", CheckCircle2),
  SUSPENDED: m("Suspended", "warning", ShieldAlert, "Temporarily blocked — can be reinstated"),
  REJECTED: m("Rejected", "danger", XCircle, "Can be resubmitted for approval"),
  TERMINATED: m("Terminated", "neutral", Ban, "Final — the partner is read-only"),
};
// State of a commission-rule assignment on a partner's timeline (computed by the backend).
export const RULE_STATE_META = {
  CURRENT: m("Current", "success", CheckCircle2, "The rule the partner earns under today"),
  UPCOMING: m("Upcoming", "info", Hourglass, "Starts on its effective date"),
  PAST: m("Past", "neutral", Clock),
  CANCELLED: m("Cancelled", "danger", Ban),
};
export const LINK_ORIGIN_META = {
  ONBOARDING: m("Onboarded", "info", UserCheck, "Brought to ATW by this partner"),
  TRANSFER: m("Transferred in", "progress", RefreshCw, "Taken over from another partner"),
};
export const LINK_END_META = {
  TRANSFERRED: m("Transferred", "progress", RefreshCw),
  ENDED: m("Ended", "neutral", MinusCircle),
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

// ---- Dates & times: always India time (IST), whatever the browser's zone ----------------
// yyyy-MM-dd is an IST calendar day: never pass it through new Date("2026-12-05")
// as a local date. Timestamps arrive in UTC ("…Z") and are shown in IST.
const IST = "Asia/Kolkata";
const IST_OFFSET = "+05:30";
const isDateOnly = (v) => typeof v === "string" && v.length === 10;
export const fmtDate = (v) =>
  v
    ? isDateOnly(v)
      ? new Date(`${v}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
      : new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST })
    : "—";
export const fmtDateTime = (v) =>
  v
    ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: IST })
    : "—";
export const fmtTime = (v) => (v ? new Date(v).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: IST }) : "—");
// "09:00:00" -> "9:00 AM" (a wall-clock time: no zone conversion)
export const fmtClock = (hhmm) => {
  if (!hhmm) return "—";
  const [h, mm] = hhmm.split(":").map(Number);
  const d = new Date(Date.UTC(2000, 0, 1, h, mm));
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
};
export const fmtMonth = (ym) =>
  ym ? new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) : "—";

// Display-only elapsed time (allowed by the standing rule — not a money figure).
export const ageing = (from) => {
  if (!from) return "—";
  const mins = Math.max(0, Math.floor((Date.now() - new Date(from).getTime()) / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
};

// IST calendar helpers for form defaults/limits.
const pad = (n) => String(n).padStart(2, "0");
// A Date's wall-clock parts in IST.
const istParts = (d) => {
  const ist = new Date(d.getTime() + 330 * 60000);
  return { y: ist.getUTCFullYear(), mo: ist.getUTCMonth() + 1, d: ist.getUTCDate(), h: ist.getUTCHours(), mi: ist.getUTCMinutes() };
};
export const todayISO = () => {
  const { y, mo, d } = istParts(new Date());
  return `${y}-${pad(mo)}-${pad(d)}`;
};
export const currentMonth = () => todayISO().slice(0, 7);
export const monthRange = (ym) => {
  const [y, mo] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${pad(last)}` };
};
// <input type="datetime-local"> value (read as IST) <-> UTC ISO instant with a Z.
export const toLocalInput = (iso) => {
  if (!iso) return "";
  const { y, mo, d, h, mi } = istParts(new Date(iso));
  return `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}`;
};
export const fromLocalInput = (v) => (v ? new Date(`${v}:00${IST_OFFSET}`).toISOString() : null);
