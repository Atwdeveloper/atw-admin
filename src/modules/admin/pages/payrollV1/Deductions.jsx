"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Calendar, CheckCircle2, MinusCircle, Plus, Repeat, Tag, Users, Wallet, XCircle } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import { DEDUCTION_APPROVAL_STATUSES, decideDeductionAPI, getDeductionsAPI } from "../../../../api/adminV1/payrollAPI";
import { getDeductionTypesAPI } from "../../../../api/adminV1/payrollSetupAPI";
import { useEntityNames, usePagedList } from "../../adminhooks/useEngineData";
import { MultiFilter } from "../../components/worker/ListingFilters";
import { CompanySelect, WorkerSelect } from "../../components/engine/pickers";
import {
  AccessDenied,
  FilterPanel,
  FilterToggle,
  ListHeader,
  PageShell,
  Pagination,
  PrimaryButton,
  RowActions,
  StatusBadge,
  TableCard,
  Td,
  Th,
  confirmAction,
  showApiError,
  toast,
} from "../../components/engine/ui";
import DeductionModal from "../../components/payrollV1/DeductionModal";
import { DEDUCTION_APPROVAL_META, fmtDate, fmtDateTime, money } from "../../utils/engineMeta";

const DEFAULT = { companyId: "", workerId: "", deductionTypeIds: [], approvalStatuses: [], from: "", to: "" };

