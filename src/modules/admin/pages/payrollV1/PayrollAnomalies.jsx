"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Receipt } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import { ANOMALY_TYPES, getAnomaliesAPI, resolveAnomalyAPI } from "../../../../api/adminV1/payrollAPI";
import { useEntityNames, usePagedList } from "../../adminhooks/useEngineData";
import { SelectFilter } from "../../components/worker/ListingFilters";
import { CompanySelect, WorkerSelect } from "../../components/engine/pickers";
import {
  AccessDenied,
  Field,
  FilterPanel,
  FilterToggle,
  ListHeader,
  MetaTag,
  Modal,
  ModalFooter,
  Notice,
  PageShell,
  Pagination,
  RowActions,
  StatusBadge,
  SubmitButton,
  TableCard,
  Td,
  TextArea,
  Th,
  showApiError,
  toast,
} from "../../components/engine/ui";
import { CreditDetailModal } from "./PayrollCredits";
import { ANOMALY_RESOLVED_META, ANOMALY_TYPE_META, ageing, fmtDateTime, fmtMonth, humanizeEnum } from "../../utils/engineMeta";

const DEFAULT = { companyId: "", workerId: "", anomalyType: "", resolved: "false" };
const RESOLVED_OPTIONS = [
  { key: "false", label: "Open" },
  { key: "true", label: "Resolved" },
  { key: "", label: "All" },
];
const TYPE_OPTIONS = [{ key: "", label: "All Types" }, ...ANOMALY_TYPES.map((t) => ({ key: t, label: ANOMALY_TYPE_META[t].label }))];

