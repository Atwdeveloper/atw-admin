// Vacancy business rules mirrored from docs/vacancy-api.md §3.2. The backend
// enforces all of these — the UI applies them up front so a locked field reads
// as locked instead of failing with a 422.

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
  "overtimeRateMultiplier",
  "overtimeMinimumHours",
  "overtimeBase",
  "payoutFrequency",
  "bonusPercent",
  "elAmount",
  "transportSafetyConfirmed",
];
export const TIER2_FIELDS = [
  "startDate",
  "trialPeriodDays",
  "trialPeriodHours",
  "trialPeriodPaid",
  "autoRefillEnabled",
  "minimumRating",
  "nightAllowanceAmount",
];

// Which form fields each vacancy-type field-config key controls.
export const FIELD_KEY_FIELDS = {
  OVERTIME_TERMS: ["overtimeAllowed", "overtimeRateMultiplier", "overtimeMinimumHours", "overtimeBase"],
  BONUS_PERCENT: ["bonusPercent"],
  EL_AMOUNT: ["elAmount"],
  PAYOUT_FREQUENCY: ["payoutFrequency"],
  NIGHT_ALLOWANCE: ["nightAllowanceAmount"],
  TRIAL_PERIOD: ["trialPeriodDays", "trialPeriodHours", "trialPeriodPaid"],
  WEEK_OFF_DAYS: ["weekOffDays"],
  LUNCH_TERMS: ["lunchDurationMinutes", "lunchPaid"],
};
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
  overtimeRateMultiplier: "",
  overtimeMinimumHours: "",
  overtimeBase: "",
  payoutFrequency: "",
  bonusPercent: "",
  elAmount: "",
  transportSafetyConfirmed: false,
  trialPeriodDays: "",
  trialPeriodHours: "",
  trialPeriodPaid: false,
  autoRefillEnabled: true,
  minimumRating: "",
  nightAllowanceAmount: "",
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
  overtimeRateMultiplier: str(v.overtimeRateMultiplier),
  overtimeMinimumHours: str(v.overtimeMinimumHours),
  overtimeBase: v.overtimeBase || "",
  payoutFrequency: v.payoutFrequency || "",
  bonusPercent: str(v.bonusPercent),
  elAmount: str(v.elAmount),
  transportSafetyConfirmed: !!v.transportSafetyConfirmed,
  trialPeriodDays: str(v.trialPeriodDays),
  trialPeriodHours: str(v.trialPeriodHours),
  trialPeriodPaid: !!v.trialPeriodPaid,
  autoRefillEnabled: !!v.autoRefillEnabled,
  minimumRating: str(v.minimumRating),
  nightAllowanceAmount: str(v.nightAllowanceAmount),
});

// A hidden field's defaultValue (a string) pre-filled into the form fields it controls.
export const applyFieldDefault = (form, fieldKey, defaultValue) => {
  if (defaultValue === null || defaultValue === undefined || defaultValue === "") return form;
  const d = String(defaultValue).trim();
  const bool = /^(true|yes|1)$/i.test(d);
  switch (fieldKey) {
    case "OVERTIME_TERMS":
      return { ...form, overtimeAllowed: bool };
    case "BONUS_PERCENT":
      return { ...form, bonusPercent: d };
    case "EL_AMOUNT":
      return { ...form, elAmount: d };
    case "PAYOUT_FREQUENCY":
      return { ...form, payoutFrequency: d.toUpperCase() };
    case "NIGHT_ALLOWANCE":
      return { ...form, nightAllowanceAmount: d };
    case "TRIAL_PERIOD":
      return form.vacancyType === "SALARY" ? { ...form, trialPeriodDays: d } : { ...form, trialPeriodHours: d };
    case "WEEK_OFF_DAYS":
      return { ...form, weekOffDays: d.split(/[,\s]+/).map((x) => x.toUpperCase()).filter(Boolean) };
    case "LUNCH_TERMS":
      return { ...form, lunchDurationMinutes: d.match(/\d+/)?.[0] || form.lunchDurationMinutes };
    default:
      return form;
  }
};

const toMin = (t) => {
  const [h, m] = (t || "0:0").split(":").map(Number);
  return h * 60 + m;
};
// Any overlap with the hardcoded 22:00–06:00 night window requires
// transportSafetyConfirmed before publish.
export const overlapsNightWindow = (start, end) => {
  if (!start || !end) return false;
  let s = toMin(start);
  let e = toMin(end);
  if (e <= s) e += 1440;
  for (let m = s; m < e; m += 1) {
    const t = m % 1440;
    if (t >= 1320 || t < 360) return true;
  }
  return false;
};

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

  if (form.overtimeAllowed) {
    if (form.overtimeRateMultiplier === "") e.overtimeRateMultiplier = "Required when overtime is allowed";
    else if (!decimalShape(form.overtimeRateMultiplier, 3, 2)) e.overtimeRateMultiplier = "Up to 3 digits and 2 decimals (e.g. 1.50)";
    if (form.overtimeMinimumHours === "") e.overtimeMinimumHours = "Required when overtime is allowed";
    else if (!isInt(form.overtimeMinimumHours)) e.overtimeMinimumHours = "Enter whole hours (0 or more)";
    if (!form.overtimeBase) e.overtimeBase = "Required when overtime is allowed";
  }
  if (form.bonusPercent !== "" && !decimalShape(form.bonusPercent, 3, 2)) e.bonusPercent = "Up to 3 digits and 2 decimals";
  if (form.elAmount !== "" && !decimalShape(form.elAmount, 8, 2)) e.elAmount = "Enter an amount with up to 2 decimals";
  if (form.nightAllowanceAmount !== "" && !decimalShape(form.nightAllowanceAmount, 8, 2)) e.nightAllowanceAmount = "Enter an amount with up to 2 decimals";
  if (form.minimumRating !== "" && (!/^\d(\.\d)?$/.test(form.minimumRating) || Number(form.minimumRating) > 9.9))
    e.minimumRating = "Between 0.0 and 9.9, one decimal";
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
export const buildVacancyPayload = (form, { isEdit }) => {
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
    overtimeAllowed: !!form.overtimeAllowed,
    overtimeRateMultiplier: form.overtimeAllowed ? numOrNull(form.overtimeRateMultiplier) : null,
    overtimeMinimumHours: form.overtimeAllowed ? numOrNull(form.overtimeMinimumHours) : null,
    overtimeBase: form.overtimeAllowed ? form.overtimeBase || null : null,
    payoutFrequency: form.payoutFrequency || null,
    bonusPercent: numOrNull(form.bonusPercent),
    elAmount: numOrNull(form.elAmount),
    transportSafetyConfirmed: !!form.transportSafetyConfirmed,
    trialPeriodDays: salary ? numOrNull(form.trialPeriodDays) : null,
    trialPeriodHours: salary ? null : numOrNull(form.trialPeriodHours),
    trialPeriodPaid: !!form.trialPeriodPaid,
    autoRefillEnabled: !!form.autoRefillEnabled,
    minimumRating: numOrNull(form.minimumRating),
    nightAllowanceAmount: numOrNull(form.nightAllowanceAmount),
  };
  if (!isEdit) body.companyId = form.companyId;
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
