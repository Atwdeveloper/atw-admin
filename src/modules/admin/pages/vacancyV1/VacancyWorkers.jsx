"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useParams } from "@/lib/navigation";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  LogIn,
  LogOut,
  MinusCircle,
  PenLine,
  Star,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { itemVariants, tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { assignWorkerAPI, getVacancyAPI, getVacancyApplicationsAPI, removeWorkerAPI, REMOVAL_REASONS } from "../../../../api/adminV1/vacancyAPI";
import { apiError } from "../../../../api/javaApi";
import { WorkerSelect } from "../../components/engine/pickers";
import {
  AccessDenied,
  Field,
  MetaTag,
  Modal,
  ModalFooter,
  Notice,
  PageLoader,
  PageShell,
  Pagination,
  PrimaryButton,
  RowActions,
  StatusBadge,
  SubmitButton,
  TableCard,
  Td,
  Th,
  Toggle,
  showApiError,
  toast,
} from "../../components/engine/ui";
import ActorName from "../../components/ActorName";
import { ApplyLeaveModal, FacePunch, ManualEntryModal, confirmPunch } from "../../components/attendanceV1/AttendanceModals";
import DeductionModal from "../../components/payrollV1/DeductionModal";
import {
  APPLICATION_STATUS_META,
  ENDED_REASON_META,
  REMOVAL_REASON_META,
  SOURCE_META,
  VACANCY_STATUS_META,
  VACANCY_TYPE_LABELS,
  fmtDate,
  fmtDateTime,
} from "../../utils/engineMeta";

const VIEWS = [
  { key: "active", label: "Active" },
  { key: "ended", label: "Ended" },
  { key: "all", label: "All" },
];

// ---- Assign ------------------------------------------------------------------------
const AssignModal = ({ open, onClose, vacancy, onSaved }) => {
  const [worker, setWorker] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setWorker(null);
      setError(null);
    }
  }, [open]);
  const submit = async () => {
    if (!worker) return setError("Select a worker");
    setBusy(true);
    try {
      await assignWorkerAPI(vacancy.id, worker.id);
      toast("Worker assigned");
      onSaved();
      onClose();
    } catch (err) {
      const e = apiError(err);
      if (e.code === "VALIDATION_ERROR") setError(e.message);
      showApiError(err, "Could not assign worker");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      icon={UserPlus}
      iconTone="bg-green-100 text-green-600"
      title="Assign Worker"
      subtitle={`${vacancy.vacancyCode} · ${vacancy.headcountRequired - vacancy.headcountFilled} open slot(s)`}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton tone="green" busy={busy} onClick={submit}>
            Assign
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        <Field label="Worker" required error={error} hint="Only active workers can be assigned.">
          <WorkerSelect value={worker?.id} activeOnly onChange={(w) => (setWorker(w), setError(null))} error={error} />
        </Field>
        <Notice tone="info">The worker is placed immediately — there's no pending application for them to accept. This also closes any open refill signal for this vacancy.</Notice>
      </div>
    </Modal>
  );
};

