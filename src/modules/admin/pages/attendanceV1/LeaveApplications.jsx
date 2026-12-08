"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { CalendarHeart, CalendarPlus, CheckCircle2, Wallet, XCircle } from "lucide-react";
import { useSearchParams } from "@/lib/navigation";
import { itemVariants, tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { decideLeaveAPI, getLeaveApplicationsAPI } from "../../../../api/adminV1/attendanceAPI";
import { usePagedList } from "../../adminhooks/useEngineData";
import { AssignmentPicker } from "../../components/engine/pickers";
import { AccessDenied, ListHeader, Notice, PageShell, Pagination, PrimaryButton, RowActions, StatusBadge, TableCard, Td, Th, confirmAction, showApiError, toast } from "../../components/engine/ui";
import { ApplyLeaveModal } from "../../components/attendanceV1/AttendanceModals";
import ActorName from "../../components/ActorName";
import { LEAVE_STATUS_META, fmtDate, fmtDateTime } from "../../utils/engineMeta";

const LeaveApplications = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [searchParams] = useSearchParams();
  const linked = searchParams.get("vacancyApplicationId");
  const [pick, setPick] = useState({});
  const [override, setOverride] = useState(linked);
  const [applyOpen, setApplyOpen] = useState(false);
  const assignmentId = pick.assignmentIds?.[0] || override;
  const list = usePagedList({
    fetcher: getLeaveApplicationsAPI,
    filters: { assignmentId },
    // vacancyApplicationId is required — never call without it.
    toQuery: (f) => (f.assignmentId ? { vacancyApplicationId: f.assignmentId } : null),
    errorTitle: "Failed to load leave applications",
  });

  if (!permLoading && !hasPermission("leave_application", "view")) return <AccessDenied icon={CalendarHeart} message="You don't have permission to view leave applications." />;

  const decide = async (row, approved) => {
    const ok = await confirmAction({
      title: approved ? "Approve this leave?" : "Reject this leave?",
      html: approved
        ? `<p class="text-sm text-gray-700 text-left">For a <b>salary</b> vacancy with Earned Leave left, 1 EL day is used and the leave is paid; otherwise it's unpaid but still counted as leave, not an absence.</p>`
        : `<p class="text-sm text-gray-700 text-left">A rejected leave is treated like no leave at all. The worker can't re-apply for ${fmtDate(row.leaveDate)}.</p>`,
      confirmText: approved ? "Approve" : "Reject",
      danger: !approved,
    });
    if (!ok) return;
    try {
      const updated = await decideLeaveAPI(row.id, approved);
      list.patchRow(updated);
      toast(approved ? (updated.elApplied ? "Approved — 1 EL day used" : "Approved") : "Rejected");
    } catch (e) {
      showApiError(e, "Could not decide leave");
    }
  };

  const worker = list.rows[0];
  return (
    <PageShell>
      <ListHeader
        title="Leave Applications"
        count={assignmentId ? list.totalRecords : undefined}
        countIcon={CalendarHeart}
        subtitle={worker ? `${worker.workerName} (${worker.workerCode})` : "Leave is tracked per assignment."}
      >
        {hasPermission("leave_application", "apply") && (
          <PrimaryButton icon={CalendarPlus} onClick={() => setApplyOpen(true)}>
            Apply Leave
          </PrimaryButton>
        )}
      </ListHeader>

      <motion.div variants={itemVariants} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm mb-4">
        {override && !pick.assignmentIds?.length ? (
          <p className="text-sm text-slate-600">
            Showing the assignment you opened.{" "}
            <button onClick={() => setOverride(null)} className="text-blue-600 hover:underline">
              Pick a different one
            </button>
          </p>
        ) : (
          <AssignmentPicker value={pick} onChange={setPick} vacancyStatuses={null} activeOnly={false} />
        )}
      </motion.div>

      <Notice tone="info" className="mb-4">
        A pending application stays pending until someone decides it — there's no automatic silent approval yet. Deciding doesn't by itself update the attendance grid.
      </Notice>

      <TableCard
        colSpan={6}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={CalendarHeart}
        emptyTitle={assignmentId ? "No leave applied for this assignment." : "Pick a worker's assignment to see their leave."}
        head={
          <>
            <Th>Leave Date</Th>
            <Th>Status</Th>
            <Th>Applied</Th>
            <Th>Decided</Th>
            <Th>Earned Leave</Th>
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((r, i) => (
          <motion.tr key={r.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.03 }} className="border-b border-gray-200 hover:bg-gray-50">
            <Td className="font-medium text-gray-900 whitespace-nowrap">{fmtDate(r.leaveDate)}</Td>
            <Td>
              <StatusBadge meta={LEAVE_STATUS_META} value={r.status} />
            </Td>
            <Td className="whitespace-nowrap">{fmtDateTime(r.appliedAt)}</Td>
            <Td className="whitespace-nowrap">
              {r.decidedAt ? fmtDateTime(r.decidedAt) : "—"}
              {r.decidedBy && (
                <p className="text-xs text-gray-400">
                  <ActorName actor={r.decidedBy} prefix="by " />
                </p>
              )}
            </Td>
            <Td>
              {r.elApplied ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
                  <Wallet size={13} /> 1 EL day used
                </span>
              ) : r.status === "APPROVED" || r.status === "SILENTLY_APPROVED" ? (
                <span className="text-xs text-slate-500">Unpaid leave</span>
              ) : (
                "—"
              )}
            </Td>
            <Td>
              <RowActions
                items={[
                  { label: "Approve", icon: CheckCircle2, tone: "green", hidden: r.status !== "PENDING" || !hasPermission("leave_application", "approve"), onClick: () => decide(r, true) },
                  { label: "Reject", icon: XCircle, danger: true, hidden: r.status !== "PENDING" || !hasPermission("leave_application", "approve"), onClick: () => decide(r, false) },
                ]}
              />
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />

      <ApplyLeaveModal
        open={applyOpen}
        onClose={() => setApplyOpen(false)}
        onSaved={(id) => {
          if (id === assignmentId) list.refresh();
          else {
            setOverride(id);
            setPick({});
          }
        }}
      />
    </PageShell>
  );
};

export default LeaveApplications;
