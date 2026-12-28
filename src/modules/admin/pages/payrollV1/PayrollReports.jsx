"use client";

import { Fragment, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CalendarDays, ChevronDown, Eye, EyeOff, FileSpreadsheet, FileText, Hourglass, Landmark, Loader2, Receipt, RotateCcw, ShieldCheck, Sheet, Wallet } from "lucide-react";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getEarningCalendarAPI, getEcrEsicAPI, getPayrollCreditsAPI, getPayslipAPI, getSalarySheetAPI } from "../../../../api/adminV1/payrollAPI";
import { CompanySelect, WorkerSelect } from "../../components/engine/pickers";
import { AccessDenied, Card, Field, ListHeader, MetaTag, Notice, PageShell, PrimaryButton, StatCard, StatusBadge, Tabs, TextInput, showApiError } from "../../components/engine/ui";
import { CREDIT_STATUS_META, CREDIT_TYPE_META, EARNING_SECTION_META, RELEASE_KIND_META, TOKENS, currentMonth, fmtDate, fmtMonth, metaLabel, money } from "../../utils/engineMeta";

const TABS = [
  { key: "payslip", label: "Pay Slip", icon: Receipt, subject: "worker" },
  { key: "calendar", label: "Earning Calendar", icon: CalendarDays, subject: "worker" },
  { key: "salary", label: "Salary Sheet", icon: Sheet, subject: "company" },
  { key: "ecr", label: "ECR / ESIC Data", icon: Landmark, subject: "company" },
];
const p2 = (v) => money(v);
const p6 = (v) => money(v, { precise: true });
const mask = (v) => (v ? `${"•".repeat(Math.max(0, String(v).length - 4))}${String(v).slice(-4)}` : null);
const GOES_TO = { WALLET: "Wallet", FUND: "Fund" };

const Th = ({ children, right }) => <th className={`px-4 py-3 text-xs font-semibold text-gray-600 whitespace-nowrap ${right ? "text-right" : "text-left"}`}>{children}</th>;
const Td = ({ children, right, mono, className = "", ...rest }) => (
  <td {...rest} className={`px-4 py-3 text-sm text-gray-700 ${right ? "text-right whitespace-nowrap" : ""} ${mono ? "font-mono text-xs" : ""} ${className}`}>{children}</td>
);
const Table = ({ head, children, empty }) => (
  <div className="bg-white rounded-[22px] border border-[#DDDDDD] shadow-sm overflow-hidden">
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="bg-gray-50 border-b border-gray-200">
          <tr>{head}</tr>
        </thead>
        <tbody className="divide-y divide-gray-100">{children}</tbody>
      </table>
    </div>
    {empty && <p className="text-center text-gray-500 py-10">{empty}</p>}
  </div>
);
const Line = ({ label, value, sub }) => (
  <div className="flex justify-between gap-3 py-1.5 text-sm border-b border-slate-200 last:border-0">
    <span className="text-slate-600">
      {label}
      {sub && <span className="block text-xs text-slate-400">{sub}</span>}
    </span>
    <span className="font-medium text-slate-900 whitespace-nowrap">{value}</span>
  </div>
);

