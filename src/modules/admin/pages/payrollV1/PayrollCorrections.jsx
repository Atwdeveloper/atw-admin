"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Eye, FileClock, Loader2, RotateCcw, Scale } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getLateNoticesAPI, getPayrollCorrectionsAPI, getPayrollCreditsAPI } from "../../../../api/adminV1/payrollAPI";
import { useEntityNames, usePagedList } from "../../adminhooks/useEngineData";
import { SelectFilter } from "../../components/worker/ListingFilters";
import { CompanySelect } from "../../components/engine/pickers";
import { AccessDenied, Card, FilterPanel, FilterToggle, ListHeader, MetaTag, Notice, PageShell, Pagination, StatusBadge, Tabs, TableCard, Td, Th, showApiError } from "../../components/engine/ui";
import { CreditDetailModal } from "./PayrollCredits";
import { CORRECTION_SOURCE_META, CREDIT_STATUS_META, LATE_NOTICE_STATUS_META, fmtDate, fmtDateTime, fmtMonth, money } from "../../utils/engineMeta";

// Posted corrections (step 2a-2) and late-notice arrears (step 2a-3). Both are read-only:
// a correction is asked for, previewed and decided in Attendance; payroll posts the credits.

const TABS = [
  { key: "corrections", label: "Corrections", icon: RotateCcw },
  { key: "notices", label: "Late notices", icon: Scale },
];
const SOURCE_OPTIONS = [
  { key: "", label: "All sources" },
  { key: "ATTENDANCE", label: "Attendance" },
  { key: "LATE_NOTICE", label: "Late notice" },
];
const DEFAULT = { companyId: "", month: "", source: "" };
const p6 = (v) => money(v, { precise: true });