const Deductions = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [filters, setFilters] = useState(DEFAULT);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [modal, setModal] = useState(null);
  // All types (inactive ones too), so deductions of a retired type can still be found.
  const [typeOptions, setTypeOptions] = useState([]);
  useEffect(() => {
    if (!hasPermission("deduction", "view")) return;
    getDeductionTypesAPI()
      .then((l) => setTypeOptions((l || []).map((t) => ({ id: t.id, name: t.status === "INACTIVE" ? `${t.name} (inactive)` : t.name }))))
      .catch(() => setTypeOptions([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permLoading]);
  const list = usePagedList({
    fetcher: getDeductionsAPI,
    filters,
    // The backend has no default sort here — always send one.
    defaultSort: { key: "createdAt", direction: "desc" },
    toQuery: (f) => ({
      companyId: f.companyId || undefined,
      workerId: f.workerId || undefined,
      deductionTypeIds: f.deductionTypeIds.length ? f.deductionTypeIds : undefined,
      approvalStatuses: f.approvalStatuses.length ? f.approvalStatuses : undefined,
      createdFrom: f.from || undefined,
      createdTo: f.to || undefined,
    }),
    errorTitle: "Failed to load deductions",
  });
  const names = useEntityNames({
    workerIds: list.rows.map((r) => r.workerId),
    companyIds: list.rows.map((r) => r.companyId),
    adminIds: list.rows.flatMap((r) => [r.requestedByAdminId, r.decidedByAdminId]),
  });

  if (!permLoading && !hasPermission("deduction", "view")) return <AccessDenied icon={MinusCircle} message="You don't have permission to view deductions." />;
  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));
  const canCreate = hasPermission("deduction", "create");
  const canApprove = hasPermission("deduction", "approve");

  const decide = async (d, approved) => {
    const ok = await confirmAction({
      title: approved ? "Approve this deduction?" : "Reject this deduction?",
      html: `<p class="text-sm text-gray-700">${money(d.amount)} ${d.recurring ? "per credited day" : "once"} for <b>${String(names.workerName(d.workerId)).replace(/</g, "")}</b>.${d.reason ? `<br/><span class="text-gray-500">“${String(d.reason).replace(/</g, "")}”</span>` : ""}</p>`,
      confirmText: approved ? "Approve" : "Reject",
      danger: !approved,
    });
    if (!ok) return;
    try {
      list.patchRow(await decideDeductionAPI(d.id, approved));
      toast(approved ? "Approved" : "Rejected");
    } catch (e) {
      showApiError(e, "Could not decide deduction");
    }
  };

  return (
    <PageShell>
      <ListHeader title="Deductions" count={list.totalRecords} countIcon={MinusCircle} attached={filtersVisible} subtitle="Company-side deductions from workers' pay. Types are managed in Payroll Setup → Deduction Types.">
        <FilterToggle open={filtersVisible} onClick={() => setFiltersVisible((v) => !v)} />
        {canCreate && (
          <>
            <PrimaryButton tone="outline" icon={Users} onClick={() => setModal("bulk")}>
              Bulk Deduction
            </PrimaryButton>
            <PrimaryButton icon={Plus} onClick={() => setModal("single")}>
              Add Deduction
            </PrimaryButton>
          </>
        )}
      </ListHeader>

      <FilterPanel visible={filtersVisible} onClear={() => setFilters(DEFAULT)}>
        <div className="w-64">
          <CompanySelect value={filters.companyId} onChange={(c) => set("companyId", c?.id || "")} compact />
        </div>
        <div className="w-64">
          <WorkerSelect value={filters.workerId} onChange={(w) => set("workerId", w?.id || "")} compact />
        </div>
        <MultiFilter icon={Tag} placeholder="Type" options={typeOptions} selected={filters.deductionTypeIds} onChange={(v) => set("deductionTypeIds", v)} />
        <MultiFilter icon={CheckCircle2} placeholder="Approval" options={DEDUCTION_APPROVAL_STATUSES.map((s) => ({ id: s, name: DEDUCTION_APPROVAL_META[s].label }))} selected={filters.approvalStatuses} onChange={(v) => set("approvalStatuses", v)} />
        <div className="flex items-center gap-2">
          <Calendar size={16} className="text-gray-400" />
          <span className="text-xs text-gray-500">Created</span>
          <input type="date" value={filters.from} onChange={(e) => set("from", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
          <span className="text-gray-400 text-sm">to</span>
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set("to", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
        </div>
      </FilterPanel>

      <TableCard
        colSpan={8}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={Wallet}
        emptyTitle="No deductions found."
        emptyHint={canCreate ? "Add one with “Add Deduction” above." : undefined}
        head={
          <>
            <Th>Worker</Th>
            <Th>Company</Th>
            <Th>Type</Th>
            <SortableHeader label="Amount" sortKey="amount" sortConfig={list.sortConfig} onSort={list.handleSort} className="text-right" />
            <SortableHeader label="Frequency" sortKey="recurring" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Approval" sortKey="approvalStatus" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Requested" sortKey="createdAt" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((d, i) => {
          const mine = d.requestedByAdminId && d.requestedByAdminId === names.meId;
          const decidable = d.approvalStatus === "PENDING_APPROVAL" && canApprove && !mine;
          return (
            <motion.tr key={d.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.03 }} className="border-b border-gray-200 hover:bg-gray-50">
              <Td className="font-medium text-gray-900">{names.workerName(d.workerId)}</Td>
              <Td>{names.companyName(d.companyId)}</Td>
              <Td>
                <span className="font-medium text-gray-800">{d.deductionTypeName || "—"}</span>
                {d.reason && <p className="text-xs text-gray-400 max-w-[14rem] truncate" title={d.reason}>{d.reason}</p>}
              </Td>
              <Td className="text-right whitespace-nowrap">{money(d.amount)}</Td>
              <Td>
                {d.recurring ? (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                    <Repeat size={12} /> Recurring
                  </span>
                ) : (
                  <span className="text-xs text-slate-600">
                    One-time{d.appliedAt ? <span className="block text-slate-400">applied {fmtDate(d.appliedAt)}</span> : <span className="block text-slate-400">not applied yet</span>}
                  </span>
                )}
              </Td>
              <Td>
                {/* A type that needed no approval is "not required" for good — keep the column quiet. */}
                {d.approvalStatus === "NOT_REQUIRED" ? (
                  <span className="text-xs text-slate-400">—</span>
                ) : (
                  <div className="flex flex-col gap-1">
                    <StatusBadge meta={DEDUCTION_APPROVAL_META} value={d.approvalStatus} size="sm" />
                    {d.decidedByAdminId && <span className="text-xs text-gray-400">by {names.adminName(d.decidedByAdminId)}</span>}
                  </div>
                )}
              </Td>
              <Td className="whitespace-nowrap">
                {fmtDateTime(d.createdAt)}
                <p className="text-xs text-gray-400">by {names.adminName(d.requestedByAdminId)}</p>
              </Td>
              <Td>
                {d.approvalStatus === "PENDING_APPROVAL" && mine && canApprove ? (
                  <span className="text-xs text-slate-400" title="A different admin must decide a deduction you requested">Awaiting another admin</span>
                ) : (
                  <RowActions
                    items={[
                      { label: "Approve", icon: CheckCircle2, tone: "green", hidden: !decidable, onClick: () => decide(d, true) },
                      { label: "Reject", icon: XCircle, danger: true, hidden: !decidable, onClick: () => decide(d, false) },
                    ]}
                  />
                )}
              </Td>
            </motion.tr>
          );
        })}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
      <DeductionModal open={modal === "single"} onClose={() => setModal(null)} onSaved={list.refresh} />
      <DeductionModal open={modal === "bulk"} mode="bulk" onClose={() => setModal(null)} onSaved={list.refresh} />
    </PageShell>
  );
};

export default Deductions;