// ---- Remove ------------------------------------------------------------------------
const RemoveModal = ({ open, onClose, vacancy, row, onSaved }) => {
  const [form, setForm] = useState({ companyCaused: false, removalReason: "", exitRating: 0 });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm({ companyCaused: false, removalReason: "", exitRating: 0 });
      setErrors({});
    }
  }, [open]);
  if (!row) return null;
  const submit = async () => {
    const e = {};
    if (!form.companyCaused) {
      if (!form.removalReason) e.removalReason = "A reason is required unless the company caused this";
      if (!form.exitRating) e.exitRating = "An exit rating (1–5) is required unless the company caused this";
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await removeWorkerAPI(vacancy.id, {
        workerId: row.worker.id,
        companyCaused: form.companyCaused,
        removalReason: form.removalReason || undefined,
        exitRating: form.exitRating || undefined,
      });
      toast("Worker removed");
      onSaved();
      onClose();
    } catch (err) {
      showApiError(err, "Could not remove worker");
    } finally {
      setBusy(false);
    }
  };
  const optional = form.companyCaused;
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      icon={UserMinus}
      iconTone="bg-red-100 text-red-600"
      title={`Remove ${row.worker?.name}`}
      subtitle={`${row.worker?.workerCode} · from ${vacancy.vacancyCode}`}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton tone="red" busy={busy} onClick={submit}>
            Remove Worker
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-5">
        <Toggle
          checked={form.companyCaused}
          onChange={(v) => setForm((p) => ({ ...p, companyCaused: v }))}
          label="The company caused this removal"
          hint="e.g. the company was suspended or ended the work — not the worker's fault, so no rating impact."
        />
        <Field label="Removal Reason" required={!optional} error={errors.removalReason}>
          <div className="grid grid-cols-2 gap-2">
            {REMOVAL_REASONS.map((r) => {
              const Icon = REMOVAL_REASON_META[r].icon;
              return (
                <button
                  type="button"
                  key={r}
                  onClick={() => (setForm((p) => ({ ...p, removalReason: p.removalReason === r ? "" : r })), setErrors((p) => ({ ...p, removalReason: undefined })))}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm ${form.removalReason === r ? "border-blue-600 bg-blue-50 text-blue-800" : "border-gray-200 hover:bg-gray-50 text-gray-700"}`}
                >
                  <Icon size={15} /> {REMOVAL_REASON_META[r].label}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Exit Rating" required={!optional} error={errors.exitRating}>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                type="button"
                key={n}
                onClick={() => (setForm((p) => ({ ...p, exitRating: p.exitRating === n ? 0 : n })), setErrors((p) => ({ ...p, exitRating: undefined })))}
                className="p-1"
                title={`${n} star${n > 1 ? "s" : ""}`}
              >
                <Star size={26} className={n <= form.exitRating ? "fill-amber-400 text-amber-400" : "text-gray-300"} />
              </button>
            ))}
            {form.exitRating > 0 && <span className="text-sm text-gray-600 ml-2">{form.exitRating}/5</span>}
          </div>
        </Field>
        <Notice tone="warning">The assignment ends now and frees a slot. No replacement is searched for automatically — it may only raise a refill signal.</Notice>
      </div>
    </Modal>
  );
};

// ---- Page ----------------------------------------------------------------------------
const VacancyWorkers = () => {
  const { vacancyId } = useParams();
  const navigate = useNavigate();
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [vacancy, setVacancy] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState("active");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // { type, row }
  const [punch, setPunch] = useState(null); // { row, kind }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [v, apps] = await Promise.all([getVacancyAPI(vacancyId), getVacancyApplicationsAPI(vacancyId, { size: 500 })]);
      setVacancy(v);
      setRows(apps?.content || []);
    } catch (error) {
      showApiError(error, "Could not load vacancy workers");
    } finally {
      setLoading(false);
    }
  }, [vacancyId]);

  useEffect(() => {
    load();
  }, [load]);

  if (permLoading || (loading && !vacancy)) return <PageLoader />;
  if (!hasPermission("vacancy_application", "view")) return <AccessDenied icon={Users} message="You don't have permission to view a vacancy's workers." backTo="/admin/vacancies" backLabel="Back to Vacancies" />;
  if (!vacancy) return <AccessDenied icon={Briefcase} message="This vacancy couldn't be loaded." backTo="/admin/vacancies" backLabel="Back to Vacancies" />;

  const isActive = (r) => r.status === "ACCEPTED" && !r.assignmentEndedAt;
  const filtered = rows.filter((r) => (view === "all" ? true : view === "active" ? isActive(r) : !isActive(r)));
  const PAGE = 10;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const pageRows = filtered.slice((page - 1) * PAGE, page * PAGE);
  const full = vacancy.headcountFilled >= vacancy.headcountRequired;
  const canAssign = hasPermission("vacancy_application", "assign") && vacancy.status === "PUBLISHED";
  const label = (r) => `${r.worker?.name} (${r.worker?.workerCode}) · ${vacancy.vacancyCode} — ${vacancy.designation?.name}`;
  const preset = (r) => ({ company: vacancy.company, vacancy, assignmentIds: [r.id], label: label(r) });

  return (
    <PageShell>
      <motion.div variants={itemVariants} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm mb-4">
        <button onClick={() => navigate("/admin/vacancies")} className="text-sm text-gray-500 hover:text-gray-800 flex items-center gap-1 mb-3">
          <ArrowLeft size={16} /> Back to vacancies
        </button>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-xl bg-blue-100 flex items-center justify-center shrink-0">
              <Briefcase className="w-8 h-8 text-blue-600" />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                {vacancy.designation?.name} — {vacancy.vacancyCode}
                <StatusBadge meta={VACANCY_STATUS_META} value={vacancy.status} />
              </h1>
              <p className="text-sm text-slate-500 flex items-center gap-3 flex-wrap mt-1">
                <span className="flex items-center gap-1">
                  <Building2 size={14} /> {vacancy.company?.name}
                </span>
                <span>{VACANCY_TYPE_LABELS[vacancy.vacancyType]}</span>
                <span className="flex items-center gap-1">
                  <CalendarDays size={14} /> {fmtDate(vacancy.startDate)} – {fmtDate(vacancy.endDate)}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <span className={`px-3 py-1.5 rounded-full text-sm font-semibold ${full ? "bg-green-50 text-green-700" : "bg-blue-50 text-blue-700"}`}>
              <Users size={14} className="inline mr-1" />
              {vacancy.headcountFilled} / {vacancy.headcountRequired} filled
            </span>
            {hasPermission("attendance", "manual_entry") && rows.some(isActive) && (
              <PrimaryButton tone="outline" icon={PenLine} onClick={() => setModal({ type: "bulk" })}>
                Bulk Attendance
              </PrimaryButton>
            )}
            {hasPermission("deduction", "create") && rows.some(isActive) && (
              <PrimaryButton tone="outline" icon={MinusCircle} onClick={() => setModal({ type: "bulkDeduction" })}>
                Bulk Deduction
              </PrimaryButton>
            )}
            {canAssign && (
              <PrimaryButton tone="green" icon={UserPlus} disabled={full} title={full ? "No open slots — increase headcount first" : undefined} onClick={() => setModal({ type: "assign" })}>
                Assign Worker
              </PrimaryButton>
            )}
          </div>
        </div>
      </motion.div>

      <div className="flex gap-2 mb-4">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            onClick={() => (setView(v.key), setPage(1))}
            className={`px-4 py-1.5 rounded-full text-sm font-medium border ${view === v.key ? "bg-black text-white border-black" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"}`}
          >
            {v.label} ({rows.filter((r) => (v.key === "all" ? true : v.key === "active" ? isActive(r) : !isActive(r))).length})
          </button>
        ))}
      </div>

      <TableCard
        colSpan={7}
        loading={loading}
        isEmpty={pageRows.length === 0}
        emptyIcon={Users}
        emptyTitle={view === "active" ? "No worker is currently assigned." : "Nothing here yet."}
        emptyHint={canAssign && view === "active" ? "Use “Assign Worker” to place someone on this vacancy." : undefined}
        head={
          <>
            <Th>Worker</Th>
            <Th>Status</Th>
            <Th>Assignment</Th>
            <Th>Assigned</Th>
            <Th>Ended</Th>
            <Th>Exit</Th>
            <Th>Actions</Th>
          </>
        }
      >
        {pageRows.map((r, i) => {
          const active = isActive(r);
          return (
            <motion.tr key={r.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.04 }} className="border-b border-gray-200 hover:bg-gray-50">
              <Td>
                <p className="font-medium text-gray-900">{r.worker?.name}</p>
                <p className="text-xs text-gray-500">{r.worker?.workerCode}</p>
              </Td>
              <Td>
                <StatusBadge meta={APPLICATION_STATUS_META} value={r.status} />
              </Td>
              <Td>
                {active ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-green-700">
                    <span className="w-2 h-2 rounded-full bg-green-500" /> Active
                  </span>
                ) : (
                  <span className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-slate-600">Ended</span>
                    <MetaTag meta={ENDED_REASON_META} value={r.assignmentEndedReason} />
                  </span>
                )}
                <div className="mt-1">
                  <MetaTag meta={SOURCE_META} value={r.source} />
                </div>
              </Td>
              <Td className="whitespace-nowrap">
                {fmtDateTime(r.respondedAt || r.createdAt)}
                {r.assignedBy && (
                  <p className="text-xs text-gray-400">
                    <ActorName actor={r.assignedBy} prefix="by " />
                  </p>
                )}
              </Td>
              <Td className="whitespace-nowrap">
                {r.assignmentEndedAt ? fmtDateTime(r.assignmentEndedAt) : "—"}
                {r.assignmentEndedBy && (
                  <p className="text-xs text-gray-400">
                    <ActorName actor={r.assignmentEndedBy} prefix="by " />
                  </p>
                )}
              </Td>
              <Td>
                {r.assignmentEndedAt ? (
                  r.companyCaused ? (
                    <span className="text-xs text-slate-500">Company-caused</span>
                  ) : (
                    <span className="flex flex-col gap-0.5">
                      <MetaTag meta={REMOVAL_REASON_META} value={r.removalReason} />
                      {r.exitRating ? (
                        <span className="flex items-center gap-0.5 text-xs text-amber-600">
                          <Star size={12} className="fill-amber-400 text-amber-400" /> {r.exitRating}/5
                        </span>
                      ) : null}
                    </span>
                  )
                ) : (
                  "—"
                )}
              </Td>
              <Td>
                <RowActions
                  items={[
                    { label: "Record Check-in", icon: LogIn, hidden: !active || !hasPermission("attendance", "record"), onClick: async () => (await confirmPunch(r, "check-in")) && setPunch({ row: r, kind: "check-in" }) },
                    { label: "Record Check-out", icon: LogOut, hidden: !active || !hasPermission("attendance", "record"), onClick: async () => (await confirmPunch(r, "check-out")) && setPunch({ row: r, kind: "check-out" }) },
                    { label: "Manual Attendance", icon: PenLine, hidden: !active || !hasPermission("attendance", "manual_entry"), onClick: () => setModal({ type: "manual", row: r }) },
                    { label: "Monthly Register", icon: ClipboardList, hidden: !hasPermission("attendance", "view"), onClick: () => navigate(`/admin/attendance/monthly?vacancyApplicationId=${r.id}`) },
                    { label: "Apply Leave", icon: CalendarPlus, divider: true, hidden: !active || !hasPermission("leave_application", "apply"), onClick: () => setModal({ type: "leave", row: r }) },
                    { label: "Leave History", icon: CalendarDays, hidden: !hasPermission("leave_application", "view"), onClick: () => navigate(`/admin/attendance/leave?vacancyApplicationId=${r.id}`) },
                    { label: "Add Deduction", icon: MinusCircle, divider: true, hidden: !hasPermission("deduction", "create"), onClick: () => setModal({ type: "deduction", row: r }) },
                    { label: "Remove Worker", icon: UserMinus, danger: true, divider: true, hidden: !active || !hasPermission("vacancy_application", "remove"), onClick: () => setModal({ type: "remove", row: r }) },
                  ]}
                />
              </Td>
            </motion.tr>
          );
        })}
      </TableCard>
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />

      <AssignModal open={modal?.type === "assign"} onClose={() => setModal(null)} vacancy={vacancy} onSaved={load} />
      <RemoveModal open={modal?.type === "remove"} onClose={() => setModal(null)} vacancy={vacancy} row={modal?.row} onSaved={load} />
      <ManualEntryModal open={modal?.type === "manual"} onClose={() => setModal(null)} preset={modal?.row ? preset(modal.row) : undefined} />
      <ManualEntryModal
        open={modal?.type === "bulk"}
        onClose={() => setModal(null)}
        bulk
        preset={{
          company: vacancy.company,
          vacancy,
          assignmentIds: rows.filter(isActive).map((r) => r.id),
          assignments: rows.filter(isActive),
          label: `All ${rows.filter(isActive).length} active worker(s) on ${vacancy.vacancyCode}`,
        }}
      />
      <ApplyLeaveModal open={modal?.type === "leave"} onClose={() => setModal(null)} preset={modal?.row ? preset(modal.row) : undefined} />
      <DeductionModal
        open={modal?.type === "deduction"}
        onClose={() => setModal(null)}
        preset={modal?.row ? { companyId: vacancy.company?.id, workerId: modal.row.worker?.id, vacancyApplicationId: modal.row.id, label: label(modal.row) } : undefined}
      />
      <DeductionModal
        open={modal?.type === "bulkDeduction"}
        onClose={() => setModal(null)}
        mode="bulk"
        preset={{
          company: vacancy.company,
          assignmentIds: rows.filter(isActive).map((r) => r.id),
          assignments: rows.filter(isActive),
          label: `All ${rows.filter(isActive).length} active worker(s) on ${vacancy.vacancyCode}`,
        }}
      />
      {punch && <FacePunch assignment={punch.row} kind={punch.kind} onClose={() => setPunch(null)} />}
    </PageShell>
  );
};

export default VacancyWorkers;
