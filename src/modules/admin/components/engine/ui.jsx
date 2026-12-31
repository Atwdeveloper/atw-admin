"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Swal from "sweetalert2";
import { AlertCircle, CheckCircle2, ChevronRight, Filter, Loader2, MinusCircle, MoreVertical, ShieldOff, X } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import ActionMenuPortal from "../../../../common/components/ActionMenuPortal";
import { containerVariants, itemVariants } from "../../../../common/utils/motionVariants";
import { apiError } from "../../../../api/javaApi";
import { TOKENS } from "../../utils/engineMeta";

// Shared building blocks for the Vacancy / Attendance / Payroll screens. They
// reproduce the Company module's look (header card, rounded table card,
// company-style view modal) so the three engines read as one system.

// ---- Errors --------------------------------------------------------------------
const escapeHtml = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Every failure dialog goes through here: the server's message, one bullet per
// problem of a 422 (field-less ones included), a distinct "configuration gap"
// treatment for PAYROLL_RATE_NOT_CONFIGURED, an info look for DAY_CREDITED, and
// the traceId for support.
export const showApiError = (error, title = "Something went wrong", fallback) => {
  const err = apiError(error, fallback);
  const configGap = err.code === "PAYROLL_RATE_NOT_CONFIGURED";
  const credited = err.code === "DAY_CREDITED";
  const list = err.fieldErrorList || [];
  // With one problem the server's message already is that problem: don't repeat it.
  const showList = list.length > 1 || (list.length === 1 && list[0].message !== err.message);
  const listHtml = showList
    ? `<ul class="text-sm text-gray-700 text-left list-disc pl-5 mt-3 space-y-1">${list
        .map((f) => `<li>${f.field ? `<span class="font-medium">${escapeHtml(f.field)}</span>: ` : ""}${escapeHtml(f.message)}</li>`)
        .join("")}</ul>`
    : "";
  Swal.fire({
    icon: configGap ? "warning" : credited ? "info" : "error",
    title: configGap ? "ATW configuration gap" : credited ? "Already credited to payroll" : title,
    html: `
      <div class="text-sm text-gray-700">${escapeHtml(err.message)}</div>
      ${listHtml}
      ${configGap ? `<p class="text-xs text-amber-700 mt-3">A payroll setting has no value for that date. Retrying with different input won't help. A Super Admin must set it in Payroll Setup → Payroll Settings.</p>` : ""}
      ${err.traceId ? `<p class="text-[11px] text-gray-400 mt-3">Trace ID: <span class="font-mono select-all">${escapeHtml(err.traceId)}</span></p>` : ""}`,
  });
  return err;
};

// ONE look for "make this active / inactive" everywhere (menus, icon buttons, dialogs):
// Activate = green check-circle, Deactivate = minus-circle, and the words are always
// "Activate" / "Deactivate" (never "Make active", "Enable", "Toggle"). The badge that shows the
// current state still says Active / Inactive. Pass the CURRENT state.
export const ActivateIcon = CheckCircle2;
export const DeactivateIcon = MinusCircle;
export const statusAction = (isActive) =>
  isActive
    ? { label: "Deactivate", icon: MinusCircle, tone: "red", hover: "hover:bg-red-50 hover:text-red-600" }
    : { label: "Activate", icon: CheckCircle2, tone: "green", hover: "hover:bg-green-50 hover:text-green-600" };

// Short messages are a quick auto-closing toast. A long one (the server appends "⚠️ …" notes to it)
// would be cut off and vanish in 1.6s, so it gets a readable dialog the admin closes themselves.
export const toast = (title, icon = "success") => {
  const text = String(title ?? "");
  if (text.length <= 60) return Swal.fire({ icon, title: text, timer: 1600, showConfirmButton: false });
  const [main, ...notes] = text.split(/\s*⚠️\s*/).filter(Boolean);
  return Swal.fire({
    icon: notes.length ? "warning" : icon,
    title: notes.length ? "Saved, with a note" : "Done",
    width: 520,
    confirmButtonText: "OK",
    confirmButtonColor: "#2563eb",
    html: `<div class="text-sm text-gray-700 text-left leading-relaxed space-y-3">
      <p>${escapeHtml(main)}</p>
      ${notes.map((n) => `<p class="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">${escapeHtml(n)}</p>`).join("")}
    </div>`,
  });
};

export const confirmAction = async ({ title, text, html, confirmText = "Yes, continue", danger = false, icon = "warning" }) =>
  (
    await Swal.fire({
      title,
      text,
      html,
      icon,
      showCancelButton: true,
      confirmButtonText: confirmText,
      confirmButtonColor: danger ? "#d33" : "#2563eb",
    })
  ).isConfirmed;

// ---- Badges --------------------------------------------------------------------
export const StatusBadge = ({ meta, value, size = "md", showHint = false }) => {
  const entry = meta?.[value];
  if (!entry) return <span className="text-gray-400 text-sm">{value ? String(value) : "—"}</span>;
  const Icon = entry.icon;
  const sz = size === "sm" ? "text-[11px] px-2 py-0.5 gap-1" : "text-xs px-2.5 py-1 gap-1.5";
  return (
    <span
      title={entry.hint || entry.label}
      className={`inline-flex items-center w-fit rounded-full border font-medium whitespace-nowrap ${sz} ${TOKENS[entry.token]}`}
    >
      {Icon && <Icon size={size === "sm" ? 11 : 13} />}
      {entry.label}
      {showHint && entry.hint && <span className="font-normal opacity-80">· {entry.hint}</span>}
    </span>
  );
};

// Small, quiet provenance tag (entry method, credit type, removal reason...).
export const MetaTag = ({ meta, value }) => {
  const entry = meta?.[value];
  if (!entry) return null;
  const Icon = entry.icon;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-500" title={entry.label}>
      {Icon && <Icon size={12} />} {entry.label}
    </span>
  );
};

// ---- Page states -----------------------------------------------------------------
export const PageLoader = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <Loader2 className="h-8 w-8 text-indigo-600 animate-spin" />
  </div>
);

export const AccessDenied = ({ icon: Icon = ShieldOff, message, backTo = "/admin/dashboard", backLabel = "Go to Dashboard" }) => {
  const navigate = useNavigate();
  return (
    <div className="flex-1 bg-gray-50 p-4 flex items-center justify-center min-h-[60vh]">
      <div className="bg-white rounded-lg p-8 text-center max-w-md shadow-sm">
        <Icon className="w-16 h-16 mx-auto text-red-500 mb-4" />
        <h2 className="text-2xl font-bold text-gray-800 mb-2">Access Denied</h2>
        <p className="text-gray-600 mb-6">{message}</p>
        <button onClick={() => navigate(backTo)} className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
          {backLabel}
        </button>
      </div>
    </div>
  );
};

export const PageShell = ({ children }) => (
  <motion.div className="flex-1 bg-gray-50" initial="hidden" animate="visible" variants={containerVariants}>
    {children}
  </motion.div>
);

// Header card in the Company listing style: title + count chip on the left,
// actions on the right, filter toggle that attaches the panel underneath.
export const ListHeader = ({ title, count, countIcon: CountIcon, countLabel = "Total", subtitle, children, attached = false }) => (
  <motion.div
    variants={itemVariants}
    className={`bg-white p-4 border border-gray-200 shadow-sm ${attached ? "rounded-t-2xl border-b-0" : "mb-4 rounded-2xl"}`}
  >
    <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-3">
      <div className="px-4 py-1 min-w-0">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-xl md:text-2xl !font-bold text-gray-800">{title}</h1>
          {count !== undefined && (
            <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-sm font-semibold whitespace-nowrap">
              {CountIcon && <CountIcon className="w-3.5 h-3.5" />}
              {count} {countLabel}
            </span>
          )}
        </div>
        {subtitle && <p className="text-sm text-gray-500 mt-1">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">{children}</div>
    </div>
  </motion.div>
);

export const FilterToggle = ({ open, onClick }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-2 px-3 py-2 rounded-lg font-medium transition ${open ? "bg-blue-100 text-blue-700 border border-blue-200" : "bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-200"}`}
  >
    <Filter className="w-4 h-4" />
    <span className="hidden sm:inline">Filters</span>
  </button>
);

export const FilterPanel = ({ visible, onClear, children }) =>
  visible ? (
    <motion.div className="bg-white p-4 mb-4 rounded-b-2xl border border-gray-200 shadow-sm" variants={itemVariants} initial="hidden" animate="visible">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium text-gray-700">FILTER BY :</div>
          {onClear && (
            <button onClick={onClear} className="px-4 py-1.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50">
              Clear All
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-3 items-start">{children}</div>
      </div>
    </motion.div>
  ) : null;

export const PrimaryButton = ({ icon: Icon, children, className = "", tone = "blue", ...props }) => {
  const tones = {
    blue: "bg-blue-600 hover:bg-blue-700 text-white",
    green: "bg-green-600 hover:bg-green-700 text-white",
    purple: "bg-purple-600 hover:bg-purple-700 text-white",
    red: "bg-red-600 hover:bg-red-700 text-white",
    outline: "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50",
  };
  return (
    <button
      {...props}
      className={`flex items-center justify-center gap-2 whitespace-nowrap px-4 py-2 rounded-lg font-medium text-sm transition disabled:opacity-50 disabled:cursor-not-allowed ${tones[tone]} ${className}`}
    >
      {Icon && <Icon className="w-4 h-4" />}
      {children}
    </button>
  );
};

// ---- Table ----------------------------------------------------------------------
export const Th = ({ children, className = "" }) => (
  <th className={`px-6 py-4 text-left text-sm font-semibold text-gray-600 whitespace-nowrap ${className}`}>{children}</th>
);
export const Td = ({ children, className = "", ...props }) => (
  <td {...props} className={`px-6 py-4 text-sm text-gray-700 ${className}`}>
    {children}
  </td>
);

export const TableCard = ({ head, loading, isEmpty, colSpan, emptyIcon: EmptyIcon, emptyTitle, emptyHint, children }) => (
  <motion.div className="bg-white rounded-[22px] border border-[#DDDDDD] shadow-sm overflow-hidden" variants={itemVariants}>
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="bg-gray-50 border-b border-gray-200">
          <tr>{head}</tr>
        </thead>
        <tbody>
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <tr key={i} className="border-b border-gray-100">
                <td colSpan={colSpan} className="px-6 py-4">
                  <div className="h-5 bg-gray-100 rounded animate-pulse" />
                </td>
              </tr>
            ))
          ) : isEmpty ? (
            <tr>
              <td colSpan={colSpan} className="text-center py-12 text-gray-500">
                <div className="flex flex-col items-center">
                  {EmptyIcon && <EmptyIcon className="w-12 h-12 mx-auto text-gray-300 mb-3" />}
                  <p className="text-lg font-medium text-gray-600">{emptyTitle}</p>
                  {emptyHint && <p className="text-sm mt-1 text-gray-400 max-w-md">{emptyHint}</p>}
                </div>
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  </motion.div>
);

export const Pagination = ({ page, totalPages, onChange }) => {
  if (totalPages <= 1) return null;
  const btn = "px-3 py-2 rounded-xl border shadow-sm text-sm transition";
  return (
    <div className="flex items-center justify-center space-x-2 mt-6">
      <button disabled={page === 1} onClick={() => onChange(page - 1)} className={`${btn} ${page === 1 ? "bg-gray-200 text-gray-400 cursor-not-allowed" : "bg-white hover:bg-black hover:text-white"}`}>
        Prev
      </button>
      {[...Array(totalPages)].map((_, i) => {
        const p = i + 1;
        if (p === 1 || p === totalPages || (p >= page - 1 && p <= page + 1))
          return (
            <button key={p} onClick={() => onChange(p)} className={`w-10 h-10 flex items-center justify-center rounded-xl border text-sm shadow-sm transition ${page === p ? "bg-black text-white" : "bg-white hover:bg-black hover:text-white"}`}>
              {p}
            </button>
          );
        if (p === page - 3 || p === page + 3) return <span key={p} className="px-2">...</span>;
        return null;
      })}
      <button disabled={page === totalPages} onClick={() => onChange(page + 1)} className={`${btn} ${page === totalPages ? "bg-gray-200 text-gray-400 cursor-not-allowed" : "bg-white hover:bg-black hover:text-white"}`}>
        Next
      </button>
    </div>
  );
};

// Closer of the RowActions menu that is open right now. Each row keeps its own
// `open` state, so opening one row's menu calls this to close the previous one:
// only one ⋮ menu is ever shown at a time.
let closeOpenRowMenu = null;

// ⋮ row menu. items: [{ label, icon, onClick, danger?, tone?, divider?, hidden? }]
export const RowActions = ({ items }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    if (closeOpenRowMenu) closeOpenRowMenu();
    closeOpenRowMenu = close;
    const onDown = (e) => !e.target.closest(".action-menu-container") && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      if (closeOpenRowMenu === close) closeOpenRowMenu = null;
    };
  }, [open]);
  const visible = items.filter((i) => !i.hidden);
  if (!visible.length) return null;
  return (
    <div ref={ref} className="relative inline-block action-menu-container" onClick={(e) => e.stopPropagation()}>
      <button onClick={() => setOpen((o) => !o)} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800" title="Actions">
        <MoreVertical size={18} />
      </button>
      {open && (
        <ActionMenuPortal className="w-60 bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden text-left">
          {visible.map(({ label, icon: Icon, onClick, danger, tone, divider }, i) => (
            <button
              key={label}
              onClick={() => {
                setOpen(false);
                onClick();
              }}
              className={`w-full flex items-center gap-2 px-4 py-2 text-sm ${divider && i ? "border-t border-gray-100" : ""} ${
                danger || tone === "red" ? "text-red-600 hover:bg-red-50" : tone === "green" ? "text-green-600 hover:bg-green-50" : "text-gray-700 hover:bg-gray-50"
              }`}
            >
              {Icon && <Icon size={16} />}
              {label}
            </button>
          ))}
        </ActionMenuPortal>
      )}
    </div>
  );
};

