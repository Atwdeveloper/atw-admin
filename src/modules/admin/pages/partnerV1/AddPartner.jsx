"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, BadgeCheck, CheckCircle2, ChevronRight, Fingerprint, KeyRound, Lock, MapPin, Home, PencilLine, Send, Smartphone, UserPlus } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { itemVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { apiError } from "../../../../api/javaApi";
import { createPartnerAPI, partnerIntakeAPI } from "../../../../api/adminV1/partnerAPI";
import { AccessDenied, Card, Field, FieldError, Notice, PageShell, PrimaryButton, Segmented, SelectInput, SubmitButton, TextInput, ListHeader, showApiError, toast } from "../../components/engine/ui";
import AddressFields from "../../components/partner/AddressFields";
import {
  AADHAAR_REGEX,
  EMAIL_REGEX,
  EMPTY_ADDRESS,
  GENDER_OPTIONS,
  MOBILE_REGEX,
  PARTNER_PAN_REGEX,
  addressBody,
  cleanAadhaar,
  formatAadhaar,
  isAdult,
  validateAddress,
} from "../../utils/partnerUtils";

const PERM = "partner";

// { "permanentAddress.pincode": "x", ... } -> { pincode: "x" } for one address block.
const sub = (errors, prefix) =>
  Object.fromEntries(Object.entries(errors).filter(([k]) => k.startsWith(`${prefix}.`)).map(([k, v]) => [k.slice(prefix.length + 1), v]));
const withPrefix = (errs, prefix) => Object.fromEntries(Object.entries(errs).map(([k, v]) => [`${prefix}.${k}`, v]));

// UIDAI's "care of" text looks like "S/O: Ramesh" — the admin can still edit what we pre-fill.
const cleanCareOf = (v) => String(v || "").replace(/^\s*[SDWC]\s*\/\s*O\s*[:,-]?\s*/i, "").trim();

