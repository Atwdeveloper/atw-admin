"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import Swal from "sweetalert2";
import {
  AlertTriangle,
  Building2,
  Calendar,
  ChevronDown,
  Coins,
  Eye,
  FileText,
  Hourglass,
  Layers,
  Loader2,
  Play,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Timer,
  User,
  Wallet,
} from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import {
  CREDIT_STATUSES,
  LIVE_CREDIT_TYPES,
  getAnomaliesAPI,
  getPayrollCreditAPI,
  getPayrollCreditsAPI,
  runPayrollSweepAPI,
} from "../../../../api/adminV1/payrollAPI";
import { useEntityNames, usePagedList } from "../../adminhooks/useEngineData";
import { MultiFilter, SelectFilter } from "../../components/worker/ListingFilters";
import { CompanySelect, WorkerSelect } from "../../components/engine/pickers";
import {
  AccessDenied,
  Card,
  DetailItem,
  FilterPanel,
  FilterToggle,
  ListHeader,
  MetaTag,
  Modal,
  ModalFooter,
  Notice,
  PageShell,
  Pagination,
  PrimaryButton,
  StatCard,
  StatusBadge,
  TableCard,
  Td,
  Th,
  showApiError,
} from "../../components/engine/ui";
import {
  CORRECTION_SOURCE_META,
  CREDIT_STATUS_META,
  CREDIT_TYPE_META,
  EARNING_LINE_KIND_META,
  EARNING_SECTION_META,
  RELEASE_KIND_META,
  STATUTORY_LINE_KIND_META,
  SWEEP_WAITING_REASON_META,
  VACANCY_TYPE_LABELS,
  fmtDate,
  fmtDateTime,
  fmtMonth,
  metaLabel,
  money,
} from "../../utils/engineMeta";

const DEFAULT = { companyId: "", workerId: "", types: [], statuses: [], trial: "", payrollMonth: "", from: "", to: "" };
const p6 = (v) => money(v, { precise: true });
const TRIAL_OPTIONS = [
  { key: "", label: "Trial: all" },
  { key: "true", label: "Trial days only" },
  { key: "false", label: "Not trial" },
];
const PENDING_NOTE =
  "Pending: Salary pay waits for its month's release (\"Release last month\" on the Month close screen, from the 1st; if nobody does it, the nightly job releases it on billing day). If the worker leaves first, it is released at exit. The pay slip, the salary sheet and the ECR count it already.";

