"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CalendarDays, Eye, EyeOff, FileSpreadsheet, FileText, Hourglass, Landmark, Loader2, Receipt, ShieldCheck, Sheet, Wallet } from "lucide-react";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getEarningCalendarAPI, getEcrEsicAPI, getPayrollCreditsAPI, getPayslipAPI, getSalarySheetAPI } from "../../../../api/adminV1/payrollAPI";
import { CompanySelect, WorkerSelect } from "../../components/engine/pickers";
import { AccessDenied, Card, Field, ListHeader, MetaTag, Notice, PageShell, PrimaryButton, StatCard, StatusBadge, Tabs, TextInput, showApiError } from "../../components/engine/ui";
import { CREDIT_STATUS_META, CREDIT_TYPE_META, DEDUCTION_TYPE_META, TOKENS, currentMonth, fmtDate, fmtMonth, money, monthRange } from "../../utils/engineMeta";

const TABS = [
  { key: "payslip", label: "Pay Slip", icon: Receipt, subject: "worker" },
  { key: "calendar", label: "Earning Calendar", icon: CalendarDays, subject: "worker" },
  { key: "salary", label: "Salary Sheet", icon: Sheet, subject: "company" },
  { key: "ecr", label: "ECR / ESIC Data", icon: Landmark, subject: "company" },
];
const p2 = (v) => money(v);
const p6 = (v) => money(v, { precise: true });
const mask = (v) => (v ? `${"•".repeat(Math.max(0, String(v).length - 4))}${String(v).slice(-4)}` : null);

