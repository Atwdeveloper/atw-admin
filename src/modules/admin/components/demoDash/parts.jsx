"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, Clock, Download, XCircle } from "lucide-react";
import * as XLSX from "xlsx";
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Pagination } from "../engine/ui";

// Chart colors: one series = one hue (blue); red only where it means "late".
export const SERIES = "#257de0";
export const CRITICAL = "#dc3c3d";
const GRID = "#eef0f3";
const AXIS = { fill: "#6b7280", fontSize: 12 };

export const exportSheet = (rows, fileName, sheet = "Data") => {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  XLSX.writeFile(wb, `${fileName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
};

export const ChartCard = ({ title, subtitle, right, children, className = "" }) => (
  <div className={`bg-white rounded-2xl border border-gray-200 shadow-sm p-5 min-w-0 ${className}`}>
    <div className="flex items-start justify-between gap-3 mb-4">
      <div className="min-w-0">
        <h3 className="text-base font-semibold text-gray-800">{title}</h3>
        {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
      </div>
      {right}
    </div>
    {children}
  </div>
);

export const KpiTile = ({ label, value, hint, icon: Icon, tone = "text-gray-900" }) => (
  <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 min-w-0">
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm text-gray-500">{label}</p>
      {Icon && <Icon className="w-4 h-4 text-gray-400 shrink-0" />}
    </div>
    <p className={`text-2xl font-bold mt-1 ${tone}`}>{value}</p>
    {hint && <p className="text-xs text-gray-500 mt-1">{hint}</p>}
  </div>
);

const ChartTooltip = ({ active, payload, label, format = (v) => v.toLocaleString("en-IN"), names = {} }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-md px-3 py-2 text-xs">
      <p className="font-semibold text-gray-800 mb-1">{label ?? payload[0].payload.name}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-gray-600">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color || p.fill }} />
          {names[p.dataKey] || "Value"}: <span className="font-semibold text-gray-900">{format(p.value)}</span>
        </p>
      ))}
    </div>
  );
};

// Ranked horizontal bars: long category names read on the left, value at the bar end.
export const RankedBars = ({ data, color = SERIES, valueName = "Positions", format = (v) => v.toLocaleString("en-IN"), labelWidth = 150 }) => {
  if (!data.length) return <EmptyChart />;
  return (
    <ResponsiveContainer width="100%" height={data.length * 34 + 16}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }} barCategoryGap={6}>
        <XAxis type="number" hide domain={[0, "dataMax"]} />
        <YAxis type="category" dataKey="name" width={labelWidth} tick={AXIS} tickLine={false} axisLine={false} interval={0} />
        <Tooltip cursor={{ fill: "#f3f4f6" }} content={<ChartTooltip format={format} names={{ value: valueName }} />} />
        <Bar isAnimationActive={false} dataKey="value" fill={color} radius={[0, 4, 4, 0]} maxBarSize={22}>
          <LabelList dataKey="value" position="right" formatter={format} style={{ fill: "#374151", fontSize: 12, fontWeight: 600 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
};

// Vertical bars for ordered buckets (e.g. vacancy age).
export const ColumnBars = ({ data, color = SERIES, valueName = "Positions", height = 260 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <BarChart data={data} margin={{ top: 20, right: 8, bottom: 0, left: -12 }}>
      <CartesianGrid vertical={false} stroke={GRID} />
      <XAxis dataKey="name" tick={AXIS} tickLine={false} axisLine={{ stroke: "#e5e7eb" }} />
      <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
      <Tooltip cursor={{ fill: "#f3f4f6" }} content={<ChartTooltip names={{ value: valueName }} />} />
      <Bar isAnimationActive={false} dataKey="value" fill={color} radius={[4, 4, 0, 0]} maxBarSize={56}>
        <LabelList dataKey="value" position="top" style={{ fill: "#374151", fontSize: 12, fontWeight: 600 }} />
      </Bar>
    </BarChart>
  </ResponsiveContainer>
);

// One measure over the months, with a crosshair tooltip.
export const TrendLine = ({ data, dataKey, color = SERIES, valueName, height = 260 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <LineChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: -12 }}>
      <CartesianGrid vertical={false} stroke={GRID} />
      <XAxis dataKey="name" tick={AXIS} tickLine={false} axisLine={{ stroke: "#e5e7eb" }} interval="preserveStartEnd" />
      <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
      <Tooltip cursor={{ stroke: "#9ca3af", strokeWidth: 1 }} content={<ChartTooltip names={{ [dataKey]: valueName }} />} />
      <Line isAnimationActive={false} type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} dot={{ r: 3, fill: color, strokeWidth: 0 }} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} />
    </LineChart>
  </ResponsiveContainer>
);

const EmptyChart = () => <div className="h-40 flex items-center justify-center text-sm text-gray-400">No data for these filters</div>;

// Status: color + icon + label, never color alone.
const STATUS_STYLE = {
  Filled: { cls: "bg-green-50 text-green-700 border-green-200", icon: CheckCircle2 },
  "On Time": { cls: "bg-green-50 text-green-700 border-green-200", icon: CheckCircle2 },
  Open: { cls: "bg-amber-50 text-amber-700 border-amber-200", icon: Clock },
  "In Progress": { cls: "bg-blue-50 text-blue-700 border-blue-200", icon: Clock },
  "At Risk": { cls: "bg-amber-50 text-amber-700 border-amber-200", icon: Clock },
  "Too Late to Fill": { cls: "bg-red-50 text-red-700 border-red-200", icon: XCircle },
  Cancelled: { cls: "bg-gray-100 text-gray-600 border-gray-200", icon: XCircle },
};
export const StatusPill = ({ value }) => {
  const s = STATUS_STYLE[value] || STATUS_STYLE.Open;
  const Icon = s.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium whitespace-nowrap ${s.cls}`}>
      <Icon className="w-3 h-3" />
      {value}
    </span>
  );
};

