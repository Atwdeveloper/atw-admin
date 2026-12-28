"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Briefcase, CheckCircle2, ClipboardCheck, Clock, Link2, ListChecks, XCircle } from "lucide-react";
import { useSearchParams } from "@/lib/navigation";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { APPROVAL_STATUSES, APPROVAL_SUBJECTS, bulkApproveAttendanceAPI, getAttendanceApprovalSummaryAPI, getAttendanceApprovalsAPI } from "../../../../api/adminV1/attendanceAPI";
import { usePagedList, useEntityNames } from "../../adminhooks/useEngineData";
import { SelectFilter } from "../../components/worker/ListingFilters";
import { CompanySelect, useCompanyVacancies } from "../../components/engine/pickers";
import {
  AccessDenied,
  FilterPanel,
  FilterToggle,
  ListHeader,
  MetaTag,
  Notice,
  PageShell,
  Pagination,
  PrimaryButton,
  StatusBadge,
  TableCard,
  Td,
  Th,
  confirmAction,
  showApiError,
} from "../../components/engine/ui";
import { ApproveDialog, RejectDialog, askedText, decidedByName } from "../../components/attendanceV1/ApprovalParts";
import { ReviewCorrectionDialog } from "../../components/attendanceV1/CorrectionParts";
import { showBulkSummary } from "../../utils/workerUtils";
import { APPROVAL_STATUS_META, APPROVAL_SUBJECT_META, VACANCY_TYPE_LABELS, ageing, fmtDate, fmtDateTime } from "../../utils/engineMeta";

// Approvals queue (docs/attendance-api.md §4.7). Every attendance decision —
// manual entries, forgotten check-outs, late arrivals, normal days, overtime,
// week-off work, units — is decided here by a DIFFERENT admin (maker-checker).
// Corrections of credited days are reviewed from the correction dialog.

const DEFAULT = { status: "PENDING", subject: "", companyId: "", vacancyId: "", vacancyApplicationId: "", from: "", to: "", overdue: false };
const STATUS_OPTIONS = APPROVAL_STATUSES.map((s) => ({ key: s, label: APPROVAL_STATUS_META[s].label }));
// A request can be bulk-approved only when it carries no input (not overtime-with-fewer,
// units-with-fewer, forgotten-with-edit) and is not a correction.
const BULK_SUBJECTS = ["MANUAL_ENTRY", "LATE_ARRIVAL", "NORMAL_DAY", "WEEK_OFF_WORK", "OVERTIME", "UNITS", "FORGOTTEN_CHECKOUT"];

