"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import Swal from "sweetalert2";
import {
  AlertTriangle,
  Banknote,
  Briefcase,
  CalendarDays,
  Clock,
  EyeOff,
  FlaskConical,
  IndianRupee,
  Lock,
  MapPin,
  Moon,
  ShieldCheck,
  Sun,
  Timer,
  Users,
} from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { containerVariants, itemVariants } from "../../../../common/utils/motionVariants";
import useUnsavedChangesWarning from "../../../../common/hooks/useUnsavedChangesWarning";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getDesignationsAPI } from "../../../../api/adminV1/masterdataAPI";
import { getCompanyAddressesAPI } from "../../../../api/adminV1/companyAPI";
import {
  createVacancyAPI,
  getFieldConfigAPI,
  updateVacancyAPI,
  PAYOUT_FREQUENCIES,
  VACANCY_TYPES,
  WAGE_BASES,
  WEEK_DAYS,
} from "../../../../api/adminV1/vacancyAPI";
import { apiError } from "../../../../api/javaApi";
import { useGeoNames } from "../../adminhooks/useGeoNames";
import { describeCompanyAddress, addressTypeLabel } from "../../utils/companyUtils";
import {
  EMPTY_VACANCY_FORM,
  FIELD_KEY_FIELDS,
  applyFieldDefault,
  buildVacancyPayload,
  fieldFromMessage,
  lockState,
  overlapsNightWindow,
  validateVacancy,
  vacancyToForm,
} from "../../utils/vacancyUtils";
import { PAY_RATE_UNIT, VACANCY_TYPE_LABELS, humanizeEnum } from "../../utils/engineMeta";
import { CompanySelect } from "../engine/pickers";
import { Field, Notice, SelectInput, SubmitButton, TextInput, Toggle, showApiError } from "../engine/ui";

const TYPE_HINT = {
  SALARY: "Monthly salary",
  DAILY: "Per working day",
  HOURLY: "Per hour worked",
  PIECE_RATE: "Per unit produced",
};

const CardShell = ({ title, icon: Icon, children, right }) => (
  <motion.div variants={itemVariants} className="relative bg-white rounded-[22px] shadow-sm border border-[#DDDDDD]">
    <div className="text-lg bg-[#F9F9F9] rounded-t-[22px] border-b border-[#DDDDDD] px-6 py-4 font-semibold text-slate-700 flex items-center justify-between gap-2">
      <span className="flex items-center gap-2">
        {Icon && <Icon size={18} className="text-blue-600" />}
        {title}
      </span>
      {right}
    </div>
    <div className="p-6">{children}</div>
  </motion.div>
);

