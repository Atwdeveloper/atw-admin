"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Hourglass,
  IndianRupee,
  LayoutDashboard,
  ListChecks,
  MapPin,
  RotateCcw,
  Table2,
  TrendingUp,
  Users,
} from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { ListHeader, Notice, PageLoader, PageShell, PrimaryButton, Segmented, Tabs } from "../../components/engine/ui";
import {
  OPEN_STATUSES,
  SLA_DAYS,
  agingDistribution,
  fillRate,
  formatINR,
  formatLakh,
  generateDemoData,
  groupStats,
  kpis,
  monthLabel,
  monthlySeries,
  openPositions,
  topBy,
} from "../../components/demoDash/data";
import { CRITICAL, ChartCard, ColumnBars, DataTable, KpiTile, RankedBars, StatusPill, TrendLine, exportSheet, rateTone } from "../../components/demoDash/parts";

const TABS = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "paid", label: "Top Paid", icon: IndianRupee },
  { key: "region", label: "By Region", icon: MapPin },
  { key: "trends", label: "Trends", icon: TrendingUp },
  { key: "jobs", label: "Jobs", icon: Briefcase },
  { key: "companies", label: "Companies", icon: Building2 },
  { key: "table", label: "All Vacancies", icon: Table2 },
  { key: "alerts", label: "Alerts", icon: AlertTriangle },
];
// Only Overview is shown for now. Add keys back here to bring other tabs back.
const VISIBLE_TABS = TABS.filter((t) => ["overview"].includes(t.key));

const FILTERS = [
  { key: "month", label: "All months", format: monthLabel },
  { key: "industry", label: "All industries" },
  { key: "state", label: "All states" },
  { key: "skill", label: "All skills" },
  { key: "designation", label: "All designations" },
  { key: "company", label: "All companies" },
];
const NO_FILTERS = { month: "", industry: "", state: "", skill: "", designation: "", company: "", from: "", to: "" };

const inputCls = "w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500";
const vacancyFillRate = (v) => fillRate(v.positionsPosted, v.positionsFilled);
const Rate = ({ value }) => <span className={`font-semibold ${rateTone(value)}`}>{value}%</span>;
const Days = ({ value, warnAbove }) => (value === null ? <span className="text-gray-400">–</span> : <span className={value > warnAbove ? "text-red-700 font-semibold" : ""}>{value}d</span>);

const DemoDash = () => {
  // Dates are relative to today, so build the sample data in the browser
  // (the page is prerendered at build time).
  const [data, setData] = useState(null);
  useEffect(() => setData(generateDemoData()), []);
  return data ? <Dashboard data={data} /> : <PageLoader />;
};