// ---- Late notices ----------------------------------------------------------------------------
const LateNotices = () => {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let alive = true;
    getLateNoticesAPI()
      .then((r) => alive && setRows(r || []))
      .catch((e) => {
        if (!alive) return;
        setRows([]);
        showApiError(e, "Failed to load late notices");
      });
    return () => {
      alive = false;
    };
  }, []);
  if (rows === null)
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
      </div>
    );
  if (!rows.length) return <Notice tone="neutral">No late notice has been saved.</Notice>;
  return (
    <div className="space-y-4">
      <Notice tone="info">
        When a Super Admin saves a late government notice, payroll posts the arrears itself, in the background, and checks again every night. Nobody presses anything. A notice that changes more than rates
        is settled by hand.
      </Notice>
      {rows.map((n) => (
        <Card key={n.statutoryCategoryVersionId} title={`${n.categoryName} from ${fmtDate(n.effectiveFrom)}${n.effectiveTo ? ` to ${fmtDate(n.effectiveTo)}` : ""}`} icon={<Scale className="text-indigo-500" />} right={<StatusBadge meta={LATE_NOTICE_STATUS_META} value={n.status} />}>
          <div className="space-y-3 text-sm">
            <p className="text-slate-700">{n.reason}</p>
            <p className="text-xs text-slate-500">
              Saved {fmtDateTime(n.savedAt)} by {n.savedBy?.name || "—"}
              {n.lastRunAt ? ` · last worked on ${fmtDateTime(n.lastRunAt)}` : ""}
              {n.completedAt ? ` · finished ${fmtDateTime(n.completedAt)}` : ""}
            </p>
            {n.status === "NOT_AUTOMATIC" && <Notice tone="danger">{n.notAutomaticReason || "Not only a rate change."} Payroll posts nothing for it: settle what the credits owe by hand.</Notice>}
            {n.rateChanges?.length > 0 && (
              <ul className="text-sm text-slate-700 space-y-0.5">
                {n.rateChanges.map((r) => (
                  <li key={r.componentId}>
                    {r.name} ({r.paidBy === "COMPANY" ? "company" : "worker"}): {r.oldRatePercent}% → {r.newRatePercent}%
                  </li>
                ))}
              </ul>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div><p className="text-xs text-slate-500">Days posted</p><p className="font-medium">{n.daysPosted}</p></div>
              <div><p className="text-xs text-slate-500">Credits posted</p><p className="font-medium">{n.creditsPosted}</p></div>
              <div><p className="text-xs text-slate-500">Worker statutory change</p><p className="font-medium font-mono">{p6(n.workerStatutoryTotal)}</p></div>
              <div><p className="text-xs text-slate-500">Company statutory change</p><p className="font-medium font-mono">{p6(n.companyStatutoryTotal)}</p></div>
            </div>
            {n.lastSummary && <p className="text-xs text-slate-400">Last pass: {n.lastSummary}</p>}
          </div>
        </Card>
      ))}
    </div>
  );
};

// ---- Corrections ---------------------------------------------------------------------------------
const PayrollCorrections = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [tab, setTab] = useState("corrections");
  const [filters, setFilters] = useState(DEFAULT);
  const [filtersVisible, setFiltersVisible] = useState(true);
  const [creditId, setCreditId] = useState(null);
  const [opening, setOpening] = useState(null);
  const list = usePagedList({
    fetcher: getPayrollCorrectionsAPI,
    filters,
    pageSize: 20,
    toQuery: (f) => (tab === "corrections" ? { companyId: f.companyId || undefined, month: f.month || undefined, source: f.source || undefined } : null),
    errorTitle: "Failed to load corrections",
  });
  const names = useEntityNames({ workerIds: list.rows.map((r) => r.workerId), companyIds: list.rows.map((r) => r.companyId) });

  if (!permLoading && !hasPermission("payroll", "view_credits")) return <AccessDenied icon={RotateCcw} message="You don't have permission to view payroll corrections." />;
  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));

  // A row names a correction and a month; its credits are the day's CORRECTION credits of that month.
  const open = async (r) => {
    const key = `${r.payrollCorrectionId}-${r.payrollMonth}`;
    setOpening(key);
    try {
      const p = await getPayrollCreditsAPI({ vacancyApplicationId: r.vacancyApplicationId, creditTypes: ["CORRECTION"], creditDateFrom: r.workDate, creditDateTo: r.workDate, payrollMonth: r.payrollMonth, size: 1 });
      if (p?.content?.[0]) setCreditId(p.content[0].id);
    } catch (e) {
      showApiError(e, "Could not open the credit");
    } finally {
      setOpening(null);
    }
  };

  return (
    <PageShell>
      <ListHeader
        title="Corrections"
        count={tab === "corrections" ? list.totalRecords : undefined}
        countIcon={RotateCcw}
        countLabel="Rows"
        attached={tab === "corrections" && filtersVisible}
        subtitle="What changed in pay for days already credited: approved attendance corrections and late-notice arrears."
      >
        {tab === "corrections" && <FilterToggle open={filtersVisible} onClick={() => setFiltersVisible((v) => !v)} />}
      </ListHeader>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === "notices" ? (
        <LateNotices />
      ) : (
        <>
          <FilterPanel visible={filtersVisible} onClear={() => setFilters(DEFAULT)}>
            <div className="w-64">
              <CompanySelect value={filters.companyId} onChange={(c) => set("companyId", c?.id || "")} compact />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              Paid in
              <input type="month" value={filters.month} onChange={(e) => set("month", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
            </label>
            <SelectFilter options={SOURCE_OPTIONS} value={filters.source} onChange={(v) => set("source", v)} width="w-44" />
          </FilterPanel>

          <TableCard
            colSpan={9}
            loading={list.loading}
            isEmpty={list.rows.length === 0}
            emptyIcon={FileClock}
            emptyTitle="No corrections found."
            emptyHint="A correction that changed no money isn't listed."
            head={
              <>
                <Th>Posted</Th>
                <Th>Source</Th>
                <Th>Worker</Th>
                <Th>Day corrected</Th>
                <Th>What changed</Th>
                <Th>Paid in</Th>
                <Th>Status</Th>
                <Th className="text-right">Gross</Th>
                <Th className="text-right">Net</Th>
                <Th />
              </>
            }
          >
            {list.rows.map((r, i) => {
              const key = `${r.payrollCorrectionId}-${r.payrollMonth}`;
              return (
                <motion.tr key={key} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.03 }} className="border-b border-gray-200 hover:bg-gray-50 align-top">
                  <Td className="whitespace-nowrap">{fmtDateTime(r.postedAt)}</Td>
                  <Td>
                    <MetaTag meta={CORRECTION_SOURCE_META} value={r.source} />
                  </Td>
                  <Td>
                    <p className="font-medium text-gray-900">{names.workerName(r.workerId)}</p>
                    <p className="text-xs text-gray-500">{names.companyName(r.companyId)}</p>
                  </Td>
                  <Td className="whitespace-nowrap">{fmtDate(r.workDate)}</Td>
                  <Td className="max-w-sm">
                    <p>{r.changeSummary || "—"}</p>
                    <p className="text-xs text-gray-400">{r.reason}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      {r.source === "LATE_NOTICE" ? (
                        "Payroll (late notice)"
                      ) : (
                        <>
                          Asked by {r.requestedBy?.name || "—"} · approved by {r.approvedBy?.name || "—"}
                          {r.selfApproved && " (self-approved)"}
                        </>
                      )}
                    </p>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {fmtMonth(r.payrollMonth)}
                    <p className="text-[11px] text-slate-400">{r.creditCount} credit(s)</p>
                  </Td>
                  <Td>{r.status ? <StatusBadge meta={CREDIT_STATUS_META} value={r.status} size="sm" /> : <span className="text-xs text-slate-400">Mixed</span>}</Td>
                  <Td className="text-right whitespace-nowrap font-mono text-xs">{p6(r.grossChange)}</Td>
                  <Td className={`text-right whitespace-nowrap font-mono text-xs ${Number(r.netChange) < 0 ? "text-red-600" : ""}`}>
                    {p6(r.netChange)}
                    {Number(r.toRecover) > 0 && <span className="block text-[10px] text-red-600">To recover {p6(r.toRecover)}</span>}
                  </Td>
                  <Td>
                    <button onClick={() => open(r)} disabled={opening === key} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100" title="Open the credit">
                      {opening === key ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />}
                    </button>
                  </Td>
                </motion.tr>
              );
            })}
          </TableCard>
          <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
          <p className="text-xs text-slate-400 mt-3">"To recover" is pay already released that is owed back. It is inside the released totals; no money moves until the wallet exists. A Held or Forfeited row isn't on the pay slip.</p>
        </>
      )}
      <CreditDetailModal open={!!creditId} creditId={creditId} onClose={() => setCreditId(null)} />
    </PageShell>
  );
};

export default PayrollCorrections;
