"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Banknote, CheckCircle2, Clock, Fingerprint, Landmark, MapPin, PencilLine, ShieldCheck, ShieldQuestion, Smartphone, User } from "lucide-react";
import { apiError } from "../../../../api/javaApi";
import {
  PARTNER_BANK_VERIFY_METHODS,
  correctPartnerKycAPI,
  setPartnerAddressAPI,
  setPartnerBankAPI,
  verifyPartnerBankAPI,
  verifyPartnerKycAPI,
} from "../../../../api/adminV1/partnerAPI";
import { useGeoNames } from "../../adminhooks/useGeoNames";
import { Card, DetailItem, Field, Modal, ModalFooter, Notice, PrimaryButton, Segmented, SubmitButton, TextInput, confirmAction, showApiError, toast } from "../engine/ui";
import { fmtDate, fmtDateTime, humanizeEnum } from "../../utils/engineMeta";
import AddressFields from "./AddressFields";
import {
  AADHAAR_REGEX,
  EMPTY_ADDRESS,
  IFSC_REGEX,
  PARTNER_PAN_REGEX,
  addressBody,
  addressOfType,
  cleanAadhaar,
  describePartnerAddress,
  formatAadhaar,
  validateAddress,
} from "../../utils/partnerUtils";

const Chip = ({ ok, children, icon: Icon }) => (
  <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${ok ? "bg-green-50 text-green-700 border-green-200" : "bg-amber-50 text-amber-700 border-amber-200"}`}>
    {Icon && <Icon size={12} />}
    {children}
  </span>
);

// Shared "save with server field errors" plumbing for the small modals below.
const useSaver = (onSaved, onClose, successText) => {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const save = async (fn, failTitle) => {
    setBusy(true);
    try {
      const result = await fn();
      toast(successText);
      onSaved(result);
      onClose();
    } catch (err) {
      const apiErr = apiError(err);
      if (Object.keys(apiErr.fieldErrors).length) setErrors((p) => ({ ...p, ...apiErr.fieldErrors }));
      showApiError(err, failTitle);
    } finally {
      setBusy(false);
    }
  };
  return { busy, errors, setErrors, save };
};

// ---- KYC numbers ------------------------------------------------------------------------------
const KycModal = ({ open, partner, onClose, onSaved }) => {
  const [form, setForm] = useState({ aadhaarNumber: "", panNumber: "" });
  const { busy, errors, setErrors, save } = useSaver(onSaved, onClose, "KYC numbers saved");
  useEffect(() => {
    if (open) {
      setForm({ aadhaarNumber: "", panNumber: "" });
      setErrors({});
    }
  }, [open, setErrors]);

  const submit = () => {
    const e = {};
    if (!AADHAAR_REGEX.test(cleanAadhaar(form.aadhaarNumber))) e.aadhaarNumber = "Aadhaar must be 12 digits";
    if (!PARTNER_PAN_REGEX.test(form.panNumber)) e.panNumber = "Enter an individual's PAN (4th letter P)";
    setErrors(e);
    if (Object.keys(e).length) return;
    save(() => correctPartnerKycAPI(partner.id, { aadhaarNumber: cleanAadhaar(form.aadhaarNumber), panNumber: form.panNumber }), "Could not save the KYC numbers");
  };

  return (
    <Modal open={open} onClose={onClose} busy={busy} size="sm" icon={Fingerprint} title="Correct KYC numbers" footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} onClick={submit}>Save</SubmitButton></ModalFooter>}>
      <div className="space-y-4">
        <Notice tone="warning">Send both numbers. Changing a number to a different one clears the KYC verification (it must be verified again); a new Aadhaar also clears the e-KYC mark. Re-sending the same numbers changes nothing.</Notice>
        <Field label="Aadhaar number" required error={errors.aadhaarNumber} hint={`Currently ${partner?.kyc?.aadhaarNumber || "—"}`}>
          <TextInput value={form.aadhaarNumber} inputMode="numeric" error={errors.aadhaarNumber} onChange={(e) => setForm((p) => ({ ...p, aadhaarNumber: formatAadhaar(e.target.value) }))} placeholder="2345 6789 0123" />
        </Field>
        <Field label="PAN" required error={errors.panNumber} hint={`Currently ${partner?.kyc?.panNumber || "—"}`}>
          <TextInput value={form.panNumber} maxLength={10} error={errors.panNumber} onChange={(e) => setForm((p) => ({ ...p, panNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") }))} placeholder="ABCPE1234F" />
        </Field>
      </div>
    </Modal>
  );
};

// ---- Bank account ---------------------------------------------------------------------------------
const BankModal = ({ open, partner, onClose, onSaved }) => {
  const bank = partner?.bankDetail;
  const [form, setForm] = useState({ accountHolderName: "", bankName: "", accountNumber: "", ifscCode: "" });
  const { busy, errors, setErrors, save } = useSaver(onSaved, onClose, "Bank account saved");
  useEffect(() => {
    if (open) {
      setForm({ accountHolderName: bank?.accountHolderName || "", bankName: bank?.bankName || "", accountNumber: "", ifscCode: bank?.ifscCode || "" });
      setErrors({});
    }
  }, [open, bank, setErrors]);
  const set = (patch) => {
    setForm((p) => ({ ...p, ...patch }));
    setErrors((p) => {
      const n = { ...p };
      Object.keys(patch).forEach((k) => delete n[k]);
      return n;
    });
  };

  const submit = () => {
    const e = {};
    if (!form.accountHolderName.trim()) e.accountHolderName = "Account holder name is required";
    if (!form.bankName.trim()) e.bankName = "Bank name is required";
    if (!/^[0-9]{9,18}$/.test(cleanAadhaar(form.accountNumber))) e.accountNumber = "Account number must be 9–18 digits";
    if (!IFSC_REGEX.test(form.ifscCode)) e.ifscCode = "Enter a valid IFSC (e.g. SBIN0001234)";
    setErrors(e);
    if (Object.keys(e).length) return;
    save(
      () =>
        setPartnerBankAPI(partner.id, {
          accountHolderName: form.accountHolderName.trim(),
          bankName: form.bankName.trim(),
          accountNumber: cleanAadhaar(form.accountNumber),
          ifscCode: form.ifscCode,
        }),
      "Could not save the bank account",
    );
  };

  return (
    <Modal open={open} onClose={onClose} busy={busy} size="sm" icon={Landmark} title={bank ? "Change payout account" : "Set payout account"} footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} onClick={submit}>Save</SubmitButton></ModalFooter>}>
      <div className="space-y-4">
        <Notice tone="info">Any real change clears the verification and starts a new 24-hour payout hold.</Notice>
        <Field label="Account holder name" required error={errors.accountHolderName} hint="Exactly as the bank has it — a penny-drop check compares it.">
          <TextInput value={form.accountHolderName} maxLength={150} error={errors.accountHolderName} onChange={(e) => set({ accountHolderName: e.target.value })} />
        </Field>
        <Field label="Bank name" required error={errors.bankName}>
          <TextInput value={form.bankName} maxLength={150} error={errors.bankName} onChange={(e) => set({ bankName: e.target.value })} />
        </Field>
        <Field label="Account number" required error={errors.accountNumber} hint={bank ? `Currently ${bank.accountNumber}. Re-enter the full number.` : undefined}>
          <TextInput value={form.accountNumber} inputMode="numeric" maxLength={22} error={errors.accountNumber} onChange={(e) => set({ accountNumber: e.target.value.replace(/[^\d\s]/g, "") })} />
        </Field>
        <Field label="IFSC code" required error={errors.ifscCode}>
          <TextInput value={form.ifscCode} maxLength={11} error={errors.ifscCode} onChange={(e) => set({ ifscCode: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} placeholder="SBIN0001234" />
        </Field>
      </div>
    </Modal>
  );
};

const VERIFY_LABELS = { PENNY_DROP: "Penny drop (bank check)", PASSBOOK: "Passbook / cancelled cheque" };
const BankVerifyModal = ({ open, partner, onClose, onSaved }) => {
  const [method, setMethod] = useState("PENNY_DROP");
  const { busy, save } = useSaver(onSaved, onClose, "Bank account verified");
  useEffect(() => {
    if (open) setMethod("PENNY_DROP");
  }, [open]);
  return (
    <Modal open={open} onClose={onClose} busy={busy} size="sm" icon={ShieldCheck} title="Verify payout account" footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} tone="green" onClick={() => save(() => verifyPartnerBankAPI(partner.id, method), "Could not verify the account")}>Verify</SubmitButton></ModalFooter>}>
      <div className="space-y-4">
        <Segmented value={method} onChange={setMethod} options={PARTNER_BANK_VERIFY_METHODS.map((m) => ({ value: m, label: m === "PENNY_DROP" ? "Penny drop" : "Passbook" }))} />
        <Notice tone="info">
          {method === "PENNY_DROP"
            ? "The bank confirms the account live. The holder name must match what you entered (case and spaces ignored)."
            : "You checked the passbook or a cancelled cheque yourself. No bank call is made."}
        </Notice>
        <p className="text-sm text-slate-600">
          {partner?.bankDetail?.accountHolderName} · {partner?.bankDetail?.accountNumber} · {partner?.bankDetail?.ifscCode}
        </p>
      </div>
    </Modal>
  );
};

// ---- Address ------------------------------------------------------------------------------------------
const AddressModal = ({ open, partner, type, onClose, onSaved }) => {
  const [form, setForm] = useState(EMPTY_ADDRESS);
  const { busy, errors, setErrors, save } = useSaver(onSaved, onClose, "Address saved");
  const existing = addressOfType(partner, type);
  useEffect(() => {
    if (open) {
      setForm(existing ? { line1: existing.line1 || "", line2: existing.line2 || "", stateId: existing.stateId || "", cityId: existing.cityId || "", pincode: existing.pincode || "" } : EMPTY_ADDRESS);
      setErrors({});
    }
  }, [open, existing, setErrors]);

  const submit = () => {
    const e = validateAddress(form, false);
    setErrors(e);
    if (Object.keys(e).length) return;
    save(() => setPartnerAddressAPI(partner.id, type, addressBody(form)), "Could not save the address");
  };
  return (
    <Modal open={open} onClose={onClose} busy={busy} size="md" icon={MapPin} title={`${existing ? "Edit" : "Add"} ${type.toLowerCase()} address`} footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} onClick={submit}>Save</SubmitButton></ModalFooter>}>
      <AddressFields value={form} onChange={(v) => { setForm(v); setErrors({}); }} errors={errors} />
    </Modal>
  );
};

// ---- Tab ---------------------------------------------------------------------------------------------------
// partner is the full PartnerResponse; onChanged(updatedPartner?) refreshes the page.
const PartnerOverviewTab = ({ partner, canEdit, canVerify, onChanged }) => {
  const [modal, setModal] = useState(null); // "kyc" | "bank" | "bankVerify" | "PERMANENT" | "CURRENT"
  const geo = useGeoNames((partner.addresses || []).map((a) => a.stateId));
  const kyc = partner.kyc || {};
  const bank = partner.bankDetail;
  const readOnly = partner.status === "TERMINATED";
  const writable = canEdit && !readOnly;
  const verifiable = canVerify && !readOnly;

  const verifyKyc = async () => {
    const ok = await confirmAction({
      title: "Verify this partner's KYC?",
      text: "Confirm that you have checked the Aadhaar and PAN against the documents. Approval needs this.",
      confirmText: "Yes, verify",
    });
    if (!ok) return;
    try {
      onChanged(await verifyPartnerKycAPI(partner.id));
      toast("KYC verified");
    } catch (e) {
      showApiError(e, "Could not verify the KYC");
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
      <div className="space-y-6 min-w-0">
        <Card title="Profile" icon={<User size={18} className="text-blue-600" />}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <DetailItem label="Full name" value={partner.fullName} />
            <DetailItem label="Partner code" value={partner.partnerCode} mono />
            <DetailItem label="Date of birth" value={fmtDate(partner.dateOfBirth)} />
            <DetailItem label="Gender" value={humanizeEnum(partner.gender)} />
            <DetailItem label="Father's name" value={partner.fatherName} />
            <DetailItem label="Work experience" value={partner.workExperienceYears != null ? `${partner.workExperienceYears} year(s)` : null} />
            <DetailItem
              label="Mobile"
              value={
                <span className="flex items-center gap-2 flex-wrap">
                  {partner.mobileNumber}
                  {partner.mobileVerified && <Chip ok icon={Smartphone}>Verified by SMS</Chip>}
                </span>
              }
            />
            <DetailItem label="Email" value={partner.email} />
            <DetailItem label="Approved on" value={partner.approvedAt ? fmtDateTime(partner.approvedAt) : null} />
            <DetailItem label="Registered on" value={fmtDateTime(partner.createdAt)} />
          </div>
          {partner.statusReason && (
            <Notice tone="neutral" className="mt-4">
              Latest status reason: {partner.statusReason}
            </Notice>
          )}
        </Card>

        <Card title="Addresses" icon={<MapPin size={18} className="text-blue-600" />}>
          <div className="space-y-4">
            {["PERMANENT", "CURRENT"].map((type) => {
              const a = addressOfType(partner, type);
              return (
                <div key={type} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wide text-slate-500 mb-0.5">{type === "PERMANENT" ? "Permanent" : "Current"}</p>
                    <p className={`text-sm ${a ? "text-slate-900" : "text-slate-400"}`}>{a ? describePartnerAddress(a, geo) : "Not added"}</p>
                  </div>
                  {writable && (
                    <PrimaryButton tone="outline" icon={PencilLine} className="!px-3 !py-1.5 min-w-[84px]" onClick={() => setModal(type)}>
                      {a ? "Edit" : "Add"}
                    </PrimaryButton>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

      </div>
      <div className="space-y-6 min-w-0">
        <Card
          title="KYC"
          icon={<Fingerprint size={18} className="text-blue-600" />}
          right={
            <div className="flex gap-2">
              {writable && (
                <PrimaryButton tone="outline" icon={PencilLine} className="!px-3 !py-1.5" onClick={() => setModal("kyc")}>
                  Correct numbers
                </PrimaryButton>
              )}
              {verifiable && !kyc.verified && (
                <PrimaryButton tone="green" icon={BadgeCheck} className="!px-3 !py-1.5" onClick={verifyKyc}>
                  Verify KYC
                </PrimaryButton>
              )}
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <DetailItem label="Aadhaar" value={kyc.aadhaarNumber} mono />
            <DetailItem label="PAN" value={kyc.panNumber} mono />
          </div>
          <div className="flex flex-wrap gap-2 mt-4">
            {kyc.verified ? <Chip ok icon={CheckCircle2}>KYC verified</Chip> : <Chip icon={ShieldQuestion}>KYC not verified — required for approval</Chip>}
            {kyc.aadhaarVerifiedByEkyc && <Chip ok icon={Fingerprint}>Aadhaar e-KYC checked</Chip>}
          </div>
          {kyc.verified && (
            <p className="text-xs text-slate-500 mt-2">
              Verified {kyc.verifiedAt ? fmtDateTime(kyc.verifiedAt) : ""}
              {kyc.verifiedBy?.name ? ` by ${kyc.verifiedBy.name}` : ""}
            </p>
          )}
          {kyc.aadhaarVerifiedByEkyc && kyc.aadhaarEkycVerifiedAt && (
            <p className="text-xs text-slate-500 mt-1">
              e-KYC on {fmtDateTime(kyc.aadhaarEkycVerifiedAt)}
              {kyc.aadhaarEkycReference ? ` · ref ${kyc.aadhaarEkycReference}` : ""}
            </p>
          )}
        </Card>

        <Card
          title="Payout bank account"
          icon={<Banknote size={18} className="text-blue-600" />}
          right={
            <div className="flex gap-2">
              {writable && (
                <PrimaryButton tone="outline" icon={PencilLine} className="!px-3 !py-1.5" onClick={() => setModal("bank")}>
                  {bank ? "Change" : "Add account"}
                </PrimaryButton>
              )}
              {verifiable && bank && !bank.verified && (
                <PrimaryButton tone="green" icon={BadgeCheck} className="!px-3 !py-1.5" onClick={() => setModal("bankVerify")}>
                  Verify
                </PrimaryButton>
              )}
            </div>
          }
        >
          {bank ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <DetailItem label="Account holder" value={bank.accountHolderName} />
                <DetailItem label="Bank" value={bank.bankName} />
                <DetailItem label="Account number" value={bank.accountNumber} mono />
                <DetailItem label="IFSC" value={bank.ifscCode} mono />
              </div>
              <div className="flex flex-wrap gap-2 mt-4">
                {bank.verified ? <Chip ok icon={CheckCircle2}>Verified · {VERIFY_LABELS[bank.verificationMethod] || humanizeEnum(bank.verificationMethod)}</Chip> : <Chip icon={ShieldQuestion}>Not verified</Chip>}
                {bank.payoutHoldUntil && new Date(bank.payoutHoldUntil) > new Date() && <Chip icon={Clock}>Payout hold until {fmtDateTime(bank.payoutHoldUntil)}</Chip>}
              </div>
              {bank.verified && (
                <p className="text-xs text-slate-500 mt-2">
                  Verified {bank.verifiedAt ? fmtDateTime(bank.verifiedAt) : ""}
                  {bank.verifiedBy?.name ? ` by ${bank.verifiedBy.name}` : ""}
                  {bank.verificationRef ? ` · ref ${bank.verificationRef}` : ""}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-500">No payout account yet. Commission payouts arrive in a later phase.</p>
          )}
        </Card>

      </div>
      <KycModal open={modal === "kyc"} partner={partner} onClose={() => setModal(null)} onSaved={onChanged} />
      <BankModal open={modal === "bank"} partner={partner} onClose={() => setModal(null)} onSaved={onChanged} />
      <BankVerifyModal open={modal === "bankVerify"} partner={partner} onClose={() => setModal(null)} onSaved={onChanged} />
      <AddressModal open={modal === "PERMANENT" || modal === "CURRENT"} type={modal === "CURRENT" ? "CURRENT" : "PERMANENT"} partner={partner} onClose={() => setModal(null)} onSaved={() => onChanged()} />
    </div>
  );
};

export default PartnerOverviewTab;
