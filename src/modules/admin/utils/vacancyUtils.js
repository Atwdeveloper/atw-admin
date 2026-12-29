// Vacancy business rules mirrored from docs/vacancy-api.md §3.2. The backend
// enforces all of these — the UI applies them up front so a locked field reads
// as locked instead of failing with a 422.

// Tier 1 locks the instant the vacancy is published; Tier 2 once a worker has joined.
// Backend source: docs/vacancy-api.md §3.2 (the trial moved to Tier 1 in step 1g).
export const TIER1_FIELDS = [
  "designationId",
  "companyAddressId",
  "vacancyType",
  "shiftStartTime",
  "shiftEndTime",
  "lunchDurationMinutes",
  "lunchPaid",
  "foodProvided",
  "weekOffDays",
  "overtimeAllowed",
  "payValues",
  "transportSafetyConfirmed",
  "trialPeriodDays",
  "trialPeriodHours",
  "trialPeriodPaid",
];
export const TIER2_FIELDS = ["startDate", "autoRefillEnabled", "minimumRating"];

// Festival Pay is hidden on the vacancy form (decided 23 Dec): its multiplier belongs to the
// company's festival calendar (Phase 2). It is left out of payValues, so the default applies.
export const HIDDEN_PAY_KINDS = ["FESTIVAL_PAY"];

// Lock state for the edit screen.
export const lockState = (vacancy) => {
  const published = vacancy?.status && vacancy.status !== "DRAFT";
  const joined = published && !!vacancy?.firstApplicantAt;
  return {
    published,
    tier1: published,
    tier2: joined,
    isLocked: (field) => (TIER1_FIELDS.includes(field) && published) || (TIER2_FIELDS.includes(field) && joined),
  };
};

export const EMPTY_VACANCY_FORM = {
  companyId: "",
  companyAddressId: "",
  designationId: "",
  vacancyType: "DAILY",
  headcountRequired: "",
  payRate: "",
  startDate: "",
  endDate: "",
  shiftStartTime: "09:00",
  shiftEndTime: "18:00",
  lunchDurationMinutes: "30",
  lunchPaid: false,
  foodProvided: false,
  weekOffDays: [],
  overtimeAllowed: false,
  // The company's picks: [{ componentId, value, startsAfterHours }] — strings while editing.
  payValues: [],
  transportSafetyConfirmed: false,
  trialPeriodDays: "",
  trialPeriodHours: "",
  trialPeriodPaid: false,
  autoRefillEnabled: true,
  minimumRating: "",
};

const str = (v) => (v === null || v === undefined ? "" : String(v));
const hhmm = (t) => (t ? t.slice(0, 5) : "");

export const vacancyToForm = (v) => ({
  companyId: v.company?.id || "",
  companyAddressId: v.companyAddressId || "",
  designationId: v.designation?.id || "",
  vacancyType: v.vacancyType,
  headcountRequired: str(v.headcountRequired),
  payRate: str(v.payRate),
  startDate: v.startDate || "",
  endDate: v.endDate || "",
  shiftStartTime: hhmm(v.shiftStartTime),
  shiftEndTime: hhmm(v.shiftEndTime),
  lunchDurationMinutes: str(v.lunchDurationMinutes),
  lunchPaid: !!v.lunchPaid,
  foodProvided: !!v.foodProvided,
  weekOffDays: v.weekOffDays || [],
  overtimeAllowed: !!v.overtimeAllowed,
  // An edit replaces the whole set: keep the vacancy's current picks.
  payValues: (v.payValues || []).map((p) => ({ componentId: p.componentId, value: str(p.value), startsAfterHours: str(p.startsAfterHours) })),
  transportSafetyConfirmed: !!v.transportSafetyConfirmed,
  trialPeriodDays: str(v.trialPeriodDays),
  trialPeriodHours: str(v.trialPeriodHours),
  trialPeriodPaid: !!v.trialPeriodPaid,
  autoRefillEnabled: !!v.autoRefillEnabled,
  minimumRating: str(v.minimumRating),
});

// Digit-shape checks matching the backend's @Digits constraints.
const decimalShape = (v, intDigits, fracDigits) => new RegExp(`^\\d{1,${intDigits}}(\\.\\d{1,${fracDigits}})?$`).test(String(v));
const isInt = (v) => /^\d+$/.test(String(v));