const ResolveModal = ({ row, open, onClose, onSaved, workerName }) => {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (!row) return null;
  const submit = async () => {
    setBusy(true);
    try {
      const updated = await resolveAnomalyAPI(row.id, note.trim());
      toast("Anomaly resolved");
      onSaved(updated);
      setNote("");
      onClose();
    } catch (e) {
      showApiError(e, "Could not resolve");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      icon={CheckCircle2}
      iconTone="bg-green-100 text-green-600"
      title={`Resolve ${ANOMALY_TYPE_META[row.anomalyType]?.label || humanizeEnum(row.anomalyType)}`}
      subtitle={workerName}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton tone="green" busy={busy} onClick={submit}>
            Mark Resolved
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-700">{row.details}</p>
        <Field label="Resolution note" hint={`${note.length}/500 — optional`}>
          <TextArea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="What was fixed?" />
        </Field>
        <Notice tone="warning">
          Resolving is your attestation — nothing re-checks the condition. If it's still true the next time a credit is computed, a new anomaly is raised. This can't be undone.
        </Notice>
      </div>
    </Modal>
  );
};

const PayrollAnomalies = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [filters, setFilters] = useState(DEFAULT);
  const [filtersVisible, setFiltersVisible] = useState(true);
  const [resolveRow, setResolveRow] = useState(null);
  const [creditId, setCreditId] = useState(null);
  const list = usePagedList({
    fetcher: getAnomaliesAPI,
    filters,
    defaultSort: { key: "detectedAt", direction: "desc" },
    toQuery: (f) => ({
      companyId: f.companyId || undefined,
      workerId: f.workerId || undefined,
      anomalyType: f.anomalyType || undefined,
      resolved: f.resolved === "" ? undefined : f.resolved === "true",
    }),
    errorTitle: "Failed to load anomalies",
  });
  const names = useEntityNames({
    workerIds: list.rows.map((r) => r.workerId),
    companyIds: list.rows.map((r) => r.companyId),
    adminIds: list.rows.map((r) => r.resolvedByAdminId),
  });

  if (!permLoading && !hasPermission("payroll", "manage_anomalies")) return <AccessDenied icon={AlertTriangle} message="You don't have permission to view the anomaly worklist." />;
  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));

  return (
    <PageShell>
      <ListHeader
        title={filters.resolved === "false" ? "Open Anomalies" : "Payroll Anomalies"}
        count={list.totalRecords}
        countIcon={AlertTriangle}
        attached={filtersVisible}
        subtitle="Payroll never stops for these — this worklist is the only place they surface."
      >
        <FilterToggle open={filtersVisible} onClick={() => setFiltersVisible((v) => !v)} />
      </ListHeader>
      <FilterPanel visible={filtersVisible} onClear={() => setFilters(DEFAULT)}>
        <SelectFilter options={RESOLVED_OPTIONS} value={filters.resolved} onChange={(v) => set("resolved", v)} width="w-36" />
        <SelectFilter options={TYPE_OPTIONS} value={filters.anomalyType} onChange={(v) => set("anomalyType", v)} width="w-48" />
        <div className="w-64">
          <CompanySelect value={filters.companyId} onChange={(c) => set("companyId", c?.id || "")} compact />
        </div>
        <div className="w-64">
          <WorkerSelect value={filters.workerId} onChange={(w) => set("workerId", w?.id || "")} compact />
        </div>
      </FilterPanel>

      <TableCard
        colSpan={8}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={CheckCircle2}
        emptyTitle={filters.resolved === "false" ? "No open anomalies." : "No anomalies found."}
        head={
          <>
            <SortableHeader label="State" sortKey="resolved" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Type" sortKey="anomalyType" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Worker</Th>
            <Th>Company</Th>
            <Th>Details</Th>
            <SortableHeader label="Detected" sortKey="detectedAt" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Age</Th>
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((a, i) => (
          <motion.tr key={a.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.03 }} className="border-b border-gray-200 hover:bg-gray-50">
            <Td>
              <StatusBadge meta={ANOMALY_RESOLVED_META} value={String(!!a.resolved)} />
            </Td>
            <Td>
              <MetaTag meta={ANOMALY_TYPE_META} value={a.anomalyType} />
            </Td>
            <Td>{names.workerName(a.workerId)}</Td>
            <Td>{names.companyName(a.companyId)}</Td>
            <Td className="max-w-sm">
              <p className="text-sm text-gray-700">{a.details}</p>
              {a.periodMonth && <p className="text-xs text-gray-400 mt-1">Payroll month: {fmtMonth(a.periodMonth)}</p>}
              {a.resolved && (
                <p className="text-xs text-gray-400 mt-1">
                  {a.resolvedByAdminId ? `Resolved by ${names.adminName(a.resolvedByAdminId)}` : "Resolved automatically"} · {fmtDateTime(a.resolvedAt)}
                  {a.resolutionNote ? ` — “${a.resolutionNote}”` : ""}
                </p>
              )}
            </Td>
            <Td className="whitespace-nowrap">{fmtDateTime(a.detectedAt)}</Td>
            <Td className={!a.resolved ? "font-semibold text-red-600" : ""}>{a.resolved ? "—" : ageing(a.detectedAt)}</Td>
            <Td>
              <RowActions
                items={[
                  // MONTH_NET_NEGATIVE resolves by itself: a manual resolve is refused (422), so offer none.
                  { label: "Resolve", icon: CheckCircle2, tone: "green", hidden: a.resolved || a.anomalyType === "MONTH_NET_NEGATIVE", onClick: () => setResolveRow(a) },
                  { label: "View Credit", icon: Receipt, hidden: !a.payrollCreditId || !hasPermission("payroll", "view_credits"), onClick: () => setCreditId(a.payrollCreditId) },
                ]}
              />
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
      <ResolveModal row={resolveRow} open={!!resolveRow} onClose={() => setResolveRow(null)} onSaved={list.patchRow} workerName={resolveRow ? names.workerName(resolveRow.workerId) : ""} />
      <CreditDetailModal open={!!creditId} creditId={creditId} onClose={() => setCreditId(null)} />
    </PageShell>
  );
};

export default PayrollAnomalies;
