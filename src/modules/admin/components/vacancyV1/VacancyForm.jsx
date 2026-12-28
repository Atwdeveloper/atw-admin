"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import Swal from "sweetalert2";
import {
  AlertTriangle,
  Banknote,
  Briefcase,
  CalendarDays,
  Clock,
  FlaskConical,
  IndianRupee,
  Lock,
  MapPin,
  Moon,
  ShieldCheck,
  Sun,
  Users,
} from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { containerVariants, itemVariants } from "../../../../common/utils/motionVariants";
import useUnsavedChangesWarning from "../../../../common/hooks/useUnsavedChangesWarning";
import { useDebounce } from "../../../../common/hooks/useDebounce";
import { getDesignationsAPI } from "../../../../api/adminV1/masterdataAPI";
import { getCompanyAddressesAPI } from "../../../../api/adminV1/companyAPI";
import {
  createVacancyAPI,
  getPayOptionsAPI,
  getVacancyTypeRulesAPI,
  previewVacancyCostAPI,
  updateVacancyAPI,
  VACANCY_TYPES,
  WEEK_DAYS,
} from "../../../../api/adminV1/vacancyAPI";
import { apiError } from "../../../../api/javaApi";
import { useGeoNames } from "../../adminhooks/useGeoNames";
import { describeCompanyAddress, addressTypeLabel } from "../../utils/companyUtils";
import {
  EMPTY_VACANCY_FORM,
  HIDDEN_PAY_KINDS,
  buildCostPreviewBody,
  buildVacancyPayload,
  fieldFromMessage,
  lockState,
  validateVacancy,
  vacancyToForm,
} from "../../utils/vacancyUtils";
import { PAY_RATE_UNIT, VACANCY_TYPE_LABELS, humanizeEnum } from "../../utils/engineMeta";
import QuotePanel from "./QuotePanel";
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
  const lock = useMemo(() => (isEdit ? lockState(vacancy) : { isLocked: () => false, published: false }), [isEdit, vacancy]);

  const [form, setForm] = useState(isEdit ? null : EMPTY_VACANCY_FORM);
  const [initial, setInitial] = useState(isEdit ? null : EMPTY_VACANCY_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [designations, setDesignations] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [payOptions, setPayOptions] = useState(null); // GET /pay-options for the chosen type
  const [typeRules, setTypeRules] = useState(null);
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [expected, setExpected] = useState({ workedShifts: "26", units: "1" });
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
    // Payout is fixed by the type and shown read-only: one cached read per session.
    getVacancyTypeRulesAPI()
      .then((rows) => setTypeRules(rows || []))
      .catch(() => setTypeRules(null));
  }, []);

  const companyId = form?.companyId;
  useEffect(() => {
    if (!companyId) return setAddresses([]);
    getCompanyAddressesAPI(companyId)
      .then((list) => setAddresses(Array.isArray(list) ? list : list?.content || []))
      .catch(() => setAddresses([]));
  }, [companyId]);

  // Pay options come from the Pay Structure in force for the chosen type.
  const vacancyType = form?.vacancyType;
  useEffect(() => {
    if (!vacancyType) return;
    let alive = true;
    setPayOptions(null);
    getPayOptionsAPI(vacancyType)
      .then((o) => alive && setPayOptions(o))
      .catch((e) => {
        if (alive) {
          setPayOptions(undefined);
          showApiError(e, "Could not load the pay options");
        }
      });
    return () => {
      alive = false;
    };
  }, [vacancyType]);
  // Until the options are known, assume the type offers overtime only if it is not Piece Rate.
  const overtimeOffered = payOptions ? !!payOptions.overtimeOffered : payOptions === undefined || vacancyType === "PIECE_RATE" ? false : undefined;

  // A type with no Overtime Pay can't allow overtime: keep the form value in step with what is sent.
  useEffect(() => {
    if (form && overtimeOffered === false && form.overtimeAllowed && !(isEdit && lock.isLocked("overtimeAllowed"))) setForm((p) => ({ ...p, overtimeAllowed: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overtimeOffered]);

  // Live cost: debounced, stale calls cancelled. Needs company, address, designation, pay rate and shift.
  const costBody = useMemo(
    () => (form ? buildCostPreviewBody(form, { overtimeOffered, expectedWorkedShifts: expected.workedShifts, expectedUnits: expected.units }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form, overtimeOffered, expected],
  );
  const debouncedBody = useDebounce(costBody, 600);
  const quoteSeq = useRef(0);
  useEffect(() => {
    if (!debouncedBody) {
      setQuote(null);
      setQuoteError(null);
      setQuoteLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    const seq = ++quoteSeq.current;
    setQuoteLoading(true);
    previewVacancyCostAPI(debouncedBody, { signal: controller.signal })
      .then((q) => {
        if (seq !== quoteSeq.current) return;
        setQuote(q);
        setQuoteError(null);
      })
      .catch((e) => {
        if (controller.signal.aborted || e?.code === "ERR_CANCELED" || seq !== quoteSeq.current) return;
        setQuote(null);
        const err = apiError(e);
        // One text per problem, field-less ones included.
        setQuoteError((err.fieldErrorList || []).length ? err.fieldErrorList.map((f) => f.message) : [err.message]);
      })
      .finally(() => {
        if (seq === quoteSeq.current) setQuoteLoading(false);
      });
    return () => controller.abort();
  }, [debouncedBody]);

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

  // The server decides what a night shift is (the dated NIGHT_SHIFT_WINDOW setting).
  const nightShift = !!quote?.nightShift;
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
      const body = buildVacancyPayload(form, { isEdit, overtimeOffered });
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
      // Entries with a field go under their input; the rest (and the full list) show in the dialog.
      // Only guess a field from the message when the server named none.
      if (!Object.keys(fe).length && (err.code === "BUSINESS_RULE_VIOLATION" || err.code === "VALIDATION_ERROR")) {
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
  const payout = (typeRules || []).find((r) => r.vacancyType === form.vacancyType)?.payoutFrequency;
  const pickOf = (componentId) => form.payValues.find((x) => x.componentId === componentId);
  const setPick = (opt, patch) => {
    const cur = pickOf(opt.componentId) || { componentId: opt.componentId, value: "", startsAfterHours: "" };
    const next = { ...cur, ...patch };
    // A blank value and no starts-after hours means "use the default": drop the pick.
    const others = form.payValues.filter((x) => x.componentId !== opt.componentId);
    update({ payValues: next.value === "" && next.startsAfterHours === "" ? others : [...others, next] });
  };
  const visibleOptions = (payOptions?.options || []).filter((o) => !HIDDEN_PAY_KINDS.includes(o.kind));
  const editableOptions = visibleOptions.filter((o) => o.editable || o.startsAfter?.editable);

  return (
    <motion.form onSubmit={handleSubmit} initial="hidden" animate="visible" variants={containerVariants} className="space-y-6 mt-4" noValidate>
      {isEdit && lock.published && (
        <Notice tone="info" icon={Lock}>
          <b>This vacancy is published.</b> Structural terms (location, designation, type, shift, lunch, week-offs, overtime, pay options, trial, transport)
          are locked forever. Pay rate and headcount can only increase, and the end date can only be extended.
          {lock.tier2 && " A worker has joined, so start date, auto-refill and minimum rating are locked too."}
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
          <Field label="Lunch Duration (minutes)" required error={errors.lunchDurationMinutes} locked={locked("lunchDurationMinutes")}>
            <TextInput {...integer("lunchDurationMinutes", 3)} placeholder="30" />
          </Field>
          <div className="flex items-end pb-2">
            <Toggle checked={form.lunchPaid} onChange={(v) => update({ lunchPaid: v })} label="Lunch break is paid" disabled={dis("lunchPaid")} />
          </div>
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
        </div>
      </CardShell>

      {/* PAY OPTIONS */}
      <CardShell title="Pay Options" icon={Banknote} right={payOptions ? <span className="text-xs font-normal text-slate-500">Pay Structure v{payOptions.versionNo} in force</span> : null}>
        <p className="text-sm text-slate-600 mb-4">
          The vacancy's pay comes from the {VACANCY_TYPE_LABELS[form.vacancyType]} Pay Structure. You only choose the values it leaves open; everything else is fixed and used as it is.
          {payout && <> <b>Payout: {humanizeEnum(payout)}</b> (set by the type).</>}
        </p>
        {payOptions === null ? (
          <p className="text-sm text-slate-500">Loading the pay options…</p>
        ) : editableOptions.length === 0 ? (
          <Notice tone="neutral">Every pay value of this type is fixed, so there is nothing to choose. The live cost shows what will be used.</Notice>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {editableOptions.map((o) => {
              const pick = pickOf(o.componentId);
              const idx = form.payValues.findIndex((x) => x.componentId === o.componentId);
              const range = o.lowerLimit != null && o.upperLimit != null ? ` (${o.lowerLimit} – ${o.upperLimit})` : "";
              const help = [o.paidWhen, o.baseText ? `on ${o.baseText}` : null, o.legalMinimum != null ? `legal minimum ${o.legalMinimum}` : null].filter(Boolean).join(" · ");
              return (
                <div key={o.componentId} className="space-y-3 rounded-xl border border-slate-200 p-3">
                  {o.editable && (
                    <Field label={`${o.name}${o.unitLabel ? ` — ${o.unitLabel}` : ""}${range}`} error={errors[`payValues[${idx}].value`]} hint={`${help ? `${help}. ` : ""}Default ${o.defaultValue}.`} locked={locked("payValues")}>
                      <TextInput
                        inputMode="decimal"
                        placeholder={String(o.defaultValue)}
                        value={pick?.value ?? ""}
                        disabled={dis("payValues")}
                        error={errors[`payValues[${idx}].value`]}
                        onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setPick(o, { value: e.target.value })}
                      />
                    </Field>
                  )}
                  {o.startsAfter?.editable && (
                    <Field
                      label={`${o.name} starts after (hours) (${o.startsAfter.lowerLimit} – ${o.startsAfter.upperLimit})`}
                      error={errors[`payValues[${idx}].startsAfterHours`]}
                      hint={`Default ${o.startsAfter.defaultHours} h.`}
                    >
                      <TextInput
                        inputMode="numeric"
                        placeholder={String(o.startsAfter.defaultHours)}
                        value={pick?.startsAfterHours ?? ""}
                        disabled={dis("payValues")}
                        error={errors[`payValues[${idx}].startsAfterHours`]}
                        // A pick needs a value: when only the hours are set, send the default value with them.
                        onChange={(e) => /^\d*$/.test(e.target.value) && setPick(o, { startsAfterHours: e.target.value, ...(pick?.value ? {} : { value: String(o.defaultValue) }) })}
                      />
                    </Field>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {overtimeOffered && (
          <div className="mt-6 rounded-xl border border-slate-200 p-4">
            <Toggle
              checked={form.overtimeAllowed}
              onChange={(v) => update({ overtimeAllowed: v })}
              label="Overtime allowed"
              hint={'Overtime is paid for approved minutes after the "starts after" hours.'}
              disabled={dis("overtimeAllowed")}
            />
            {errors.overtimeAllowed && <p className="text-xs text-red-600 mt-2">{errors.overtimeAllowed}</p>}
          </div>
        )}
        {overtimeOffered === false && <p className="text-xs text-slate-400 mt-4">{VACANCY_TYPE_LABELS[form.vacancyType]} vacancies don't offer overtime.</p>}
      </CardShell>

      {/* LIVE COST */}
      <CardShell title="Cost (live)" icon={IndianRupee} right={quoteLoading ? <span className="text-xs font-normal text-slate-400">Updating…</span> : null}>
        {salary && (
          <div className="max-w-xs mb-4">
            <Field label="Expected worked shifts in the month" hint="Shapes the quote only (0 – 31).">
              <TextInput inputMode="numeric" value={expected.workedShifts} onChange={(e) => /^\d{0,2}$/.test(e.target.value) && setExpected((p) => ({ ...p, workedShifts: e.target.value }))} />
            </Field>
          </div>
        )}
        {form.vacancyType === "PIECE_RATE" && (
          <div className="max-w-xs mb-4">
            <Field label="Expected units" hint="Shapes the quote only.">
              <TextInput inputMode="decimal" value={expected.units} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setExpected((p) => ({ ...p, units: e.target.value }))} />
            </Field>
          </div>
        )}
        {!costBody ? (
          <p className="text-sm text-slate-500">Pick the company, address and designation, and enter the pay rate and shift, to see the cost.</p>
        ) : quoteError ? (
          <Notice tone="danger" icon={AlertTriangle}>
            <ul className="list-disc pl-5 space-y-0.5">
              {quoteError.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </Notice>
        ) : quote ? (
          <QuotePanel quote={quote} />
        ) : (
          <p className="text-sm text-slate-500">Calculating…</p>
        )}
      </CardShell>

      {/* TRIAL & STAFFING */}
      <CardShell title="Trial, Staffing & Safety" icon={FlaskConical}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {salary ? (
            <Field label="Trial Period (days)" error={errors.trialPeriodDays} locked={locked("trialPeriodDays")} hint='Capped by the Payroll Setting "Trial max days (Salary)". Checked on save and again at publish.'>
              <TextInput {...integer("trialPeriodDays", 3)} placeholder="None" />
            </Field>
          ) : (
            <Field label="Trial Period (hours)" error={errors.trialPeriodHours} locked={locked("trialPeriodHours")} hint='Capped by the Payroll Setting "Trial max hours (others)". Checked on save and again at publish.'>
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
            hint="Required before publishing a shift that overlaps the night window set in Payroll Settings."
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
        <Clock size={12} /> <MapPin size={12} /> The cost above shows what would stop a publish while you edit; the checks run again when you publish.
      </p>
    </motion.form>
  );
};

export default VacancyForm;
