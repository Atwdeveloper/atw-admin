"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarCheck2, Gift, Loader2, Lock, RefreshCw, Shirt, Unlock } from "lucide-react";
import { getUniformEligibilityAPI } from "../../../../api/adminV1/uniformAPI";
import { apiError } from "../../../../api/javaApi";
import { fmtDateTime } from "../../utils/engineMeta";

// Loads GET /workers/{id}/eligibility. That GET is also what records a
// just-crossed days-worked threshold, so it runs every time a worker is shown.
export const useUniformEligibility = (workerId) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!workerId) {
      setData(null);
      setError(null);
      return undefined;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    getUniformEligibilityAPI(workerId)
      .then((d) => alive && setData(d))
      .catch((e) => {
        if (!alive) return;
        setData(null);
        setError(apiError(e, "Could not load this worker's uniform eligibility."));
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [workerId, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { eligibility: data, loading, error, reload };
};

const Stat = ({ icon: Icon, label, value, hint, tone = "text-slate-900" }) => (
  <div className="bg-white rounded-xl border border-slate-200 p-3 min-w-0">
    <div className="flex items-center gap-1.5 text-xs text-slate-500">
      <Icon size={13} /> {label}
    </div>
    <div className={`text-lg font-semibold mt-0.5 ${tone}`}>{value}</div>
    {hint && <div className="text-[11px] text-slate-400 mt-0.5">{hint}</div>}
  </div>
);

const EligibilityCard = ({ eligibility: e, loading, error, onReload, compact = false }) => {
  if (loading && !e)
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500 flex items-center gap-2">
        <Loader2 size={14} className="animate-spin" /> Checking uniform eligibility…
      </div>
    );
  if (error)
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center justify-between gap-3">
        <span>
          {error.message}
          {error.traceId && <span className="block text-[11px] text-red-400 font-mono mt-1">Trace ID: {error.traceId}</span>}
        </span>
        {onReload && (
          <button onClick={onReload} className="shrink-0 text-red-700 hover:underline text-sm flex items-center gap-1">
            <RefreshCw size={13} /> Retry
          </button>
        )}
      </div>
    );
  if (!e) return null;

  const pct = e.daysRequiredForFirstFree > 0 ? Math.min(100, Math.round((e.daysWorked / e.daysRequiredForFirstFree) * 100)) : 100;
  return (
    <div className={`rounded-xl border border-slate-200 bg-slate-50 ${compact ? "p-3" : "p-4"}`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h4 className="font-semibold text-slate-900 flex items-center gap-2">
          <Shirt size={16} className="text-blue-600" /> Free-uniform eligibility
        </h4>
        <div className="flex items-center gap-2">
          {e.firstFreeUnlocked ? (
            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border bg-[#DCFCE7] text-[#16A34A] border-[#86EFAC]" title={`Unlocked ${fmtDateTime(e.firstEligibleAt)}`}>
              <Unlock size={11} /> Unlocked
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]">
              <Lock size={11} /> Not unlocked yet
            </span>
          )}
          {onReload && (
            <button onClick={onReload} disabled={loading} title="Refresh" className="p-1 rounded text-slate-500 hover:bg-slate-200 disabled:opacity-50">
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            </button>
          )}
        </div>
      </div>

      <div className="mb-3">
        <div className="flex justify-between text-xs text-slate-600 mb-1">
          <span className="flex items-center gap-1">
            <CalendarCheck2 size={12} /> Days worked (lifetime, all assignments)
          </span>
          <span className="font-medium">
            {e.daysWorked} / {e.daysRequiredForFirstFree}
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
          <div className={`h-full rounded-full ${e.firstFreeUnlocked ? "bg-green-500" : "bg-blue-500"}`} style={{ width: `${e.firstFreeUnlocked ? 100 : pct}%` }} />
        </div>
        <p className="text-[11px] text-slate-400 mt-1">
          {e.firstFreeUnlocked
            ? `Threshold crossed ${fmtDateTime(e.firstEligibleAt)} — recorded once, permanently.`
            : `${Math.max(0, e.daysRequiredForFirstFree - e.daysWorked)} more present day(s) to unlock.`}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat icon={Gift} label="Free / year" value={e.freeUnitsPerYear} />
        <Stat icon={Shirt} label="Used this year" value={e.freeUnitsUsedThisYear} />
        <Stat icon={Gift} label="Remaining" value={e.freeUnitsRemainingThisYear} tone={e.freeUnitsRemainingThisYear > 0 ? "text-green-600" : "text-slate-500"} />
      </div>
      {!compact && (
        <p className="text-[11px] text-slate-400 mt-2">
          The yearly free quota is counted per IST calendar year and is independent of the days-worked unlock. Cancelled orders give their free units back automatically.
        </p>
      )}
    </div>
  );
};

export default EligibilityCard;
