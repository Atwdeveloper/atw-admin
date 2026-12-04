"use client";

import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import Swal from "sweetalert2";
import { AlertCircle, Building2, Mail, Phone, User, FileText, Hash, ShieldCheck, Lock } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { useAuthContext } from "../../../../common/context/AuthContext";
import { containerVariants, itemVariants } from "../../../../common/utils/motionVariants";
import Loader from "../../../../common/components/Loader";
import useUnsavedChangesWarning from "../../../../common/hooks/useUnsavedChangesWarning";
import { getIndustriesAPI } from "../../../../api/adminV1/masterdataAPI";
import {
  getCompanyAPI,
  createCompanyAPI,
  updateCompanyAPI,
  getCompanyAddressesAPI,
  addCompanyAddressAPI,
  updateCompanyAddressAPI,
  deleteCompanyAddressAPI,
} from "../../../../api/adminV1/companyAPI";
import { apiError } from "../../../../api/javaApi";
import { asList, formatDate } from "../../utils/workerUtils";
import {
  GST_REGEX,
  TAN_REGEX,
  validateCin,
  EMAIL_REGEX,
  COMPANY_STATUS_META,
  companyStatusLabel,
} from "../../utils/companyUtils";
import { useGeoNames } from "../../adminhooks/useGeoNames";
import CompanyAddressList from "./CompanyAddressList";
import CompanyAddressModal from "./CompanyAddressModal";

const EMPTY = {
  name: "",
  industryId: "",
  gstNumber: "",
  tanNumber: "",
  cinNumber: "",
  ownerName: "",
  ownerEmail: "",
  ownerPhone: "",
};

// Tax identifiers. Set on create; afterwards only a super admin can change them.
const TAX_FIELDS = ["gstNumber", "tanNumber", "cinNumber"];

// Uppercase, letters/digits only, capped at max length.
const cleanId = (value, max) => value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, max);

const FieldError = ({ message }) =>
  message ? (
    <p className="text-red-500 text-sm mt-1 flex items-center gap-1">
      <AlertCircle size={14} /> {message}
    </p>
  ) : null;

const IconInput = ({ icon: Icon, error, className = "", ...props }) => (
  <div className="relative">
    <Icon className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
    <input
      {...props}
      className={`w-full pl-10 pr-4 py-2 rounded-lg border ${error ? "border-red-500" : "border-gray-300"} ${
        props.disabled ? "bg-gray-100 cursor-not-allowed" : ""
      } ${className}`}
    />
  </div>
);

const CardShell = ({ title, children, right }) => (
  <motion.div variants={itemVariants} className="relative bg-white rounded-[22px] shadow-sm border border-[#DDDDDD]">
    <div className="text-lg bg-[#F9F9F9] rounded-t-[22px] border-b border-[#DDDDDD] px-6 py-4 font-semibold text-slate-700 flex items-center justify-between gap-2">
      <span>{title}</span>
      {right}
    </div>
    {children}
  </motion.div>
);

const ReadOnly = ({ icon: Icon, value }) => (
  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-100 border border-gray-200 text-gray-700 min-h-[42px]">
    <Icon size={18} className="text-gray-400 shrink-0" />
    <span className="truncate">{value || "Not Provided"}</span>
  </div>
);

// A CONFLICT's message names the clashing field; route it there.
const conflictField = (message = "") => {
  if (/email/i.test(message)) return "ownerEmail";
  if (/gst/i.test(message)) return "gstNumber";
  if (/\btan\b/i.test(message)) return "tanNumber";
  if (/\bcin\b/i.test(message)) return "cinNumber";
  return null;
};

let keySeq = 0;
const localKey = () => `new-${++keySeq}`;

// Local address-list ops for create mode, keeping exactly one primary.
const withPrimary = (list, primaryKey) => list.map((a) => ({ ...a, primary: a._key === primaryKey }));

