"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, CircleDot, FileClock, Hourglass, Landmark, Loader2, Lock, Receipt } from "lucide-react";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { closeEarningsAPI, closeFullyAPI, getMonthCloseAPI, getPayrollCreditsAPI, recordChallanAPI } from "../../../../api/adminV1/payrollAPI";
import { apiError } from "../../../../api/javaApi";
import { CompanySelect } from "../../components/engine/pickers";
import { AccessDenied, Card, DetailItem, Field, ListHeader, Notice, PageShell, PrimaryButton, StatusBadge, SubmitButton, TextInput, confirmAction, showApiError, toast } from "../../components/engine/ui";
import { MONTH_CLOSE_META, currentMonth, fmtDate, fmtDateTime, fmtMonth, monthRange } from "../../utils/engineMeta";

const STEPS = [
  { state: "OPEN", label: "Open", icon: CircleDot, hint: "Credits keep being created" },
  { state: "EARNINGS_CLOSED", label: "Earnings closed", icon: FileClock, hint: "1st · no new attendance" },
  { state: "FULLY_CLOSED", label: "Fully closed", icon: Lock, hint: "3rd · billing · terminal" },
];

const MonthClose = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [company, setCompany] = useState(null);
  const [month, setMonth] = useState(currentMonth());
  const [record, setRecord] = useState(undefined); // undefined = loading, null = nothing closed yet
  const [heldCount, setHeldCount] = useState(null);
  const [busy, setBusy] = useState(null);
  const [challan, setChallan] = useState({ trrn: "", challanNumber: "", challanFiledAt: "" });
  const [challanErrors, setChallanErrors] = useState({});

  const load = useCallback(async () => {
    if (!company || !month) return;
    setRecord(undefined);
    try {
      const r = await getMonthCloseAPI(company.id, month);
      setRecord(r);
      setChallan({ trrn: r.trrn || "", challanNumber: r.challanNumber || "", challanFiledAt: r.challanFiledAt || "" });
    } catch (e) {
      if (apiError(e).code === "RESOURCE_NOT_FOUND") {
        setRecord(null);
        setChallan({ trrn: "", challanNumber: "", challanFiledAt: "" });
      } else {
        showApiError(e, "Failed to load month-close state");
        setRecord(null);
      }
    }
    if (hasPermission("payroll", "view_credits")) {
      const { from, to } = monthRange(month);
      getPayrollCreditsAPI({ companyId: company.id, statuses: ["HELD"], creditDateFrom: from, creditDateTo: to, size: 1 })
        .then((p) => setHeldCount(p?.totalElements ?? 0))
        .catch(() => setHeldCount(null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company, month]);

  useEffect(() => {
    load();
  }, [load]);

  if (!permLoading && !hasPermission("payroll", "close_month")) return <AccessDenied icon={Lock} message="You don't have permission to close payroll months." />;

  const state = record === null ? "OPEN" : record?.state;
  const stepIndex = STEPS.findIndex((s) => s.state === state);
  const label = company ? `${company.name} · ${fmtMonth(month)}` : "";
  const heldNote = heldCount > 0 ? `<p class="text-amber-700 mt-2"><b>${heldCount}</b> credit(s) are still held pending a trial outcome — they're skipped, and if released after the full close they can't be swept into this month.</p>` : "";

  const run = async (kind) => {
    const earnings = kind === "earnings";
    const ok = await confirmAction({
      title: earnings ? "Close earnings?" : "Close the month fully?",
      html: `<div class="text-left text-sm text-gray-700"><p>${label}</p><p class="mt-2">${
        earnings
          ? "Every open credit moves to Earnings closed — no new attendance for this month after this. Salary workers' approved earnings become withdrawable."
          : "Every remaining credit moves to the final state. <b>This is permanent</b> — a fully closed month can never be reopened."
      }</p>${heldNote}</div>`,
      confirmText: earnings ? "Close earnings" : "Close fully",
      danger: !earnings,
    });
    if (!ok) return;
    setBusy(kind);
    try {
      const r = earnings ? await closeEarningsAPI(company.id, month) : await closeFullyAPI(company.id, month);
      setRecord(r);
      toast(`${r.creditsAdvanced} credit(s) advanced`);
    } catch (e) {
      showApiError(e, "Close failed", "This month isn't in the right state for that step. Refresh and check its current state.");
      load();
    } finally {
      setBusy(null);
    }
  };

  const saveChallan = async () => {
    const e = {};
    if (!challan.trrn.trim() && !challan.challanNumber.trim() && !challan.challanFiledAt) e.form = "Enter at least one of TRRN, challan number or filing date";
    if (challan.trrn.length > 50) e.trrn = "At most 50 characters";
    if (challan.challanNumber.length > 50) e.challanNumber = "At most 50 characters";
    setChallanErrors(e);
    if (Object.keys(e).length) return;
    setBusy("challan");
    try {
      const r = await recordChallanAPI(company.id, month, {
        trrn: challan.trrn.trim() || null,
        challanNumber: challan.challanNumber.trim() || null,
        challanFiledAt: challan.challanFiledAt || null,
      });
      setRecord(r);
      toast("Challan details saved");
    } catch (err) {
      showApiError(err, "Could not save challan details");
    } finally {
      setBusy(null);
    }
  };

  return (
    <PageShell>
      <ListHeader title="Month Close" subtitle="Two-step close per company per month. An admin decides when each step happens — nothing runs on a schedule." />
      <motion.div variants={itemVariants} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm mb-4 grid grid-cols-1 md:grid-cols-3 gap-4">
        <Field label="Company" required className="md:col-span-2">
          <CompanySelect value={company?.id} onChange={setCompany} />
        </Field>
        <Field label="Month" required>
          <TextInput type="month" value={month} max={currentMonth()} onChange={(e) => setMonth(e.target.value || currentMonth())} />
        </Field>
      </motion.div>

      {!company ? (
        <Notice tone="neutral">Pick a company and a month.</Notice>
      ) : record === undefined ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <motion.div variants={itemVariants} initial="hidden" animate="visible" className="space-y-6">
          <div className="bg-white rounded-[22px] border border-[#DDDDDD] shadow-sm p-6">
            <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
              <h3 className="text-lg font-semibold text-slate-800">{label}</h3>
              <StatusBadge meta={MONTH_CLOSE_META} value={state} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {STEPS.map((s, i) => {
                const done = i <= stepIndex;
                const Icon = s.icon;
                return (
                  <div key={s.state} className={`rounded-xl border p-4 ${i === stepIndex ? "border-blue-500 bg-blue-50" : done ? "border-green-200 bg-green-50" : "border-slate-200 bg-slate-50"}`}>
                    <div className="flex items-center gap-2">
                      {done && i < stepIndex ? <CheckCircle2 className="text-green-600" size={20} /> : <Icon className={i === stepIndex ? "text-blue-600" : "text-slate-400"} size={20} />}
                      <span className="font-semibold text-slate-800">{s.label}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{s.hint}</p>
                    {s.state === "EARNINGS_CLOSED" && record?.earningsClosedAt && <p className="text-xs text-slate-600 mt-2">{fmtDateTime(record.earningsClosedAt)}</p>}
                    {s.state === "FULLY_CLOSED" && record?.fullyClosedAt && <p className="text-xs text-slate-600 mt-2">{fmtDateTime(record.fullyClosedAt)}</p>}
                  </div>
                );
              })}
            </div>
            {heldCount > 0 && (
              <Notice tone="warning" icon={Hourglass} className="mt-5">
                {heldCount} credit(s) for this month are held pending a trial outcome. Closing skips them; if one is released after the full close, it stays open in a month that can't close again.
              </Notice>
            )}
            <div className="flex flex-wrap gap-3 mt-6">
              <PrimaryButton icon={busy === "earnings" ? Loader2 : FileClock} disabled={state !== "OPEN" || !!busy} onClick={() => run("earnings")} title={state !== "OPEN" ? "Earnings are already closed" : undefined}>
                Close Earnings
              </PrimaryButton>
              <PrimaryButton tone="red" icon={busy === "fully" ? Loader2 : Lock} disabled={state !== "EARNINGS_CLOSED" || !!busy} onClick={() => run("fully")} title={state === "OPEN" ? "Close earnings first" : state === "FULLY_CLOSED" ? "Already fully closed" : undefined}>
                Close Fully
              </PrimaryButton>
            </div>
            <p className="text-xs text-slate-500 mt-3">An unresolved anomaly never blocks a close. Corrections after a full close are designed to post as new credits in a later month (not available yet).</p>
          </div>

          <Card title="Challan / TRRN Details" icon={<Landmark className="text-emerald-500" />}>
            {!record ? (
              <p className="text-sm text-slate-600">Close earnings first — challan details attach to the month-close record.</p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Field label="TRRN" error={challanErrors.trrn}>
                    <TextInput value={challan.trrn} maxLength={50} onChange={(e) => setChallan((p) => ({ ...p, trrn: e.target.value }))} error={challanErrors.trrn} />
                  </Field>
                  <Field label="Challan Number" error={challanErrors.challanNumber}>
                    <TextInput value={challan.challanNumber} maxLength={50} onChange={(e) => setChallan((p) => ({ ...p, challanNumber: e.target.value }))} error={challanErrors.challanNumber} />
                  </Field>
                  <Field label="Filed On">
                    <TextInput type="date" value={challan.challanFiledAt} onChange={(e) => setChallan((p) => ({ ...p, challanFiledAt: e.target.value }))} />
                  </Field>
                </div>
                {challanErrors.form && <Notice tone="danger">{challanErrors.form}</Notice>}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <p className="text-xs text-slate-500">Saving replaces all three fields together; previous values aren't kept. Record it whenever the government-portal filing is done.</p>
                  <SubmitButton busy={busy === "challan"} onClick={saveChallan}>
                    Save Challan Details
                  </SubmitButton>
                </div>
                {(record.trrn || record.challanNumber || record.challanFiledAt) && (
                  <div className="grid grid-cols-3 gap-4 pt-3 border-t border-slate-200">
                    <DetailItem label="Saved TRRN" value={record.trrn} mono />
                    <DetailItem label="Saved Challan" value={record.challanNumber} mono />
                    <DetailItem label="Saved Filing Date" value={record.challanFiledAt ? fmtDate(record.challanFiledAt) : null} />
                  </div>
                )}
              </div>
            )}
          </Card>
          <p className="text-xs text-slate-400 flex items-center gap-1">
            <Receipt size={12} /> Closing moves credit statuses only — it never changes any figure.
          </p>
        </motion.div>
      )}
    </PageShell>
  );
};

export default MonthClose;
