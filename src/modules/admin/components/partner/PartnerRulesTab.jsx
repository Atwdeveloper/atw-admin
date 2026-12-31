"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Ban, CalendarClock, Percent, Plus } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { apiError } from "../../../../api/javaApi";
import { cancelPartnerRuleChangeAPI, getCommissionRulesAPI, getPartnerRuleTimelineAPI, schedulePartnerRuleAPI } from "../../../../api/adminV1/partnerAPI";
import { Field, Modal, ModalFooter, Notice, PrimaryButton, RowActions, StatusBadge, SubmitButton, TableCard, Td, TextArea, TextInput, SelectInput, Th, showApiError, toast } from "../engine/ui";
import { RULE_STATE_META, fmtDate, fmtDateTime, money, percent } from "../../utils/engineMeta";
import { askReason, tomorrowISO } from "../../utils/partnerUtils";

export const RuleTerms = ({ rule }) => (
  <span className="text-xs text-slate-500">
    Company {percent(rule.companySharePercent)} · Worker {percent(rule.workerSharePercent)} · {rule.monthlyCapPerCompany != null ? `cap ${money(rule.monthlyCapPerCompany)} / company / month` : "no monthly cap"}
  </span>
);

const ScheduleModal = ({ open, partner, onClose, onSaved }) => {
  const [rules, setRules] = useState([]);
  const [form, setForm] = useState({ commissionRuleId: "", effectiveFrom: tomorrowISO(), reason: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setForm({ commissionRuleId: "", effectiveFrom: tomorrowISO(), reason: "" });
    setErrors({});
    getCommissionRulesAPI({ statuses: ["ACTIVE"], size: 100, sort: "name,asc" })
      .then((p) => setRules(p?.content || []))
      .catch(() => setRules([]));
  }, [open]);
  const chosen = rules.find((r) => r.id === form.commissionRuleId);

  const submit = async () => {
    const e = {};
    if (!form.commissionRuleId) e.commissionRuleId = "Pick a commission rule";
    if (!form.effectiveFrom) e.effectiveFrom = "Pick the start date";
    else if (form.effectiveFrom < tomorrowISO()) e.effectiveFrom = "Must be tomorrow or later";
    if (!form.reason.trim()) e.reason = "A reason is required";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await schedulePartnerRuleAPI(partner.id, { ...form, reason: form.reason.trim() });
      toast("Rule change scheduled");
      onSaved();
      onClose();
    } catch (err) {
      const apiErr = apiError(err);
      if (Object.keys(apiErr.fieldErrors).length) setErrors((p) => ({ ...p, ...apiErr.fieldErrors }));
      showApiError(err, "Could not schedule the change");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} busy={busy} size="sm" icon={CalendarClock} title="Schedule a rule change" subtitle={partner.fullName} footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} onClick={submit}>Schedule</SubmitButton></ModalFooter>}>
      <div className="space-y-4">
        <Field label="Commission rule" required error={errors.commissionRuleId} hint={chosen ? undefined : "Only ACTIVE rules can be assigned."}>
          <SelectInput value={form.commissionRuleId} error={errors.commissionRuleId} placeholder="Select a rule" options={rules.map((r) => ({ value: r.id, label: r.defaultRule ? `${r.name} (default)` : r.name }))} onChange={(e) => setForm((p) => ({ ...p, commissionRuleId: e.target.value }))} />
          {chosen && <RuleTerms rule={chosen} />}
        </Field>
        <Field label="Effective from" required error={errors.effectiveFrom} hint="Always future-dated: tomorrow or later (India date). One change per partner per date.">
          <TextInput type="date" min={tomorrowISO()} value={form.effectiveFrom} error={errors.effectiveFrom} onChange={(e) => setForm((p) => ({ ...p, effectiveFrom: e.target.value }))} />
        </Field>
        <Field label="Reason" required error={errors.reason}>
          <TextArea value={form.reason} maxLength={500} error={errors.reason} onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))} placeholder="Why is the commission changing?" />
        </Field>
      </div>
    </Modal>
  );
};

// A partner's commission-rule timeline. Writes are Super Admin only (money decision).
const PartnerRulesTab = ({ partner, isSuperAdmin }) => {
  const [rows, setRows] = useState(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const load = useCallback(() => {
    getPartnerRuleTimelineAPI(partner.id)
      .then(setRows)
      .catch((e) => {
        setRows([]);
        showApiError(e, "Failed to load the commission timeline");
      });
  }, [partner.id]);
  useEffect(load, [load]);

  const writable = isSuperAdmin && partner.status !== "TERMINATED";
  const cancel = async (row) => {
    const reason = await askReason({ title: `Cancel the change to “${row.commissionRuleName}”?`, text: `It was due to start on ${fmtDate(row.effectiveFrom)}. The row is kept in the history as Cancelled.`, confirmText: "Cancel the change", danger: true });
    if (reason === null) return;
    try {
      await cancelPartnerRuleChangeAPI(partner.id, row.id, reason);
      toast("Scheduled change cancelled");
      load();
    } catch (e) {
      showApiError(e, "Could not cancel the change");
    }
  };
  const current = (rows || []).find((r) => r.state === "CURRENT");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-2 mb-4">
        <div>
          <p className="text-sm text-slate-500">Rule in force today</p>
          <p className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Percent size={18} className="text-blue-600" /> {current ? current.commissionRuleName : "—"}
          </p>
        </div>
        {writable && (
          <PrimaryButton icon={Plus} onClick={() => setScheduleOpen(true)}>
            Schedule rule change
          </PrimaryButton>
        )}
      </div>
      {!isSuperAdmin && <Notice tone="info" className="mb-4">Commission terms are money decisions — only a Super Admin can schedule or cancel a rule change.</Notice>}
      <TableCard
        colSpan={6}
        loading={rows === null}
        isEmpty={rows?.length === 0}
        emptyIcon={Percent}
        emptyTitle="No commission rule history."
        head={
          <>
            <Th>Rule</Th>
            <Th>Effective from</Th>
            <Th>State</Th>
            <Th>Reason</Th>
            <Th>Assigned by</Th>
            <Th>Actions</Th>
          </>
        }
      >
        {(rows || []).map((r, i) => (
          <motion.tr key={r.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} className="border-b border-gray-200 hover:bg-gray-50">
            <Td className="font-medium text-gray-900">{r.commissionRuleName}</Td>
            <Td className="whitespace-nowrap">{fmtDate(r.effectiveFrom)}</Td>
            <Td><StatusBadge meta={RULE_STATE_META} value={r.state} size="sm" /></Td>
            <Td className="max-w-xs">
              <p className="truncate" title={r.reason}>{r.reason || "—"}</p>
              {r.state === "CANCELLED" && <p className="text-xs text-red-600 truncate" title={r.cancelReason}>Cancelled{r.cancelledBy?.name ? ` by ${r.cancelledBy.name}` : ""}: {r.cancelReason}</p>}
            </Td>
            <Td className="text-xs text-gray-500 whitespace-nowrap">
              {r.assignedBy?.name || "—"}
              <span className="block">{fmtDateTime(r.assignedAt)}</span>
            </Td>
            <Td>{writable && r.state === "UPCOMING" && <RowActions items={[{ label: "Cancel change", icon: Ban, danger: true, onClick: () => cancel(r) }]} />}</Td>
          </motion.tr>
        ))}
      </TableCard>
      <ScheduleModal open={scheduleOpen} partner={partner} onClose={() => setScheduleOpen(false)} onSaved={load} />
    </>
  );
};

export default PartnerRulesTab;