const ApprovalsQueue = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [searchParams] = useSearchParams();
  const linkedCompany = searchParams.get("companyId") || "";
  const linkedVacancy = searchParams.get("vacancyId") || "";
  const linkedAssignment = searchParams.get("vacancyApplicationId") || "";
  const [filters, setFilters] = useState({ ...DEFAULT, companyId: linkedCompany, vacancyId: linkedVacancy, vacancyApplicationId: linkedAssignment });
  const [filtersVisible, setFiltersVisible] = useState(!!(linkedCompany || linkedVacancy || linkedAssignment));
  const [summary, setSummary] = useState(null);
  const [selected, setSelected] = useState([]);
  const [dialog, setDialog] = useState(null); // { type: "approve" | "reject", item }
  const [bulkBusy, setBulkBusy] = useState(false);
  const { vacancies } = useCompanyVacancies(filters.companyId);

  // The most specific id wins on the server: assignment > vacancy > company.
  const scope = useMemo(
    () => ({
      vacancyApplicationId: filters.vacancyApplicationId || undefined,
      companyId: filters.vacancyId ? undefined : filters.companyId || undefined,
      vacancyId: filters.vacancyId || undefined,
    }),
    [filters.companyId, filters.vacancyId, filters.vacancyApplicationId],
  );

  const list = usePagedList({
    fetcher: getAttendanceApprovalsAPI,
    filters,
    pageSize: 20,
    toQuery: (f) => ({
      status: f.status,
      subject: f.subject || undefined,
      vacancyApplicationId: f.vacancyApplicationId || undefined,
      vacancyId: f.vacancyId || undefined,
      companyId: f.vacancyId ? undefined : f.companyId || undefined,
      from: f.from || undefined,
      to: f.to || undefined,
      overdue: f.overdue && f.status === "PENDING" ? true : undefined,
    }),
    errorTitle: "Failed to load approvals",
  });

  const loadSummary = useCallback(() => {
    getAttendanceApprovalSummaryAPI(scope)
      .then(setSummary)
      .catch(() => setSummary(null));
  }, [scope]);
  useEffect(loadSummary, [loadSummary]);

  const names = useEntityNames({ companyIds: list.rows.map((r) => r.companyId) });
  const canApprove = hasPermission("attendance", "approve");
  const pendingView = filters.status === "PENDING";

  // Reload the page, the tab counts and the sidebar badge after any decision.
  const afterDecision = useCallback(() => {
    setSelected([]);
    list.refresh();
    loadSummary();
    window.dispatchEvent(new Event("atw:approvals-changed"));
  }, [list, loadSummary]);

  if (!permLoading && !hasPermission("attendance", "view")) return <AccessDenied icon={ClipboardCheck} message="You don't have permission to view attendance approvals." />;

  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));
  const mine = (it) => !!it.approval.requestedBy?.id && it.approval.requestedBy.id === names.meId;
  // Maker-checker: the maker can't decide — except the admin who flagged a forgotten check-out may approve it.
  const canDecide = (it) => pendingView && canApprove && it.approval.status === "PENDING";
  // A correction is approved only from its own review dialog (it needs the checker's fresh preview).
  const canApproveRow = (it) => canDecide(it) && it.approval.subject !== "CORRECTION" && (!mine(it) || it.approval.subject === "FORGOTTEN_CHECKOUT");
  const canRejectRow = (it) => canDecide(it) && !mine(it) && it.approval.subject !== "FORGOTTEN_CHECKOUT";
  const bulkEligible = (it) => canApproveRow(it) && BULK_SUBJECTS.includes(it.approval.subject);

  const eligibleRows = list.rows.filter(bulkEligible);
  const allSelected = eligibleRows.length > 0 && eligibleRows.every((r) => selected.includes(r.approval.id));
  const toggle = (id) => setSelected((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const bulkApprove = async () => {
    const ids = selected.slice(0, 200);
    const ok = await confirmAction({
      title: `Approve ${ids.length} request(s)?`,
      text: "Each is approved exactly as recorded. Requests that can't be approved are listed afterwards.",
      confirmText: "Approve all",
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      const result = await bulkApproveAttendanceAPI(ids);
      const byId = Object.fromEntries(list.rows.map((r) => [r.approval.id, `${r.workerName} · ${fmtDate(r.attendanceDate)}`]));
      // A 200 doesn't mean every item went through: failures[] lists each reason.
      showBulkSummary({ title: "Bulk approve", verb: "approved", result, nameOf: (id) => byId[id] || id, noun: ["request", "requests"] });
      afterDecision();
    } catch (e) {
      showApiError(e, "Could not approve");
    } finally {
      setBulkBusy(false);
    }
  };

  const tabs = [{ key: "", label: "All", n: summary?.pending, overdue: summary?.overdue }].concat(
    APPROVAL_SUBJECTS.map((s) => {
      const row = summary?.bySubject?.find((b) => b.subject === s);
      return { key: s, label: APPROVAL_SUBJECT_META[s].label, n: row?.pending, overdue: row?.overdue };
    }),
  );

  return (
    <PageShell>
      <ListHeader
        title="Attendance Approvals"
        count={list.totalRecords}
        countIcon={ListChecks}
        countLabel={pendingView ? "Waiting" : APPROVAL_STATUS_META[filters.status]?.label}
        subtitle="Every request needs a different admin to decide it."
        attached={filtersVisible}
      >
        <FilterToggle open={filtersVisible} onClick={() => setFiltersVisible((v) => !v)} />
        {canApprove && pendingView && (
          <PrimaryButton tone="green" icon={CheckCircle2} disabled={!selected.length || bulkBusy} onClick={bulkApprove}>
            Approve selected{selected.length ? ` (${selected.length})` : ""}
          </PrimaryButton>
        )}
      </ListHeader>

      <FilterPanel visible={filtersVisible} onClear={() => setFilters(DEFAULT)}>
        {filters.vacancyApplicationId && (
          <button onClick={() => set("vacancyApplicationId", "")} className="px-3 py-1.5 rounded-lg text-sm bg-blue-50 text-blue-700 border border-blue-200">
            One assignment only — show all ✕
          </button>
        )}
        <SelectFilter options={STATUS_OPTIONS} value={filters.status} onChange={(v) => setFilters((p) => ({ ...p, status: v || "PENDING", overdue: false }))} width="w-48" />
        <div className="w-72">
          <CompanySelect value={filters.companyId} onChange={(c) => setFilters((p) => ({ ...p, companyId: c?.id || "", vacancyId: "" }))} compact />
        </div>
        <div className="relative w-72">
          <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
          <select
            value={filters.vacancyId}
            disabled={!filters.companyId}
            onChange={(e) => set("vacancyId", e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white disabled:bg-gray-100"
          >
            <option value="">{filters.companyId ? "All vacancies" : "Pick a company to filter vacancies"}</option>
            {vacancies.map((v) => (
              <option key={v.id} value={v.id}>
                {v.vacancyCode} · {v.designation?.name} · {VACANCY_TYPE_LABELS[v.vacancyType]}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          Day from
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set("from", e.target.value)} className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white" />
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          to
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set("to", e.target.value)} className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white" />
        </label>
        {pendingView && (
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" checked={filters.overdue} onChange={(e) => set("overdue", e.target.checked)} />
            Overdue only (24 h or more)
          </label>
        )}
      </FilterPanel>

      {pendingView && (
        <div className="flex flex-wrap gap-2 mb-4">
          {tabs.map((t) => {
            const active = filters.subject === t.key;
            return (
              <button
                key={t.key || "all"}
                onClick={() => set("subject", t.key)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-sm font-medium border transition ${active ? "bg-blue-600 text-white border-blue-600 shadow" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"}`}
              >
                {t.label}
                {t.n != null && <span className={`px-1.5 rounded-full text-xs ${active ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>{t.n}</span>}
                {t.overdue > 0 && <span title="Overdue" className="px-1.5 rounded-full text-xs bg-red-100 text-red-700">{t.overdue} late</span>}
              </button>
            );
          })}
        </div>
      )}

      {pendingView && summary?.overdue > 0 && (
        <Notice tone="warning" icon={Clock} className="mb-4">
          <b>{summary.overdue}</b> request(s) have waited 24 hours or more. On billing day the system approves what is still pending from earlier months (except corrections).
        </Notice>
      )}

      <TableCard
        colSpan={7}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={ClipboardCheck}
        emptyTitle={pendingView ? "Nothing is waiting for a decision." : "No requests with this status."}
        emptyHint={filters.companyId || filters.subject || filters.from || filters.to ? "Try clearing the filters." : undefined}
        head={
          <>
            <Th className="w-10">
              {pendingView && canApprove && (
                <input
                  type="checkbox"
                  aria-label="Select all"
                  checked={allSelected}
                  disabled={!eligibleRows.length}
                  onChange={() => setSelected(allSelected ? [] : eligibleRows.map((r) => r.approval.id))}
                />
              )}
            </Th>
            <Th>Worker</Th>
            <Th>Day</Th>
            <Th>Request</Th>
            <Th>Asked by</Th>
            <Th>{pendingView ? "Waiting" : "Decision"}</Th>
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((it, i) => {
          const a = it.approval;
          const sel = selected.includes(a.id);
          return (
            <motion.tr key={a.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.03 }} className={`border-b border-gray-200 hover:bg-gray-50 ${sel ? "bg-blue-50/40" : ""}`}>
              <Td>{bulkEligible(it) && <input type="checkbox" aria-label="Select" checked={sel} onChange={() => toggle(a.id)} />}</Td>
              <Td>
                <p className="font-medium text-gray-900">{it.workerName}</p>
                <p className="text-xs text-gray-500">
                  {it.workerCode} · {names.companyName(it.companyId)}
                </p>
              </Td>
              <Td className="whitespace-nowrap">
                {fmtDate(it.attendanceDate)}
                {a.supersededAt && <p className="text-[11px] text-slate-400">No longer current</p>}
              </Td>
              <Td>
                <div className="flex flex-col gap-1">
                  <MetaTag meta={APPROVAL_SUBJECT_META} value={a.subject} />
                  <span className="text-xs text-gray-600">{askedText(it)}</span>
                  {a.status === "REJECTED" && a.rejectReason && <span className="text-xs text-red-600">Reason: {a.rejectReason}</span>}
                </div>
              </Td>
              <Td className="whitespace-nowrap">
                {a.requestedBy?.name ? (
                  <>
                    {a.requestedBy.name}
                    {mine(it) && <span className="ml-1 text-[10px] uppercase bg-slate-100 text-slate-500 px-1 rounded">You</span>}
                  </>
                ) : (
                  <span className="text-gray-500">{a.subject === "FORGOTTEN_CHECKOUT" ? "System" : "Worker's punch"}</span>
                )}
                <p className="text-[11px] text-slate-400">{fmtDateTime(a.requestedAt)}</p>
              </Td>
              <Td>
                {a.status === "PENDING" ? (
                  <span className={`inline-flex items-center gap-1 text-xs font-medium ${a.overdue ? "text-red-600" : "text-gray-600"}`}>
                    <Clock size={12} /> {ageing(a.requestedAt)}
                    {a.overdue && " · overdue"}
                  </span>
                ) : (
                  <div className="flex flex-col gap-1">
                    <StatusBadge meta={APPROVAL_STATUS_META} value={a.status} size="sm" />
                    {a.decidedAt && (
                      <span className="text-[11px] text-slate-400">
                        {decidedByName(a)} · {fmtDateTime(a.decidedAt)}
                      </span>
                    )}
                    {a.status === "APPROVED" && a.approvedMinutes != null && a.approvedMinutes !== a.requestedMinutes && <span className="text-[11px] text-slate-500">{a.approvedMinutes} of {a.requestedMinutes} min</span>}
                    {a.status === "APPROVED" && a.approvedUnits != null && Number(a.approvedUnits) !== Number(a.requestedUnits) && <span className="text-[11px] text-slate-500">{a.approvedUnits} of {a.requestedUnits} units</span>}
                  </div>
                )}
              </Td>
              <Td>
                <div className="flex items-center gap-2 flex-wrap">
                  {canApproveRow(it) && (
                    <button onClick={() => setDialog({ type: "approve", item: it })} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-green-600 text-white hover:bg-green-700">
                      <CheckCircle2 size={14} /> Approve
                    </button>
                  )}
                  {canRejectRow(it) && (
                    <button onClick={() => setDialog({ type: "reject", item: it })} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-red-300 text-red-600 hover:bg-red-50">
                      <XCircle size={14} /> Reject
                    </button>
                  )}
                  {canDecide(it) && mine(it) && it.approval.subject !== "FORGOTTEN_CHECKOUT" && <span className="text-xs text-slate-500">A different admin must decide</span>}
                  {pendingView && a.subject === "CORRECTION" && canApprove && (
                    <button onClick={() => setDialog({ type: "review", item: it })} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700">
                      <Link2 size={14} /> {mine(it) ? "View" : "Review…"}
                    </button>
                  )}
                </div>
              </Td>
            </motion.tr>
          );
        })}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />

      <ApproveDialog open={dialog?.type === "approve"} item={dialog?.item} onClose={() => setDialog(null)} onDone={afterDecision} />
      <ReviewCorrectionDialog
        open={dialog?.type === "review"}
        item={dialog?.item}
        canApprove={dialog?.item && canDecide(dialog.item) && !mine(dialog.item)}
        onClose={() => setDialog(null)}
        onDone={afterDecision}
        onReject={(it) => setDialog({ type: "reject", item: it })}
      />
      <RejectDialog open={dialog?.type === "reject"} item={dialog?.item} onClose={() => setDialog(null)} onDone={afterDecision} />
    </PageShell>
  );
};

export default ApprovalsQueue;
