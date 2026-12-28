"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Crown, MinusCircle, Pencil, Plus, Tag } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { createDeductionTypeAPI, getDeductionTypesAPI, setDeductionTypeStatusAPI, updateDeductionTypeAPI } from "../../../../api/adminV1/payrollSetupAPI";
import { apiError } from "../../../../api/javaApi";
import { useEntityNames } from "../../adminhooks/useEngineData";
import { AccessDenied, Field, ListHeader, Modal, ModalFooter, Notice, PageShell, PrimaryButton, StatusBadge, SubmitButton, TableCard, Td, TextInput, Th, Toggle, confirmAction, showApiError, statusAction, toast } from "../../components/engine/ui";
import { ACTIVE_STATUS_META } from "../../utils/engineMeta";

// Deduction Types (docs/payroll-api.md §6.7): the list behind every worker deduction. Types are
// never deleted; an Inactive type can't be used for new deductions. A type that needs NO approval
// (on create, or when switching needsApproval from true to false) is Super Admin only.

const EMPTY = { name: "", payslipName: "", needsApproval: true };

const TypeModal = ({ open, row, isSuperAdmin, onClose, onSaved }) => {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(row ? { name: row.name, payslipName: row.payslipName || "", needsApproval: !!row.needsApproval } : EMPTY);
      setErrors({});
    }
  }, [open, row]);

  // Switching approval off (or creating a type with none) is Super Admin only.
  const approvalLocked = !isSuperAdmin && (!row || row.needsApproval);
  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      const body = { name: form.name, payslipName: form.payslipName, needsApproval: !!form.needsApproval };
      const res = row ? await updateDeductionTypeAPI(row.id, body) : await createDeductionTypeAPI(body);
      toast(res?.message || "Saved");
      onSaved();
      onClose();
    } catch (e) {
      setErrors(apiError(e).fieldErrors || {});
      showApiError(e, "Could not save the type");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      icon={Tag}
      title={row ? `Edit ${row.name}` : "Add a deduction type"}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={save}>
            {row ? "Save" : "Add type"}
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        <Field label="Name" required error={errors.name} hint="Names ignore capital letters and spaces. At most 100 characters.">
          <TextInput value={form.name} maxLength={100} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} error={errors.name} />
        </Field>
        <Field label="Payslip name" error={errors.payslipName} hint="Leave blank to use the name.">
          <TextInput value={form.payslipName} maxLength={100} onChange={(e) => setForm((p) => ({ ...p, payslipName: e.target.value }))} error={errors.payslipName} />
        </Field>
        <div>
          <Toggle
            checked={form.needsApproval}
            disabled={approvalLocked}
            onChange={(v) => setForm((p) => ({ ...p, needsApproval: v }))}
            label="Needs approval"
            hint="A different admin must approve each deduction of this type before it counts. A deduction keeps the approval it started with."
          />
          {approvalLocked && (
            <p className="text-xs text-amber-700 mt-2 flex items-center gap-1">
              <Crown size={12} /> Only a Super Admin can make a type that needs no approval.
            </p>
          )}
          {errors.needsApproval && <p className="text-xs text-red-600 mt-1">{errors.needsApproval}</p>}
        </div>
      </div>
    </Modal>
  );
};

const DeductionTypes = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const { isSuperAdmin } = useEntityNames({});
  const [rows, setRows] = useState(null);
  const [modal, setModal] = useState(null); // { row? }
  const canRead = hasPermission("payroll", "deduction_type_manage") || hasPermission("deduction", "view") || hasPermission("deduction", "create");
  const canWrite = hasPermission("payroll", "deduction_type_manage");

  const load = useCallback(() => {
    getDeductionTypesAPI()
      .then((r) => setRows(r || []))
      .catch((e) => {
        setRows([]);
        showApiError(e, "Failed to load deduction types");
      });
  }, []);
  useEffect(() => {
    if (!permLoading && canRead) load();
  }, [permLoading, canRead, load]);

  if (!permLoading && !canRead) return <AccessDenied icon={MinusCircle} message="You don't have permission to view deduction types." />;

  const setStatus = async (t) => {
    const target = t.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    const ok = await confirmAction({
      title: `${statusAction(t.status === "ACTIVE").label} ${t.name}?`,
      text: target === "INACTIVE" ? "New deductions can't use it; existing ones keep applying." : "New deductions can use it again.",
      confirmText: statusAction(t.status === "ACTIVE").label,
    });
    if (!ok) return;
    try {
      const res = await setDeductionTypeStatusAPI(t.id, target);
      toast(res?.message || "Saved");
      load();
    } catch (e) {
      showApiError(e, "Could not change the status");
    }
  };

  return (
    <PageShell>
      <ListHeader title="Deduction Types" subtitle="The list behind every worker deduction. Types are never deleted: an Inactive type just can't be used for new deductions." count={rows?.length} countLabel="Types" countIcon={Tag}>
        {canWrite && (
          <PrimaryButton icon={Plus} onClick={() => setModal({})}>
            Add type
          </PrimaryButton>
        )}
      </ListHeader>
      {!canWrite && (
        <Notice tone="neutral" className="mb-4">
          You can read the types. Adding or editing needs the "Deduction types" permission.
        </Notice>
      )}
      <TableCard
        colSpan={5}
        loading={rows === null}
        isEmpty={rows?.length === 0}
        emptyIcon={Tag}
        emptyTitle="No deduction types."
        head={
          <>
            <Th>Name</Th>
            <Th>Payslip name</Th>
            <Th>Approval</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </>
        }
      >
        {(rows || []).map((t, i) => (
          <motion.tr key={t.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.03 }} className={`border-b border-gray-200 hover:bg-gray-50 ${t.status === "INACTIVE" ? "opacity-70" : ""}`}>
            <Td className="font-medium text-gray-900">{t.name}</Td>
            <Td>{t.payslipName || t.name}</Td>
            <Td>{t.needsApproval ? <span className="inline-flex items-center gap-1 text-xs text-amber-700"><CheckCircle2 size={12} /> Needs approval</span> : <span className="text-xs text-slate-500">No approval</span>}</Td>
            <Td>
              <StatusBadge meta={ACTIVE_STATUS_META} value={t.status} size="sm" />
            </Td>
            <Td>
              {canWrite && (
                <div className="flex items-center gap-2">
                  <button onClick={() => setModal({ row: t })} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100" title="Edit">
                    <Pencil size={15} />
                  </button>
                  {(() => {
                    const act = statusAction(t.status === "ACTIVE");
                    const Icon = act.icon;
                    return (
                      <button onClick={() => setStatus(t)} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-600 border border-gray-200 ${act.hover}`} title={act.label}>
                        <Icon size={14} /> {act.label}
                      </button>
                    );
                  })()}
                </div>
              )}
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <TypeModal open={!!modal} row={modal?.row} isSuperAdmin={isSuperAdmin} onClose={() => setModal(null)} onSaved={load} />
    </PageShell>
  );
};

export default DeductionTypes;