export const validateVacancy = (form, { isEdit, original }) => {
  const e = {};
  const lock = isEdit ? lockState(original) : { published: false };
  if (!isEdit) {
    if (!form.companyId) e.companyId = "Company is required";
  }
  if (!form.companyAddressId) e.companyAddressId = "Work location is required";
  if (!form.designationId) e.designationId = "Designation is required";
  if (!form.vacancyType) e.vacancyType = "Vacancy type is required";

  if (!form.headcountRequired) e.headcountRequired = "Headcount is required";
  else if (!isInt(form.headcountRequired) || Number(form.headcountRequired) < 1) e.headcountRequired = "Enter a whole number of at least 1";

  if (form.payRate === "") e.payRate = "Pay rate is required";
  else if (!decimalShape(form.payRate, 8, 2) || Number(form.payRate) < 0.01) e.payRate = "Enter an amount ≥ 0.01 with up to 2 decimals";

  if (!form.startDate) e.startDate = "Start date is required";
  if (!form.endDate) e.endDate = "End date is required";
  else if (form.startDate && form.endDate < form.startDate) e.endDate = "End date can't be before the start date";

  if (!form.shiftStartTime) e.shiftStartTime = "Shift start is required";
  if (!form.shiftEndTime) e.shiftEndTime = "Shift end is required";
  else if (form.shiftStartTime && form.shiftStartTime === form.shiftEndTime) e.shiftEndTime = "Shift end must differ from shift start";

  if (form.lunchDurationMinutes === "" || !isInt(form.lunchDurationMinutes)) e.lunchDurationMinutes = "Enter lunch minutes (0 or more)";

  if (form.minimumRating !== "" && (!/^\d(\.\d)?$/.test(form.minimumRating) || Number(form.minimumRating) > 9.9))
    e.minimumRating = "Between 0.0 and 9.9, one decimal";
  // Pay picks: the server checks them against the Pay Structure; this is only the digit shape.
  (form.payValues || []).forEach((p, i) => {
    if (p.value === "" || !decimalShape(p.value, 10, 4)) e[`payValues[${i}].value`] = "Enter a number with up to 4 decimals";
    if (p.startsAfterHours !== "" && !isInt(p.startsAfterHours)) e[`payValues[${i}].startsAfterHours`] = "Whole hours";
  });
  if (form.vacancyType === "SALARY" && form.trialPeriodDays !== "" && !isInt(form.trialPeriodDays)) e.trialPeriodDays = "Enter whole days";
  if (form.vacancyType !== "SALARY" && form.trialPeriodHours !== "" && !isInt(form.trialPeriodHours)) e.trialPeriodHours = "Enter whole hours";

  // Directional rules once published; headcount floor in every status.
  if (isEdit && original) {
    const filled = original.headcountFilled || 0;
    if (!e.headcountRequired && Number(form.headcountRequired) < filled)
      e.headcountRequired = `Can't be lower than the ${filled} worker(s) already assigned`;
    if (lock.published) {
      if (!e.payRate && Number(form.payRate) < Number(original.payRate)) e.payRate = `Published: pay rate can only increase (current ${original.payRate})`;
      if (!e.headcountRequired && Number(form.headcountRequired) < original.headcountRequired)
        e.headcountRequired = `Published: headcount can only increase (current ${original.headcountRequired})`;
      if (!e.endDate && form.endDate < original.endDate) e.endDate = `Published: end date can only be extended (current ${original.endDate})`;
    }
  }
  return e;
};

const numOrNull = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
const time = (t) => (t && t.length === 5 ? `${t}:00` : t);

