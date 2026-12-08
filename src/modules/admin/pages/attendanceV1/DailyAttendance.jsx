"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Briefcase, CalendarCheck, CheckCircle2, ClipboardCheck, Clock3, Eye, Package, PenLine, Timer, Users } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { APPROVAL_STATUSES, ATTENDANCE_STATUSES, getDailyAttendanceAPI, markForgottenCheckoutAPI } from "../../../../api/adminV1/attendanceAPI";
import { usePagedList } from "../../adminhooks/useEngineData";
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
  RowActions,
  StatusBadge,
  TableCard,
  Td,
  Th,
  confirmAction,
  showApiError,
  toast,
} from "../../components/engine/ui";
import {
  ApproveAttendanceModal,
  AttendanceDetailModal,
  ManualEntryModal,
  RecordUnitsModal,
  approveUnits,
} from "../../components/attendanceV1/AttendanceModals";
import {
  APPROVAL_REASON_META,
  APPROVAL_STATUS_META,
  ATTENDANCE_STATUS_META,
  ENTRY_METHOD_META,
  VACANCY_TYPE_LABELS,
  fmtDate,
  fmtTime,
  todayISO,
} from "../../utils/engineMeta";

const DEFAULT = { attendanceDate: todayISO(), companyId: "", vacancyId: "", status: "", approvalStatus: "" };
const STATUS_OPTIONS = [{ key: "", label: "All Attendance" }, ...ATTENDANCE_STATUSES.map((s) => ({ key: s, label: ATTENDANCE_STATUS_META[s].label }))];
const APPROVAL_OPTIONS = [{ key: "", label: "All Approvals" }, ...APPROVAL_STATUSES.map((s) => ({ key: s, label: APPROVAL_STATUS_META[s].label }))];

