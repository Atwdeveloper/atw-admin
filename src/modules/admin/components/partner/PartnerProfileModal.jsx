"use client";

import { useEffect, useState } from "react";
import { PencilLine } from "lucide-react";
import { apiError } from "../../../../api/javaApi";
import { updatePartnerAPI } from "../../../../api/adminV1/partnerAPI";
import { Field, Modal, ModalFooter, Notice, SelectInput, SubmitButton, TextInput, showApiError, toast } from "../engine/ui";
import { EMAIL_REGEX, GENDER_OPTIONS, MOBILE_REGEX, isAdult } from "../../utils/partnerUtils";

const fromPartner = (p) => ({
  fullName: p?.fullName || "",
  dateOfBirth: p?.dateOfBirth || "",
  gender: p?.gender || "",
  fatherName: p?.fatherName || "",
  mobileNumber: p?.mobileNumber || "",
  email: p?.email || "",
  workExperienceYears: p?.workExperienceYears != null ? String(p.workExperienceYears) : "",
});

// Edit B5: name, date of birth, gender, father's name, mobile, email, experience.
// Identity numbers, addresses and bank have their own actions on the detail page.
const PartnerProfileModal = ({ open, partner, onClose, onSaved }) => {
  const [form, setForm] = useState(fromPartner(null));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(fromPartner(partner));
      setErrors({});
    }
  }, [open, partner]);

  const set = (patch) => {
    setForm((p) => ({ ...p, ...patch }));
    setErrors((p) => {
      const n = { ...p };
      Object.keys(patch).forEach((k) => delete n[k]);
      return n;
    });
  };

  const identityChanged = partner && (form.fullName.trim() !== partner.fullName || form.dateOfBirth !== partner.dateOfBirth) && partner.kyc?.aadhaarVerifiedByEkyc;
  const mobileChanged = partner && form.mobileNumber !== partner.mobileNumber && partner.mobileVerified;

  const submit = async () => {
    const e = {};
    if (!form.fullName.trim()) e.fullName = "Full name is required";
    if (!form.dateOfBirth) e.dateOfBirth = "Date of birth is required";
    else if (!isAdult(form.dateOfBirth)) e.dateOfBirth = "The partner must be 18 or older";
    if (!form.gender) e.gender = "Select a gender";
    if (!MOBILE_REGEX.test(form.mobileNumber)) e.mobileNumber = "Enter a 10-digit mobile number starting with 6–9";
    if (form.email.trim() && !EMAIL_REGEX.test(form.email.trim())) e.email = "Enter a valid email";
    if (form.workExperienceYears !== "" && Number(form.workExperienceYears) > 70) e.workExperienceYears = "Between 0 and 70";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const updated = await updatePartnerAPI(partner.id, {
        fullName: form.fullName.trim(),
        dateOfBirth: form.dateOfBirth,
        gender: form.gender,
        fatherName: form.fatherName.trim() || undefined,
        mobileNumber: form.mobileNumber,
        email: form.email.trim() || undefined,
        workExperienceYears: form.workExperienceYears === "" ? undefined : Number(form.workExperienceYears),
      });
      toast("Profile saved");
      onSaved(updated);
      onClose();
    } catch (err) {
      const apiErr = apiError(err);
      if (Object.keys(apiErr.fieldErrors).length) setErrors((p) => ({ ...p, ...apiErr.fieldErrors }));
      if (apiErr.code === "CONFLICT") setErrors((p) => ({ ...p, mobileNumber: /mobile/i.test(apiErr.message) ? apiErr.message : p.mobileNumber, email: /email/i.test(apiErr.message) ? apiErr.message : p.email }));
      showApiError(err, "Could not save the profile");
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
      icon={PencilLine}
      title="Edit profile"
      subtitle={partner ? `${partner.fullName} · ${partner.partnerCode}` : undefined}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={submit}>
            Save
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        {identityChanged && <Notice tone="warning">Changing the name or date of birth removes the “Aadhaar e-KYC verified” mark (the admin KYC verification stays).</Notice>}
        {mobileChanged && <Notice tone="warning">Changing the mobile number removes its “verified by SMS” mark.</Notice>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Full name" required error={errors.fullName}>
            <TextInput value={form.fullName} maxLength={150} error={errors.fullName} onChange={(e) => set({ fullName: e.target.value })} />
          </Field>
          <Field label="Date of birth" required error={errors.dateOfBirth}>
            <TextInput type="date" value={form.dateOfBirth} max={new Date().toISOString().slice(0, 10)} error={errors.dateOfBirth} onChange={(e) => set({ dateOfBirth: e.target.value })} />
          </Field>
          <Field label="Gender" required error={errors.gender}>
            <SelectInput value={form.gender} options={GENDER_OPTIONS} placeholder="Select gender" error={errors.gender} onChange={(e) => set({ gender: e.target.value })} />
          </Field>
          <Field label="Father's name" error={errors.fatherName}>
            <TextInput value={form.fatherName} maxLength={150} error={errors.fatherName} onChange={(e) => set({ fatherName: e.target.value })} />
          </Field>
          <Field label="Mobile number" required error={errors.mobileNumber}>
            <TextInput value={form.mobileNumber} inputMode="numeric" maxLength={10} error={errors.mobileNumber} onChange={(e) => set({ mobileNumber: e.target.value.replace(/\D/g, "") })} />
          </Field>
          <Field label="Email" error={errors.email}>
            <TextInput type="email" value={form.email} maxLength={320} error={errors.email} onChange={(e) => set({ email: e.target.value })} />
          </Field>
          <Field label="Work experience (years)" error={errors.workExperienceYears}>
            <TextInput inputMode="numeric" value={form.workExperienceYears} maxLength={2} error={errors.workExperienceYears} onChange={(e) => set({ workExperienceYears: e.target.value.replace(/\D/g, "") })} />
          </Field>
        </div>
      </div>
    </Modal>
  );
};

export default PartnerProfileModal;
