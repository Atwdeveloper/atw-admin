"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Briefcase, CalendarCheck, ClipboardCheck, Clock3, Eye, ListChecks, Package, PenLine, RotateCcw, Timer, Users } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { ATTENDANCE_STATUSES, getAttendanceApprovalSummaryAPI, getDailyAttendanceAPI, markForgottenCheckoutAPI } from "../../../../api/adminV1/attendanceAPI";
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
import { AttendanceDetailModal, ManualEntryModal, RecordUnitsModal } from "../../components/attendanceV1/AttendanceModals";
import { ApprovalChips, CreditedBadge, approvalOf } from "../../components/attendanceV1/ApprovalParts";
import { CorrectDayDialog } from "../../components/attendanceV1/CorrectionParts";
import {
  ATTENDANCE_STATUS_META,
  ENTRY_METHOD_META,
  VACANCY_TYPE_LABELS,
  fmtDate,
  fmtTime,
  todayISO,
} from "../../utils/engineMeta";

const DEFAULT = { attendanceDate: todayISO(), companyId: "", vacancyId: "", status: "" };
const STATUS_OPTIONS = [{ key: "", label: "All Attendance" }, ...ATTENDANCE_STATUSES.map((s) => ({ key: s, label: ATTENDANCE_STATUS_META[s].label }))];

const DailyAttendance = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const navigate = useNavigate();
  const [waiting, setWaiting] = useState(null);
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
          }
        : null,
    errorTitle: "Failed to load attendance",
  });

  // Pending decisions for the same company / vacancy: the queue is where they are decided.
  const canView = !permLoading && hasPermission("attendance", "view");
  useEffect(() => {
    if (!canView) return;
    let alive = true;
    getAttendanceApprovalSummaryAPI({ companyId: filters.vacancyId ? undefined : filters.companyId || undefined, vacancyId: filters.vacancyId || undefined })
      .then((r) => alive && setWaiting(r))
      .catch(() => alive && setWaiting(null));
    return () => {
      alive = false;
    };
  }, [canView, filters.companyId, filters.vacancyId, list.rows]);

  if (!permLoading && !hasPermission("attendance", "view")) return <AccessDenied icon={CalendarCheck} message="You don't have permission to view attendance." />;

  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));
  const vacancy = vacancies.find((v) => v.id === filters.vacancyId);
  const pieceRate = vacancy?.vacancyType === "PIECE_RATE";
  const canManual = hasPermission("attendance", "manual_entry");
  const openPunches = list.rows.filter((r) => r.checkInAt && !r.checkOutAt).length;
  const queueLink = `/admin/attendance/approvals${filters.vacancyId ? `?vacancyId=${filters.vacancyId}` : filters.companyId ? `?companyId=${filters.companyId}` : ""}`;

  const flagForgotten = async (r) => {
    const ok = await confirmAction({
      title: "Flag forgotten check-out?",
      html: `<p class="text-sm text-gray-700 text-left">${String(r.workerName).replace(/</g, "")} checked in at <b>${fmtTime(r.checkInAt)}</b> with no check-out. The check-out is pre-filled with the vacancy's <b>scheduled shift-end</b> and the day goes to approval — it can't be rejected, only approved (a different admin may move the time earlier). The system also flags forgotten check-outs on its own within about an hour of the closing time.</p>`,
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
      </FilterPanel>

      {(openPunches > 0 || waiting?.pending > 0) && (
        <div className="flex flex-wrap gap-3 mb-4">
          {waiting?.pending > 0 && (
            <Notice tone="warning" icon={ClipboardCheck}>
              <b>{waiting.pending}</b> request(s) are waiting for a decision{waiting.overdue ? ` (${waiting.overdue} overdue)` : ""}.{" "}
              <button onClick={() => navigate(queueLink)} className="font-medium underline">
                Open the approvals queue
              </button>
            </Notice>
          )}
          {openPunches > 0 && (
            <Notice tone="info" icon={Clock3}>
              <b>{openPunches}</b> open punch(es) with no check-out. The system flags a forgotten check-out within about an hour after the shift closes; you can also flag one yourself.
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
        emptyHint={filters.companyId || filters.status ? "Try clearing the filters." : undefined}
        head={
          <>
            <Th>Worker</Th>
            <Th>Attendance</Th>
            <Th>Approvals</Th>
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
                <div className="flex flex-col gap-1">
                  <StatusBadge meta={ATTENDANCE_STATUS_META} value={r.status} />
                  <CreditedBadge credited={r.credited} />
                </div>
              </Td>
              <Td>
                <ApprovalChips approvals={r.approvals} exclude={["UNITS"]} />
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
                    <ApprovalChips approvals={r.approvals} only={["UNITS"]} />
                    {approvalOf(r.approvals, "UNITS")?.approvedUnits != null && Number(approvalOf(r.approvals, "UNITS").approvedUnits) !== Number(r.unitsCompleted) && (
                      <span className="text-[11px] text-slate-500">{approvalOf(r.approvals, "UNITS").approvedUnits} approved</span>
                    )}
                  </div>
                ) : (
                  "—"
                )}
              </Td>
              <Td>
                <RowActions
                  items={[
                    { label: "View Raw Record", icon: Eye, onClick: () => setModal({ type: "detail", row: r }) },
                    { label: "Correct this day", icon: RotateCcw, tone: "orange", divider: true, hidden: !canManual || !r.credited, onClick: () => setModal({ type: "correct", row: r }) },
                    { label: "Open Approvals", icon: ListChecks, divider: true, hidden: !r.approvals?.some((a) => a.status === "PENDING"), onClick: () => navigate(queueLink) },
                    { label: "Flag Forgotten Check-out", icon: Clock3, hidden: !open || !hasPermission("attendance", "mark_forgotten_checkout"), onClick: () => flagForgotten(r) },
                    { label: r.unitsCompleted != null ? "Correct Units" : "Record Units", icon: Package, divider: true, hidden: !canManual || !showUnits || r.credited, onClick: () => setModal({ type: "units", row: r }) },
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
      <RecordUnitsModal open={modal?.type === "units"} row={modal?.row} onClose={() => setModal(null)} onSaved={list.refresh} />
      <AttendanceDetailModal open={modal?.type === "detail"} attendanceId={modal?.row?.id} onClose={() => setModal(null)} onCorrect={canManual ? (row) => setModal({ type: "correct", row }) : undefined} companyId={filters.vacancyId ? vacancy?.company?.id : filters.companyId || undefined} />
      <CorrectDayDialog open={modal?.type === "correct"} row={modal?.row} companyId={filters.vacancyId ? vacancy?.company?.id : filters.companyId || undefined} onClose={() => setModal(null)} onDone={() => setTimeout(list.refresh, 1500)} />
    </PageShell>
  );
};

export default DailyAttendance;
