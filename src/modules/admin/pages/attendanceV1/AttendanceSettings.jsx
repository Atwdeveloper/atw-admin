"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Crown, Hourglass, Loader2, Settings2, Timer, CalendarDays, CalendarCheck, Clock } from "lucide-react";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getAttendanceSettingAPI, updateAttendanceSettingAPI } from "../../../../api/adminV1/attendanceAPI";
import { getPayrollSettingsAPI } from "../../../../api/adminV1/payrollSetupAPI";
import { apiError } from "../../../../api/javaApi";
import { useEntityNames } from "../../adminhooks/useEngineData";
import { CompanySelect } from "../../components/engine/pickers";
import { AccessDenied, Card, Field, ListHeader, Notice, PageShell, Segmented, StatCard, SubmitButton, TextInput, showApiError, toast } from "../../components/engine/ui";
import { fmtDate } from "../../utils/engineMeta";

const MODES = [
  { key: "lateArrivalApprovalMode", label: "Late arrival", icon: Clock, hint: "A check-in past the grace window" },
  { key: "overtimeApprovalMode", label: "Overtime", icon: Timer, hint: "A check-out that earns overtime. Platform default: Manual" },
  { key: "weekOffWorkApprovalMode", label: "Week-off work", icon: CalendarDays, hint: "Working on a vacancy's week-off day" },
  { key: "normalDayApprovalMode", label: "Normal day", icon: CalendarCheck, hint: "An ordinary on-time day, before it is paid" },
];
const MODE_OPTIONS = [
  { value: "AUTO", label: "Auto" },
  { value: "MANUAL", label: "Manual approval" },
];

const AttendanceSettings = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const { isSuperAdmin } = useEntityNames({});
  const [company, setCompany] = useState(null);
  const [setting, setSetting] = useState(null);
  const [form, setForm] = useState(null);
  const [range, setRange] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // The grace range is a Payroll Setting. Only a holder of payroll.setup_view can read it;
  // everyone else sees no hint (the server still validates).
  const canReadRange = !permLoading && hasPermission("payroll", "setup_view");
  useEffect(() => {
    if (!canReadRange) return;
    getPayrollSettingsAPI()
      .then((list) => {
        // `current` is missing when the setting has no value.
        const v = (k) => (list || []).find((x) => x.key === k)?.current?.value;
        setRange({ min: v("GRACE_PERIOD_MIN_MINUTES"), max: v("GRACE_PERIOD_MAX_MINUTES") });
      })
      .catch(() => setRange(null));
  }, [canReadRange]);

  useEffect(() => {
    setSetting(null);
    if (!company) return;
    let alive = true;
    setLoading(true);
    getAttendanceSettingAPI(company.id)
      .then((s) => {
        if (!alive) return;
        setSetting(s);
        setForm({ graceMinutes: String(s.graceMinutes), lateArrivalApprovalMode: s.lateArrivalApprovalMode, overtimeApprovalMode: s.overtimeApprovalMode, weekOffWorkApprovalMode: s.weekOffWorkApprovalMode, normalDayApprovalMode: s.normalDayApprovalMode || "AUTO" });
      })
      .catch((e) => alive && showApiError(e, "Failed to load setting"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [company]);

  if (!permLoading && !hasPermission("attendance", "view")) return <AccessDenied icon={Settings2} message="You don't have permission to view attendance settings." />;

  const save = async () => {
    const g = form.graceMinutes;
    if (g === "" || !/^\d+$/.test(g)) return setError("Enter whole minutes (0 or more)");
    if (range?.min != null && Number(g) < Number(range.min)) return setError(`At least ${range.min} minutes`);
    if (range?.max != null && Number(g) > Number(range.max)) return setError(`At most ${range.max} minutes`);
    setSaving(true);
    try {
      const s = await updateAttendanceSettingAPI(company.id, { ...form, graceMinutes: Number(g) });
      setSetting(s);
      toast(`Saved — takes effect ${fmtDate(s.effectiveFrom)}`);
    } catch (e) {
      setError(apiError(e).message);
      showApiError(e, "Could not save setting");
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell>
      <ListHeader title="Company Attendance Settings" subtitle="Grace window and whether late arrival, normal days, overtime and week-off work need manual approval." />
      <motion.div variants={itemVariants} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm mb-4 max-w-xl">
        <Field label="Company" required>
          <CompanySelect value={company?.id} onChange={setCompany} />
        </Field>
      </motion.div>

      {!company ? (
        <Notice tone="neutral">Pick a company to see the setting in force today.</Notice>
      ) : loading || !setting ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <motion.div variants={itemVariants} initial="hidden" animate="visible" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <StatCard icon={<Hourglass className="text-blue-500" />} label="Grace Window" value={`${setting.graceMinutes} min`} />
            {MODES.map((m) => (
              <StatCard key={m.key} icon={<m.icon className="text-purple-500" />} label={m.label} value={setting[m.key] === "MANUAL" ? "Manual" : "Auto"} />
            ))}
          </div>
          <Notice tone={setting.companyOverride ? "info" : "neutral"}>
            {setting.companyOverride ? `This company's own setting, effective from ${fmtDate(setting.effectiveFrom)}.` : "No company override — these are the platform defaults (overtime needs manual approval unless the company sets otherwise)."}
          </Notice>

          <Card
            title="Change Setting"
            icon={<Settings2 className="text-indigo-500" />}
            right={
              <span className="inline-flex items-center gap-1 text-xs font-semibold bg-amber-100 text-amber-800 px-2 py-1 rounded-lg">
                <Crown size={12} /> Super admin only
              </span>
            }
          >
            {!isSuperAdmin ? (
              <p className="text-sm text-slate-600">Only a super admin can change a company's attendance setting — it changes pay-adjacent approval routing.</p>
            ) : (
              <div className="space-y-5">
                <Field
                  label="Grace window (minutes)"
                  required
                  error={error}
                  hint={range?.min != null || range?.max != null ? `Allowed: ${range.min ?? 0}–${range.max ?? "∞"} minutes.` : "Must be within the range set in Payroll Setup → Payroll Settings."}
                  className="max-w-xs"
                >
                  <TextInput inputMode="numeric" value={form.graceMinutes} onChange={(e) => /^\d*$/.test(e.target.value) && (setForm((p) => ({ ...p, graceMinutes: e.target.value })), setError(null))} error={error} />
                </Field>
                {MODES.map((m) => (
                  <div key={m.key} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                    <div>
                      <p className="text-sm font-medium text-slate-800 flex items-center gap-2">
                        <m.icon size={15} className="text-slate-500" /> {m.label}
                      </p>
                      <p className="text-xs text-slate-500">{m.hint}</p>
                    </div>
                    <Segmented value={form[m.key]} options={MODE_OPTIONS} onChange={(v) => setForm((p) => ({ ...p, [m.key]: v }))} />
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
                  <p className="text-xs text-slate-500">Changes always take effect from tomorrow. Saving twice today just updates tomorrow's setting.</p>
                  <SubmitButton busy={saving} onClick={save}>
                    Save for Tomorrow
                  </SubmitButton>
                </div>
              </div>
            )}
          </Card>
        </motion.div>
      )}
    </PageShell>
  );
};

export default AttendanceSettings;
