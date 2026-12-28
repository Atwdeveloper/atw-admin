"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CalendarRange, ClipboardList, Eye, RotateCcw } from "lucide-react";
import { useSearchParams } from "@/lib/navigation";
import { itemVariants, tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getMonthlyAttendanceAPI } from "../../../../api/adminV1/attendanceAPI";
import { AssignmentPicker, WorkerSelect } from "../../components/engine/pickers";
import { AccessDenied, Field, ListHeader, MetaTag, PageShell, Segmented, StatusBadge, TableCard, Td, Th, TextInput, showApiError } from "../../components/engine/ui";
import { AttendanceDetailModal } from "../../components/attendanceV1/AttendanceModals";
import { ApprovalChips, CreditedBadge, approvalOf } from "../../components/attendanceV1/ApprovalParts";
import { CorrectDayDialog } from "../../components/attendanceV1/CorrectionParts";
import {
  ATTENDANCE_STATUS_META,
  ENTRY_METHOD_META,
  TOKENS,
  currentMonth,
  fmtDate,
  fmtMonth,
  fmtTime,
} from "../../utils/engineMeta";

const MonthlyRegister = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [searchParams] = useSearchParams();
  const linkedAssignment = searchParams.get("vacancyApplicationId");
  const [mode, setMode] = useState(linkedAssignment ? "linked" : "assignment");
  const [pick, setPick] = useState({});
  const [worker, setWorker] = useState(null);
  const [month, setMonth] = useState(currentMonth());
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [correctRow, setCorrectRow] = useState(null);
  const [monthKey, setMonthKey] = useState(0); // bumped to re-read the register after a correction

  const assignmentId = mode === "linked" ? linkedAssignment : mode === "assignment" ? pick.assignmentIds?.[0] : null;
  const workerId = mode === "worker" ? worker?.id : null;

  useEffect(() => {
    // Exactly one of vacancyApplicationId / workerId, and month is required.
    if (!month || (!assignmentId && !workerId)) return setRows([]);
    let alive = true;
    setLoading(true);
    getMonthlyAttendanceAPI({ month, vacancyApplicationId: assignmentId || undefined, workerId: assignmentId ? undefined : workerId })
      .then((r) => alive && setRows(r || []))
      .catch((e) => {
        if (!alive) return;
        setRows([]);
        showApiError(e, "Failed to load register");
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [month, assignmentId, workerId, monthKey]);

  if (!permLoading && !hasPermission("attendance", "view")) return <AccessDenied icon={ClipboardList} message="You don't have permission to view attendance." />;

  // Display-only tally of the rows' own status values (no money involved).
  const canManual = hasPermission("attendance", "manual_entry");
  const tally = Object.keys(ATTENDANCE_STATUS_META).map((s) => ({ s, n: rows.filter((r) => r.status === s).length }));
  const subject = rows[0] ? `${rows[0].workerName} (${rows[0].workerCode})` : null;

  return (
    <PageShell>
      <ListHeader title="Monthly Attendance Register" subtitle={subject ? `${subject} · ${fmtMonth(month)}` : fmtMonth(month)} count={rows.length} countIcon={CalendarRange} countLabel="Days" />
      <motion.div variants={itemVariants} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm mb-4 space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Show register for">
            <Segmented
              value={mode === "linked" ? "assignment" : mode}
              onChange={(v) => setMode(v)}
              options={[
                { value: "assignment", label: "One assignment" },
                { value: "worker", label: "A worker (all assignments)" },
              ]}
            />
          </Field>
          <Field label="Month" required>
            <TextInput type="month" value={month} max={currentMonth()} onChange={(e) => setMonth(e.target.value || currentMonth())} />
          </Field>
        </div>
        {mode === "linked" ? (
          <p className="text-sm text-slate-600">
            Showing the assignment you opened.{" "}
            <button onClick={() => setMode("assignment")} className="text-blue-600 hover:underline">
              Pick a different one
            </button>
          </p>
        ) : mode === "assignment" ? (
          <AssignmentPicker value={pick} onChange={setPick} vacancyStatuses={null} activeOnly={false} />
        ) : (
          <div className="max-w-md">
            <Field label="Worker" required hint="Includes every assignment the worker held this month.">
              <WorkerSelect value={worker?.id} onChange={setWorker} />
            </Field>
          </div>
        )}
      </motion.div>

      {rows.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {tally.map(({ s, n }) => (
            <span key={s} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium ${TOKENS[ATTENDANCE_STATUS_META[s].token]}`}>
              {ATTENDANCE_STATUS_META[s].label}: {n}
            </span>
          ))}
        </div>
      )}

      <TableCard
        colSpan={8}
        loading={loading}
        isEmpty={rows.length === 0}
        emptyIcon={ClipboardList}
        emptyTitle={assignmentId || workerId ? "No attendance this month." : "Pick an assignment or a worker to see the register."}
        head={
          <>
            <Th>Date</Th>
            <Th>Attendance</Th>
            <Th>Approvals</Th>
            <Th>Check-in</Th>
            <Th>Check-out</Th>
            <Th>Overtime</Th>
            <Th>Units</Th>
            <Th />
          </>
        }
      >
        {rows.map((r, i) => (
          <motion.tr key={r.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} className="border-b border-gray-200 hover:bg-gray-50">
            <Td className="whitespace-nowrap font-medium text-gray-900">
              {fmtDate(r.attendanceDate)}
              <div>
                <MetaTag meta={ENTRY_METHOD_META} value={r.entryMethod} />
              </div>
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
            <Td>{fmtTime(r.checkInAt)}</Td>
            <Td>
              {fmtTime(r.checkOutAt)}
              {r.checkOutPrefilled && <span className="ml-1 text-[10px] uppercase bg-violet-100 text-violet-700 px-1.5 rounded">System-filled</span>}
            </Td>
            <Td>{r.overtimeMinutes ? `${r.overtimeMinutes} min` : "—"}</Td>
            <Td>
              {r.unitsCompleted != null ? (
                <span className="flex flex-col gap-1">
                  {r.unitsCompleted}
                  <ApprovalChips approvals={r.approvals} only={["UNITS"]} />
                  {approvalOf(r.approvals, "UNITS")?.approvedUnits != null && Number(approvalOf(r.approvals, "UNITS").approvedUnits) !== Number(r.unitsCompleted) && (
                    <span className="text-[11px] text-slate-500">{approvalOf(r.approvals, "UNITS").approvedUnits} approved</span>
                  )}
                </span>
              ) : (
                "—"
              )}
            </Td>
            <Td>
              <div className="flex items-center gap-1">
                <button onClick={() => setDetailId(r.id)} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100" title="View the day">
                  <Eye size={16} />
                </button>
                {canManual && r.credited && (
                  <button onClick={() => setCorrectRow(r)} className="p-1.5 rounded-lg text-orange-500 hover:bg-orange-50" title="Correct this day">
                    <RotateCcw size={16} />
                  </button>
                )}
              </div>
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <AttendanceDetailModal open={!!detailId} attendanceId={detailId} onClose={() => setDetailId(null)} onCorrect={canManual ? (row) => setCorrectRow(row) : undefined} />
      <CorrectDayDialog open={!!correctRow} row={correctRow} onClose={() => setCorrectRow(null)} onDone={() => setMonthKey((k) => k + 1)} />
    </PageShell>
  );
};

export default MonthlyRegister;
