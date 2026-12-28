"use client";

import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { IndianRupee, Loader2, MinusCircle, Tag, UserCheck } from "lucide-react";
import { createBulkDeductionAPI, createDeductionAPI } from "../../../../api/adminV1/payrollAPI";
import { getDeductionTypesAPI } from "../../../../api/adminV1/payrollSetupAPI";
import { apiError } from "../../../../api/javaApi";
import { showBulkSummary } from "../../utils/workerUtils";
import { AssignmentPicker, CompanySelect, WorkerSelect } from "../engine/pickers";
import { Field, Modal, ModalFooter, Notice, SubmitButton, TextArea, TextInput, Toggle, showApiError } from "../engine/ui";

const EMPTY = { company: null, worker: null, deductionTypeId: null, amount: "", recurring: false, reason: "" };

// mode "single": one worker (optionally preset from Manage Workers).
// mode "bulk": the same deduction fanned out to the selected active assignments of one vacancy.
const DeductionModal = ({ open, onClose, mode = "single", preset, onSaved }) => {
  const bulk = mode === "bulk";
  const [form, setForm] = useState(EMPTY);
  const [pick, setPick] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [types, setTypes] = useState(null); // Active deduction types, in screen order

  useEffect(() => {
    if (open) {
      setForm(EMPTY);
      setPick({});
      setErrors({});
      let alive = true;
      setTypes(null);
      getDeductionTypesAPI({ status: "ACTIVE" })
        .then((list) => alive && setTypes(list || []))
        .catch((e) => {
          if (!alive) return;
          setTypes([]);
          showApiError(e, "Could not load deduction types");
        });
      return () => {
        alive = false;
      };
    }
  }, [open]);

  const chosen = (types || []).find((t) => t.id === form.deductionTypeId);

  const set = (patch) => {
    setForm((p) => ({ ...p, ...patch }));
    setErrors((p) => {
      const n = { ...p };
      Object.keys(patch).forEach((k) => delete n[k]);
      return n;
    });
  };

  const validate = () => {
    const e = {};
    if (!preset) {
      if (bulk) {
        if (!pick.company) e.company = "Select a company";
        if (!pick.vacancy) e.vacancy = "Select a vacancy";
        if (!pick.assignmentIds?.length) e.assignment = "Select at least one worker";
      } else {
        if (!form.company) e.companyId = "Company is required";
        if (!form.worker) e.workerId = "Worker is required";
      }
    }
    if (!form.deductionTypeId) e.deductionTypeId = "Choose a deduction type";
    if (form.amount === "") e.amount = "Amount is required";
    else if (!/^\d{1,8}(\.\d{1,2})?$/.test(form.amount) || Number(form.amount) < 0.01) e.amount = "Enter an amount ≥ 0.01 with up to 2 decimals";
    if (form.reason.length > 500) e.reason = "At most 500 characters";
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async () => {
    if (!validate()) return;
    setBusy(true);
    const common = { deductionTypeId: form.deductionTypeId, amount: Number(form.amount), recurring: !!form.recurring, reason: form.reason.trim() || undefined };
    try {
      if (bulk) {
        const src = preset || pick; // preset: { company, assignments, assignmentIds }
        const assignments = src.assignments || [];
        const targets = src.assignmentIds.map((id) => {
          const a = assignments.find((x) => x.id === id);
          return { workerId: a?.worker?.id, vacancyApplicationId: id };
        });
        const result = await createBulkDeductionAPI({ ...common, companyId: src.company.id, targets });
        const names = Object.fromEntries(assignments.map((a) => [a.worker?.id, a.worker?.name]));
        showBulkSummary({ title: "Bulk Deduction", verb: "created", result, nameOf: (id) => names[id] || id, noun: ["deduction", "deductions"] });
      } else {
        const body = preset
          ? { ...common, companyId: preset.companyId, workerId: preset.workerId, vacancyApplicationId: preset.vacancyApplicationId }
          : { ...common, companyId: form.company.id, workerId: form.worker.id };
        const res = await createDeductionAPI(body);
        Swal.fire({
          icon: "success",
          title: "Deduction created",
          html:
            res.approvalStatus === "PENDING_APPROVAL"
              ? "This type needs approval: a <b>different admin</b> must approve it before it counts."
              : "It applies from the next payroll credit computed for this worker.",
        });
      }
      onSaved?.();
      onClose();
    } catch (error) {
      const err = apiError(error);
      if (Object.keys(err.fieldErrors).length) setErrors((p) => ({ ...p, ...err.fieldErrors }));
      showApiError(error, "Could not create deduction");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      icon={MinusCircle}
      iconTone="bg-rose-100 text-rose-600"
      title={bulk ? "Bulk Deduction" : "Add Deduction"}
      subtitle="Company-side deduction from a worker's pay. Statutory PF/ESIC are computed separately."
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={submit}>
            {bulk ? `Create for ${(preset || pick).assignmentIds?.length || 0} worker(s)` : "Create Deduction"}
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-5">
        {preset ? (
          <Notice tone="neutral" icon={UserCheck}>
            {preset.label}
          </Notice>
        ) : bulk ? (
          <AssignmentPicker value={pick} onChange={setPick} multiple errors={errors} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Company" required error={errors.companyId}>
              <CompanySelect value={form.company?.id} onChange={(c) => set({ company: c, companyId: undefined })} error={errors.companyId} />
            </Field>
            <Field label="Worker" required error={errors.workerId} hint="The worker isn't checked against the company — pick carefully.">
              <WorkerSelect value={form.worker?.id} onChange={(w) => set({ worker: w, workerId: undefined })} error={errors.workerId} />
            </Field>
          </div>
        )}

        <Field label="Deduction Type" required error={errors.deductionTypeId}>
          {types === null ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading types…
            </div>
          ) : types.length === 0 ? (
            <p className="text-sm text-slate-500">No active deduction type. A Super Admin can add one in Payroll Setup → Deduction Types.</p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {types.map((t) => (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => set({ deductionTypeId: t.id })}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm text-left transition ${form.deductionTypeId === t.id ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600 text-blue-800" : "border-gray-200 bg-white hover:bg-gray-50 text-gray-700"}`}
                >
                  <Tag size={16} className="shrink-0" /> {t.name}
                </button>
              ))}
            </div>
          )}
        </Field>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Amount (₹)" required error={errors.amount} hint="Per credited day the deduction applies to.">
            <div className="relative">
              <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <TextInput inputMode="decimal" className="pl-9" value={form.amount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && set({ amount: e.target.value })} error={errors.amount} placeholder="0.00" />
            </div>
          </Field>
          <div className="flex items-end pb-2">
            <Toggle
              checked={form.recurring}
              onChange={(v) => set({ recurring: v })}
              label="Recurring"
              hint={form.recurring ? "Applies to every future credited day at this company." : "One-time: consumed by the first credit it's counted in."}
            />
          </div>
        </div>
        <Field label="Reason" error={errors.reason} hint={`${form.reason.length}/500`}>
          <TextArea value={form.reason} maxLength={500} onChange={(e) => set({ reason: e.target.value })} placeholder="e.g. Daily canteen charge" error={errors.reason} />
        </Field>
        <Notice tone={chosen?.needsApproval ? "warning" : "info"}>
          {!chosen
            ? "Pick a type to see whether it needs approval."
            : chosen.needsApproval
              ? `${chosen.name} needs a different admin to approve it; until then it never reduces pay.`
              : `${chosen.name} applies immediately — no approval step.`}{" "}
          What one day's credit can lose is capped by the payroll settings (maximum total deductions, and the minimum-wage wall).
        </Notice>
      </div>
    </Modal>
  );
};

export default DeductionModal;
