"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, CircleDot, FileClock, Hourglass, Landmark, Loader2, Lock, Receipt, Send } from "lucide-react";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { closeFullyAPI, getMonthCloseAPI, getMonthOverviewAPI, getPayrollCreditsAPI, recordChallanAPI, releaseAllCompaniesAPI, releaseMonthAPI } from "../../../../api/adminV1/payrollAPI";
import { CompanySelect } from "../../components/engine/pickers";
import { SelectFilter } from "../../components/worker/ListingFilters";
import { showBulkSummary } from "../../utils/workerUtils";
import {
  AccessDenied,
  Card,
  DetailItem,
  Field,
  ListHeader,
  Notice,
  PageShell,
  Pagination,
  PrimaryButton,
  StatCard,
  StatusBadge,
  SubmitButton,
  TableCard,
  Td,
  TextInput,
  Th,
  confirmAction,
  showApiError,
  toast,
} from "../../components/engine/ui";
import { MONTH_CLOSE_META, currentMonth, fmtDate, fmtDateTime, fmtMonth, money } from "../../utils/engineMeta";

// Step 1i: month close is "Release last month" then "Close fully". Releasing turns the
// month's Salary pay from Pending to Released; it moves no money (there is no wallet yet).
// The state read is always 200 now — a month never closed reads as OPEN with no id.

const STEPS = [
  { state: "OPEN", label: "Open", icon: CircleDot, hint: "Salary pay is Pending; credits keep being created" },
  { state: "EARNINGS_CLOSED", label: "Released", icon: FileClock, hint: "From the 1st after the month · Salary pay released" },
  { state: "FULLY_CLOSED", label: "Fully closed", icon: Lock, hint: "From billing day · final" },
];
const STATE_OPTIONS = [
  { key: "", label: "All states" },
  { key: "OPEN", label: "Open" },
  { key: "EARNINGS_CLOSED", label: "Released" },
  { key: "FULLY_CLOSED", label: "Fully closed" },
];
// Last month by default: the month an admin normally releases.
const lastMonth = () => {
  const [y, m] = currentMonth().split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};
// A month has ended once it is before the current IST month (a string comparison of yyyy-MM).
const hasEnded = (ym) => ym < currentMonth();
const actor = (a) => (a?.userType === "SYSTEM" ? "System" : a?.name || "—");