export const rateTone = (r) => (r >= 80 ? "text-green-700" : r >= 50 ? "text-amber-700" : "text-red-700");

// Sortable, paginated table with an Excel export of every sorted row.
// columns: [{ key, label, align?, render?(row), sortValue?(row), exportValue?(row) }]
export const DataTable = ({ title, subtitle, columns, rows, defaultSort, pageSizes = [25, 50, 100], exportName, rowKey }) => {
  const [sort, setSort] = useState(defaultSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(pageSizes[0]);

  useEffect(() => setPage(1), [rows, pageSize]);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort.key);
    const val = col?.sortValue || ((r) => r[sort.key]);
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = val(a) ?? "";
      const y = val(b) ?? "";
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir;
    });
  }, [rows, columns, sort]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const pageRows = sorted.slice((page - 1) * pageSize, page * pageSize);
  const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }));

  const doExport = () =>
    exportSheet(
      [columns.map((c) => c.label), ...sorted.map((r) => columns.map((c) => (c.exportValue ? c.exportValue(r) : r[c.key] ?? "")))],
      exportName,
    );

  const align = (a) => (a === "right" ? "text-right" : a === "center" ? "text-center" : "text-left");

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-gray-100">
        <div>
          <h3 className="text-base font-semibold text-gray-800">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        <button onClick={doExport} className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-green-600 hover:bg-green-700 text-white">
          <Download className="w-4 h-4" /> Export Excel
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              {columns.map((c) => {
                const active = sort.key === c.key;
                const Icon = active ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <th key={c.key} className={`px-4 py-3 font-semibold text-gray-600 whitespace-nowrap ${align(c.align)}`}>
                    <button onClick={() => toggleSort(c.key)} className={`inline-flex items-center gap-1 hover:text-gray-900 ${active ? "text-gray-900" : ""}`}>
                      {c.label}
                      <Icon className={`w-3.5 h-3.5 ${active ? "" : "opacity-40"}`} />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.length ? (
              pageRows.map((r) => (
                <tr key={rowKey(r)} className="border-b border-gray-100 hover:bg-gray-50">
                  {columns.map((c) => (
                    <td key={c.key} className={`px-4 py-2.5 text-gray-700 whitespace-nowrap tabular-nums ${align(c.align)}`}>
                      {c.render ? c.render(r) : r[c.key]}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={columns.length} className="text-center py-10 text-gray-400">
                  No records for these filters
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-gray-100 text-sm text-gray-500">
        <span>
          {sorted.length ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, sorted.length)} of ${sorted.length}` : "0 records"}
        </span>
        <div className="flex items-center gap-4">
          {pageSizes.length > 1 && (
            <label className="flex items-center gap-2">
              Rows
              <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} className="border border-gray-300 rounded-lg px-2 py-1 bg-white text-gray-700">
                {pageSizes.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="[&>div]:mt-0">
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </div>
      </div>
    </div>
  );
};