const Dashboard = ({ data }) => {
  const navigate = useNavigate();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [tab, setTab] = useState("overview");
  const setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value }));
  const active = Object.values(filters).some(Boolean);

  const rows = useMemo(
    () =>
      data.vacancies.filter(
        (v) =>
          FILTERS.every(({ key }) => !filters[key] || v[key] === filters[key]) &&
          (!filters.from || v.postedDate >= filters.from) &&
          (!filters.to || v.postedDate <= filters.to),
      ),
    [data, filters],
  );
  const k = useMemo(() => kpis(rows), [rows]);

  const exportAll = () =>
    exportSheet(
      [
        ["Vacancy ID", "Job ID", "Posted", "Required By", "Closed", "Status", "Company", "Industry", "Designation", "Skill", "State", "City", "Posted Positions", "Filled Positions", "Fill Rate %", "Annual CTC (₹)", "Recruiter", "Source", "Age (days)", "Time to Fill (days)", "Too Late"],
        ...rows.map((v) => [v.vacancyId, v.jobId, v.postedDate, v.requiredFillDate, v.closedDate || "", v.status, v.company, v.industry, v.designation, v.skill, v.state, v.city, v.positionsPosted, v.positionsFilled, vacancyFillRate(v), v.offeredSalary, v.recruiter, v.sourceChannel, v.vacancyAge, v.timeToFill ?? "", v.tooLateToFill ? "Yes" : "No"]),
      ],
      "demo_dash_vacancies",
      "Vacancies",
    );

  return (
    <PageShell>
      <ListHeader title="Demo Dash" count={k.vacancies} countIcon={Briefcase} countLabel="Vacancies" subtitle="Vacancy analytics: demand, pay, fill rate and SLA breaches">
        <PrimaryButton tone="outline" icon={ArrowLeft} onClick={() => navigate("/admin/vacancies")}>
          Vacancies
        </PrimaryButton>
        <PrimaryButton tone="green" icon={Download} onClick={exportAll}>
          Export Excel
        </PrimaryButton>
      </ListHeader>

      <Notice className="mb-4">This dashboard runs on generated sample data (800 vacancies over the last 12 months), not live vacancies.</Notice>

      {/* One filter row scopes every tab. */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 mb-4">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-9 gap-3 items-end">
          {FILTERS.map(({ key, label, format }) => (
            <select key={key} value={filters[key]} onChange={(e) => setFilter(key, e.target.value)} className={inputCls} aria-label={label}>
              <option value="">{label}</option>
              {data.options[key].map((o) => (
                <option key={o} value={o}>
                  {format ? format(o) : o}
                </option>
              ))}
            </select>
          ))}
          <input type="date" value={filters.from} max={filters.to || data.today} onChange={(e) => setFilter("from", e.target.value)} className={inputCls} aria-label="Posted from" title="Posted from" />
          <input type="date" value={filters.to} min={filters.from} max={data.today} onChange={(e) => setFilter("to", e.target.value)} className={inputCls} aria-label="Posted to" title="Posted to" />
          <button
            onClick={() => setFilters(NO_FILTERS)}
            disabled={!active}
            className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
        <KpiTile icon={Briefcase} label="Positions Posted" value={k.posted.toLocaleString("en-IN")} hint={`Across ${k.vacancies} vacancies`} />
        <KpiTile icon={CheckCircle2} label="Positions Filled" value={k.filled.toLocaleString("en-IN")} hint={`${k.fillRate}% fill rate`} tone="text-green-700" />
        <KpiTile icon={Users} label="Open Positions" value={k.open.toLocaleString("en-IN")} hint="Open or in progress" tone="text-amber-700" />
        <KpiTile icon={AlertTriangle} label="Too Late to Fill" value={k.tooLate.toLocaleString("en-IN")} hint={`Vacancies past the ${SLA_DAYS}-day SLA`} tone="text-red-700" />
        <KpiTile icon={Hourglass} label="Avg Time to Fill" value={`${k.avgTtf} days`} hint="Posted to closed" tone="text-blue-700" />
      </div>

      {VISIBLE_TABS.length > 1 && <Tabs tabs={VISIBLE_TABS} value={tab} onChange={setTab} />}

      {tab === "overview" && <Overview rows={rows} />}
      {tab === "paid" && <TopPaid rows={rows} />}
      {tab === "region" && <Region rows={rows} months={data.months} />}
      {tab === "trends" && <Trends rows={rows} months={data.months} />}
      {tab === "jobs" && <Jobs rows={rows} />}
      {tab === "companies" && <Companies rows={rows} />}
      {tab === "table" && <AllVacancies rows={rows} />}
      {tab === "alerts" && <Alerts rows={rows} today={data.today} />}
    </PageShell>
  );
};

// ---- Tabs -------------------------------------------------------------------