const PayrollReports = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [tab, setTab] = useState("payslip");
  const [worker, setWorker] = useState(null);
  const [company, setCompany] = useState(null);
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uncertain, setUncertain] = useState(null); // { held, forfeited } — left out of the payslip / sheet / ECR totals
  const [openRow, setOpenRow] = useState(null);
  const [reveal, setReveal] = useState(false);
  const def = TABS.find((t) => t.key === tab);
  const subjectId = def.subject === "worker" ? worker?.id : company?.id;

  useEffect(() => {
    setData(null);
    setUncertain(null);
  }, [tab, subjectId, month]);

  if (!permLoading && !hasPermission("payroll", "view_reports")) return <AccessDenied icon={FileSpreadsheet} message="You don't have permission to view payroll reports." />;

  const run = async () => {
    // Both params are always required (a missing one is a 400).
    if (!subjectId || !month) return;
    setLoading(true);
    setData(null);
    try {
      const calls = { payslip: getPayslipAPI, calendar: getEarningCalendarAPI, salary: getSalarySheetAPI, ecr: getEcrEsicAPI };
      setData(await calls[tab](subjectId, month));
      // Pay slip, salary sheet and ECR leave out HELD and FORFEITED credits: count them by payroll month.
      if (tab !== "calendar" && hasPermission("payroll", "view_credits")) {
        const base = { [def.subject === "worker" ? "workerId" : "companyId"]: subjectId, payrollMonth: month, size: 1 };
        Promise.all([getPayrollCreditsAPI({ ...base, statuses: ["HELD"] }), getPayrollCreditsAPI({ ...base, statuses: ["FORFEITED"] })])
          .then(([h, f]) => setUncertain({ held: h?.totalElements || 0, forfeited: f?.totalElements || 0 }))
          .catch(() => setUncertain(null));
      }
    } catch (e) {
      showApiError(e, "Failed to load report");
    } finally {
      setLoading(false);
    }
  };

  const rows = Array.isArray(data) ? data : null;

  return (
    <PageShell>
      <ListHeader title="Payroll Reports" subtitle="One calendar month at a time. Every figure is exactly as the payroll engine returns it." />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      <motion.div variants={itemVariants} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm mb-4 flex flex-wrap items-end gap-4">
        <Field label={def.subject === "worker" ? "Worker" : "Company"} required className="w-full md:w-96">
          {def.subject === "worker" ? <WorkerSelect value={worker?.id} onChange={setWorker} /> : <CompanySelect value={company?.id} onChange={setCompany} />}
        </Field>
        <Field label="Month" required>
          <TextInput type="month" value={month} max={currentMonth()} onChange={(e) => setMonth(e.target.value || currentMonth())} />
        </Field>
        <PrimaryButton icon={loading ? Loader2 : FileText} disabled={!subjectId || !month || loading} onClick={run}>
          View Report
        </PrimaryButton>
      </motion.div>

      {uncertain && (uncertain.held > 0 || uncertain.forfeited > 0) && (
        <Notice tone="warning" icon={Hourglass} className="mb-4">
          These totals count payable credits only (Pending and Released). They leave out:
          {uncertain.held > 0 && <b> {uncertain.held} credit(s) held for an unpaid trial</b>}
          {uncertain.held > 0 && uncertain.forfeited > 0 && " and"}
          {uncertain.forfeited > 0 && <b> {uncertain.forfeited} forfeited credit(s) that will never be paid</b>}.
        </Notice>
      )}

      {loading && (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      )}

      {/* PAY SLIP */}
      {tab === "payslip" && data && !rows && (
        <motion.div variants={itemVariants} initial="hidden" animate="visible" className="space-y-5">
          <div className="bg-white rounded-[22px] border border-[#DDDDDD] shadow-sm p-6">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-5">
              <div>
                <h3 className="text-xl font-bold text-slate-900">{data.workerName}</h3>
                <p className="text-sm text-slate-500">
                  {data.workerCode} · {fmtMonth(data.yearMonth)} (payroll month) · all companies
                </p>
              </div>
              <span className="text-xs text-slate-400">Monthly totals rounded up to the paisa, each on its own</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <StatCard icon={<Wallet className="text-blue-500" />} label="Gross" value={p2(data.totalGross)} />
              <StatCard icon={<ShieldCheck className="text-indigo-500" />} label="Worker statutory" value={p2(data.totalWorkerStatutory)} />
              <StatCard icon={<Receipt className="text-rose-500" />} label="Deductions" value={p2(data.totalDeductions)} hint={`To funds ${p2(data.totalToFunds)}`} />
              <StatCard
                icon={<Wallet className="text-green-500" />}
                label="Net pay"
                value={p2(data.totalNet)}
                hint={`of which Pending ${p2(data.totalPendingNet)} · Released ${p2(data.totalReleasedNet)}`}
              />
            </div>
            {Number(data.toRecover) > 0 && (
              <Notice tone="danger" icon={RotateCcw} className="mb-5">
                <b>To recover: {p2(data.toRecover)}</b> — pay already released that is owed back after a correction. It is already inside the released total. No money moves until the wallet exists.
              </Notice>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Card title="Earnings" icon={<Wallet className="text-blue-500" />}>
                {["PAY_RATE_BREAKUP", "BENEFITS", "EXTRA_PAY"].map((sec) => {
                  const lines = (data.earnings || []).filter((e) => e.section === sec);
                  if (!lines.length) return null;
                  return (
                    <div key={sec} className="mb-3 last:mb-0">
                      <p className="text-[11px] font-semibold uppercase text-slate-400 mb-1">{metaLabel(EARNING_SECTION_META, sec)}</p>
                      {lines.map((e, i) => (
                        <Line key={`${e.payComponentId}-${e.goesTo}-${i}`} label={e.name} sub={e.goesTo === "FUND" ? "Paid into the fund" : null} value={p2(e.amount)} />
                      ))}
                    </div>
                  );
                })}
                {!(data.earnings || []).length && <p className="text-sm text-slate-500">No earnings this month.</p>}
              </Card>
              <div className="space-y-5">
                <Card title="Worker statutory" icon={<ShieldCheck className="text-indigo-500" />}>
                  {(data.workerStatutory || []).map((l) => <Line key={l.statutoryComponentId} label={l.name} value={p2(l.amount)} />)}
                  {!(data.workerStatutory || []).length && <p className="text-sm text-slate-500">None.</p>}
                </Card>
                <Card title="Deductions" icon={<Receipt className="text-rose-500" />}>
                  {(data.deductions || []).map((d) => <Line key={d.deductionId} label={d.payslipName} sub={d.reason} value={p2(d.amount)} />)}
                  {!(data.deductions || []).length && <p className="text-sm text-slate-500">None.</p>}
                </Card>
              </div>
            </div>
            <div className="mt-5">
              <Card title="Paid by the company, for information" icon={<Landmark className="text-emerald-500" />} right={<span className="text-sm font-semibold">{p2(data.totalCompanyStatutory)}</span>}>
                {(data.companyStatutory || []).map((l) => <Line key={l.statutoryComponentId} label={l.name} value={p2(l.amount)} />)}
                {!(data.companyStatutory || []).length && <p className="text-sm text-slate-500">None.</p>}
                <p className="text-xs text-slate-400 mt-2">These are billed to the company on top of the wage. They never reduce the worker's net.</p>
              </Card>
            </div>
            {(data.corrections || []).length > 0 && (
              <div className="mt-5">
                <Card title="Corrections paid this month" icon={<RotateCcw className="text-orange-500" />}>
                  <p className="text-xs text-slate-500 mb-2">Included in every total above. Each changes a day already credited.</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                          <th className="py-1.5 pr-3 font-medium">Day</th>
                          <th className="py-1.5 pr-3 font-medium">What changed</th>
                          <th className="py-1.5 pr-3 font-medium text-right">Gross</th>
                          <th className="py-1.5 pr-3 font-medium text-right">Net</th>
                          <th className="py-1.5 pr-3 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.corrections.map((k) => (
                          <tr key={k.creditId} className="border-b border-slate-100 last:border-0 align-top">
                            <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(k.workDate)}<span className="block text-xs text-slate-400">{metaLabel(CREDIT_TYPE_META, k.correctedCreditType)}</span></td>
                            <td className="py-1.5 pr-3">{k.changeSummary || "—"}<span className="block text-xs text-slate-400">{k.reason}</span></td>
                            <td className="py-1.5 pr-3 text-right font-mono text-xs">{p6(k.grossChange)}</td>
                            <td className={`py-1.5 pr-3 text-right font-mono text-xs ${Number(k.netChange) < 0 ? "text-red-600" : ""}`}>{p6(k.netChange)}{k.toRecover && <span className="block text-[10px] text-red-600">To recover</span>}</td>
                            <td className="py-1.5 pr-3"><StatusBadge meta={CREDIT_STATUS_META} value={k.status} size="sm" /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}
          </div>
          <Table
            empty={!data.lineItems?.length ? "No payable credits for this worker this month." : null}
            head={
              <>
                <Th>Work date</Th>
                <Th>Type</Th>
                <Th>Status</Th>
                <Th right>Gross</Th>
                <Th right>Worker statutory</Th>
                <Th right>To funds</Th>
                <Th right>Deductions</Th>
                <Th right>Net</Th>
              </>
            }
          >
            {(data.lineItems || []).map((c) => (
              <tr key={c.id}>
                <Td>{fmtDate(c.creditDate)}</Td>
                <Td>
                  <MetaTag meta={CREDIT_TYPE_META} value={c.creditType} />
                </Td>
                <Td>
                  <StatusBadge meta={CREDIT_STATUS_META} value={c.status} size="sm" />
                  {c.status === "RELEASED" && c.releaseKind && <span className="block text-[11px] text-slate-500">{metaLabel(RELEASE_KIND_META, c.releaseKind)}</span>}
                </Td>
                <Td right mono>{p6(c.grossAmount)}</Td>
                <Td right mono>{p6(c.workerStatutoryTotal)}</Td>
                <Td right mono>{p6(c.fundTotal)}</Td>
                <Td right mono>{p6(c.totalDeductionsApplied)}</Td>
                <Td right mono className={Number(c.netAmount) < 0 ? "text-red-600" : ""}>{p6(c.netAmount)}</Td>
              </tr>
            ))}
          </Table>
          <p className="text-xs text-slate-400">Line items are unrounded daily figures (6 decimals); monthly totals are rounded separately and may differ by a paisa — that's expected. "Released" means officially credited, not paid out: there is no wallet yet.</p>
        </motion.div>
      )}

      {/* EARNING CALENDAR */}
      {tab === "calendar" && rows && (
        <motion.div variants={itemVariants} initial="hidden" animate="visible" className="space-y-3">
          <Table
            empty={!rows.length ? "No credits for this worker this month." : null}
            head={
              <>
                <Th>Work date</Th>
                <Th>Paid in</Th>
                <Th>Company</Th>
                <Th>Type</Th>
                <Th>Status</Th>
                <Th right>Gross</Th>
                <Th>Worker statutory</Th>
                <Th right>To funds</Th>
                <Th>Deductions in effect</Th>
                <Th right>Applied</Th>
                <Th right>Net</Th>
              </>
            }
          >
            {rows.map((r) => (
              <tr key={r.creditId} className={`${r.status === "FORFEITED" ? "opacity-60" : ""} ${r.correction ? "bg-orange-50/40" : ""}`}>
                <Td>{fmtDate(r.creditDate)}</Td>
                <Td className="whitespace-nowrap">
                  {fmtMonth(r.payrollMonth)}
                  {r.payrollMonth && r.creditDate && r.payrollMonth !== r.creditDate.slice(0, 7) && <span className="ml-1 text-[10px] uppercase bg-amber-100 text-amber-700 px-1.5 rounded">Paid later</span>}
                </Td>
                <Td>{r.companyName}</Td>
                <Td>
                  <MetaTag meta={CREDIT_TYPE_META} value={r.jobType} />
                  {r.trial && <span className="ml-1 text-[10px] uppercase bg-violet-100 text-violet-700 px-1.5 rounded">Trial</span>}
                </Td>
                <Td>
                  <StatusBadge meta={CREDIT_STATUS_META} value={r.status} size="sm" />
                </Td>
                <Td right mono>{p6(r.gross)}</Td>
                <Td>
                  {(r.workerStatutory || []).length === 0 ? (
                    "—"
                  ) : (
                    <div className="text-xs space-y-0.5">
                      {r.workerStatutory.map((l) => (
                        <div key={l.statutoryComponentId} className="flex justify-between gap-3">
                          <span>{l.name}</span>
                          <span className="font-mono">{p6(l.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Td>
                <Td right mono>{p6(r.fundTotal)}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    {(r.deductions || []).length === 0
                      ? "—"
                      : r.deductions.map((d) => (
                          <span key={d.deductionId} title={d.reason || ""} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] ${TOKENS.neutral}`}>
                            {d.deductionTypeName} {money(d.amount)}
                            {d.recurring ? " ↻" : ""}
                          </span>
                        ))}
                  </div>
                </Td>
                <Td right mono>{p6(r.totalDeductionsApplied)}</Td>
                <Td right mono className={Number(r.net) < 0 ? "text-red-600" : ""}>{p6(r.net)}</Td>
              </tr>
            ))}
          </Table>
          <p className="text-xs text-slate-400">
            Listed by the day worked, every status. One row per credit (a day with overtime has two); a correction is its own row after the day's rows. Overtime rows never apply deductions. Check-in/out times live in Attendance → Monthly Register.
          </p>
        </motion.div>
      )}

      {/* SALARY SHEET */}
      {tab === "salary" && rows && (
        <Table
          empty={!rows.length ? "No payable credits at this company this month." : null}
          head={
            <>
              <Th>Worker</Th>
              <Th right>Credit days</Th>
              <Th right>Gross</Th>
              <Th right>To funds</Th>
              <Th right>Worker statutory</Th>
              <Th right>Company statutory</Th>
              <Th right>Deductions</Th>
              <Th right>Net</Th>
              <Th right>Pending</Th>
              <Th right>Released</Th>
            </>
          }
        >
          {rows.map((r) => {
            const open = openRow === r.workerId;
            return (
              <Fragment key={r.workerId}>
                <tr onClick={() => setOpenRow(open ? null : r.workerId)} className="cursor-pointer hover:bg-gray-50">
                  <Td>
                    <p className="font-medium text-gray-900 flex items-center gap-1">
                      <ChevronDown size={14} className={`text-gray-400 transition ${open ? "rotate-180" : ""}`} /> {r.workerName}
                    </p>
                    <p className="text-xs text-gray-500 pl-5">{r.workerCode}</p>
                  </Td>
                  <Td right>{r.creditDaysCount}</Td>
                  <Td right>{p2(r.totalGross)}</Td>
                  <Td right>{p2(r.totalToFunds)}</Td>
                  <Td right>{p2(r.totalWorkerStatutory)}</Td>
                  <Td right>{p2(r.totalCompanyStatutory)}</Td>
                  <Td right>{p2(r.totalDeductions)}</Td>
                  <Td right className="font-semibold text-gray-900">{p2(r.totalNet)}</Td>
                  <Td right>{p2(r.pendingNet)}</Td>
                  <Td right>{p2(r.releasedNet)}</Td>
                </tr>
                {open && (
                  <tr className="bg-slate-50">
                    <Td colSpan={10}>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <p className="text-xs font-semibold uppercase text-slate-500 mb-1">Earnings</p>
                          {(r.earnings || []).map((e, i) => (
                            <Line key={`${e.payComponentId}-${e.goesTo}-${i}`} label={e.name} sub={`${metaLabel(EARNING_SECTION_META, e.section)} · ${GOES_TO[e.goesTo] || e.goesTo}`} value={p2(e.amount)} />
                          ))}
                        </div>
                        <div>
                          <p className="text-xs font-semibold uppercase text-slate-500 mb-1">Statutory</p>
                          {(r.statutory || []).map((l) => (
                            <Line key={l.statutoryComponentId} label={l.name} sub={l.paidBy === "COMPANY" ? "Paid by the company" : "Paid by the worker"} value={p2(l.amount)} />
                          ))}
                        </div>
                      </div>
                    </Td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </Table>
      )}

      {/* ECR / ESIC */}
      {tab === "ecr" && rows && (
        <div className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <Notice tone="warning">UAN and ESIC numbers here are unmasked personal data. Don't share screenshots outside authorised use.</Notice>
            <PrimaryButton tone="outline" icon={reveal ? EyeOff : Eye} onClick={() => setReveal((r) => !r)}>
              {reveal ? "Hide numbers" : "Reveal numbers"}
            </PrimaryButton>
          </div>
          <Table
            empty={!rows.length ? "No EPF or ESIC lines at this company this month." : null}
            head={
              <>
                <Th>Worker</Th>
                <Th>UAN</Th>
                <Th>ESIC No.</Th>
                <Th>Filing fields</Th>
              </>
            }
          >
            {rows.map((r) => (
              <tr key={r.workerId} className="align-top">
                <Td>
                  <p className="font-medium text-gray-900">{r.workerName}</p>
                  <p className="text-xs text-gray-500">{r.workerCode}</p>
                </Td>
                {[r.uanNumber, r.esicNumber].map((n, i) => (
                  <Td key={i} mono>
                    {n ? (reveal ? n : mask(n)) : <span className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-sans ${TOKENS.danger}`}>Missing</span>}
                  </Td>
                ))}
                <Td>
                  <table className="text-xs">
                    <thead>
                      <tr className="text-left text-slate-400">
                        <th className="pr-4 font-medium">Field</th>
                        <th className="pr-4 font-medium">Paid by</th>
                        <th className="pr-4 font-medium text-right">Wages</th>
                        <th className="font-medium text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(r.fields || []).map((f, i) => (
                        <tr key={`${f.reportField}-${f.paidBy}-${i}`}>
                          <td className="pr-4 py-0.5">{f.reportField}</td>
                          <td className="pr-4">{f.paidBy === "COMPANY" ? "Company" : "Worker"}</td>
                          <td className="pr-4 text-right font-mono">{p2(f.wages)}</td>
                          <td className="text-right font-mono">{p2(f.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Td>
              </tr>
            ))}
          </Table>
          <p className="text-xs text-slate-400">Structured filing data, not an upload-ready portal file. Missing numbers are also raised in the anomaly worklist.</p>
        </div>
      )}
    </PageShell>
  );
};

export default PayrollReports;