const MonthClose = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [month, setMonth] = useState(lastMonth());
  const [stateFilter, setStateFilter] = useState("");
  const [overview, setOverview] = useState({ rows: [], page: 1, totalPages: 1, total: 0, loading: false });
  const [company, setCompany] = useState(null);
  const [record, setRecord] = useState(undefined); // undefined = loading
  const [heldCount, setHeldCount] = useState(null);
  const [busy, setBusy] = useState(null);
  const [challan, setChallan] = useState({ trrn: "", challanNumber: "", challanFiledAt: "" });
  const [challanErrors, setChallanErrors] = useState({});

  const loadOverview = useCallback(
    async (page = 1) => {
      if (!month) return;
      setOverview((o) => ({ ...o, loading: true }));
      try {
        const p = await getMonthOverviewAPI({ yearMonth: month, state: stateFilter || undefined, page: page - 1, size: 20 });
        setOverview({ rows: p?.content || [], page, totalPages: Math.max(1, p?.totalPages || 1), total: p?.totalElements || 0, loading: false });
      } catch (e) {
        setOverview((o) => ({ ...o, rows: [], loading: false }));
        showApiError(e, "Failed to load the month overview");
      }
    },
    [month, stateFilter],
  );
  useEffect(() => {
    loadOverview(1);
  }, [loadOverview]);

  const loadCompany = useCallback(async () => {
    if (!company || !month) return;
    setRecord(undefined);
    try {
      const r = await getMonthCloseAPI(company.id, month);
      setRecord(r);
      setChallan({ trrn: r.trrn || "", challanNumber: r.challanNumber || "", challanFiledAt: r.challanFiledAt || "" });
    } catch (e) {
      setRecord(null);
      showApiError(e, "Failed to load the month's state");
    }
    if (hasPermission("payroll", "view_credits")) {
      getPayrollCreditsAPI({ companyId: company.id, statuses: ["HELD"], payrollMonth: month, size: 1 })
        .then((p) => setHeldCount(p?.totalElements ?? 0))
        .catch(() => setHeldCount(null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company, month]);
  useEffect(() => {
    loadCompany();
  }, [loadCompany]);

  if (!permLoading && !hasPermission("payroll", "close_month")) return <AccessDenied icon={Lock} message="You don't have permission to release or close payroll months." />;

  const ended = hasEnded(month);
  const state = record?.state || "OPEN";
  const stepIndex = STEPS.findIndex((s) => s.state === state);
  const label = company ? `${company.name} · ${fmtMonth(month)}` : "";

  const afterChange = () => {
    loadCompany();
    loadOverview(overview.page);
  };

  // ---- one company ----
  const release = async () => {
    const ok = await confirmAction({
      title: "Release this month?",
      html: `<div class="text-left text-sm text-gray-700"><p>${label}</p><p class="mt-2"><b>${record?.pendingCredits ?? 0}</b> Pending credit(s) of Salary pay become <b>Released</b>. Daily, Hourly and Piece Rate pay was already released.</p><p class="mt-2 text-xs text-gray-500">Released means officially credited. No money moves until the wallet exists. Pressing it again is harmless.</p></div>`,
      confirmText: "Release",
    });
    if (!ok) return;
    setBusy("release");
    try {
      const r = await releaseMonthAPI(company.id, month);
      setRecord(r);
      toast(r.changed ? `${r.creditsReleased} credit(s) released` : "Already released");
      loadOverview(overview.page);
    } catch (e) {
      showApiError(e, "Release failed");
      loadCompany();
    } finally {
      setBusy(null);
    }
  };

  const closeFully = async () => {
    const ok = await confirmAction({
      title: "Close the month fully?",
      html: `<div class="text-left text-sm text-gray-700"><p>${label}</p><p class="mt-2"><b>This is permanent.</b> Nothing more of this company counts in this month: its salary sheet and ECR/ESIC file never change, and a late credit is paid in the next month that isn't fully closed.</p></div>`,
      confirmText: "Close fully",
      danger: true,
    });
    if (!ok) return;
    setBusy("fully");
    try {
      const r = await closeFullyAPI(company.id, month);
      setRecord(r);
      toast(r.changed ? "Month fully closed" : "Already fully closed");
      loadOverview(overview.page);
    } catch (e) {
      // e.g. "can't be fully closed before its billing day" — shown as the server sent it.
      showApiError(e, "Close failed");
      loadCompany();
    } finally {
      setBusy(null);
    }
  };

  // ---- all companies ----
  const releaseAll = async () => {
    const ok = await confirmAction({
      title: "Release for all companies?",
      html: `<div class="text-left text-sm text-gray-700"><p>${fmtMonth(month)}</p><p class="mt-2">Every company whose month is still open gets its Pending Salary pay released. Each company is released on its own, so one failure doesn't undo the others.</p></div>`,
      confirmText: "Release all",
    });
    if (!ok) return;
    setBusy("all");
    try {
      const r = await releaseAllCompaniesAPI(month);
      // A 200 doesn't mean every company went through: failures[] lists each one.
      const names = Object.fromEntries(overview.rows.map((x) => [x.companyId, x.companyName]));
      showBulkSummary({
        title: "Release for all companies",
        verb: `released (${r.creditsReleased} credit(s); ${r.companiesAlreadyReleased} already released)`,
        result: { successCount: r.companiesReleased, failures: r.failures || [] },
        nameOf: (id) => names[id] || id,
        noun: ["company", "companies"],
      });
      afterChange();
    } catch (e) {
      showApiError(e, "Release failed");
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
      <ListHeader title="Month Close" subtitle="Release a month's Salary pay, then close it fully. If nobody releases it, the system does on billing day." count={overview.total} countLabel="Companies">
        <PrimaryButton icon={busy === "all" ? Loader2 : Send} disabled={!ended || !!busy} onClick={releaseAll} title={!ended ? "A month can be released once it has ended" : undefined}>
          Release all…
        </PrimaryButton>
      </ListHeader>

      <motion.div variants={itemVariants} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm mb-4 flex flex-wrap items-end gap-4">
        <Field label="Payroll month" required>
          <TextInput type="month" value={month} onChange={(e) => setMonth(e.target.value || lastMonth())} />
        </Field>
        <SelectFilter options={STATE_OPTIONS} value={stateFilter} onChange={setStateFilter} width="w-44" />
        {!ended && <Notice tone="info">{fmtMonth(month)} hasn't ended yet, so it can't be released or closed. The figures below are what is Pending so far.</Notice>}
      </motion.div>

      <TableCard
        colSpan={7}
        loading={overview.loading}
        isEmpty={overview.rows.length === 0}
        emptyIcon={Receipt}
        emptyTitle="No company has Pending or Released credits in this month."
        head={
          <>
            <Th>Company</Th>
            <Th>State</Th>
            <Th className="text-right">Pending net</Th>
            <Th className="text-right">Released net</Th>
            <Th className="text-right">Pending credits</Th>
            <Th>Released by</Th>
            <Th />
          </>
        }
      >
        {overview.rows.map((r) => (
          <tr key={r.companyId} className={`border-b border-gray-200 hover:bg-gray-50 ${company?.id === r.companyId ? "bg-blue-50/40" : ""}`}>
            <Td className="font-medium text-gray-900">{r.companyName}</Td>
            <Td>
              <StatusBadge meta={MONTH_CLOSE_META} value={r.state} size="sm" />
            </Td>
            <Td className="text-right whitespace-nowrap">{money(r.pendingNet)}</Td>
            <Td className="text-right whitespace-nowrap">{money(r.releasedNet)}</Td>
            <Td className="text-right">{r.pendingCredits}</Td>
            <Td className="whitespace-nowrap">
              {r.earningsClosedAt ? (
                <>
                  {actor(r.earningsClosedBy)}
                  <p className="text-[11px] text-slate-400">{fmtDateTime(r.earningsClosedAt)}</p>
                </>
              ) : (
                "—"
              )}
            </Td>
            <Td>
              {r.companyName === "Unknown company" ? (
                <span className="text-xs text-slate-400" title="A deleted company: use Release all">Use Release all</span>
              ) : (
                <button onClick={() => setCompany({ id: r.companyId, name: r.companyName })} className="px-3 py-1.5 rounded-lg text-xs font-medium border border-blue-300 text-blue-700 hover:bg-blue-50">
                  {r.state === "OPEN" && ended ? "Release…" : "Open"}
                </button>
              )}
            </Td>
          </tr>
        ))}
      </TableCard>
      <Pagination page={overview.page} totalPages={overview.totalPages} onChange={loadOverview} />

      <motion.div variants={itemVariants} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm my-4 max-w-xl">
        <Field label="Or pick a company" hint="Any company, even one with no credits yet in this month.">
          <CompanySelect value={company?.id} onChange={(c) => setCompany(c ? { id: c.id, name: c.name } : null)} />
        </Field>
      </motion.div>

      {!company ? null : record === undefined ? (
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
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <StatCard icon={<Hourglass className="text-amber-500" />} label="Pending net" value={money(record?.pendingNet)} hint={`${record?.pendingCredits ?? 0} credit(s) waiting for release`} />
              <StatCard icon={<CheckCircle2 className="text-green-500" />} label="Released net" value={money(record?.releasedNet)} hint="Officially credited, not paid out" />
              <StatCard icon={<Lock className="text-slate-500" />} label="Held / forfeited" value="Not counted" hint="Left out of both totals" />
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
                    {s.state === "EARNINGS_CLOSED" && record?.earningsClosedAt && (
                      <p className="text-xs text-slate-600 mt-2">
                        {fmtDateTime(record.earningsClosedAt)} · {actor(record.earningsClosedBy)}
                      </p>
                    )}
                    {s.state === "FULLY_CLOSED" && record?.fullyClosedAt && (
                      <p className="text-xs text-slate-600 mt-2">
                        {fmtDateTime(record.fullyClosedAt)} · {actor(record.fullyClosedBy)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {heldCount > 0 && (
              <Notice tone="warning" icon={Hourglass} className="mt-5">
                {heldCount} credit(s) paid in this month are held for an unpaid trial. Release and full close leave them alone; one released later moves into the first month that isn't fully closed.
              </Notice>
            )}
            <div className="flex flex-wrap gap-3 mt-6">
              {/* Release only for an open month that has ended; Close fully only once released. */}
              {state === "OPEN" && (
                <PrimaryButton icon={busy === "release" ? Loader2 : FileClock} disabled={!ended || !!busy} onClick={release} title={!ended ? "The month hasn't ended yet" : undefined}>
                  Release last month
                </PrimaryButton>
              )}
              {state === "EARNINGS_CLOSED" && (
                <PrimaryButton tone="red" icon={busy === "fully" ? Loader2 : Lock} disabled={!ended || !!busy} onClick={closeFully}>
                  Close fully
                </PrimaryButton>
              )}
              {state === "FULLY_CLOSED" && <span className="text-sm text-slate-500">This month is fully closed. Nothing more can be done to it.</span>}
            </div>
            <p className="text-xs text-slate-500 mt-3">
              An unresolved anomaly never blocks a release or a close. Closing fully is allowed from billing day; before that the server says so. Corrections of a closed month post as new credits in a later month.
            </p>
          </div>

          <Card title="Challan / TRRN Details" icon={<Landmark className="text-emerald-500" />}>
            {!record?.id ? (
              <p className="text-sm text-slate-600">Release the month first — challan details attach to the month-close record.</p>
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
            <Receipt size={12} /> Releasing changes a credit's status only — it never changes any figure.
          </p>
        </motion.div>
      )}
    </PageShell>
  );
};

export default MonthClose;