const Th = ({ children, right }) => <th className={`px-4 py-3 text-xs font-semibold text-gray-600 whitespace-nowrap ${right ? "text-right" : "text-left"}`}>{children}</th>;
const Td = ({ children, right, mono, className = "" }) => (
  <td className={`px-4 py-3 text-sm text-gray-700 ${right ? "text-right whitespace-nowrap" : ""} ${mono ? "font-mono text-xs" : ""} ${className}`}>{children}</td>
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

const PayrollReports = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [tab, setTab] = useState("payslip");
  const [worker, setWorker] = useState(null);
  const [company, setCompany] = useState(null);
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uncertain, setUncertain] = useState(null); // { held, forfeited }
  const [reveal, setReveal] = useState(false);
  const def = TABS.find((t) => t.key === tab);
  const subjectId = def.subject === "worker" ? worker?.id : company?.id;

  useEffect(() => {
    setData(null);
    setUncertain(null);
  }, [tab, subjectId, month]);

  if (!permLoading && !hasPermission("payroll", "view_reports")) return <AccessDenied icon={FileSpreadsheet} message="You don't have permission to view payroll reports." />;

  const run = async () => {
    // Both params are always required — the backend 500s on a missing one.
    if (!subjectId || !month) return;
    setLoading(true);
    setData(null);
    try {
      const calls = { payslip: getPayslipAPI, calendar: getEarningCalendarAPI, salary: getSalarySheetAPI, ecr: getEcrEsicAPI };
      setData(await calls[tab](subjectId, month));
      // Reports sum every credit status — show how much of it isn't settled money.
      if (hasPermission("payroll", "view_credits")) {
        const { from, to } = monthRange(month);
        const base = { [def.subject === "worker" ? "workerId" : "companyId"]: subjectId, creditDateFrom: from, creditDateTo: to, size: 1 };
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
          These totals include every credit regardless of status:
          {uncertain.held > 0 && <b> {uncertain.held} credit(s) still pending a trial outcome</b>}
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
                  {data.workerCode} · {fmtMonth(data.yearMonth)} · all companies
                </p>
              </div>
              <span className="text-xs text-slate-400">Monthly totals rounded up to the paisa, each on its own</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <StatCard icon={<Wallet className="text-blue-500" />} label="Gross Earning" value={p2(data.totalGrossEarning)} hint={`incl. overtime ${p2(data.totalOvertimeGross)}`} />
              <StatCard icon={<Receipt className="text-rose-500" />} label="Deductions" value={p2(data.totalDeductions)} />
              <StatCard icon={<ShieldCheck className="text-indigo-500" />} label="Employee PF + ESIC" value={`${p2(data.totalEmployeePf)} · ${p2(data.totalEmployeeEsic)}`} />
              <StatCard icon={<Wallet className="text-green-500" />} label="Net Pay" value={p2(data.totalNet)} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Card title="Earnings" icon={<Wallet className="text-blue-500" />}>
                {[
                  ["Basic", data.totalBasic],
                  ["HRA", data.totalHra],
                  ["Conveyance", data.totalConveyance],
                  ["Bonus", data.totalBonus],
                  ["EL", data.totalEl],
                  ["Overtime", data.totalOvertimeGross],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-1.5 text-sm border-b border-slate-200 last:border-0">
                    <span className="text-slate-600">{k}</span>
                    <span className="font-medium text-slate-900">{p2(v)}</span>
                  </div>
                ))}
              </Card>
              <Card title="Employer Cost" icon={<Landmark className="text-emerald-500" />}>
                {[
                  ["Employer PF", data.totalEmployerPf],
                  ["Employer ESIC", data.totalEmployerEsic],
                  ["Gratuity", data.totalGratuity],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-1.5 text-sm border-b border-slate-200 last:border-0">
                    <span className="text-slate-600">{k}</span>
                    <span className="font-medium text-slate-900">{p2(v)}</span>
                  </div>
                ))}
              </Card>
            </div>
          </div>
          <Table
            empty={!data.lineItems?.length ? "No credits for this worker this month." : null}
            head={
              <>
                <Th>Date</Th>
                <Th>Type</Th>
                <Th>Status</Th>
                <Th right>Gross</Th>
                <Th right>Employee PF</Th>
                <Th right>Employee ESIC</Th>
                <Th right>Deductions</Th>
                <Th right>Net</Th>
              </>
            }
          >
            {(data.lineItems || []).map((c) => (
              <tr key={c.id} className={c.status === "FORFEITED" ? "opacity-60" : ""}>
                <Td>{fmtDate(c.creditDate)}</Td>
                <Td>
                  <MetaTag meta={CREDIT_TYPE_META} value={c.creditType} />
                </Td>
                <Td>
                  <StatusBadge meta={CREDIT_STATUS_META} value={c.status} size="sm" />
                </Td>
                <Td right mono>{p6(c.grossEarning)}</Td>
                <Td right mono>{p6(c.employeePf)}</Td>
                <Td right mono>{p6(c.employeeEsic)}</Td>
                <Td right mono>{p6(c.totalDeductionsApplied)}</Td>
                <Td right mono className={Number(c.netAmount) < 0 ? "text-red-600" : ""}>{p6(c.netAmount)}</Td>
              </tr>
            ))}
          </Table>
          <p className="text-xs text-slate-400">Line items are unrounded daily figures (6 decimals); monthly totals are rounded separately and may differ by a paisa — that's expected.</p>
        </motion.div>
      )}

      {/* EARNING CALENDAR */}
      {tab === "calendar" && rows && (
        <motion.div variants={itemVariants} initial="hidden" animate="visible" className="space-y-3">
          <Table
            empty={!rows.length ? "No credits for this worker this month." : null}
            head={
              <>
                <Th>Date</Th>
                <Th>Company</Th>
                <Th>Type</Th>
                <Th right>Gross</Th>
                <Th right>PF</Th>
                <Th right>ESIC</Th>
                <Th>Deductions in effect</Th>
                <Th right>Applied</Th>
                <Th right>Net</Th>
              </>
            }
          >
            {rows.map((r, i) => (
              <tr key={`${r.creditDate}-${r.jobType}-${i}`}>
                <Td>{fmtDate(r.creditDate)}</Td>
                <Td>{r.companyName}</Td>
                <Td>
                  <MetaTag meta={CREDIT_TYPE_META} value={r.jobType} />
                </Td>
                <Td right mono>{p6(r.gross)}</Td>
                <Td right mono>{p6(r.employeePf)}</Td>
                <Td right mono>{p6(r.employeeEsic)}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    {(r.deductions || []).length === 0
                      ? "—"
                      : r.deductions.map((d) => (
                          <span key={d.deductionId} title={d.reason || ""} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] ${TOKENS.neutral}`}>
                            {DEDUCTION_TYPE_META[d.type]?.label} {money(d.amount)}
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
            One row per credit (a day with overtime has two). Overtime rows can list the day's deductions but never apply them. Check-in/out times live in Attendance → Monthly Register.
          </p>
        </motion.div>
      )}

      {/* SALARY SHEET */}
      {tab === "salary" && rows && (
        <Table
          empty={!rows.length ? "No credits at this company this month." : null}
          head={
            <>
              <Th>Worker</Th>
              <Th right>Credits</Th>
              <Th right>Gross</Th>
              <Th right>Emp. PF</Th>
              <Th right>Emp. ESIC</Th>
              <Th right>Er. PF</Th>
              <Th right>Er. ESIC</Th>
              <Th right>Gratuity</Th>
              <Th right>Deductions</Th>
              <Th right>Net</Th>
            </>
          }
        >
          {rows.map((r) => (
            <tr key={r.workerId}>
              <Td>
                <p className="font-medium text-gray-900">{r.workerName}</p>
                <p className="text-xs text-gray-500">{r.workerCode}</p>
              </Td>
              <Td right>{r.creditDaysCount}</Td>
              <Td right>{p2(r.totalGrossEarning)}</Td>
              <Td right>{p2(r.totalEmployeePf)}</Td>
              <Td right>{p2(r.totalEmployeeEsic)}</Td>
              <Td right>{p2(r.totalEmployerPf)}</Td>
              <Td right>{p2(r.totalEmployerEsic)}</Td>
              <Td right>{p2(r.totalGratuity)}</Td>
              <Td right>{p2(r.totalDeductions)}</Td>
              <Td right className="font-semibold text-gray-900">{p2(r.totalNet)}</Td>
            </tr>
          ))}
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
            empty={!rows.length ? "No credits at this company this month." : null}
            head={
              <>
                <Th>Worker</Th>
                <Th>UAN</Th>
                <Th>ESIC No.</Th>
                <Th right>Employee PF</Th>
                <Th right>Employer PF</Th>
                <Th right>Employee ESIC</Th>
                <Th right>Employer ESIC</Th>
              </>
            }
          >
            {rows.map((r) => (
              <tr key={r.workerId}>
                <Td>
                  <p className="font-medium text-gray-900">{r.workerName}</p>
                  <p className="text-xs text-gray-500">{r.workerCode}</p>
                </Td>
                {[r.uanNumber, r.esicNumber].map((n, i) => (
                  <Td key={i} mono>
                    {n ? (reveal ? n : mask(n)) : <span className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-sans ${TOKENS.danger}`}>Missing</span>}
                  </Td>
                ))}
                <Td right>{p2(r.totalEmployeePf)}</Td>
                <Td right>{p2(r.totalEmployerPf)}</Td>
                <Td right>{p2(r.totalEmployeeEsic)}</Td>
                <Td right>{p2(r.totalEmployerEsic)}</Td>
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