// The full request body (create and update share it; update drops companyId).
// opts.overtimeOffered === false (the type has no Overtime Pay) forces overtimeAllowed: false —
// true would get a 422. Never send the removed pay fields or payoutFrequency: the server drops
// them silently and sets payout from the type.
export const buildVacancyPayload = (form, { isEdit, overtimeOffered } = {}) => {
  const salary = form.vacancyType === "SALARY";
  const body = {
    companyAddressId: form.companyAddressId,
    designationId: form.designationId,
    vacancyType: form.vacancyType,
    headcountRequired: Number(form.headcountRequired),
    payRate: Number(form.payRate),
    startDate: form.startDate,
    endDate: form.endDate,
    shiftStartTime: time(form.shiftStartTime),
    shiftEndTime: time(form.shiftEndTime),
    lunchDurationMinutes: Number(form.lunchDurationMinutes || 0),
    lunchPaid: !!form.lunchPaid,
    foodProvided: !!form.foodProvided,
    weekOffDays: form.weekOffDays || [],
    overtimeAllowed: overtimeOffered === false ? false : !!form.overtimeAllowed,
    payValues: payValuesBody(form.payValues),
    transportSafetyConfirmed: !!form.transportSafetyConfirmed,
    trialPeriodDays: salary ? numOrNull(form.trialPeriodDays) : null,
    trialPeriodHours: salary ? null : numOrNull(form.trialPeriodHours),
    trialPeriodPaid: !!form.trialPeriodPaid,
    autoRefillEnabled: !!form.autoRefillEnabled,
    minimumRating: numOrNull(form.minimumRating),
  };
  if (!isEdit) body.companyId = form.companyId;
  return body;
};

// payValues as the API wants them (at most 50): numbers, startsAfterHours only when set.
export const payValuesBody = (picks) =>
  (picks || []).map((p) => ({
    componentId: p.componentId,
    value: Number(p.value),
    ...(p.startsAfterHours !== "" && p.startsAfterHours != null ? { startsAfterHours: Number(p.startsAfterHours) } : {}),
  }));

// The body of POST /admin/payroll/cost-preview, or null while a required input is missing
// (the endpoint needs company, address, designation, pay rate and shift).
export const buildCostPreviewBody = (form, { overtimeOffered, expectedWorkedShifts, expectedUnits } = {}) => {
  if (!form.companyId || !form.companyAddressId || !form.designationId || !form.shiftStartTime || !form.shiftEndTime) return null;
  if (form.payRate === "" || !/^\d{1,8}(\.\d{1,2})?$/.test(String(form.payRate)) || Number(form.payRate) < 0.01) return null;
  if ((form.payValues || []).some((p) => p.value === "" || !/^\d{1,10}(\.\d{1,4})?$/.test(String(p.value)))) return null;
  const body = {
    vacancyType: form.vacancyType,
    companyId: form.companyId,
    companyAddressId: form.companyAddressId,
    designationId: form.designationId,
    payRate: Number(form.payRate),
    shiftStartTime: time(form.shiftStartTime),
    shiftEndTime: time(form.shiftEndTime),
    // Always send these three, 0 and false included: a missing one is a 400 with no field named.
    lunchDurationMinutes: Number(form.lunchDurationMinutes || 0),
    lunchPaid: !!form.lunchPaid,
    weekOffDays: form.weekOffDays || [],
    overtimeAllowed: overtimeOffered === false ? false : !!form.overtimeAllowed,
    payValues: payValuesBody(form.payValues),
  };
  if (form.vacancyType === "SALARY" && expectedWorkedShifts !== "" && expectedWorkedShifts != null) body.expectedWorkedShifts = Number(expectedWorkedShifts);
  if (form.vacancyType === "PIECE_RATE" && expectedUnits !== "" && expectedUnits != null) body.expectedUnits = Number(expectedUnits);
  return body;
};

// Maps a backend 422 message back to the field it names ("'vacancyType' cannot ...").
export const fieldFromMessage = (message = "") => {
  const quoted = message.match(/'([a-zA-Z]+)'/)?.[1];
  if (quoted) return quoted;
  if (/trial/i.test(message)) return "trialPeriodDays";
  if (/headcount/i.test(message)) return "headcountRequired";
  if (/pay rate|payRate/i.test(message)) return "payRate";
  if (/end ?date/i.test(message)) return "endDate";
  return null;
};

// Field-group labels for the Field Config page.
export const FIELD_KEY_LABELS = {
  OVERTIME_TERMS: "Overtime terms",
  BONUS_PERCENT: "Bonus %",
  EL_AMOUNT: "EL amount",
  PAYOUT_FREQUENCY: "Payout frequency",
  NIGHT_ALLOWANCE: "Night allowance",
  TRIAL_PERIOD: "Trial period",
  WEEK_OFF_DAYS: "Week-off days",
  LUNCH_TERMS: "Lunch terms",
};