const VacancyForm = ({ mode = "create", vacancy }) => {
  const isEdit = mode === "edit";
  const navigate = useNavigate();
  const { hasPermission } = useAdminPermissions();
  const lock = useMemo(() => (isEdit ? lockState(vacancy) : { isLocked: () => false, published: false }), [isEdit, vacancy]);

  const [form, setForm] = useState(isEdit ? null : EMPTY_VACANCY_FORM);
  const [initial, setInitial] = useState(isEdit ? null : EMPTY_VACANCY_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [designations, setDesignations] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [fieldConfig, setFieldConfig] = useState(null); // [{ vacancyType, fieldKey, visible, defaultValue }]
  const geo = useGeoNames(addresses.map((a) => a.stateId));

  useEffect(() => {
    if (isEdit && vacancy) {
      const loaded = vacancyToForm(vacancy);
      setForm(loaded);
      setInitial(loaded);
    }
  }, [isEdit, vacancy]);

  useEffect(() => {
    getDesignationsAPI()
      .then((list) => setDesignations(list || []))
      .catch(() => setDesignations([]));
    // Form metadata needs vacancy.manage_field_config; without it every field shows.
    if (hasPermission("vacancy", "manage_field_config")) {
      getFieldConfigAPI()
        .then((rows) => setFieldConfig(rows || []))
        .catch(() => setFieldConfig(null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const companyId = form?.companyId;
  useEffect(() => {
    if (!companyId) return setAddresses([]);
    getCompanyAddressesAPI(companyId)
      .then((list) => setAddresses(Array.isArray(list) ? list : list?.content || []))
      .catch(() => setAddresses([]));
  }, [companyId]);

  // Field visibility for the selected vacancy type.
  const hiddenKeys = useMemo(() => {
    if (!fieldConfig || !form) return new Set();
    return new Set(fieldConfig.filter((r) => r.vacancyType === form.vacancyType && !r.visible).map((r) => r.fieldKey));
  }, [fieldConfig, form]);
  const visible = (fieldKey) => !hiddenKeys.has(fieldKey);

  // On create, a hidden field takes its configured default whenever the type changes.
  const vacancyType = form?.vacancyType;
  useEffect(() => {
    if (isEdit || !fieldConfig || !vacancyType) return;
    setForm((prev) => {
      let next = prev;
      fieldConfig
        .filter((r) => r.vacancyType === vacancyType && !r.visible)
        .forEach((r) => {
          next = applyFieldDefault(next, r.fieldKey, r.defaultValue);
        });
      return next;
    });
  }, [isEdit, fieldConfig, vacancyType]);

  const isDirty = form && initial && JSON.stringify(form) !== JSON.stringify(initial);
  useUnsavedChangesWarning(!!isDirty && !submitting && !leaving, "You have unsaved changes. Are you sure you want to leave?");

  if (!form) return null;

  const update = (patch) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const next = { ...prev };
      Object.keys(patch).forEach((k) => delete next[k]);
      return next;
    });
  };
  const locked = (f) => isEdit && lock.isLocked(f);
  const dis = (f) => submitting || locked(f);
  const text = (name, extra = {}) => ({
    value: form[name],
    onChange: (e) => update({ [name]: e.target.value }),
    error: errors[name],
    disabled: dis(name),
    ...extra,
  });
  const decimal = (name, maxLen = 11) => ({
    ...text(name),
    inputMode: "decimal",
    onChange: (e) => /^\d*\.?\d*$/.test(e.target.value) && e.target.value.length <= maxLen && update({ [name]: e.target.value }),
  });
  const integer = (name, maxLen = 6) => ({
    ...text(name),
    inputMode: "numeric",
    onChange: (e) => /^\d*$/.test(e.target.value) && e.target.value.length <= maxLen && update({ [name]: e.target.value }),
  });

  const nightShift = overlapsNightWindow(form.shiftStartTime, form.shiftEndTime);
  const salary = form.vacancyType === "SALARY";

  const handleSubmit = async (e) => {
    e.preventDefault();
    const v = validateVacancy(form, { isEdit, original: vacancy });
    setErrors(v);
    if (Object.keys(v).length) {
      Swal.fire({ icon: "warning", title: "Please fix the highlighted fields", timer: 1800, showConfirmButton: false });
      return;
    }
    if (isEdit && !isDirty) {
      setLeaving(true);
      await Swal.fire({ icon: "info", title: "No changes to save", timer: 1400, showConfirmButton: false });
      navigate("/admin/vacancies");
      return;
    }
    // Extending a published vacancy can end assignments that now overlap another booking.
    if (isEdit && lock.published && form.endDate > vacancy.endDate && vacancy.headcountFilled > 0) {
      const ok = await Swal.fire({
        icon: "warning",
        title: "Extend the end date?",
        html: `<p class="text-sm text-gray-700">Any assigned worker whose extended days would overlap another active booking has their assignment on this vacancy <b>ended immediately</b> (reason: Extension conflict), and the slot may raise a refill signal.</p>`,
        showCancelButton: true,
        confirmButtonText: "Yes, extend",
      });
      if (!ok.isConfirmed) return;
    }
    setSubmitting(true);
    try {
      const body = buildVacancyPayload(form, { isEdit });
      const saved = isEdit ? await updateVacancyAPI(vacancy.id, body) : await createVacancyAPI(body);
      setLeaving(true);
      await Swal.fire({
        icon: "success",
        title: isEdit ? "Vacancy updated" : "Draft vacancy created",
        html: isEdit
          ? undefined
          : `<b>${saved.vacancyCode}</b> was saved as a <b>Draft</b>. Publish it from the vacancy's details once the minimum wage and payroll checks are ready.`,
        timer: isEdit ? 1500 : undefined,
        showConfirmButton: !isEdit,
      });
      navigate("/admin/vacancies");
    } catch (error) {
      const err = apiError(error);
      const fe = { ...err.fieldErrors };
      if (err.code === "BUSINESS_RULE_VIOLATION" || err.code === "VALIDATION_ERROR") {
        const f = fieldFromMessage(err.message);
        if (f) fe[f] = err.message;
      }
      if (Object.keys(fe).length) setErrors((prev) => ({ ...prev, ...fe }));
      showApiError(error, isEdit ? "Could not update vacancy" : "Could not create vacancy");
    } finally {
      setSubmitting(false);
    }
  };

  const addressOptions = addresses.map((a) => ({
    value: a.id,
    label: `${addressTypeLabel(a.addressType)}${a.primary ? " (Primary)" : ""} — ${describeCompanyAddress(a, geo)}`,
  }));
  const designationOptions = designations.map((d) => ({ value: d.id, label: d.status === "INACTIVE" ? `${d.name} (inactive)` : d.name }));
  const hiddenCount = [...hiddenKeys].length;

  return (
    <motion.form onSubmit={handleSubmit} initial="hidden" animate="visible" variants={containerVariants} className="space-y-6 mt-4" noValidate>
      {isEdit && lock.published && (
        <Notice tone="info" icon={Lock}>
          <b>This vacancy is published.</b> Structural terms (location, designation, type, shift, lunch, week-offs, overtime, payout, bonus, EL, transport)
          are locked forever. Pay rate and headcount can only increase, and the end date can only be extended.
          {lock.tier2 && " A worker has joined, so start date, trial terms, auto-refill, minimum rating and night allowance are locked too."}
        </Notice>
      )}
      {hiddenCount > 0 && (
        <Notice tone="neutral" icon={EyeOff}>
          {hiddenCount} field group{hiddenCount === 1 ? " is" : "s are"} hidden for {VACANCY_TYPE_LABELS[form.vacancyType]} vacancies by the field configuration
          {isEdit ? "; their saved values are kept." : " and pre-filled with the configured defaults."}
        </Notice>
      )}

      {/* BASICS */}
      <CardShell title="Vacancy Details" icon={Briefcase}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Company" required error={errors.companyId} hint={!isEdit ? "Only active companies can post vacancies." : undefined} locked={isEdit}>
            {isEdit ? (
              <TextInput value={`${vacancy.company?.name || ""}`} disabled />
            ) : (
              <CompanySelect value={form.companyId} activeOnly onChange={(c) => update({ companyId: c?.id || "", companyAddressId: "" })} error={errors.companyId} disabled={submitting} />
            )}
          </Field>
          <Field label="Work Location" required error={errors.companyAddressId} locked={locked("companyAddressId")}>
            <SelectInput
              value={form.companyAddressId}
              onChange={(e) => update({ companyAddressId: e.target.value })}
              options={addressOptions}
              placeholder={!form.companyId ? "Select a company first" : addresses.length ? "Select address" : "This company has no addresses"}
              error={errors.companyAddressId}
              disabled={dis("companyAddressId") || !form.companyId}
            />
          </Field>
          <Field label="Designation" required error={errors.designationId} locked={locked("designationId")} hint="Its skill category + the location's state decide the minimum wage at publish.">
            <SelectInput
              value={form.designationId}
              onChange={(e) => update({ designationId: e.target.value })}
              options={designationOptions}
              placeholder="Select designation"
              error={errors.designationId}
              disabled={dis("designationId")}
            />
          </Field>
          <Field label="Headcount Required" required error={errors.headcountRequired} hint={isEdit ? `${vacancy.headcountFilled} already assigned` : undefined}>
            <div className="relative">
              <Users className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <TextInput {...integer("headcountRequired", 5)} className="pl-9" placeholder="e.g. 5" />
            </div>
          </Field>
          <Field label="Vacancy Type" required error={errors.vacancyType} locked={locked("vacancyType")} className="md:col-span-2">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {VACANCY_TYPES.map((t) => (
                <button
                  type="button"
                  key={t}
                  disabled={dis("vacancyType")}
                  onClick={() => update({ vacancyType: t })}
                  className={`text-left rounded-xl border px-4 py-3 transition ${form.vacancyType === t ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600" : "border-gray-200 bg-white hover:bg-gray-50"} disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  <span className="block text-sm font-semibold text-slate-800">{VACANCY_TYPE_LABELS[t]}</span>
                  <span className="block text-xs text-slate-500">{TYPE_HINT[t]}</span>
                </button>
              ))}
            </div>
          </Field>
          <Field label="Pay Rate" required error={errors.payRate} hint={`₹ ${PAY_RATE_UNIT[form.vacancyType]}${lock.published ? " · can only increase" : ""}. Checked against minimum wage at publish.`}>
            <div className="relative">
              <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <TextInput {...decimal("payRate")} className="pl-9" placeholder="0.00" />
            </div>
          </Field>
        </div>
      </CardShell>

      {/* SCHEDULE */}
      <CardShell title="Schedule" icon={CalendarDays}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Start Date" required error={errors.startDate} locked={locked("startDate")}>
            <TextInput type="date" {...text("startDate")} />
          </Field>
          <Field label="End Date" required error={errors.endDate} hint={lock.published ? "Can only be extended" : undefined}>
            <TextInput type="date" min={form.startDate || undefined} {...text("endDate")} />
          </Field>
          <Field label="Shift Start" required error={errors.shiftStartTime} locked={locked("shiftStartTime")}>
            <div className="relative">
              <Sun className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <TextInput type="time" {...text("shiftStartTime")} className="pl-9" />
            </div>
          </Field>
          <Field label="Shift End" required error={errors.shiftEndTime} locked={locked("shiftEndTime")} hint="An end before the start means the shift crosses midnight.">
            <div className="relative">
              <Moon className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <TextInput type="time" {...text("shiftEndTime")} className="pl-9" />
            </div>
          </Field>
          {visible("LUNCH_TERMS") && (
            <>
              <Field label="Lunch Duration (minutes)" required error={errors.lunchDurationMinutes} locked={locked("lunchDurationMinutes")}>
                <TextInput {...integer("lunchDurationMinutes", 3)} placeholder="30" />
              </Field>
              <div className="flex items-end pb-2">
                <Toggle checked={form.lunchPaid} onChange={(v) => update({ lunchPaid: v })} label="Lunch break is paid" disabled={dis("lunchPaid")} />
              </div>
            </>
          )}
          {visible("WEEK_OFF_DAYS") && (
            <Field label="Week-off Days" locked={locked("weekOffDays")} className="md:col-span-2">
              <div className="flex flex-wrap gap-2">
                {WEEK_DAYS.map((d) => {
                  const on = form.weekOffDays.includes(d);
                  return (
                    <button
                      type="button"
                      key={d}
                      disabled={dis("weekOffDays")}
                      onClick={() => update({ weekOffDays: on ? form.weekOffDays.filter((x) => x !== d) : [...form.weekOffDays, d] })}
                      className={`px-3 py-1.5 rounded-full text-sm border transition ${on ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"} disabled:opacity-60`}
                    >
                      {humanizeEnum(d).slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}
        </div>
      </CardShell>

      {/* PAY TERMS */}
      <CardShell title="Pay & Statutory Terms" icon={Banknote}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {visible("PAYOUT_FREQUENCY") && (
            <Field label="Payout Frequency" error={errors.payoutFrequency} locked={locked("payoutFrequency")}>
              <SelectInput
                value={form.payoutFrequency}
                onChange={(e) => update({ payoutFrequency: e.target.value })}
                options={PAYOUT_FREQUENCIES.map((p) => ({ value: p, label: humanizeEnum(p) }))}
                placeholder="Not set"
                disabled={dis("payoutFrequency")}
              />
            </Field>
          )}
          {visible("BONUS_PERCENT") && (
            <Field label="Bonus %" error={errors.bonusPercent} locked={locked("bonusPercent")} hint="If set (even 0), it must meet the statutory minimum at publish.">
              <TextInput {...decimal("bonusPercent", 6)} placeholder="e.g. 8.33" />
            </Field>
          )}
          {visible("EL_AMOUNT") && (
            <Field label="EL Amount (₹)" error={errors.elAmount} locked={locked("elAmount")}>
              <TextInput {...decimal("elAmount")} placeholder="0.00" />
            </Field>
          )}
          {visible("NIGHT_ALLOWANCE") && (
            <Field label="Night Allowance (₹)" error={errors.nightAllowanceAmount} locked={locked("nightAllowanceAmount")}>
              <TextInput {...decimal("nightAllowanceAmount")} placeholder="0.00" />
            </Field>
          )}
        </div>
        {visible("OVERTIME_TERMS") && (
          <div className="mt-6 rounded-xl border border-slate-200 p-4">
            <Toggle
              checked={form.overtimeAllowed}
              onChange={(v) => update({ overtimeAllowed: v })}
              label="Overtime allowed"
              hint="Overtime is paid only once a check-out runs past the grace window and the minimum hours."
              disabled={dis("overtimeAllowed")}
            />
            {form.overtimeAllowed && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
                <Field label="Rate Multiplier" required error={errors.overtimeRateMultiplier} locked={locked("overtimeRateMultiplier")}>
                  <div className="relative">
                    <Timer className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <TextInput {...decimal("overtimeRateMultiplier", 6)} className="pl-9" placeholder="1.50" />
                  </div>
                </Field>
                <Field label="Minimum Hours" required error={errors.overtimeMinimumHours} locked={locked("overtimeMinimumHours")}>
                  <TextInput {...integer("overtimeMinimumHours", 2)} placeholder="1" />
                </Field>
                <Field label="Overtime Base" required error={errors.overtimeBase} locked={locked("overtimeBase")}>
                  <SelectInput
                    value={form.overtimeBase}
                    onChange={(e) => update({ overtimeBase: e.target.value })}
                    options={WAGE_BASES.map((b) => ({ value: b, label: humanizeEnum(b) }))}
                    placeholder="Select"
                    error={errors.overtimeBase}
                    disabled={dis("overtimeBase")}
                  />
                </Field>
              </div>
            )}
          </div>
        )}
      </CardShell>

      {/* TRIAL & STAFFING */}
      <CardShell title="Trial, Staffing & Safety" icon={FlaskConical}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {visible("TRIAL_PERIOD") && (
            <>
              {salary ? (
                <Field label="Trial Period (days)" error={errors.trialPeriodDays} locked={locked("trialPeriodDays")} hint="Capped by the platform's TRIAL_MAX_DAYS_SALARY rate.">
                  <TextInput {...integer("trialPeriodDays", 3)} placeholder="None" />
                </Field>
              ) : (
                <Field label="Trial Period (hours)" error={errors.trialPeriodHours} locked={locked("trialPeriodHours")} hint="Capped by the platform's TRIAL_MAX_HOURS_OTHER rate.">
                  <TextInput {...integer("trialPeriodHours", 4)} placeholder="None" />
                </Field>
              )}
              <div className="flex items-end pb-2 md:col-span-2">
                <Toggle
                  checked={form.trialPeriodPaid}
                  onChange={(v) => update({ trialPeriodPaid: v })}
                  label="Trial is paid"
                  hint="Unpaid trial credits are held until the trial passes (released) or the worker leaves first (forfeited)."
                  disabled={dis("trialPeriodPaid")}
                />
              </div>
            </>
          )}
          <Field label="Minimum Worker Rating" error={errors.minimumRating} locked={locked("minimumRating")}>
            <TextInput {...decimal("minimumRating", 3)} placeholder="e.g. 3.5" />
          </Field>
          <div className="flex items-end pb-2">
            <Toggle checked={form.autoRefillEnabled} onChange={(v) => update({ autoRefillEnabled: v })} label="Auto-refill" hint="Flag the vacancy when a worker leaves" disabled={dis("autoRefillEnabled")} />
          </div>
          <div className="flex items-end pb-2">
            <Toggle checked={form.foodProvided} onChange={(v) => update({ foodProvided: v })} label="Food provided" disabled={dis("foodProvided")} />
          </div>
        </div>
        <div className={`mt-6 rounded-xl border p-4 ${nightShift && !form.transportSafetyConfirmed ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}>
          <Toggle
            checked={form.transportSafetyConfirmed}
            onChange={(v) => update({ transportSafetyConfirmed: v })}
            label="Transport safety confirmed"
            hint="Required before publishing any shift that overlaps 10 PM – 6 AM."
            disabled={dis("transportSafetyConfirmed")}
          />
          {nightShift && !form.transportSafetyConfirmed && (
            <p className="text-xs text-amber-700 mt-2 flex items-center gap-1">
              <AlertTriangle size={14} /> This shift overlaps the night window — publishing will be blocked until transport safety is confirmed.
            </p>
          )}
          {nightShift && form.transportSafetyConfirmed && (
            <p className="text-xs text-green-700 mt-2 flex items-center gap-1">
              <ShieldCheck size={14} /> Night shift with transport safety confirmed.
            </p>
          )}
        </div>
      </CardShell>

      {/* ACTIONS */}
      <motion.div variants={itemVariants} className="flex justify-end gap-4">
        <button type="button" onClick={() => navigate("/admin/vacancies")} disabled={submitting} className="border px-6 py-2 rounded-lg text-slate-600 bg-gray-50 hover:bg-gray-100">
          Cancel
        </button>
        <SubmitButton type="submit" busy={submitting} className="px-6">
          {submitting ? (isEdit ? "Updating..." : "Saving...") : isEdit ? "Update Vacancy" : "Save as Draft"}
        </SubmitButton>
      </motion.div>
      <p className="text-xs text-slate-400 flex items-center gap-1 justify-end">
        <Clock size={12} /> <MapPin size={12} /> Minimum wage, bonus floor and payroll-rate checks run when you publish, not here.
      </p>
    </motion.form>
  );
};

export default VacancyForm;