// ---- Fields both ways share -----------------------------------------------------------------
const SharedFields = ({ form, set, errors, setAddress, showCurrent, setShowCurrent, ekyc }) => (
  <>
    <Card title="Personal details" icon={<BadgeCheck size={18} className="text-blue-600" />} className="mb-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {ekyc ? (
          <>
            <Field label="Full name" locked hint="As on Aadhaar (UIDAI). Can be edited later from the profile.">
              <TextInput value={ekyc.fullName} disabled readOnly />
            </Field>
            <Field label="Date of birth" locked>
              <TextInput value={ekyc.dateOfBirth} disabled readOnly />
            </Field>
            <Field label="Mobile number" locked hint="Verified by SMS code.">
              <TextInput value={ekyc.mobileNumber} disabled readOnly />
            </Field>
            <Field label="Aadhaar" locked hint="Verified with the live Aadhaar OTP check.">
              <TextInput value={ekyc.aadhaar} disabled readOnly />
            </Field>
          </>
        ) : (
          <>
            <Field label="Full name" required error={errors.fullName}>
              <TextInput value={form.fullName} maxLength={150} error={errors.fullName} onChange={(e) => set({ fullName: e.target.value })} placeholder="As on Aadhaar" />
            </Field>
            <Field label="Date of birth" required error={errors.dateOfBirth} hint="The partner must be 18 or older.">
              <TextInput type="date" value={form.dateOfBirth} max={new Date().toISOString().slice(0, 10)} error={errors.dateOfBirth} onChange={(e) => set({ dateOfBirth: e.target.value })} />
            </Field>
            <Field label="Mobile number" required error={errors.mobileNumber} hint="10 digits, no +91. Must not belong to another live partner.">
              <TextInput value={form.mobileNumber} inputMode="numeric" maxLength={10} error={errors.mobileNumber} onChange={(e) => set({ mobileNumber: e.target.value.replace(/\D/g, "") })} placeholder="9876543210" />
            </Field>
          </>
        )}
        <Field label="Gender" required error={errors.gender}>
          <SelectInput value={form.gender} error={errors.gender} placeholder="Select gender" options={GENDER_OPTIONS} onChange={(e) => set({ gender: e.target.value })} />
        </Field>
        <Field label="Father's name" error={errors.fatherName}>
          <TextInput value={form.fatherName} maxLength={150} error={errors.fatherName} onChange={(e) => set({ fatherName: e.target.value })} />
        </Field>
        <Field label="Email" error={errors.email} hint="Optional.">
          <TextInput type="email" value={form.email} maxLength={320} error={errors.email} onChange={(e) => set({ email: e.target.value })} placeholder="name@example.com" />
        </Field>
        <Field label="Work experience (years)" error={errors.workExperienceYears} hint="Whole years, 0–70. Optional.">
          <TextInput inputMode="numeric" value={form.workExperienceYears} maxLength={2} error={errors.workExperienceYears} onChange={(e) => set({ workExperienceYears: e.target.value.replace(/\D/g, "") })} />
        </Field>
      </div>
    </Card>

    <Card title="Identity numbers" icon={<Fingerprint size={18} className="text-blue-600" />} className="mb-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {!ekyc && (
          <Field label="Aadhaar number" required error={errors.aadhaarNumber} hint="12 digits. Stored encrypted; one Aadhaar = one partner, forever.">
            <TextInput value={form.aadhaarNumber} inputMode="numeric" error={errors.aadhaarNumber} onChange={(e) => set({ aadhaarNumber: formatAadhaar(e.target.value) })} placeholder="2345 6789 0123" />
          </Field>
        )}
        <Field label="PAN" required error={errors.panNumber} hint="An individual's PAN — the 4th letter is P (e.g. ABCPE1234F).">
          <TextInput value={form.panNumber} maxLength={10} error={errors.panNumber} onChange={(e) => set({ panNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} placeholder="ABCPE1234F" />
        </Field>
      </div>
      <p className="text-xs text-slate-500 mt-3">Another admin with the “verify” permission confirms these numbers before the partner can be approved.</p>
    </Card>

    <Card title="Permanent address" icon={<Home size={18} className="text-blue-600" />} className="mb-4" right={<span className="text-xs text-slate-500">Optional — can be added later</span>}>
      <AddressFields value={form.permanentAddress} onChange={(v) => setAddress("permanentAddress", v)} errors={sub(errors, "permanentAddress")} required={false} />
    </Card>

    <Card
      title="Current address"
      icon={<MapPin size={18} className="text-blue-600" />}
      className="mb-4"
      right={
        <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
          <input type="checkbox" checked={showCurrent} onChange={(e) => setShowCurrent(e.target.checked)} /> Different from permanent
        </label>
      }
    >
      {showCurrent ? (
        <AddressFields value={form.currentAddress} onChange={(v) => setAddress("currentAddress", v)} errors={sub(errors, "currentAddress")} required={false} />
      ) : (
        <p className="text-sm text-slate-500">Not added. Tick the box above to add a separate current address.</p>
      )}
    </Card>
  </>
);

// ---- Validation -------------------------------------------------------------------------------------
const validateShared = (form, showCurrent, { ekyc }) => {
  const e = {};
  if (!ekyc) {
    if (!form.fullName.trim()) e.fullName = "Full name is required";
    if (!form.dateOfBirth) e.dateOfBirth = "Date of birth is required";
    else if (!isAdult(form.dateOfBirth)) e.dateOfBirth = "The partner must be 18 or older";
    if (!MOBILE_REGEX.test(form.mobileNumber)) e.mobileNumber = "Enter a 10-digit mobile number starting with 6–9";
    if (!AADHAAR_REGEX.test(cleanAadhaar(form.aadhaarNumber))) e.aadhaarNumber = "Aadhaar must be 12 digits";
  }
  if (!form.gender) e.gender = "Select a gender";
  if (form.email.trim() && !EMAIL_REGEX.test(form.email.trim())) e.email = "Enter a valid email";
  if (form.workExperienceYears !== "" && Number(form.workExperienceYears) > 70) e.workExperienceYears = "Between 0 and 70";
  if (!PARTNER_PAN_REGEX.test(form.panNumber)) e.panNumber = "Enter an individual's PAN (4th letter P), e.g. ABCPE1234F";
  Object.assign(e, withPrefix(validateAddress(form.permanentAddress), "permanentAddress"));
  if (showCurrent) Object.assign(e, withPrefix(validateAddress(form.currentAddress), "currentAddress"));
  return e;
};

const EMPTY_FORM = {
  fullName: "",
  dateOfBirth: "",
  gender: "",
  fatherName: "",
  mobileNumber: "",
  email: "",
  workExperienceYears: "",
  aadhaarNumber: "",
  panNumber: "",
  permanentAddress: { ...EMPTY_ADDRESS },
  currentAddress: { ...EMPTY_ADDRESS },
};

const commonBody = (form, showCurrent) => ({
  gender: form.gender,
  fatherName: form.fatherName.trim() || undefined,
  email: form.email.trim() || undefined,
  workExperienceYears: form.workExperienceYears === "" ? undefined : Number(form.workExperienceYears),
  panNumber: form.panNumber,
  permanentAddress: addressBody(form.permanentAddress),
  currentAddress: showCurrent ? addressBody(form.currentAddress) : undefined,
});

// ---- Way 1: manual -----------------------------------------------------------------------------------
const ManualForm = ({ onDone }) => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [showCurrent, setShowCurrent] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (patch) => {
    setForm((p) => ({ ...p, ...patch }));
    setErrors((p) => {
      const n = { ...p };
      Object.keys(patch).forEach((k) => delete n[k]);
      return n;
    });
  };
  const setAddress = (key, v) => {
    setForm((p) => ({ ...p, [key]: v }));
    setErrors((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith(`${key}.`))));
  };

  const submit = async () => {
    const e = validateShared(form, showCurrent, {});
    setErrors(e);
    if (Object.keys(e).length) return toast("Please fix the highlighted fields", "error");
    setBusy(true);
    try {
      const partner = await createPartnerAPI({
        fullName: form.fullName.trim(),
        dateOfBirth: form.dateOfBirth,
        mobileNumber: form.mobileNumber,
        aadhaarNumber: cleanAadhaar(form.aadhaarNumber),
        ...commonBody(form, showCurrent),
      });
      onDone(partner);
    } catch (err) {
      const apiErr = apiError(err);
      if (Object.keys(apiErr.fieldErrors).length) setErrors((p) => ({ ...p, ...apiErr.fieldErrors }));
      showApiError(err, "Could not register the partner");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SharedFields form={form} set={set} errors={errors} setAddress={setAddress} showCurrent={showCurrent} setShowCurrent={setShowCurrent} />
      <div className="flex justify-end">
        <SubmitButton busy={busy} icon={UserPlus} onClick={submit}>
          Register partner
        </SubmitButton>
      </div>
    </>
  );
};

