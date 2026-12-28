"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Crown, IndianRupee, Loader2, ShieldCheck } from "lucide-react";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getDesignationAPI, updateDesignationGrossPayCapAPI } from "../../../../api/adminV1/masterdataAPI";
import { cancelDesignationSwitchAPI, getDesignationStatutoryAPI, scheduleDesignationSwitchAPI } from "../../../../api/adminV1/payrollSetupAPI";
import { apiError } from "../../../../api/javaApi";
import { useEntityNames } from "../../adminhooks/useEngineData";
import { Card, Field, Modal, ModalFooter, Notice, PrimaryButton, SelectInput, SubmitButton, TextArea, TextInput, confirmAction, showApiError, toast } from "../engine/ui";
import { fmtDate, money, todayISO } from "../../utils/engineMeta";

// Designation pay settings (UI guide S9): per-designation statutory switches (a category can be
// Off from a date; no row = On) and the daily gross pay cap. Reads need payroll.setup_view (the
// cap: designation.view); every write is Super Admin only. Shared by both designation edit pages.

const tomorrow = () => {
  const d = new Date(`${todayISO()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

const SwitchModal = ({ open, cats, designationId, onClose, onSaved }) => {
  const [picked, setPicked] = useState({}); // statutoryCategoryId -> "ON" | "OFF" | ""
  const [effectiveFrom, setEffectiveFrom] = useState(tomorrow());
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setPicked({});
      setEffectiveFrom(tomorrow());
      setReason("");
      setErrors({});
    }
  }, [open]);
  const save = async () => {
    const switches = Object.entries(picked)
      .filter(([, v]) => v)
      .map(([statutoryCategoryId, v]) => ({ statutoryCategoryId, enabled: v === "ON" }));
    setBusy(true);
    setErrors({});
    try {
      const res = await scheduleDesignationSwitchAPI(designationId, { effectiveFrom, reason: reason.trim(), switches });
      toast(res?.message || "Change scheduled");
      onSaved();
      onClose();
    } catch (e) {
      setErrors(apiError(e).fieldErrors || {});
      showApiError(e, "Could not schedule the change");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="md"
      icon={CalendarClock}
      title="Schedule a switch change"
      subtitle="From a future date, for this designation only. Until then the current switches stay."
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={save}>
            Schedule
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        {(cats || []).map((c) => (
          <Field key={c.statutoryCategoryId} label={`${c.name} (now ${c.enabled ? "On" : "Off"})`} error={errors.switches}>
            <SelectInput
              value={picked[c.statutoryCategoryId] || ""}
              onChange={(e) => setPicked((p) => ({ ...p, [c.statutoryCategoryId]: e.target.value }))}
              placeholder="No change"
              options={[{ value: "ON", label: "Switch On" }, { value: "OFF", label: "Switch Off" }]}
            />
          </Field>
        ))}
        <Field label="Applies from" required error={errors.effectiveFrom}>
          <TextInput type="date" min={tomorrow()} value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} error={errors.effectiveFrom} />
        </Field>
        <Field label="Reason" required error={errors.reason} hint={`${reason.length}/500`}>
          <TextArea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason} />
        </Field>
      </div>
    </Modal>
  );
};

const DesignationPayrollCard = ({ designationId }) => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const { isSuperAdmin } = useEntityNames({});
  const [sw, setSw] = useState(undefined); // undefined = loading, null = not allowed / failed
  const [cap, setCap] = useState(undefined);
  const [capInput, setCapInput] = useState("");
  const [capError, setCapError] = useState(null);
  const [savingCap, setSavingCap] = useState(false);
  const [modal, setModal] = useState(false);
  const canSwitches = !permLoading && hasPermission("payroll", "setup_view");

  const load = useCallback(() => {
    if (!designationId) return;
    if (canSwitches) {
      getDesignationStatutoryAPI(designationId)
        .then(setSw)
        .catch(() => setSw(null));
    } else setSw(null);
    getDesignationAPI(designationId)
      .then((d) => {
        setCap(d?.maxDailyGrossPayCap ?? null);
        setCapInput(d?.maxDailyGrossPayCap != null ? String(d.maxDailyGrossPayCap) : "");
      })
      .catch(() => setCap(null));
  }, [designationId, canSwitches]);
  useEffect(() => {
    if (!permLoading) load();
  }, [permLoading, load]);

  const saveCap = async (remove = false) => {
    if (!remove) {
      if (!/^\d{1,8}(\.\d{1,2})?$/.test(capInput) || Number(capInput) < 0.01) return setCapError("Enter an amount of at least 0.01, with up to 2 decimals");
    }
    setSavingCap(true);
    setCapError(null);
    try {
      const d = await updateDesignationGrossPayCapAPI(designationId, remove ? null : Number(capInput));
      setCap(d?.maxDailyGrossPayCap ?? null);
      setCapInput(d?.maxDailyGrossPayCap != null ? String(d.maxDailyGrossPayCap) : "");
      toast(remove ? "Gross pay cap removed" : "Gross pay cap saved");
    } catch (e) {
      setCapError(apiError(e).message);
      showApiError(e, "Could not save the cap");
    } finally {
      setSavingCap(false);
    }
  };
  const cancelSwitch = async (row) => {
    const ok = await confirmAction({ title: "Cancel this scheduled change?", text: `From ${fmtDate(row.effectiveFrom)}. A switch already in force can't be cancelled.`, confirmText: "Cancel the change", danger: true });
    if (!ok) return;
    try {
      await cancelDesignationSwitchAPI(designationId, row.id);
      toast("Scheduled change cancelled");
      load();
    } catch (e) {
      showApiError(e, "Could not cancel");
    }
  };

  return (
    <div className="max-w-2xl mt-6 space-y-6">
      <Card title="Statutory switches" icon={<ShieldCheck className="text-emerald-500" />} right={isSuperAdmin && sw ? <PrimaryButton tone="outline" icon={CalendarClock} onClick={() => setModal(true)}>Schedule a change</PrimaryButton> : null}>
        {!canSwitches ? (
          <p className="text-sm text-slate-500">You don't have permission to view payroll settings.</p>
        ) : sw === undefined ? (
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        ) : sw === null ? (
          <p className="text-sm text-slate-500">The switches could not be loaded.</p>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">A category applies to a credit only if it is active in the law and switched on in the vacancy's Pay Structure. With no change, every category is On for this designation.</p>
            {sw.categories.map((c) => (
              <div key={c.statutoryCategoryId} className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-800">{c.name}</span>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${c.enabled ? "bg-green-100 text-green-700" : "bg-slate-200 text-slate-600"}`}>{c.enabled ? "On" : "Off"}</span>
                </div>
                {c.current && <p className="text-[11px] text-slate-400 mt-1">Since {fmtDate(c.current.effectiveFrom)} — {c.current.reason}</p>}
                {(c.upcoming || []).map((u) => (
                  <div key={u.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
                    <span>
                      {u.enabled ? "On" : "Off"} from {fmtDate(u.effectiveFrom)} — {u.reason}
                    </span>
                    {isSuperAdmin && (
                      <button onClick={() => cancelSwitch(u)} className="font-medium text-red-600 hover:underline">
                        Cancel
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ))}
            {!isSuperAdmin && (
              <Notice tone="neutral" icon={Crown}>
                Only a Super Admin can change the switches.
              </Notice>
            )}
          </div>
        )}
      </Card>

      <Card title="Daily gross pay cap" icon={<IndianRupee className="text-blue-500" />}>
        {cap === undefined ? (
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{cap != null ? `Capped at ${money(cap)} a day.` : "No cap."} The cap is checked when a vacancy for this designation is published (a Payroll Setting decides whether it warns or blocks).</p>
            {isSuperAdmin ? (
              <div className="flex flex-wrap items-start gap-3">
                <Field error={capError} className="w-48">
                  <TextInput inputMode="decimal" value={capInput} placeholder="e.g. 2500" error={capError} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && (setCapInput(e.target.value), setCapError(null))} />
                </Field>
                <SubmitButton busy={savingCap} onClick={() => saveCap(false)}>
                  Save cap
                </SubmitButton>
                {cap != null && (
                  <PrimaryButton tone="outline" disabled={savingCap} onClick={() => saveCap(true)}>
                    Remove cap
                  </PrimaryButton>
                )}
              </div>
            ) : (
              <Notice tone="neutral" icon={Crown}>
                Only a Super Admin can set or remove the cap.
              </Notice>
            )}
          </div>
        )}
      </Card>
      <SwitchModal open={modal} cats={sw?.categories} designationId={designationId} onClose={() => setModal(false)} onSaved={load} />
    </div>
  );
};

export default DesignationPayrollCard;