const Overview = ({ rows }) => {
  const [desigBy, setDesigBy] = useState("demand");
  const designations = useMemo(() => {
    if (desigBy === "demand") return topBy(rows, "designation", 8);
    return groupStats(rows, "designation")
      .filter((g) => g.count >= 3)
      .sort((a, b) => b.avgSalary - a.avgSalary)
      .slice(0, 8)
      .map((g) => ({ name: g.name, value: g.avgSalary }));
  }, [rows, desigBy]);
  const companies = useMemo(() => groupStats(rows, "company").sort((a, b) => b.posted - a.posted).slice(0, 8), [rows]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <ChartCard
        title={desigBy === "demand" ? "Most In-Demand Designations" : "Best Paid Designations"}
        subtitle={desigBy === "demand" ? "Positions posted" : "Average annual CTC, designations with 3+ vacancies"}
        right={<Segmented value={desigBy} onChange={setDesigBy} options={[{ value: "demand", label: "Demand" }, { value: "paid", label: "Pay" }]} />}
      >
        {desigBy === "demand" ? <RankedBars data={designations} /> : <RankedBars data={designations} valueName="Avg CTC" format={formatLakh} />}
      </ChartCard>
      <ChartCard title="Most In-Demand Skills" subtitle="Positions posted">
        <RankedBars data={topBy(rows, "skill", 8)} labelWidth={120} />
      </ChartCard>
      <ChartCard title="Top Cities" subtitle="Positions posted">
        <RankedBars data={topBy(rows, "city", 8)} labelWidth={110} />
      </ChartCard>
      <ChartCard title="Top Companies" subtitle="By positions posted">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-gray-500 border-b border-gray-100">
              <th className="text-left font-medium py-2">Company</th>
              <th className="text-right font-medium py-2">Posted</th>
              <th className="text-right font-medium py-2">Open</th>
              <th className="text-right font-medium py-2">Fill Rate</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {companies.map((c) => (
              <tr key={c.name} className="border-b border-gray-50">
                <td className="py-2 font-medium text-gray-800">{c.name}</td>
                <td className="py-2 text-right">{c.posted}</td>
                <td className="py-2 text-right text-amber-700 font-semibold">{c.open}</td>
                <td className="py-2 text-right">
                  <Rate value={c.fillRate} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ChartCard>
    </div>
  );
};

const PAID_BY = [
  { value: "designation", label: "Designations" },
  { value: "skill", label: "Skills" },
  { value: "city", label: "Cities" },
  { value: "state", label: "States" },
  { value: "industry", label: "Industries" },
  { value: "company", label: "Companies" },
];

const TopPaid = ({ rows }) => {
  const [by, setBy] = useState("designation");
  const stats = useMemo(() => groupStats(rows, by).filter((g) => g.count >= 3), [rows, by]);
  const label = PAID_BY.find((p) => p.value === by).label;
  return (
    <div className="space-y-4">
      <Segmented value={by} onChange={setBy} options={PAID_BY} />
      <DataTable
        title={`Top Paid ${label}`}
        subtitle="Ranked by average annual CTC, groups with 3+ vacancies"
        rows={stats}
        rowKey={(r) => r.name}
        defaultSort={{ key: "avgSalary", dir: "desc" }}
        pageSizes={[10, 25]}
        exportName={`top_paid_${by}`}
        columns={[
          { key: "name", label: label.replace(/ies$/, "y").replace(/s$/, ""), render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
          { key: "avgSalary", label: "Avg CTC", align: "right", render: (r) => <span className="font-semibold text-gray-900">{formatINR(r.avgSalary)}</span> },
          { key: "maxSalary", label: "Max CTC", align: "right", render: (r) => formatINR(r.maxSalary) },
          { key: "posted", label: "Posted", align: "right" },
          { key: "filled", label: "Filled", align: "right" },
          { key: "fillRate", label: "Fill Rate", align: "right", render: (r) => <Rate value={r.fillRate} />, exportValue: (r) => `${r.fillRate}%` },
          { key: "open", label: "Open", align: "right" },
        ]}
      />
    </div>
  );
};

const Region = ({ rows, months }) => (
  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
    <ChartCard title="Demand by State" subtitle="Positions posted">
      <RankedBars data={topBy(rows, "state", 10)} labelWidth={120} />
    </ChartCard>
    <ChartCard title="Demand by Industry" subtitle="Positions posted">
      <RankedBars data={topBy(rows, "industry", 7)} labelWidth={120} />
    </ChartCard>
    <ChartCard title="Demand by Company" subtitle="Top 8 by positions posted">
      <RankedBars data={topBy(rows, "company", 8)} />
    </ChartCard>
    <ChartCard title="Monthly Demand" subtitle="Positions posted per month">
      <TrendLine data={monthlySeries(rows, months)} dataKey="posted" valueName="Positions posted" />
    </ChartCard>
  </div>
);

const Trends = ({ rows, months }) => {
  const monthly = useMemo(() => monthlySeries(rows, months), [rows, months]);
  const lateByCompany = useMemo(() => {
    const counts = {};
    rows.filter((v) => v.tooLateToFill).forEach((v) => (counts[v.company] = (counts[v.company] || 0) + 1));
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }, [rows]);
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <ChartCard title="Open Position Aging" subtitle="Open positions by days since posting">
        <ColumnBars data={agingDistribution(rows)} valueName="Open positions" />
      </ChartCard>
      <ChartCard title="Too Late to Fill by Company" subtitle="Vacancies past the SLA, top 8">
        <RankedBars data={lateByCompany} color={CRITICAL} valueName="Late vacancies" />
      </ChartCard>
      <ChartCard title="Positions Posted per Month">
        <TrendLine data={monthly} dataKey="posted" valueName="Positions posted" />
      </ChartCard>
      <ChartCard title="Too Late to Fill per Month" subtitle="Vacancies by month posted">
        <TrendLine data={monthly} dataKey="tooLate" color={CRITICAL} valueName="Late vacancies" />
      </ChartCard>
    </div>
  );
};

const Jobs = ({ rows }) => (
  <DataTable
    title="Jobs vs Fill Rate"
    subtitle="Each vacancy with its fill rate, age and time to fill"
    rows={rows}
    rowKey={(r) => r.jobId}
    defaultSort={{ key: "vacancyAge", dir: "desc" }}
    exportName="jobs_fill_rate"
    columns={[
      { key: "jobId", label: "Job ID", render: (r) => <span className="font-medium text-blue-700">{r.jobId}</span> },
      { key: "designation", label: "Designation" },
      { key: "skill", label: "Skill" },
      { key: "company", label: "Company" },
      { key: "city", label: "City" },
      { key: "positionsPosted", label: "Posted", align: "right" },
      { key: "positionsFilled", label: "Filled", align: "right" },
      { key: "fillRate", label: "Fill Rate", align: "right", sortValue: vacancyFillRate, render: (r) => <Rate value={vacancyFillRate(r)} />, exportValue: (r) => `${vacancyFillRate(r)}%` },
      { key: "vacancyAge", label: "Age", align: "right", render: (r) => <Days value={r.vacancyAge} warnAbove={45} /> },
      { key: "timeToFill", label: "Time to Fill", align: "right", sortValue: (r) => r.timeToFill ?? -1, render: (r) => <Days value={r.timeToFill} warnAbove={SLA_DAYS} /> },
      { key: "status", label: "Status", render: (r) => <StatusPill value={r.status} /> },
    ]}
  />
);

const Companies = ({ rows }) => {
  const stats = useMemo(() => groupStats(rows, "company"), [rows]);
  return (
    <DataTable
      title="Companies vs Fill Rate"
      subtitle={`Hiring efficiency and SLA compliance. At Risk: 3+ late vacancies or under 60% filled. Too Late: 6+ late or under 40% filled.`}
      rows={stats}
      rowKey={(r) => r.name}
      defaultSort={{ key: "posted", dir: "desc" }}
      exportName="companies_fill_rate"
      columns={[
        { key: "name", label: "Company", render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
        { key: "jobs", label: "Jobs", align: "right" },
        { key: "posted", label: "Posted", align: "right" },
        { key: "filled", label: "Filled", align: "right" },
        { key: "fillRate", label: "Fill Rate", align: "right", render: (r) => <Rate value={r.fillRate} />, exportValue: (r) => `${r.fillRate}%` },
        { key: "avgTtf", label: "Avg Time to Fill", align: "right", render: (r) => <Days value={r.avgTtf} warnAbove={SLA_DAYS} /> },
        { key: "open", label: "Open", align: "right" },
        { key: "tooLate", label: "Too Late", align: "right", render: (r) => <span className={r.tooLate > 5 ? "text-red-700 font-semibold" : r.tooLate > 2 ? "text-amber-700 font-semibold" : ""}>{r.tooLate}</span> },
        { key: "health", label: "Status", render: (r) => <StatusPill value={r.health} /> },
      ]}
    />
  );
};

const AllVacancies = ({ rows }) => (
  <DataTable
    title="All Vacancies"
    subtitle="Every vacancy matching the filters"
    rows={rows}
    rowKey={(r) => r.vacancyId}
    defaultSort={{ key: "postedDate", dir: "desc" }}
    pageSizes={[25, 50, 100]}
    exportName="all_vacancies"
    columns={[
      { key: "vacancyId", label: "Vacancy ID", render: (r) => <span className="font-medium text-blue-700">{r.vacancyId}</span> },
      { key: "postedDate", label: "Posted" },
      { key: "company", label: "Company" },
      { key: "industry", label: "Industry" },
      { key: "designation", label: "Designation" },
      { key: "skill", label: "Skill" },
      { key: "city", label: "City" },
      { key: "state", label: "State" },
      { key: "positionsPosted", label: "Posted", align: "right" },
      { key: "positionsFilled", label: "Filled", align: "right" },
      { key: "fillRate", label: "Fill Rate", align: "right", sortValue: vacancyFillRate, render: (r) => <Rate value={vacancyFillRate(r)} />, exportValue: (r) => `${vacancyFillRate(r)}%` },
      { key: "offeredSalary", label: "Annual CTC", align: "right", render: (r) => formatINR(r.offeredSalary) },
      { key: "vacancyAge", label: "Age", align: "right", render: (r) => <Days value={r.vacancyAge} warnAbove={45} /> },
      { key: "status", label: "Status", render: (r) => <StatusPill value={r.status} /> },
      {
        key: "tooLateToFill",
        label: "SLA",
        align: "center",
        sortValue: (r) => (r.tooLateToFill ? 1 : 0),
        exportValue: (r) => (r.tooLateToFill ? "Breached" : "Met"),
        render: (r) => (r.tooLateToFill ? <span className="text-red-700 font-medium">Breached</span> : <span className="text-green-700">Met</span>),
      },
    ]}
  />
);

const AlertCard = ({ icon: Icon, title, hint, count, tone, children }) => (
  <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 min-w-0">
    <div className="flex items-start gap-3 mb-3">
      <div className={`p-2 rounded-lg ${tone}`}>
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-base font-semibold text-gray-800">{title}</h3>
        <p className="text-xs text-gray-500">{hint}</p>
      </div>
      <span className={`px-2.5 py-0.5 rounded-full text-sm font-bold ${tone}`}>{count}</span>
    </div>
    <div className="max-h-64 overflow-auto">{count ? children : <p className="text-sm text-gray-400 text-center py-6">Nothing to flag</p>}</div>
  </div>
);

const MiniTable = ({ head, children }) => (
  <table className="w-full text-sm">
    <thead className="sticky top-0 bg-white">
      <tr className="text-gray-500 border-b border-gray-100">
        {head.map((h, i) => (
          <th key={h} className={`font-medium py-2 ${i ? "text-right" : "text-left"}`}>
            {h}
          </th>
        ))}
      </tr>
    </thead>
    <tbody className="tabular-nums">{children}</tbody>
  </table>
);

const Alerts = ({ rows, today }) => {
  const lowFill = rows.filter((v) => v.positionsPosted >= 3 && vacancyFillRate(v) < 30).sort((a, b) => vacancyFillRate(a) - vacancyFillRate(b));
  const oldOpen = rows.filter((v) => v.status === "Open" && v.vacancyAge > 45).sort((a, b) => b.vacancyAge - a.vacancyAge);
  const overdue = rows.filter((v) => OPEN_STATUSES.includes(v.status) && v.requiredFillDate < today).sort((a, b) => a.requiredFillDate.localeCompare(b.requiredFillDate));
  const repeat = groupStats(rows, "company").filter((c) => c.tooLate > 5).sort((a, b) => b.tooLate - a.tooLate);
  const red = "bg-red-50 text-red-700";
  const amber = "bg-amber-50 text-amber-700";
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <AlertCard icon={AlertTriangle} title="Low Fill Rate" hint="3+ positions and under 30% filled" count={lowFill.length} tone={red}>
        <MiniTable head={["Job", "Designation", "Fill Rate", "Age"]}>
          {lowFill.slice(0, 15).map((v) => (
            <tr key={v.jobId} className="border-b border-gray-50">
              <td className="py-2 font-medium text-blue-700">{v.jobId}</td>
              <td className="py-2 text-right text-gray-700">{v.designation}</td>
              <td className="py-2 text-right text-red-700 font-semibold">{vacancyFillRate(v)}%</td>
              <td className="py-2 text-right">{v.vacancyAge}d</td>
            </tr>
          ))}
        </MiniTable>
      </AlertCard>
      <AlertCard icon={Clock} title="Open for 45+ Days" hint="Still open, oldest first" count={oldOpen.length} tone={amber}>
        <MiniTable head={["Job", "Company", "Open Positions", "Age"]}>
          {oldOpen.slice(0, 15).map((v) => (
            <tr key={v.jobId} className="border-b border-gray-50">
              <td className="py-2 font-medium text-blue-700">{v.jobId}</td>
              <td className="py-2 text-right text-gray-700">{v.company}</td>
              <td className="py-2 text-right">{openPositions(v)}</td>
              <td className="py-2 text-right text-red-700 font-semibold">{v.vacancyAge}d</td>
            </tr>
          ))}
        </MiniTable>
      </AlertCard>
      <AlertCard icon={ListChecks} title="Past Required Fill Date" hint="Open or in progress after the date they were needed by" count={overdue.length} tone={red}>
        <MiniTable head={["Job", "Designation · Company", "Required By"]}>
          {overdue.slice(0, 15).map((v) => (
            <tr key={v.jobId} className="border-b border-gray-50">
              <td className="py-2 font-medium text-blue-700">{v.jobId}</td>
              <td className="py-2 text-right text-gray-700">
                {v.designation} · {v.company}
              </td>
              <td className="py-2 text-right text-red-700 font-semibold">{v.requiredFillDate}</td>
            </tr>
          ))}
        </MiniTable>
      </AlertCard>
      <AlertCard icon={Building2} title="Repeatedly Late Companies" hint="6+ vacancies past the SLA" count={repeat.length} tone={red}>
        <MiniTable head={["Company", "Late Vacancies", "Fill Rate"]}>
          {repeat.map((c) => (
            <tr key={c.name} className="border-b border-gray-50">
              <td className="py-2 font-medium text-gray-800">{c.name}</td>
              <td className="py-2 text-right text-red-700 font-semibold">{c.tooLate}</td>
              <td className="py-2 text-right">
                <Rate value={c.fillRate} />
              </td>
            </tr>
          ))}
        </MiniTable>
      </AlertCard>
    </div>
  );
};

export default DemoDash;