const DailyAttendance = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [filters, setFilters] = useState(DEFAULT);
  const [filtersVisible, setFiltersVisible] = useState(true);
  const [modal, setModal] = useState(null); // { type, row }
  const { vacancies } = useCompanyVacancies(filters.companyId);
  const list = usePagedList({
    fetcher: getDailyAttendanceAPI,
    filters,
    pageSize: 20,
    // attendanceDate is required — a missing one is a 500, so never send without it.
    toQuery: (f) =>
      f.attendanceDate
        ? {
            attendanceDate: f.attendanceDate,
            vacancyId: f.vacancyId || undefined,
            companyId: f.vacancyId ? undefined : f.companyId || undefined,
            status: f.status || undefined,
            approvalStatus: f.approvalStatus || undefined,
          }
        : null,
    errorTitle: "Failed to load attendance",
  });

  if (!permLoading && !hasPermission("attendance", "view")) return <AccessDenied icon={CalendarCheck} message="You don't have permission to view attendance." />;

  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));
  const vacancy = vacancies.find((v) => v.id === filters.vacancyId);
  const pieceRate = vacancy?.vacancyType === "PIECE_RATE";
  const canApprove = hasPermission("attendance", "approve");
  const canManual = hasPermission("attendance", "manual_entry");
  const openPunches = list.rows.filter((r) => r.checkInAt && !r.checkOutAt).length;
  const pending = list.rows.filter((r) => r.approvalStatus === "PENDING_APPROVAL" || r.unitsApprovalStatus === "PENDING_APPROVAL").length;

  const flagForgotten = async (r) => {
    const ok = await confirmAction({
      title: "Flag forgotten check-out?",
      html: `<p class="text-sm text-gray-700 text-left">${String(r.workerName).replace(/</g, "")} checked in at <b>${fmtTime(r.checkInAt)}</b> with no check-out. The check-out is pre-filled with the vacancy's <b>scheduled shift-end</b> and the day goes to approval — it always needs a different admin, and the time can only be corrected earlier.</p>`,
      confirmText: "Flag it",
    });
    if (!ok) return;
    try {
      await markForgottenCheckoutAPI(r.id);
      toast("Flagged for approval");
      list.refresh();
    } catch (e) {
      showApiError(e, "Could not flag forgotten check-out");
    }
  };

  return (
    <PageShell>
      <ListHeader title="Daily Attendance" count={list.totalRecords} countIcon={Users} countLabel="Records" subtitle={fmtDate(filters.attendanceDate)} attached={filtersVisible}>
        <input
          type="date"
          max={todayISO()}
          value={filters.attendanceDate}
          onChange={(e) => set("attendanceDate", e.target.value || todayISO())}
          className="px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
        />
        <FilterToggle open={filtersVisible} onClick={() => setFiltersVisible((v) => !v)} />
        {canManual && (
          <>
            <PrimaryButton tone="outline" icon={Users} onClick={() => setModal({ type: "bulk" })}>
              Bulk Entry
            </PrimaryButton>
            <PrimaryButton icon={PenLine} onClick={() => setModal({ type: "manual" })}>
              Manual Entry
            </PrimaryButton>
          </>
        )}
      </ListHeader>

      <FilterPanel visible={filtersVisible} onClear={() => setFilters({ ...DEFAULT, attendanceDate: filters.attendanceDate })}>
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
        <SelectFilter options={STATUS_OPTIONS} value={filters.status} onChange={(v) => set("status", v)} width="w-48" />
        <SelectFilter options={APPROVAL_OPTIONS} value={filters.approvalStatus} onChange={(v) => set("approvalStatus", v)} width="w-48" />
      </FilterPanel>

      {(openPunches > 0 || pending > 0) && (
        <div className="flex flex-wrap gap-3 mb-4">
          {pending > 0 && (
            <Notice tone="warning" icon={ClipboardCheck}>
              <b>{pending}</b> record(s) on this page are waiting for approval.
            </Notice>
          )}
          {openPunches > 0 && (
            <Notice tone="info" icon={Clock3}>
              <b>{openPunches}</b> open punch(es) with no check-out. Once the shift has clearly ended, flag them as forgotten check-outs — nothing does this automatically.
            </Notice>
          )}
        </div>
      )}

      <TableCard
        colSpan={8}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={CalendarCheck}
        emptyTitle="No attendance recorded for this day."
        emptyHint={filters.companyId || filters.status || filters.approvalStatus ? "Try clearing the filters." : undefined}
        head={
          <>
            <Th>Worker</Th>
            <Th>Attendance</Th>
            <Th>Approval</Th>
            <Th>Check-in</Th>
            <Th>Check-out</Th>
            <Th>Overtime</Th>
            <Th>Units</Th>
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((r, i) => {
          const open = r.checkInAt && !r.checkOutAt;
          const showUnits = r.status === "PRESENT" && (pieceRate || r.unitsCompleted != null);
          return (
            <motion.tr
              key={r.id}
              variants={tableRowVariants}
              initial="hidden"
              animate="visible"
              transition={{ delay: i * 0.03 }}
              onClick={() => setModal({ type: "detail", row: r })}
              className="cursor-pointer border-b border-gray-200 hover:bg-gray-50"
            >
              <Td>
                <p className="font-medium text-gray-900">{r.workerName}</p>
                <p className="text-xs text-gray-500 flex items-center gap-2">
                  {r.workerCode} <MetaTag meta={ENTRY_METHOD_META} value={r.entryMethod} />
                  {r.bulkEntry && <span className="text-[10px] uppercase bg-slate-100 text-slate-500 px-1 rounded">Bulk</span>}
                </p>
              </Td>
              <Td>
                <StatusBadge meta={ATTENDANCE_STATUS_META} value={r.status} />
              </Td>
              <Td>
                <div className="flex flex-col gap-1">
                  <StatusBadge meta={APPROVAL_STATUS_META} value={r.approvalStatus} size="sm" />
                  {r.approvalReason && <MetaTag meta={APPROVAL_REASON_META} value={r.approvalReason} />}
                </div>
              </Td>
              <Td className="whitespace-nowrap">{fmtTime(r.checkInAt)}</Td>
              <Td className="whitespace-nowrap">
                {open ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                    <Clock3 size={12} /> Open punch
                  </span>
                ) : (
                  <span className="flex items-center gap-1">
                    {fmtTime(r.checkOutAt)}
                    {r.checkOutPrefilled && (
                      <span title="System-filled from the scheduled shift-end — pending verification" className="text-[10px] uppercase bg-violet-100 text-violet-700 px-1.5 rounded">
                        System-filled
                      </span>
                    )}
                  </span>
                )}
              </Td>
              <Td>{r.overtimeMinutes ? <span className="flex items-center gap-1"><Timer size={13} className="text-gray-400" />{r.overtimeMinutes} min</span> : "—"}</Td>
              <Td>
                {r.unitsCompleted != null ? (
                  <div className="flex flex-col gap-1">
                    <span className="font-medium">{r.unitsCompleted}</span>
                    <StatusBadge meta={APPROVAL_STATUS_META} value={r.unitsApprovalStatus} size="sm" />
                  </div>
                ) : (
                  "—"
                )}
              </Td>
              <Td>
                <RowActions
                  items={[
                    { label: "View Raw Record", icon: Eye, onClick: () => setModal({ type: "detail", row: r }) },
                    { label: "Approve Day", icon: CheckCircle2, tone: "green", divider: true, hidden: !canApprove || r.approvalStatus !== "PENDING_APPROVAL", onClick: () => setModal({ type: "approve", row: r }) },
                    { label: "Flag Forgotten Check-out", icon: Clock3, hidden: !open || !hasPermission("attendance", "mark_forgotten_checkout"), onClick: () => flagForgotten(r) },
                    { label: r.unitsCompleted != null ? "Correct Units" : "Record Units", icon: Package, divider: true, hidden: !canManual || !showUnits, onClick: () => setModal({ type: "units", row: r }) },
                    { label: "Approve Units", icon: CheckCircle2, tone: "green", hidden: !canApprove || r.unitsApprovalStatus !== "PENDING_APPROVAL", onClick: () => approveUnits(r, list.refresh) },
                  ]}
                />
              </Td>
            </motion.tr>
          );
        })}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
      {!pieceRate && (
        <p className="text-xs text-slate-400 mt-3 text-center">Pick a piece-rate vacancy in the filters to record units completed for its workers.</p>
      )}

      <ManualEntryModal open={modal?.type === "manual"} onClose={() => setModal(null)} onSaved={list.refresh} />
      <ManualEntryModal open={modal?.type === "bulk"} bulk onClose={() => setModal(null)} onSaved={list.refresh} />
      <ApproveAttendanceModal open={modal?.type === "approve"} row={modal?.row} onClose={() => setModal(null)} onSaved={list.refresh} />
      <RecordUnitsModal open={modal?.type === "units"} row={modal?.row} onClose={() => setModal(null)} onSaved={list.refresh} />
      <AttendanceDetailModal open={modal?.type === "detail"} attendanceId={modal?.row?.id} onClose={() => setModal(null)} />
    </PageShell>
  );
};

export default DailyAttendance;
