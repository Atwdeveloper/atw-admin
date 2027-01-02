"use client";

import { AlertTriangle, Moon } from "lucide-react";
import { Notice } from "../engine/ui";
import { money } from "../../utils/engineMeta";

// Renders a VacancyPayQuote (docs/payroll-api.md §6.12) exactly as the server sent it.
// Nothing here adds, subtracts or re-rounds money: every figure, line and text comes
// from the quote. Null fields are missing keys.

const m6 = (v) => money(v, { precise: true });

const Row = ({ label, value, strong, sub }) => (
  <div className={`flex justify-between gap-3 py-1 text-sm ${strong ? "font-semibold text-slate-900" : "text-slate-700"}`}>
    <span>
      {label}
      {sub && <span className="block text-xs font-normal text-slate-400">{sub}</span>}
    </span>
    <span className="whitespace-nowrap">{value}</span>
  </div>
);

const TOTALS = [
  ["total", "Total pay"],
  ["workerStatutory", "Worker statutory"],
  ["companyStatutory", "Company statutory"],
  ["fund", "To funds"],
  ["wallet", "To the worker's wallet"],
  ["companyCost", "Company cost"],
  ["fee", "Service fee"],
  ["gst", "GST"],
];

const QuotePanel = ({ quote, headcount, totalForHeadcount, compact = false }) => {
  if (!quote) return null;
  const t = quote.totals || {};
  const blocks = quote.blocks || [];
  const warnings = quote.warnings || [];
  const mw = quote.minimumWage;
  return (
    <div className="space-y-3">
      {blocks.length > 0 && (
        <Notice tone="danger" icon={AlertTriangle}>
          <p className="font-semibold mb-1">This would stop a publish:</p>
          <ul className="list-disc pl-5 space-y-0.5">
            {blocks.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        </Notice>
      )}
      {warnings.length > 0 && (
        <Notice tone="warning" icon={AlertTriangle}>
          <ul className="list-disc pl-5 space-y-0.5">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Notice>
      )}
      {quote.nightShift && (
        <Notice tone="info" icon={Moon}>
          This shift overlaps the night window, so transport safety must be confirmed before publishing.
        </Notice>
      )}

      {!compact && (quote.lines || []).length > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <p className="text-xs uppercase font-semibold text-emerald-700 mb-2">Worker's pay ({quote.quotedFor ? quote.quotedFor.toLowerCase() : "one shift"})</p>
          {quote.lines.map((l, i) => (
            <Row key={`${l.componentId}-${i}`} label={l.name} sub={l.how} value={m6(l.amount)} />
          ))}
          <div className="mt-2 border-t border-emerald-100 pt-2">
            <Row label="Pay rate" value={m6(quote.payRate)} sub={quote.payableHours != null ? `${quote.payableHours} paid hours` : null} strong />
            {(quote.statutoryRows || [])
              .filter((r) => r.paidBy !== "COMPANY")
              .map((r, i) => (
                <Row key={`ws-${i}`} label={`− ${r.name}`} sub={r.ratePercent != null ? `${r.ratePercent}% of ${m6(r.base)}` : null} value={`−${m6(r.amount)}`} />
              ))}
            {t.fund != null && Number(t.fund) !== 0 && <Row label="− To funds" value={`−${m6(t.fund)}`} />}
            {t.wallet != null && <Row label="In hand" value={m6(t.wallet)} strong />}
          </div>
          <p className="text-[11px] text-slate-400 mt-2">Food and other deductions are added per worker later, so they are not shown here.</p>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-xs uppercase font-semibold text-slate-500 mb-2">{quote.quotedFor || "Quote for one worker"}</p>
        {compact && <Row label="Pay rate" value={m6(quote.payRate)} sub={quote.payableHours != null ? `${quote.payableHours} paid hours` : null} />}
        <div className="mt-2 border-t border-slate-100 pt-2">
          {TOTALS.map(([k, label]) => (t[k] != null ? <Row key={k} label={label} value={m6(t[k])} /> : null))}
          {t.grandTotal != null && <Row label="Grand total (one worker)" value={m6(t.grandTotal)} strong />}
        </div>
        {totalForHeadcount != null && (
          <div className="mt-2 rounded-lg bg-blue-50 border border-blue-200 p-3">
            <p className="text-xs text-blue-700">Grand total · {headcount} worker(s)</p>
            <p className="text-lg font-semibold text-blue-900">{money(totalForHeadcount)}</p>
          </div>
        )}
      </div>

      {mw?.applies && (
        <div className={`rounded-lg border px-3 py-2 text-sm ${mw.passed ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-800"}`}>
          {mw.message || (mw.passed ? "Meets the minimum wage." : "Below the minimum wage.")}
        </div>
      )}

      {!compact && (quote.statutoryRows || []).length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">Statutory rows</summary>
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1 pr-3 font-medium">Row</th>
                  <th className="py-1 pr-3 font-medium">Paid by</th>
                  <th className="py-1 pr-3 font-medium text-right">Base</th>
                  <th className="py-1 pr-3 font-medium text-right">Rate</th>
                  <th className="py-1 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {quote.statutoryRows.map((r, i) => (
                  <tr key={i} className="border-t border-slate-100 align-top">
                    <td className="py-1 pr-3">
                      {r.name}
                      {r.note && <span className="block text-slate-400">{r.note}</span>}
                    </td>
                    <td className="py-1 pr-3">{r.paidBy === "COMPANY" ? "Company" : "Worker"}</td>
                    <td className="py-1 pr-3 text-right font-mono">{m6(r.base)}</td>
                    <td className="py-1 pr-3 text-right">{r.ratePercent != null ? `${r.ratePercent}%` : "—"}</td>
                    <td className="py-1 text-right font-mono">{m6(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {!compact && quote.overtime && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <p className="font-medium text-slate-700 mb-1">Overtime</p>
          <Row label={quote.overtime.name} sub={`${quote.overtime.multiplier != null ? `× ${quote.overtime.multiplier}` : ""}${quote.overtime.startsAfterHours != null ? ` · starts after ${quote.overtime.startsAfterHours} h` : ""}`} value={`${m6(quote.overtime.perHour)} / hour`} />
        </div>
      )}

      {!compact && (quote.paidPerEvent || []).length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">Paid per event</summary>
          <div className="mt-2">
            {quote.paidPerEvent.map((e, i) => (
              <div key={`${e.componentId}-${i}`} className={`py-1 ${e.used ? "" : "opacity-60"}`}>
                <Row label={`${e.name} — ${e.event}`} sub={e.how} value={e.used ? m6(e.amount) : "Not used"} />
                {!e.used && e.note && <p className="text-xs text-slate-400">{e.note}</p>}
              </div>
            ))}
          </div>
        </details>
      )}

      {!compact && (quote.valuesUsed || []).length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">Values in force</summary>
          <div className="mt-2">
            {quote.valuesUsed.map((v, i) => (
              <Row key={`${v.componentId}-${i}`} label={v.name} sub={v.chosen ? "Chosen by the company" : "Fixed / default"} value={`${v.value}${v.unitLabel ? ` ${v.unitLabel}` : ""}${v.startsAfterHours != null ? ` · after ${v.startsAfterHours} h` : ""}`} />
            ))}
          </div>
        </details>
      )}

      {!compact && quote.assumptions && (
        <p className="text-[11px] text-slate-400">
          Assumes {quote.assumptions.workerAge != null ? `a worker aged ${quote.assumptions.workerAge}` : "a typical worker"}
          {quote.assumptions.esicEligible ? ", ESIC eligible" : ""}, {quote.assumptions.daysInMonth} days in the month, {quote.assumptions.normalHours} normal hours a day
          {quote.assumptions.serviceFeePercent != null ? `, service fee ${quote.assumptions.serviceFeePercent}%` : ""}
          {quote.assumptions.gstPercent != null ? `, GST ${quote.assumptions.gstPercent}%` : ""}.
        </p>
      )}
      {!compact && (quote.notes || []).length > 0 && (
        <ul className="text-xs text-slate-500 list-disc pl-5">
          {quote.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default QuotePanel;
