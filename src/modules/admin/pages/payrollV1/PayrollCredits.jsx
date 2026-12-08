"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import Swal from "sweetalert2";
import {
  AlertTriangle,
  Building2,
  Calendar,
  Coins,
  Eye,
  FileText,
  Hourglass,
  Landmark,
  Layers,
  Loader2,
  Play,
  Receipt,
  ShieldCheck,
  Timer,
  User,
  Wallet,
} from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import { CREDIT_STATUSES, LIVE_CREDIT_TYPES, getAnomaliesAPI, getPayrollCreditAPI, getPayrollCreditsAPI, runPayrollSweepAPI } from "../../../../api/adminV1/payrollAPI";
import { useEntityNames, usePagedList } from "../../adminhooks/useEngineData";
import { MultiFilter } from "../../components/worker/ListingFilters";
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
import { CREDIT_STATUS_META, CREDIT_TYPE_META, fmtDate, fmtDateTime, money } from "../../utils/engineMeta";

const DEFAULT = { companyId: "", workerId: "", types: [], statuses: [], from: "", to: "" };
const p6 = (v) => money(v, { precise: true });

// ---- Credit detail ----------------------------------------------------------------------
export const CreditDetailModal = ({ creditId, open, onClose }) => {
  const [c, setC] = useState(null);
  const names = useEntityNames({ workerIds: [c?.workerId], companyIds: [c?.companyId] });
  useEffect(() => {
    if (!open || !creditId) return;
    setC(null);
    getPayrollCreditAPI(creditId)
      .then(setC)
      .catch((e) => {
        showApiError(e, "Could not load credit");
        onClose();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, creditId]);
  const overtime = c?.creditType === "OVERTIME";
  // null = not applicable for this credit type (never shown as ₹0.00).
  const na = (v) => (v === null || v === undefined ? "Not applicable" : p6(v));
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      icon={Receipt}
      iconTone="bg-emerald-100 text-emerald-600"
      title={c ? `${names.workerName(c.workerId)} — ${fmtDate(c.creditDate)}` : "Payroll Credit"}
      badge={c && <StatusBadge meta={CREDIT_STATUS_META} value={c.status} />}
      subtitle={c && <span className="flex items-center gap-2"><Building2 size={14} /> {names.companyName(c.companyId)} · <MetaTag meta={CREDIT_TYPE_META} value={c.creditType} /></span>}
      footer={<ModalFooter onCancel={onClose} cancelLabel="Close" left="Figures are exactly as computed by the payroll engine (6 decimal places)." />}
    >
      {!c ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="space-y-5">
          {c.status === "HELD" && <Notice tone="warning" icon={Hourglass}>Pending trial outcome — computed in full but not payable until the unpaid trial passes. It's forfeited if the worker leaves first.</Notice>}
          {c.status === "FORFEITED" && <Notice tone="danger">Forfeited — the unpaid trial failed. Kept for audit only; this amount is never paid.</Notice>}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard icon={<Coins className="text-blue-500" />} label="Gross" value={p6(c.grossEarning)} />
            <StatCard icon={<Receipt className="text-rose-500" />} label="Deductions" value={p6(c.totalDeductionsApplied)} />
            <StatCard icon={<Wallet className="text-green-500" />} label="Net" value={p6(c.netAmount)} />
            <StatCard icon={<Timer className="text-purple-500" />} label="Overtime" value={c.overtimeMinutes ? `${c.overtimeMinutes} min` : "—"} />
          </div>
          {overtime && <Notice tone="neutral">Overtime is a single lump-sum gross with no component split and no statutory treatment.</Notice>}
          <Card title="Earnings Breakdown" icon={<Layers className="text-indigo-500" />}>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <DetailItem label="Basic" value={na(c.basic)} />
              <DetailItem label="HRA" value={na(c.hra)} />
              <DetailItem label="Conveyance" value={na(c.conveyance)} />
              <DetailItem label="Bonus" value={na(c.bonus)} />
              <DetailItem label="EL" value={na(c.el)} />
            </div>
          </Card>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Card title="Employee Statutory" icon={<ShieldCheck className="text-blue-500" />}>
              <div className="grid grid-cols-2 gap-4">
                <DetailItem label="Employee PF" value={na(c.employeePf)} />
                <DetailItem label="Employee ESIC" value={na(c.employeeEsic)} />
              </div>
            </Card>
            <Card title="Employer Cost" icon={<Landmark className="text-emerald-500" />}>
              <div className="grid grid-cols-3 gap-4">
                <DetailItem label="Employer PF" value={na(c.employerPfTotal)} />
                <DetailItem label="Employer ESIC" value={na(c.employerEsic)} />
                <DetailItem label="Gratuity" value={na(c.gratuity)} />
              </div>
            </Card>
          </div>
          <Card title="Audit" icon={<FileText className="text-slate-500" />}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <DetailItem label="Attendance Record" value={c.attendanceId} mono />
              <DetailItem label="Assignment" value={c.vacancyApplicationId} mono />
              <DetailItem label="Month Close" value={c.payrollMonthCloseId || "Not closed yet"} mono={!!c.payrollMonthCloseId} />
              <DetailItem label="Computed" value={fmtDateTime(c.createdAt)} />
            </div>
          </Card>
        </div>
      )}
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
  const [openAnomalies, setOpenAnomalies] = useState(null);
  const halfRange = !!filters.from !== !!filters.to;
  const badRange = filters.from && filters.to && filters.to < filters.from;
  const list = usePagedList({
    fetcher: getPayrollCreditsAPI,
    filters,
    defaultSort: { key: "creditDate", direction: "desc" },
    toQuery: (f) => {
      const both = f.from && f.to && f.to >= f.from;
      return {
        companyId: f.companyId || undefined,
        workerId: f.workerId || undefined,
        creditTypes: f.types.length ? f.types : undefined,
        statuses: f.statuses.length ? f.statuses : undefined,
        // The backend applies the range only when BOTH bounds are sent.
        creditDateFrom: both ? f.from : undefined,
        creditDateTo: both ? f.to : undefined,
      };
    },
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
      title: "Run the payroll sweep now?",
      html: `<div class="text-left text-sm text-gray-700 space-y-2">
        <p>Walks <b>every active assignment</b> on the platform and computes credits for each settled, checked-out, approved day. It also releases or forfeits held trial credits.</p>
        <p>It runs until finished — this can take a while. Re-running is safe; it resumes where it stopped.</p>
        <p class="text-xs text-gray-500">There's no scheduler yet, so credits only appear when someone runs this.</p></div>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Run sweep",
      confirmButtonColor: "#7c3aed",
    });
    if (!ok.isConfirmed) return;
    setSweeping(true);
    try {
      const count = await runPayrollSweepAPI();
      await Swal.fire({
        icon: "success",
        title: "Sweep finished",
        html: `<p class="text-sm"><b>${count}</b> working day(s) ingested.</p><p class="text-xs text-gray-500 mt-2">0 is a normal result. Assignments skipped for a configuration problem aren't listed here, and trial credits may have been released or forfeited even when the count is 0.</p>`,
      });
      list.refresh();
    } catch (e) {
      showApiError(e, "Sweep failed");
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
            {sweeping ? "Sweeping…" : "Run Sweep Now"}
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
        <div className="flex items-center gap-2">
          <Calendar size={16} className="text-gray-400" />
          <input type="date" value={filters.from} onChange={(e) => set("from", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
          <span className="text-gray-400 text-sm">to</span>
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set("to", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
        </div>
        {(halfRange || badRange) && (
          <p className="w-full text-xs text-amber-700">{halfRange ? "Pick both a start and an end date — a single date isn't applied." : "The end date must be on or after the start date."}</p>
        )}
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
              <span className="block text-xs text-red-700">Missing UAN/ESIC, negative nets and capped deductions never stop payroll — they only show up here.</span>
            </span>
          </span>
          <span className="text-sm font-medium text-[#DC2626]">Review →</span>
        </motion.button>
      )}

      <TableCard
        colSpan={9}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={Receipt}
        emptyTitle="No payroll credits found."
        emptyHint="Credits are created only by the payroll sweep, from settled and approved attendance."
        head={
          <>
            <SortableHeader label="Date" sortKey="creditDate" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Worker</Th>
            <Th>Company</Th>
            <SortableHeader label="Type" sortKey="creditType" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Status" sortKey="status" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th className="text-right">Gross</Th>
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
            <Td>
              <span className="flex items-center gap-1.5">
                <User size={14} className="text-gray-400" /> {names.workerName(c.workerId)}
              </span>
            </Td>
            <Td>{names.companyName(c.companyId)}</Td>
            <Td>
              <MetaTag meta={CREDIT_TYPE_META} value={c.creditType} />
            </Td>
            <Td>
              <StatusBadge meta={CREDIT_STATUS_META} value={c.status} />
            </Td>
            <Td className="text-right whitespace-nowrap font-mono text-xs">{money(c.grossEarning, { precise: true })}</Td>
            <Td className="text-right whitespace-nowrap font-mono text-xs">{money(c.totalDeductionsApplied, { precise: true })}</Td>
            <Td className={`text-right whitespace-nowrap font-mono text-xs ${Number(c.netAmount) < 0 ? "text-red-600" : "text-gray-900"} ${c.status === "FORFEITED" ? "line-through" : ""}`}>
              {money(c.netAmount, { precise: true })}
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
    </PageShell>
  );
};

export default PayrollCredits;