// ---- Modal (Company view-modal style) ---------------------------------------------------
const SIZES = { sm: "max-w-lg", md: "max-w-2xl", lg: "max-w-4xl", xl: "max-w-6xl" };

export const Modal = ({ open, onClose, icon: Icon, iconTone = "bg-blue-100 text-blue-600", title, subtitle, badge, size = "md", children, footer, busy }) => (
  <AnimatePresence>
    {open && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={busy ? undefined : onClose} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
        <motion.div
          initial={{ scale: 0.9, opacity: 0, y: 30 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.9, opacity: 0, y: 30 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className={`relative bg-white rounded-2xl shadow-2xl w-full ${SIZES[size]} max-h-[90vh] flex flex-col`}
        >
          <div className="sticky top-0 bg-white px-6 py-4 border-b border-slate-200 rounded-t-2xl z-10">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center space-x-4 min-w-0">
                {Icon && (
                  <div className={`w-12 h-12 shrink-0 rounded-xl flex items-center justify-center ${iconTone}`}>
                    <Icon className="w-7 h-7" />
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-xl font-bold text-slate-900 truncate flex items-center gap-2 flex-wrap">
                    <span className="truncate">{title}</span>
                    {badge}
                  </h3>
                  {subtitle && <div className="text-sm text-slate-500 mt-0.5">{subtitle}</div>}
                </div>
              </div>
              <button onClick={onClose} disabled={busy} aria-label="Close" className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-40">
                <X className="w-6 h-6" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-6">{children}</div>
          {footer && <div className="sticky bottom-0 bg-white px-6 py-4 border-t border-slate-200 rounded-b-2xl">{footer}</div>}
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

export const ModalFooter = ({ left, onCancel, cancelLabel = "Cancel", children, busy }) => (
  <div className="flex items-center justify-between gap-3 flex-wrap">
    <div className="text-sm text-slate-500">{left}</div>
    <div className="flex gap-3">
      {onCancel && (
        <button onClick={onCancel} disabled={busy} className="px-4 py-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50">
          {cancelLabel}
        </button>
      )}
      {children}
    </div>
  </div>
);

export const SubmitButton = ({ busy, children, tone = "blue", disabled, ...props }) => (
  <PrimaryButton tone={tone} disabled={busy || disabled} {...props}>
    {busy && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
    {children}
  </PrimaryButton>
);

export const Card = ({ title, icon, right, children, className = "" }) => (
  <div className={`bg-slate-50 rounded-xl p-6 hover:shadow-lg transition-shadow duration-300 ${className}`}>
    {(title || right) && (
      <div className="flex items-center justify-between gap-2 mb-4 min-h-9">
        <h4 className="text-lg font-semibold text-slate-900 flex items-center">
          {icon}
          <span className="ml-2">{title}</span>
        </h4>
        {right}
      </div>
    )}
    {children}
  </div>
);

export const DetailItem = ({ icon, label, value, mono }) => (
  <div className="flex flex-col gap-1 min-w-0">
    <div className="flex items-center gap-2 text-sm text-slate-600">
      {icon}
      <span>{label}</span>
    </div>
    <span className={`break-words ${value === null || value === undefined || value === "" ? "text-slate-400" : `text-slate-900 ${mono ? "font-mono tracking-wide" : "font-medium"}`}`}>
      {value === null || value === undefined || value === "" ? "Not Provided" : value}
    </span>
  </div>
);

export const StatCard = ({ icon, label, value, hint }) => (
  <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs hover:shadow-md transition-all duration-300">
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-sm text-slate-500 mb-1">{label}</p>
        <div className="text-lg font-medium break-all text-slate-900">{value}</div>
        {hint && <p className="text-xs text-slate-400 mt-0.5">{hint}</p>}
      </div>
      <div className="p-2 bg-slate-100 rounded-lg shrink-0">{icon}</div>
    </div>
  </div>
);

export const EmptyState = ({ icon: Icon, text }) => (
  <div className="text-center py-4">
    {Icon && <Icon className="w-8 h-8 text-slate-300 mx-auto mb-2" />}
    <p className="text-sm text-slate-500">{text}</p>
  </div>
);

export const Notice = ({ tone = "info", icon: Icon = AlertCircle, children, className = "" }) => (
  <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${TOKENS[tone]} ${className}`}>
    <Icon size={16} className="shrink-0 mt-0.5" />
    <div className="min-w-0">{children}</div>
  </div>
);

// ---- Form fields ----------------------------------------------------------------------------
export const FieldError = ({ message }) =>
  message ? (
    <p className="text-red-500 text-sm mt-1 flex items-center gap-1">
      <AlertCircle size={14} /> {message}
    </p>
  ) : null;

export const Field = ({ label, required, error, hint, children, className = "", locked }) => (
  <div className={className}>
    {label && (
      <label className="text-sm text-slate-600 flex items-center gap-1 mb-1">
        {label} {required && <span className="text-red-500">*</span>}
        {locked && <span className="ml-1 text-[10px] uppercase tracking-wide bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">Locked</span>}
      </label>
    )}
    {children}
    {hint && !error && <p className="text-xs text-gray-500 mt-1">{hint}</p>}
    <FieldError message={error} />
  </div>
);

const inputCls = (error, disabled) =>
  `w-full px-3 py-2 rounded-lg border text-sm ${error ? "border-red-500" : "border-gray-300"} ${disabled ? "bg-gray-100 cursor-not-allowed text-gray-500" : "bg-white"} focus:outline-none focus:ring-1 focus:ring-blue-500`;

export const TextInput = ({ error, disabled, className = "", ...props }) => (
  <input {...props} disabled={disabled} className={`${inputCls(error, disabled)} ${className}`} />
);

export const SelectInput = ({ error, disabled, options, placeholder, className = "", ...props }) => (
  <select {...props} disabled={disabled} className={`${inputCls(error, disabled)} ${className}`}>
    {placeholder !== undefined && <option value="">{placeholder}</option>}
    {options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);

export const TextArea = ({ error, disabled, className = "", ...props }) => (
  <textarea {...props} disabled={disabled} className={`${inputCls(error, disabled)} min-h-[80px] ${className}`} />
);

export const Toggle = ({ checked, onChange, label, disabled, hint }) => (
  <label className={`flex items-start gap-3 ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}>
    <span className="relative inline-flex shrink-0 mt-0.5">
      <input type="checkbox" className="sr-only peer" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="w-10 h-6 bg-gray-300 rounded-full peer-checked:bg-blue-600 transition-colors" />
      <span className="absolute left-0.5 top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform peer-checked:translate-x-4" />
    </span>
    <span>
      <span className="text-sm text-slate-700">{label}</span>
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </span>
  </label>
);

// Segmented control (e.g. AUTO / MANUAL).
export const Segmented = ({ value, options, onChange, disabled }) => (
  <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden">
    {options.map((o) => (
      <button
        type="button"
        key={o.value}
        disabled={disabled}
        onClick={() => onChange(o.value)}
        className={`px-4 py-1.5 text-sm font-medium transition ${value === o.value ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-50"} disabled:opacity-60`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

// Tab strip used by Reports / Configuration.
export const Tabs = ({ tabs, value, onChange }) => (
  <div className="flex flex-wrap gap-2 mb-4">
    {tabs.map(({ key, label, icon: Icon }) => (
      <button
        key={key}
        onClick={() => onChange(key)}
        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition ${value === key ? "bg-blue-600 text-white border-blue-600 shadow" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"}`}
      >
        {Icon && <Icon size={16} />}
        {label}
        <ChevronRight size={14} className={value === key ? "opacity-100" : "opacity-0"} />
      </button>
    ))}
  </div>
);