// ---- Way 2: SMS code + Aadhaar e-KYC -------------------------------------------------------------------
const STEPS = [
  { key: 1, label: "Verify mobile", icon: Smartphone },
  { key: 2, label: "Aadhaar e-KYC", icon: Fingerprint },
  { key: 3, label: "Complete details", icon: PencilLine },
];

const EkycWizard = ({ onDone }) => {
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  // step 1
  const [mobile, setMobile] = useState("");
  const [otpId, setOtpId] = useState(null);
  const [smsCode, setSmsCode] = useState("");
  const [mobileOtpId, setMobileOtpId] = useState(null); // verified proof
  // step 2
  const [aadhaar, setAadhaar] = useState("");
  const [consent, setConsent] = useState(false);
  const [verificationId, setVerificationId] = useState(null);
  const [aadhaarOtp, setAadhaarOtp] = useState("");
  const [proofAadhaarId, setProofAadhaarId] = useState(null); // verified proof
  const [ekyc, setEkyc] = useState(null);
  // step 3
  const [form, setForm] = useState(EMPTY_FORM);
  const [showCurrent, setShowCurrent] = useState(false);
  const [errors, setErrors] = useState({});
  const [fieldError, setFieldError] = useState({});

  const run = async (fn, errTitle) => {
    setBusy(true);
    try {
      return await fn();
    } catch (err) {
      showApiError(err, errTitle);
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const sendSms = async () => {
    if (!MOBILE_REGEX.test(mobile)) return setFieldError({ mobile: "Enter a 10-digit mobile number starting with 6–9" });
    setFieldError({});
    const res = await run(() => partnerIntakeAPI.sendMobileOtp(mobile), "Could not send the SMS code");
    if (res) {
      setOtpId(res.otpId);
      setSmsCode("");
      toast("SMS code sent");
    }
  };

  const verifySms = async () => {
    if (!/^\d{6}$/.test(smsCode)) return setFieldError({ smsCode: "Enter the 6-digit code" });
    setFieldError({});
    const ok = await run(async () => {
      await partnerIntakeAPI.verifyMobileOtp(otpId, smsCode);
      return true;
    }, "Could not verify the code");
    if (ok) {
      setMobileOtpId(otpId);
      setStep(2);
    }
  };

  const sendAadhaarOtp = async () => {
    const digits = cleanAadhaar(aadhaar);
    if (!AADHAAR_REGEX.test(digits)) return setFieldError({ aadhaar: "Aadhaar must be 12 digits" });
    if (!consent) return setFieldError({ consent: "The partner's consent is required for the e-KYC check" });
    setFieldError({});
    const res = await run(() => partnerIntakeAPI.sendAadhaarOtp(digits, true), "Could not send the Aadhaar OTP");
    if (res) {
      setVerificationId(res.verificationId);
      setAadhaarOtp("");
      toast("OTP sent to the mobile linked with this Aadhaar");
    }
  };

  const verifyAadhaarOtp = async () => {
    if (!aadhaarOtp.trim()) return setFieldError({ aadhaarOtp: "Enter the OTP" });
    setFieldError({});
    const data = await run(() => partnerIntakeAPI.verifyAadhaarOtp(verificationId, aadhaarOtp.trim()), "Aadhaar verification failed");
    if (data) {
      setProofAadhaarId(data.verificationId || verificationId);
      setEkyc({ fullName: data.fullName, dateOfBirth: data.dateOfBirth, mobileNumber: mobile, aadhaar: `XXXX XXXX ${cleanAadhaar(aadhaar).slice(-4)}` });
      setForm((p) => ({
        ...p,
        gender: data.gender || data.genderAsProvided || p.gender,
        fatherName: cleanCareOf(data.fatherName),
        permanentAddress: {
          line1: data.addressLine1 || "",
          line2: "",
          stateId: data.stateId || "",
          cityId: data.cityId || "",
          pincode: data.pincode || "",
        },
      }));
      setStep(3);
    }
  };

  const set = (patch) => {
    setForm((p) => ({ ...p, ...patch }));
    setErrors((p) => {
      const n = { ...p };
      Object.keys(patch).forEach((k) => delete n[k]);
      return n;
    });
  };
  const setAddress = (key, v) => {
    setForm((p) => ({ ...p, [key]: v }));
    setErrors((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith(`${key}.`))));
  };

  const register = async () => {
    const e = validateShared(form, showCurrent, { ekyc: true });
    setErrors(e);
    if (Object.keys(e).length) return toast("Please fix the highlighted fields", "error");
    setBusy(true);
    try {
      const partner = await partnerIntakeAPI.register({
        mobileOtpId,
        aadhaarVerificationId: proofAadhaarId,
        ...commonBody(form, showCurrent),
      });
      onDone(partner);
    } catch (err) {
      const apiErr = apiError(err);
      if (Object.keys(apiErr.fieldErrors).length) setErrors((p) => ({ ...p, ...apiErr.fieldErrors }));
      showApiError(err, "Could not register the partner");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {STEPS.map(({ key, label, icon: Icon }, i) => (
          <div key={key} className="flex items-center gap-2">
            <span
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium border ${
                step === key ? "bg-blue-600 text-white border-blue-600" : step > key ? "bg-green-50 text-green-700 border-green-200" : "bg-white text-gray-500 border-gray-200"
              }`}
            >
              {step > key ? <CheckCircle2 size={14} /> : <Icon size={14} />} {key}. {label}
            </span>
            {i < STEPS.length - 1 && <ChevronRight size={14} className="text-gray-300" />}
          </div>
        ))}
      </div>

      {step === 1 && (
        <Card title="Verify the partner's mobile number" icon={<Smartphone size={18} className="text-blue-600" />}>
          <div className="max-w-md space-y-4">
            <Field label="Mobile number" required error={fieldError.mobile} hint="An SMS code is sent here. It expires in 10 minutes.">
              <div className="flex gap-2">
                <TextInput value={mobile} inputMode="numeric" maxLength={10} disabled={!!otpId && busy} error={fieldError.mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, ""))} placeholder="9876543210" />
                <SubmitButton busy={busy && !otpId} icon={Send} onClick={sendSms} className="shrink-0 w-32">
                  {otpId ? "Resend" : "Send code"}
                </SubmitButton>
              </div>
            </Field>
            {otpId && (
              <Field label="SMS code" required error={fieldError.smsCode} hint="6 digits. At most 5 tries.">
                <div className="flex gap-2">
                  <TextInput value={smsCode} inputMode="numeric" maxLength={6} error={fieldError.smsCode} onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, ""))} placeholder="482913" />
                  <SubmitButton busy={busy} icon={KeyRound} onClick={verifySms} className="shrink-0 w-32">
                    Verify
                  </SubmitButton>
                </div>
              </Field>
            )}
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card title="Aadhaar e-KYC" icon={<Fingerprint size={18} className="text-blue-600" />}>
          <div className="max-w-md space-y-4">
            <Notice tone="success" icon={CheckCircle2}>
              Mobile {mobile} verified.
            </Notice>
            <Field label="Aadhaar number" required error={fieldError.aadhaar} hint="An OTP goes to the mobile linked with this Aadhaar. Name and date of birth are then read from UIDAI and locked.">
              <TextInput value={aadhaar} inputMode="numeric" disabled={!!verificationId && busy} error={fieldError.aadhaar} onChange={(e) => setAadhaar(formatAadhaar(e.target.value))} placeholder="3456 7890 1234" />
            </Field>
            <div>
              <label className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>The partner has agreed to this Aadhaar e-KYC check (their consent time and IP are recorded).</span>
              </label>
              <FieldError message={fieldError.consent} />
            </div>
            <SubmitButton busy={busy && !verificationId} icon={Send} onClick={sendAadhaarOtp}>
              {verificationId ? "Resend OTP" : "Send Aadhaar OTP"}
            </SubmitButton>
            {verificationId && (
              <Field label="Aadhaar OTP" required error={fieldError.aadhaarOtp} hint="Max 3 tries; expires in 10 minutes.">
                <div className="flex gap-2">
                  <TextInput value={aadhaarOtp} inputMode="numeric" maxLength={10} error={fieldError.aadhaarOtp} onChange={(e) => setAadhaarOtp(e.target.value.replace(/\D/g, ""))} />
                  <SubmitButton busy={busy} icon={KeyRound} onClick={verifyAadhaarOtp} className="shrink-0 w-32">
                    Verify
                  </SubmitButton>
                </div>
              </Field>
            )}
          </div>
        </Card>
      )}

      {step === 3 && ekyc && (
        <>
          <Notice tone="info" icon={Lock} className="mb-4">
            Aadhaar e-KYC is done. Name and date of birth are locked to UIDAI’s data. Finish the details below — both proofs must be used within 60 minutes.
          </Notice>
          <SharedFields form={form} set={set} errors={errors} setAddress={setAddress} showCurrent={showCurrent} setShowCurrent={setShowCurrent} ekyc={ekyc} />
          <div className="flex justify-end">
            <SubmitButton busy={busy} icon={UserPlus} onClick={register}>
              Register partner
            </SubmitButton>
          </div>
        </>
      )}
    </>
  );
};

// ---- Page ---------------------------------------------------------------------------------------------------
const AddPartner = () => {
  const navigate = useNavigate();
  const { hasPermission, loading } = useAdminPermissions();
  const [mode, setMode] = useState("manual");

  if (loading) return null;
  if (!hasPermission(PERM, "create")) return <AccessDenied icon={UserPlus} message="You don't have permission to register partners." backTo="/admin/partners" backLabel="Go to Partners" />;

  const done = (partner) => {
    toast("Partner registered — pending approval");
    navigate(`/admin/partners/${partner.id}`);
  };

  return (
    <PageShell>
      <ListHeader title="Add Partner" subtitle="New partners start as Pending approval.">
        <PrimaryButton tone="outline" icon={ArrowLeft} onClick={() => navigate("/admin/partners")}>
          Back to Partners
        </PrimaryButton>
      </ListHeader>

      <motion.div variants={itemVariants} className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 mb-4 flex flex-wrap items-center gap-4">
        <span className="text-sm font-medium text-gray-700">How do you want to add them?</span>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "manual", label: "Enter details manually" },
            { value: "ekyc", label: "Verify with Aadhaar e-KYC" },
          ]}
        />
      </motion.div>

      <motion.div variants={itemVariants}>{mode === "manual" ? <ManualForm key="manual" onDone={done} /> : <EkycWizard key="ekyc" onDone={done} />}</motion.div>
    </PageShell>
  );
};

export default AddPartner;