const CompanyForm = ({ mode = "create", companyId }) => {
  const isEdit = mode === "edit";
  const navigate = useNavigate();
  const { user } = useAuthContext();
  // In edit mode only a super admin may change GST/TAN/CIN.
  const canEditTaxIds = !isEdit || !!user?.superAdmin;

  const [form, setForm] = useState(EMPTY);
  const [initialForm, setInitialForm] = useState(EMPTY);
  const [company, setCompany] = useState(null); // edit: the record on file
  const [addresses, setAddresses] = useState([]);
  const [errors, setErrors] = useState({});
  const [industries, setIndustries] = useState([]);
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [addressModal, setAddressModal] = useState(null); // { address } | { address: null }
  const [busyAddressId, setBusyAddressId] = useState(null);

  const geo = useGeoNames(addresses.map((a) => a.stateId));

  const isDirty =
    JSON.stringify(form) !== JSON.stringify(initialForm) || (!isEdit && addresses.length > 0);

  useUnsavedChangesWarning(
    isDirty && !submitting && !leaving,
    "You have unsaved changes. Are you sure you want to leave? All changes will be lost.",
  );

  useEffect(() => {
    getIndustriesAPI()
      .then((list) => setIndustries(asList(list)))
      .catch(() => setIndustries([]));
  }, []);

  useEffect(() => {
    if (!isEdit || !companyId) return;
    let cancelled = false;
    setLoading(true);
    getCompanyAPI(companyId)
      .then((c) => {
        if (cancelled) return;
        const loaded = {
          ...EMPTY,
          name: c.name || "",
          industryId: c.industryId || "",
          gstNumber: c.gstNumber || "",
          tanNumber: c.tanNumber || "",
          cinNumber: c.cinNumber || "",
        };
        setCompany(c);
        setForm(loaded);
        setInitialForm(loaded);
        setAddresses(c.addresses || []);
      })
      .catch((error) => {
        if (cancelled) return;
        Swal.fire({ icon: "error", title: "Could not load company", text: apiError(error).message });
        navigate("/admin/company/listing");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, companyId]);

  const update = (patch) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const next = { ...prev };
      Object.keys(patch).forEach((k) => delete next[k]);
      return next;
    });
  };

  const field = (name, extra = {}) => ({
    name,
    value: form[name],
    onChange: (e) => update({ [name]: e.target.value }),
    error: errors[name],
    disabled: submitting,
    ...extra,
  });

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = "Company name is required";
    if (!form.industryId) e.industryId = "Industry is required";
    if (canEditTaxIds) {
      // In edit mode, only check what was changed (values on file may be masked).
      const check = (name) => !isEdit || form[name] !== initialForm[name];
      if (check("gstNumber") && form.gstNumber && !GST_REGEX.test(form.gstNumber))
        e.gstNumber = "Enter a valid 15-character GSTIN";
      if (check("tanNumber") && form.tanNumber && !TAN_REGEX.test(form.tanNumber))
        e.tanNumber = "Enter a valid TAN (e.g. DELA12345B)";
      if (check("cinNumber") && form.cinNumber) {
        const cinError = validateCin(form.cinNumber);
        if (cinError) e.cinNumber = cinError;
      }
    }
    if (!isEdit) {
      if (!form.ownerName.trim()) e.ownerName = "Contact name is required";
      if (!form.ownerEmail.trim()) e.ownerEmail = "Contact email is required";
      else if (!EMAIL_REGEX.test(form.ownerEmail.trim())) e.ownerEmail = "Enter a valid email address";
      if (form.ownerPhone && !/^[6-9]\d{9}$/.test(form.ownerPhone)) e.ownerPhone = "Enter a valid 10-digit mobile number";
      if (addresses.length === 0) e.addresses = "Add at least the registered office address";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const showServerErrors = (error, title) => {
    const err = apiError(error);
    const fieldErrors = { ...err.fieldErrors };
    if (err.code === "CONFLICT") {
      const f = conflictField(err.message);
      if (f) fieldErrors[f] = err.message;
    }
    if (Object.keys(fieldErrors).length) setErrors((prev) => ({ ...prev, ...fieldErrors }));
    Swal.fire({ icon: "error", title, text: err.message });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      Swal.fire({ icon: "warning", title: "Please fix the highlighted fields", timer: 1800, showConfirmButton: false });
      return;
    }
    setSubmitting(true);
    try {
      if (isEdit) {
        if (!isDirty) {
          setLeaving(true);
          await Swal.fire({ icon: "info", title: "No changes to save", timer: 1500, showConfirmButton: false });
          navigate("/admin/company/listing");
          return;
        }
        const body = { name: form.name.trim(), industryId: form.industryId };
        // Super admin: send only the tax ids that changed (null clears one).
        if (canEditTaxIds) {
          TAX_FIELDS.forEach((name) => {
            if (form[name] !== initialForm[name]) body[name] = form[name] || null;
          });
        }
        if (body.gstNumber !== undefined && company?.gstVerifiedAt) {
          const ok = await Swal.fire({
            icon: "warning",
            title: "Change the verified GST number?",
            text: "The new GST number will need to be verified again.",
            showCancelButton: true,
            confirmButtonText: "Yes, change it",
          });
          if (!ok.isConfirmed) return;
        }
        await updateCompanyAPI(companyId, body);
        setLeaving(true);
        await Swal.fire({ icon: "success", title: "Company Updated", timer: 1600, showConfirmButton: false });
      } else {
        const created = await createCompanyAPI({
          name: form.name.trim(),
          industryId: form.industryId,
          gstNumber: form.gstNumber || undefined,
          tanNumber: form.tanNumber || undefined,
          cinNumber: form.cinNumber || undefined,
          addresses: addresses.map(({ _key, ...a }) => a),
          ownerName: form.ownerName.trim(),
          ownerEmail: form.ownerEmail.trim().toLowerCase(),
          ownerPhone: form.ownerPhone || undefined,
        });
        setLeaving(true);
        await Swal.fire({
          icon: "success",
          title: "Company Added",
          html: `<b>${created.companyCode}</b> has been created as <b>Pending Verification</b>.<br/>An invite email has been sent to the contact.`,
        });
      }
      navigate("/admin/company/listing");
    } catch (error) {
      showServerErrors(error, isEdit ? "Could not update company" : "Could not add company");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    const result = await Swal.fire({
      title: isEdit ? "Reset changes?" : "Reset form?",
      text: isEdit ? "All fields go back to what's saved." : "Everything you've entered will be cleared.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, reset",
    });
    if (!result.isConfirmed) return;
    setForm(initialForm);
    setErrors({});
    if (!isEdit) setAddresses([]);
  };

  // ---- Addresses -------------------------------------------------------------
  const reloadAddresses = useCallback(async () => {
    try {
      setAddresses(asList(await getCompanyAddressesAPI(companyId)));
    } catch (error) {
      Swal.fire({ icon: "error", title: "Could not reload addresses", text: apiError(error).message });
    }
  }, [companyId]);

  const saveAddress = async (body) => {
    const editing = addressModal?.address;
    if (!isEdit) {
      setAddresses((prev) => {
        if (editing) {
          const next = prev.map((a) => (a._key === editing._key ? { ...a, ...body } : a));
          return body.primary ? withPrimary(next, editing._key) : next;
        }
        const added = { ...body, _key: localKey(), primary: prev.length === 0 || body.primary };
        const next = [...prev, added];
        return added.primary ? withPrimary(next, added._key) : next;
      });
      setErrors((prev) => ({ ...prev, addresses: undefined }));
      return;
    }
    try {
      if (editing) await updateCompanyAddressAPI(companyId, editing.id, body);
      else await addCompanyAddressAPI(companyId, body);
    } catch (error) {
      throw new Error(apiError(error).message);
    }
    await reloadAddresses();
  };

  const makePrimary = async (addr) => {
    if (!isEdit) {
      setAddresses((prev) => withPrimary(prev, addr._key));
      return;
    }
    setBusyAddressId(addr.id);
    try {
      const { id, addressType, ...rest } = addr;
      await updateCompanyAddressAPI(companyId, id, { ...rest, primary: true });
      await reloadAddresses();
    } catch (error) {
      Swal.fire({ icon: "error", title: "Could not update address", text: apiError(error).message });
    } finally {
      setBusyAddressId(null);
    }
  };

  const deleteAddress = async (addr) => {
    if (!isEdit) {
      setAddresses((prev) => {
        const next = prev.filter((a) => a._key !== addr._key);
        return addr.primary && next.length ? withPrimary(next, next[0]._key) : next;
      });
      return;
    }
    if (addresses.length === 1) {
      Swal.fire({
        icon: "info",
        title: "Can't delete the only address",
        text: "A company must always have at least one address. Add another one first.",
      });
      return;
    }
    const result = await Swal.fire({
      title: "Delete this address?",
      text: addr.primary ? "It's the primary address — the next oldest address becomes primary." : undefined,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, delete",
      confirmButtonColor: "#d33",
    });
    if (!result.isConfirmed) return;
    setBusyAddressId(addr.id);
    try {
      await deleteCompanyAddressAPI(companyId, addr.id);
      await reloadAddresses();
    } catch (error) {
      Swal.fire({ icon: "error", title: "Could not delete address", text: apiError(error).message });
    } finally {
      setBusyAddressId(null);
    }
  };

  if (loading) return <Loader />;

  const industryKnown = !form.industryId || industries.some((i) => i.id === form.industryId);

  return (
    <>
      <motion.form
        onSubmit={handleSubmit}
        initial="hidden"
        animate="visible"
        variants={containerVariants}
        className="space-y-6 mt-4"
        noValidate
      >
        {/* COMPANY DETAILS */}
        <CardShell
          title="Company Details"
          right={
            isEdit && company ? (
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-medium ${COMPANY_STATUS_META[company.status]?.className || ""}`}
              >
                {companyStatusLabel(company.status)}
              </span>
            ) : null
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-6">
            <div>
              <label className="text-sm text-slate-600">
                Company Name <span className="text-red-500">*</span>
              </label>
              <IconInput icon={Building2} maxLength={200} placeholder="Registered company name" {...field("name")} />
              <FieldError message={errors.name} />
            </div>
            <div>
              <label className="text-sm text-slate-600">
                Industry <span className="text-red-500">*</span>
              </label>
              <select
                value={form.industryId}
                onChange={(e) => update({ industryId: e.target.value })}
                disabled={submitting}
                className={`w-full px-3 py-2 rounded-lg border bg-white ${errors.industryId ? "border-red-500" : "border-gray-300"}`}
              >
                <option value="">Select industry</option>
                {!industryKnown && <option value={form.industryId}>Current industry</option>}
                {industries.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
              <FieldError message={errors.industryId} />
            </div>

            {isEdit ? (
              <>
                <div>
                  <label className="text-sm text-slate-600">Company Code</label>
                  <ReadOnly icon={Hash} value={company?.companyCode} />
                </div>
                <div>
                  <label className="text-sm text-slate-600">Created On</label>
                  <ReadOnly icon={Hash} value={formatDate(company?.createdAt, true)} />
                </div>
              </>
            ) : null}

            {/* GST / TAN / CIN: inputs on create and for a super admin, read-only otherwise */}
            <div>
              <label className="text-sm text-slate-600">GST Number</label>
              {canEditTaxIds ? (
                <IconInput
                  icon={FileText}
                  maxLength={15}
                  placeholder="22AAAAA0000A1Z5"
                  className="uppercase"
                  {...field("gstNumber", {
                    onChange: (e) => update({ gstNumber: cleanId(e.target.value, 15) }),
                  })}
                />
              ) : (
                <ReadOnly icon={FileText} value={company?.gstNumber} />
              )}
              {!isEdit ? (
                <p className="text-xs text-gray-500 mt-1">Optional. Verify it after the company is created.</p>
              ) : company?.gstVerifiedAt && form.gstNumber === initialForm.gstNumber ? (
                <p className="text-xs text-green-700 mt-1 flex items-center gap-1">
                  <ShieldCheck size={14} /> Verified on {formatDate(company.gstVerifiedAt)}
                </p>
              ) : (
                form.gstNumber && (
                  <p className="text-xs text-gray-500 mt-1">Not verified — verify it from the company's details view.</p>
                )
              )}
              <FieldError message={errors.gstNumber} />
            </div>
            <div>
              <label className="text-sm text-slate-600">TAN Number</label>
              {canEditTaxIds ? (
                <IconInput
                  icon={FileText}
                  maxLength={10}
                  placeholder="DELA12345B"
                  className="uppercase"
                  {...field("tanNumber", {
                    onChange: (e) => update({ tanNumber: cleanId(e.target.value, 10) }),
                  })}
                />
              ) : (
                <ReadOnly icon={FileText} value={company?.tanNumber} />
              )}
              <FieldError message={errors.tanNumber} />
            </div>
            <div>
              <label className="text-sm text-slate-600">CIN</label>
              {canEditTaxIds ? (
                <IconInput
                  icon={FileText}
                  maxLength={21}
                  placeholder="U72900KA2015PTC123456"
                  className="uppercase"
                  {...field("cinNumber", {
                    onChange: (e) => update({ cinNumber: cleanId(e.target.value, 21) }),
                  })}
                />
              ) : (
                <ReadOnly icon={FileText} value={company?.cinNumber} />
              )}
              {!isEdit && (
                <p className="text-xs text-gray-500 mt-1">Optional. 21-character Corporate Identification Number.</p>
              )}
              <FieldError message={errors.cinNumber} />
            </div>
            {isEdit && (
              <p className="md:col-span-2 text-xs text-gray-500 flex items-center gap-1">
                {user?.superAdmin ? (
                  <>
                    <ShieldCheck size={12} /> As a super admin you can change GST, TAN and CIN.
                  </>
                ) : (
                  <>
                    <Lock size={12} /> Only a super admin can change GST, TAN and CIN.
                  </>
                )}
              </p>
            )}
          </div>
        </CardShell>

        {/* OWNER */}
        <CardShell title="Contact Details">
          {isEdit ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-6">
              <div>
                <label className="text-sm text-slate-600">Contact Name</label>
                <ReadOnly icon={User} value={company?.owner?.name} />
              </div>
              <div>
                <label className="text-sm text-slate-600">Contact Email</label>
                <ReadOnly icon={Mail} value={company?.owner?.email} />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-6">
              <div>
                <label className="text-sm text-slate-600">
                  Contact Name <span className="text-red-500">*</span>
                </label>
                <IconInput icon={User} maxLength={150} placeholder="Full name" {...field("ownerName")} />
                <FieldError message={errors.ownerName} />
              </div>
              <div>
                <label className="text-sm text-slate-600">
                  Contact Email <span className="text-red-500">*</span>
                </label>
                <IconInput icon={Mail} type="email" maxLength={254} placeholder="contact@company.com" {...field("ownerEmail")} />
                <FieldError message={errors.ownerEmail} />
              </div>
              <div>
                <label className="text-sm text-slate-600">Contact Mobile</label>
                <IconInput
                  icon={Phone}
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="10-digit mobile"
                  {...field("ownerPhone", {
                    onChange: (e) => update({ ownerPhone: e.target.value.replace(/\D/g, "").slice(0, 10) }),
                  })}
                />
                <FieldError message={errors.ownerPhone} />
              </div>
              <p className="md:col-span-3 text-xs text-gray-500">
                A login account is created for this contact with the company, and an invite email is sent to this address.
              </p>
            </div>
          )}
        </CardShell>

        {/* ADDRESSES */}
        <CardShell
          title={
            <span>
              Addresses {!isEdit && <span className="text-red-500">*</span>}
            </span>
          }
          right={isEdit ? <span className="text-xs font-normal text-gray-500">Changes here are saved immediately</span> : null}
        >
          <div className="p-6">
            <CompanyAddressList
              addresses={addresses}
              geo={geo}
              editable={!submitting}
              busyId={busyAddressId}
              error={errors.addresses}
              onAdd={() => setAddressModal({ address: null })}
              onEdit={(address) => setAddressModal({ address })}
              onMakePrimary={makePrimary}
              onDelete={deleteAddress}
            />
            <FieldError message={errors.addresses} />
          </div>
        </CardShell>

        {/* ACTIONS */}
        <motion.div variants={itemVariants} className="flex justify-end gap-4">
          <button
            type="button"
            onClick={handleReset}
            disabled={submitting}
            className="border px-6 py-2 rounded-lg text-slate-600 bg-gray-50 hover:bg-gray-100"
          >
            {isEdit ? "Reset Changes" : "Reset"}
          </button>
          <button
            type="button"
            onClick={() => navigate("/admin/company/listing")}
            disabled={submitting}
            className="border px-6 py-2 rounded-lg text-slate-600 bg-gray-50 hover:bg-gray-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg shadow hover:brightness-105 disabled:opacity-50"
          >
            {submitting ? (
              <span className="flex items-center gap-2">
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                {isEdit ? "Updating..." : "Submitting..."}
              </span>
            ) : isEdit ? (
              "Update Company"
            ) : (
              "Add Company"
            )}
          </button>
        </motion.div>
      </motion.form>

      <CompanyAddressModal
        isOpen={!!addressModal}
        address={addressModal?.address || null}
        forcePrimary={!addressModal?.address && addresses.length === 0}
        lockPrimary={!!addressModal?.address?.primary}
        onSubmit={saveAddress}
        onClose={() => setAddressModal(null)}
      />
    </>
  );
};

export default CompanyForm;