// ---- Credit detail ----------------------------------------------------------------------
// Every figure is shown exactly as the server sent it: nothing here adds or splits money.
const LineTable = ({ head, children }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-slate-500 border-b border-slate-200">{head}</tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
const H = ({ children, right }) => <th className={`py-1.5 pr-3 font-medium ${right ? "text-right" : ""}`}>{children}</th>;
const C = ({ children, right, mono, className = "" }) => (
  <td className={`py-1.5 pr-3 align-top ${right ? "text-right whitespace-nowrap" : ""} ${mono ? "font-mono text-xs" : ""} ${className}`}>{children}</td>
);

export const CreditDetailModal = ({ creditId, open, onClose }) => {
  const [currentId, setCurrentId] = useState(creditId);
  const [c, setC] = useState(null);
  const [showSnapshot, setShowSnapshot] = useState(false);
  const names = useEntityNames({ workerIds: [c?.workerId], companyIds: [c?.companyId], adminIds: [c?.correction?.requestedByAdminId, c?.correction?.approvedByAdminId] });
  useEffect(() => {
    if (open) setCurrentId(creditId);
  }, [open, creditId]);
  useEffect(() => {
    if (!open || !currentId) return;
    let alive = true;
    setC(null);
    setShowSnapshot(false);
    getPayrollCreditAPI(currentId)
      .then((r) => alive && setC(r))
      .catch((e) => {
        if (!alive) return;
        showApiError(e, "Could not load credit");
        onClose();
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentId]);

  const earningsBySection = ["PAY_RATE_BREAKUP", "BENEFITS", "EXTRA_PAY"]
    .map((sec) => ({ sec, rows: (c?.earnings || []).filter((e) => e.section === sec) }))
    .filter((g) => g.rows.length);
  const isCorrection = c?.creditType === "CORRECTION";
  const cor = c?.correction;
  const lateNotice = cor?.source === "LATE_NOTICE";
  const link = (id, text) => (
    <button onClick={() => setCurrentId(id)} className="text-blue-600 hover:underline">
      {text}
    </button>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      icon={Receipt}
      iconTone="bg-emerald-100 text-emerald-600"
      title={c ? `${names.workerName(c.workerId)} — ${fmtDate(c.creditDate)}` : "Payroll Credit"}
      badge={c && <StatusBadge meta={CREDIT_STATUS_META} value={c.status} />}
      subtitle={
        c && (
          <span className="flex items-center gap-2 flex-wrap">
            <Building2 size={14} /> {names.companyName(c.companyId)} · <MetaTag meta={CREDIT_TYPE_META} value={c.creditType} />
            {c.vacancyType && <span>· {VACANCY_TYPE_LABELS[c.vacancyType] || c.vacancyType}</span>}
            {c.trial && <span className="text-[10px] uppercase bg-violet-100 text-violet-700 px-1.5 rounded">Trial</span>}
          </span>
        )
      }
      footer={<ModalFooter onCancel={onClose} cancelLabel="Close" left="Figures are exactly as computed by the payroll engine (6 decimal places)." />}
    >
      {!c ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="space-y-5">
          {c.status === "HELD" && <Notice tone="warning" icon={Hourglass}>Held (trial) — computed in full but not payable until the unpaid trial is passed. It is forfeited if the worker leaves first.</Notice>}
          {c.status === "FORFEITED" && <Notice tone="danger">Forfeited — the unpaid trial failed. Kept for audit only; this amount is never paid.</Notice>}
          {c.status === "PENDING" && <Notice tone="warning" icon={Hourglass}>{PENDING_NOTE}</Notice>}
          {c.status === "RELEASED" && (
            <Notice tone="success" icon={Receipt}>
              Released{c.releaseKind ? ` — ${metaLabel(RELEASE_KIND_META, c.releaseKind).toLowerCase()}` : ""}
              {c.releasedAt ? `, ${fmtDateTime(c.releasedAt)}` : ""}. No money has moved yet: the wallet doesn't exist.
            </Notice>
          )}
          {c.toRecover && <Notice tone="danger" icon={AlertTriangle}>To recover — pay already released that is owed back. No money moves until the wallet exists.</Notice>}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard icon={<Coins className="text-blue-500" />} label="Gross" value={p6(c.grossAmount)} />
            <StatCard icon={<ShieldCheck className="text-indigo-500" />} label="Worker statutory" value={p6(c.workerStatutoryTotal)} />
            <StatCard icon={<Receipt className="text-rose-500" />} label="Deductions" value={p6(c.totalDeductionsApplied)} />
            <StatCard icon={<Wallet className="text-green-500" />} label="Net" value={p6(c.netAmount)} hint={`Paid in ${fmtMonth(c.payrollMonth)}`} />
            <StatCard icon={<Layers className="text-purple-500" />} label="To funds" value={p6(c.fundTotal)} />
            <StatCard icon={<ShieldCheck className="text-emerald-500" />} label="Company statutory" value={p6(c.companyStatutoryTotal)} hint="Paid by the company, for information" />
            <StatCard icon={<Coins className="text-amber-500" />} label="Min-wage top-up" value={p6(c.minWageTopUp)} hint="Already inside the lines" />
            <StatCard icon={<Timer className="text-purple-500" />} label="Overtime" value={c.overtimeMinutes ? `${c.overtimeMinutes} min` : "—"} />
          </div>
          {c.belowMinimumWage && <Notice tone="warning">The day earned less than the minimum wage before the top-up.</Notice>}

          {(isCorrection || c.corrections?.length > 0) && (
            <Card title="Correction chain" icon={<RotateCcw className="text-orange-500" />}>
              {isCorrection && (
                <div className="space-y-3 text-sm">
                  {cor && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <DetailItem label="Source" value={<MetaTag meta={CORRECTION_SOURCE_META} value={cor.source} />} />
                      <DetailItem label="What changed" value={cor.changeSummary} />
                      <DetailItem label="Reason" value={cor.reason} />
                      {lateNotice ? (
                        <DetailItem label="Posted by" value="Payroll (late notice)" />
                      ) : (
                        <>
                          <DetailItem label="Asked by" value={cor.requestedBy?.name || names.adminName(cor.requestedByAdminId)} />
                          <DetailItem label="Approved by" value={`${cor.approvedBy?.name || names.adminName(cor.approvedByAdminId)}${cor.selfApproved ? " (self-approved)" : ""}`} />
                        </>
                      )}
                      <DetailItem label="Posted" value={fmtDateTime(cor.postedAt)} />
                      {lateNotice && cor.statutoryCategoryVersionId && <DetailItem label="Late notice" value={cor.statutoryCategoryVersionId} mono />}
                    </div>
                  )}
                  {c.original && (
                    <p>
                      Corrects {link(c.original.id, `the ${metaLabel(CREDIT_TYPE_META, c.original.creditType)} credit of ${fmtDate(c.original.creditDate)}`)} — {p6(c.original.grossAmount)} gross, {p6(c.original.netAmount)} net (
                      {metaLabel(CREDIT_STATUS_META, c.original.status)}, paid in {fmtMonth(c.original.payrollMonth)}).
                    </p>
                  )}
                </div>
              )}
              {c.corrections?.length > 0 && (
                <div className="space-y-1 text-sm">
                  <p className="text-xs text-slate-500">Corrections posted against this credit. Its own amounts never change.</p>
                  {c.corrections.map((k) => (
                    <p key={k.id}>
                      {link(k.id, `Correction paid in ${fmtMonth(k.payrollMonth)}`)} — {p6(k.grossAmount)} gross, {p6(k.netAmount)} net ({metaLabel(CREDIT_STATUS_META, k.status)})
                      {k.toRecover && <span className="text-red-600"> · to recover</span>}
                    </p>
                  ))}
                </div>
              )}
            </Card>
          )}

          {earningsBySection.map(({ sec, rows }) => (
            <Card key={sec} title={`Earnings — ${metaLabel(EARNING_SECTION_META, sec)}`} icon={<Layers className="text-indigo-500" />}>
              <LineTable head={<><H>Component</H><H>Goes to</H><H right>Amount</H></>}>
                {rows.map((e, i) => (
                  <tr key={`${e.payComponentId}-${i}`} className="border-b border-slate-100 last:border-0">
                    <C>
                      {e.payslipName || e.name}
                      {e.payslipName && e.payslipName !== e.name && <span className="block text-xs text-slate-400">{e.name}</span>}
                      {e.lineKind && e.lineKind !== "COMPONENT" && <span className="block text-xs text-slate-500">{metaLabel(EARNING_LINE_KIND_META, e.lineKind)}</span>}
                      {e.extraPayPart && <span className="block text-xs text-slate-400">Extra pay</span>}
                    </C>
                    <C>{e.goesTo === "FUND" ? "Fund" : "Wallet"}</C>
                    <C right mono>{p6(e.amount)}</C>
                  </tr>
                ))}
              </LineTable>
            </Card>
          ))}
          {(c.earnings || []).length === 0 && !isCorrection && <Notice tone="neutral">This credit has no earning lines.</Notice>}

          {(c.statutory || []).length > 0 && (
            <Card title="Statutory" icon={<ShieldCheck className="text-blue-500" />}>
              <LineTable head={<><H>Line</H><H>Paid by</H><H right>Rate</H><H right>Base</H><H right>Amount</H></>}>
                {c.statutory.map((l, i) => (
                  <tr key={`${l.statutoryComponentId}-${i}`} className="border-b border-slate-100 last:border-0">
                    <C>
                      {l.name}
                      <span className="block text-xs text-slate-400">{l.reportField}</span>
                      {l.lineKind && l.lineKind !== "CALCULATED" && <span className="block text-xs text-slate-500">{metaLabel(STATUTORY_LINE_KIND_META, l.lineKind)}</span>}
                      {l.note && <span className="block text-xs text-amber-700">{l.note}</span>}
                    </C>
                    <C>{l.paidBy === "COMPANY" ? "Company" : "Worker"}</C>
                    <C right>{l.ratePercent != null ? `${l.ratePercent}%` : "—"}</C>
                    <C right mono>{p6(l.baseAmount)}</C>
                    <C right mono>{p6(l.amount)}</C>
                  </tr>
                ))}
              </LineTable>
              <p className="text-xs text-slate-500 mt-2">Company lines are billed on top of the wage and never reduce the worker's net.</p>
            </Card>
          )}

          {(c.deductions || []).length > 0 && (
            <Card title="Deductions taken" icon={<Receipt className="text-rose-500" />}>
              <LineTable head={<><H>Type</H><H>Frequency</H><H right>Amount</H></>}>
                {c.deductions.map((d) => (
                  <tr key={d.deductionId} className="border-b border-slate-100 last:border-0">
                    <C>
                      {d.deductionTypeName}
                      {d.reason && <span className="block text-xs text-slate-400">{d.reason}</span>}
                    </C>
                    <C>{d.recurring ? "Recurring" : "One-time"}</C>
                    <C right mono>{p6(d.amount)}</C>
                  </tr>
                ))}
              </LineTable>
              <p className="text-xs text-slate-500 mt-2">What the deduction walls let through.</p>
            </Card>
          )}

          <Card title="Audit" icon={<FileText className="text-slate-500" />}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <DetailItem label="Attendance record" value={c.attendanceId || "None (Salary week-off)"} mono={!!c.attendanceId} />
              <DetailItem label="Assignment" value={c.vacancyApplicationId} mono />
              <DetailItem label="Work date" value={fmtDate(c.creditDate)} />
              <DetailItem label="Paid in month" value={fmtMonth(c.payrollMonth)} />
              <DetailItem label="Computed" value={fmtDateTime(c.createdAt)} />
              {c.versions && (
                <DetailItem
                  label="Rule versions"
                  value={`Pay Structure v${c.versions.payStructureVersionNo ?? "—"}`}
                />
              )}
              {c.versions?.minimumWageRateId && <DetailItem label="Minimum wage rate" value={c.versions.minimumWageRateId} mono />}
            </div>
            {c.snapshot && (
              <div className="mt-4">
                <button onClick={() => setShowSnapshot((v) => !v)} className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700">
                  <ChevronDown size={14} className={showSnapshot ? "rotate-180" : ""} /> Snapshot (read-only)
                </button>
                {showSnapshot && <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px]">{JSON.stringify(c.snapshot, null, 2)}</pre>}
              </div>
            )}
          </Card>
        </div>
      )}
    </Modal>
  );
};

// ---- Retry now: the payroll sweep -------------------------------------------------------------
const WAITING_TODO = {
  ATTENDANCE_MISSING: "Record the day (manual entry).",
  APPROVAL_PENDING: "Decide it in the approvals queue. If nobody does, the system approves it on a later billing day.",
  CHECKOUT_MISSING: "The worker checks out, or flag a forgotten check-out. The hourly job flags it anyway once its check-out closes.",
  UNITS_PENDING: "Record the units, or decide them in the queue.",
  FIRST_DAY_PENDING: "Nothing: the next run after day 1 pays it.",
};
const SweepResultModal = ({ result, open, onClose, onOpenQueue }) => {
  if (!result) return null;
  const counts = [
    ["Absences recorded", result.absencesRecorded],
    ["Assignments visited", result.assignmentsVisited],
    ["Days processed", result.daysProcessed],
    ["Credits created", result.creditsCreated],
    ["Assignments settled", result.assignmentsSettled],
  ];
  return (
    <Modal open={open} onClose={onClose} size="lg" icon={Play} iconTone="bg-purple-100 text-purple-600" title="Retry now finished" subtitle="The same walk the nightly job runs at 01:00."
      footer={<ModalFooter onCancel={onClose} cancelLabel="Close" />}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {counts.map(([label, n]) => (
            <StatCard key={label} icon={<Layers className="text-purple-500" />} label={label} value={n ?? 0} />
          ))}
        </div>
        <Card title={`Problems (${result.problemCount ?? 0})`} icon={<AlertTriangle className="text-red-500" />}>
          {(result.problems || []).length === 0 ? (
            <p className="text-sm text-slate-500">No assignment failed.</p>
          ) : (
            <>
              <LineTable head={<><H>Assignment</H><H>Problem</H></>}>
                {result.problems.map((p, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-0">
                    <C mono>{p.vacancyApplicationId}</C>
                    <C>{p.message}</C>
                  </tr>
                ))}
              </LineTable>
              {result.problemCount > result.problems.length && <p className="text-xs text-slate-500 mt-2">Showing the first {result.problems.length} of {result.problemCount}.</p>}
            </>
          )}
        </Card>
        <Card title={`Waiting (${result.waitingCount ?? 0})`} icon={<Hourglass className="text-amber-500" />}>
          {(result.waiting || []).length === 0 ? (
            <p className="text-sm text-slate-500">Nothing is waiting.</p>
          ) : (
            <>
              <p className="text-xs text-slate-500 mb-2">A day that isn't final yet waits. That is normal.</p>
              <LineTable head={<><H>Assignment</H><H>Day</H><H>Why</H><H>What to do</H></>}>
                {result.waiting.map((w, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-0">
                    <C mono>{w.vacancyApplicationId}</C>
                    <C>{fmtDate(w.date)}</C>
                    <C><MetaTag meta={SWEEP_WAITING_REASON_META} value={w.reason} /></C>
                    <C>
                      {WAITING_TODO[w.reason] || "—"}
                      {w.reason === "APPROVAL_PENDING" && (
                        <button onClick={() => onOpenQueue(w.vacancyApplicationId)} className="block text-blue-600 hover:underline text-xs mt-0.5">
                          Open the approvals queue
                        </button>
                      )}
                    </C>
                  </tr>
                ))}
              </LineTable>
              {result.waitingCount > result.waiting.length && <p className="text-xs text-slate-500 mt-2">Showing the first {result.waiting.length} of {result.waitingCount}.</p>}
            </>
          )}
        </Card>
      </div>
    </Modal>
  );
};

// ---- Page --------------------------------------------------------------------------------
const PayrollCredits = () => {
  const navigate = useNavigate();
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [filters, setFilters] = useState(DEFAULT);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [viewId, setViewId] = useState(null);
  const [sweeping, setSweeping] = useState(false);
  const [sweepResult, setSweepResult] = useState(null);
  const [openAnomalies, setOpenAnomalies] = useState(null);
  const badRange = filters.from && filters.to && filters.to < filters.from;
  const list = usePagedList({
    fetcher: getPayrollCreditsAPI,
    filters,
    defaultSort: { key: "creditDate", direction: "desc" },
    toQuery: (f) => ({
      companyId: f.companyId || undefined,
      workerId: f.workerId || undefined,
      creditTypes: f.types.length ? f.types : undefined,
      statuses: f.statuses.length ? f.statuses : undefined,
      trial: f.trial || undefined,
      payrollMonth: f.payrollMonth || undefined,
      // Each bound works on its own.
      creditDateFrom: f.from || undefined,
      creditDateTo: f.to || undefined,
    }),
    errorTitle: "Failed to load payroll credits",
  });
  const names = useEntityNames({ workerIds: list.rows.map((r) => r.workerId), companyIds: list.rows.map((r) => r.companyId) });
  const canAnomalies = hasPermission("payroll", "manage_anomalies");

  useEffect(() => {
    if (!canAnomalies) return;
    getAnomaliesAPI({ resolved: false, size: 1 })
      .then((p) => setOpenAnomalies(p?.totalElements ?? 0))
      .catch(() => setOpenAnomalies(null));
  }, [canAnomalies]);

  if (!permLoading && !hasPermission("payroll", "view_credits")) return <AccessDenied icon={Receipt} message="You don't have permission to view payroll credits." />;

  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));

  const sweep = async () => {
    const ok = await Swal.fire({
      title: "Retry now?",
      html: `<div class="text-left text-sm text-gray-700 space-y-2">
        <p>This runs now what the nightly job does at 01:00: it records past absences, pays Salary week-offs, retries any day that failed, releases or forfeits trials and settles finished assignments.</p>
        <p>It covers every active assignment on the platform, so it can take a while. Pressing it again is safe: a day is never credited twice.</p>
        <p class="text-xs text-gray-500">You don't have to press it daily. Use it when you want the result sooner, for example right after fixing a missing setting.</p></div>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Retry now",
      confirmButtonColor: "#7c3aed",
    });
    if (!ok.isConfirmed) return;
    setSweeping(true);
    try {
      setSweepResult(await runPayrollSweepAPI());
      list.refresh();
    } catch (e) {
      showApiError(e, "Retry failed");
    } finally {
      setSweeping(false);
    }
  };

  return (
    <PageShell>
      <ListHeader title="Payroll Credits" count={list.totalRecords} countIcon={Receipt} countLabel="Credits" attached={filtersVisible} subtitle="One row per assignment, day and credit type.">
        <FilterToggle open={filtersVisible} onClick={() => setFiltersVisible((v) => !v)} />
        {hasPermission("payroll", "run_sweep") && (
          <PrimaryButton tone="purple" icon={sweeping ? Loader2 : Play} disabled={sweeping} onClick={sweep}>
            {sweeping ? "Working…" : "Retry now"}
          </PrimaryButton>
        )}
      </ListHeader>

      <FilterPanel visible={filtersVisible} onClear={() => setFilters(DEFAULT)}>
        <div className="w-64">
          <CompanySelect value={filters.companyId} onChange={(c) => set("companyId", c?.id || "")} compact />
        </div>
        <div className="w-64">
          <WorkerSelect value={filters.workerId} onChange={(w) => set("workerId", w?.id || "")} compact />
        </div>
        <MultiFilter icon={Layers} placeholder="Credit type" options={LIVE_CREDIT_TYPES.map((t) => ({ id: t, name: CREDIT_TYPE_META[t].label }))} selected={filters.types} onChange={(v) => set("types", v)} />
        <MultiFilter icon={Wallet} placeholder="Status" options={CREDIT_STATUSES.map((s) => ({ id: s, name: CREDIT_STATUS_META[s].label }))} selected={filters.statuses} onChange={(v) => set("statuses", v)} width="w-56" />
        <SelectFilter options={TRIAL_OPTIONS} value={filters.trial} onChange={(v) => set("trial", v)} width="w-48" />
        <label className="flex items-center gap-2 text-sm text-gray-700">
          Paid in
          <input type="month" value={filters.payrollMonth} onChange={(e) => set("payrollMonth", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
        </label>
        <div className="flex items-center gap-2" title="The work date">
          <Calendar size={16} className="text-gray-400" />
          <input type="date" value={filters.from} onChange={(e) => set("from", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
          <span className="text-gray-400 text-sm">to</span>
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set("to", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
        </div>
        {badRange && <p className="w-full text-xs text-amber-700">The end date must be on or after the start date.</p>}
      </FilterPanel>

      {canAnomalies && openAnomalies > 0 && (
        <motion.button
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          onClick={() => navigate("/admin/payroll/anomalies")}
          className="w-full mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-4 py-3 text-left hover:shadow-md transition"
        >
          <span className="flex items-center gap-3 text-[#DC2626]">
            <AlertTriangle size={20} />
            <span>
              <b>{openAnomalies} open payroll anomal{openAnomalies === 1 ? "y" : "ies"}</b>
              <span className="block text-xs text-red-700">Missing UAN/ESIC/date of birth, negative nets, capped deductions and similar problems never stop payroll — they only show up here.</span>
            </span>
          </span>
          <span className="text-sm font-medium text-[#DC2626]">Review →</span>
        </motion.button>
      )}

      <TableCard
        colSpan={11}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={Receipt}
        emptyTitle="No payroll credits found."
        emptyHint="A day is credited automatically a moment after it becomes final, and the nightly run at 01:00 credits the rest, such as Salary week-offs."
        head={
          <>
            <SortableHeader label="Date" sortKey="creditDate" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Paid in" sortKey="payrollMonth" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Worker</Th>
            <Th>Company</Th>
            <SortableHeader label="Type" sortKey="creditType" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Status" sortKey="status" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th className="text-right">Gross</Th>
            <Th className="text-right">Statutory (worker)</Th>
            <Th className="text-right">Deductions</Th>
            <SortableHeader label="Net" sortKey="netAmount" sortConfig={list.sortConfig} onSort={list.handleSort} className="text-right" />
            <Th />
          </>
        }
      >
        {list.rows.map((c, i) => (
          <motion.tr
            key={c.id}
            variants={tableRowVariants}
            initial="hidden"
            animate="visible"
            transition={{ delay: i * 0.03 }}
            onClick={() => setViewId(c.id)}
            className={`cursor-pointer border-b border-gray-200 hover:bg-gray-50 ${c.status === "FORFEITED" ? "opacity-70" : ""}`}
          >
            <Td className="whitespace-nowrap font-medium text-gray-900">{fmtDate(c.creditDate)}</Td>
            <Td className="whitespace-nowrap">
              {fmtMonth(c.payrollMonth)}
              {c.payrollMonth && c.creditDate && c.payrollMonth !== c.creditDate.slice(0, 7) && (
                <span title="Paid in a later month than the day worked" className="ml-1 text-[10px] uppercase bg-amber-100 text-amber-700 px-1.5 rounded">Paid later</span>
              )}
            </Td>
            <Td>
              <span className="flex items-center gap-1.5">
                <User size={14} className="text-gray-400" /> {names.workerName(c.workerId)}
              </span>
              {c.vacancyType && <span className="text-[11px] text-slate-400">{VACANCY_TYPE_LABELS[c.vacancyType] || c.vacancyType}</span>}
            </Td>
            <Td>{names.companyName(c.companyId)}</Td>
            <Td>
              <div className="flex flex-col gap-1">
                <MetaTag meta={CREDIT_TYPE_META} value={c.creditType} />
                {c.trial && <span className="w-fit text-[10px] uppercase bg-violet-100 text-violet-700 px-1.5 rounded">Trial</span>}
                {c.overtimeMinutes ? <span className="text-[11px] text-slate-500">{c.overtimeMinutes} min</span> : null}
              </div>
            </Td>
            <Td>
              <div className="flex flex-col gap-1">
                <StatusBadge meta={CREDIT_STATUS_META} value={c.status} />
                {c.status === "RELEASED" && c.releaseKind && <span className="text-[11px] text-slate-500">{metaLabel(RELEASE_KIND_META, c.releaseKind)}</span>}
                {c.status === "RELEASED" && c.releasedAt && <span className="text-[11px] text-slate-400">{fmtDateTime(c.releasedAt)}</span>}
              </div>
            </Td>
            <Td className="text-right whitespace-nowrap font-mono text-xs">
              {money(c.grossAmount, { precise: true })}
              {c.belowMinimumWage && <span title="Earned less than the minimum wage before the top-up" className="block text-[10px] text-amber-600">Below min. wage</span>}
              {Number(c.minWageTopUp) !== 0 && c.minWageTopUp != null && <span className="block text-[10px] text-slate-400">incl. top-up {money(c.minWageTopUp, { precise: true })}</span>}
            </Td>
            <Td className="text-right whitespace-nowrap font-mono text-xs">{money(c.workerStatutoryTotal, { precise: true })}</Td>
            <Td className="text-right whitespace-nowrap font-mono text-xs">{money(c.totalDeductionsApplied, { precise: true })}</Td>
            <Td className={`text-right whitespace-nowrap font-mono text-xs ${Number(c.netAmount) < 0 ? "text-red-600" : "text-gray-900"} ${c.status === "FORFEITED" ? "line-through" : ""}`}>
              {money(c.netAmount, { precise: true })}
              {c.creditType === "CORRECTION" && <span className="block text-[10px] text-slate-400 no-underline">signed change</span>}
            </Td>
            <Td>
              <button onClick={(e) => (e.stopPropagation(), setViewId(c.id))} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100" title="View breakdown">
                <Eye size={16} />
              </button>
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
      <CreditDetailModal open={!!viewId} creditId={viewId} onClose={() => setViewId(null)} />
      <SweepResultModal result={sweepResult} open={!!sweepResult} onClose={() => setSweepResult(null)} onOpenQueue={(id) => navigate(`/admin/attendance/approvals?vacancyApplicationId=${id}`)} />
    </PageShell>
  );
};

export default PayrollCredits;
