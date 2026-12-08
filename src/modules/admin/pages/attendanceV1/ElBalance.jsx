"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CalendarCheck2, CalendarMinus, Loader2, Save, Wallet } from "lucide-react";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getElBalanceAPI, setElBalanceAPI } from "../../../../api/adminV1/attendanceAPI";
import { apiError } from "../../../../api/javaApi";
import { CompanySelect, WorkerSelect } from "../../components/engine/pickers";
import { AccessDenied, Card, Field, ListHeader, Notice, PageShell, StatCard, SubmitButton, TextInput, showApiError, toast } from "../../components/engine/ui";

// Interim admin tool standing in for an EL accrual engine: an admin sets the
// accrued days; used days only ever change through approved leave.
const ElBalance = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [worker, setWorker] = useState(null);
  const [company, setCompany] = useState(null);
  const [balance, setBalance] = useState(null);
  const [loading, setLoading] = useState(false);
  const [accrued, setAccrued] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBalance(null);
    if (!worker || !company) return;
    let alive = true;
    setLoading(true);
    getElBalanceAPI(worker.id, company.id)
      .then((b) => {
        if (!alive) return;
        setBalance(b);
        setAccrued(String(b.elDaysAccrued ?? 0));
      })
      .catch((e) => alive && showApiError(e, "Failed to load EL balance"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [worker, company]);

  if (!permLoading && !hasPermission("leave_application", "el_balance_manage")) return <AccessDenied icon={Wallet} message="You don't have permission to manage EL balances." />;

  const save = async () => {
    if (accrued === "") return setError("Enter the accrued days");
    if (!/^\d{1,4}(\.\d{1,2})?$/.test(accrued)) return setError("Enter days with up to 2 decimals");
    if (Number(accrued) < Number(balance?.elDaysUsed || 0)) return setError(`Can't be below the ${balance.elDaysUsed} day(s) already used`);
    setSaving(true);
    try {
      const b = await setElBalanceAPI({ workerId: worker.id, companyId: company.id, elDaysAccrued: Number(accrued) });
      setBalance(b);
      toast("EL balance updated");
    } catch (e) {
      const err = apiError(e);
      setError(err.message);
      showApiError(e, "Could not update EL balance");
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell>
      <ListHeader title="Earned Leave Balance" subtitle="Per worker, per company. Used for paid leave on salary vacancies." />
      <motion.div variants={itemVariants} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm mb-4 grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label="Worker" required>
          <WorkerSelect value={worker?.id} onChange={setWorker} />
        </Field>
        <Field label="Company" required>
          <CompanySelect value={company?.id} onChange={setCompany} />
        </Field>
      </motion.div>

      {!worker || !company ? (
        <Notice tone="neutral">Pick a worker and a company to see their EL balance.</Notice>
      ) : loading || !balance ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <motion.div variants={itemVariants} initial="hidden" animate="visible" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCard icon={<CalendarCheck2 className="text-blue-500" />} label="Accrued" value={`${balance.elDaysAccrued} days`} />
            <StatCard icon={<CalendarMinus className="text-amber-500" />} label="Used" value={`${balance.elDaysUsed} days`} />
            <StatCard icon={<Wallet className="text-green-500" />} label="Available" value={`${balance.elDaysAvailable} days`} />
          </div>
          <Card title="Set Accrued Days" icon={<Save className="text-indigo-500" />}>
            <div className="flex flex-wrap items-start gap-4">
              <Field label="Accrued EL days" required error={error} hint={`Must be at least ${balance.elDaysUsed} (already used).`} className="w-64">
                <TextInput inputMode="decimal" value={accrued} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && (setAccrued(e.target.value), setError(null))} error={error} />
              </Field>
              <SubmitButton busy={saving} onClick={save} className="mt-6">
                Save
              </SubmitButton>
            </div>
            <p className="text-xs text-slate-500 mt-3">There's no accrual engine yet — read this balance as “as of the last manual update”. Used days only change when leave is approved.</p>
          </Card>
        </motion.div>
      )}
    </PageShell>
  );
};

export default ElBalance;
