"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "@/lib/navigation";
import {
  Activity,
  AtSign,
  Barcode,
  Building2,
  Cake,
  Calendar,
  Clock,
  CreditCard,
  Crown,
  Edit2,
  FileText,
  Fingerprint,
  Building,
  MapPinned,
  Landmark,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Shield,
  ShieldCheck,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import {
  getStaffAddressAPI,
  getStaffBankAPI,
  getStaffKycAPI,
  getStaffProfileAPI,
} from "../../../../api/adminV1/staffAPI";
import { getCitiesAPI, getStatesAPI } from "../../../../api/adminV1/geographyAPI";

// A plain array, or a page's content, or [] for anything else.
const asList = (value) =>
  Array.isArray(value) ? value : Array.isArray(value?.content) ? value.content : [];

// The address only carries ids; look up the names for display. Never throws —
// a failed lookup just leaves the names blank.
const resolvePlaceNames = async (address) => {
  if (!address?.stateId) return {};
  try {
    const [states, cities] = await Promise.all([
      getStatesAPI().catch(() => []),
      getCitiesAPI(address.stateId).catch(() => []),
    ]);
    return {
      stateName: asList(states).find((s) => s.id === address.stateId)?.name,
      cityName: asList(cities).find((c) => c.id === address.cityId)?.name,
    };
  } catch {
    return {};
  }
};

const formatDate = (value, withTime = false) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
      })
    : null;

const GENDER = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };

const isMasked = (value) => typeof value === "string" && value.includes("*");

const StaffViewModal = ({ staff, isOpen, onClose }) => {
  const navigate = useNavigate();
  const { hasPermission } = useAdminPermissions();
  const [details, setDetails] = useState(null); // { profile, address, places, kyc, bank }
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !staff || staff.superAdmin) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      getStaffProfileAPI(staff.id).catch(() => null),
      getStaffAddressAPI(staff.id).catch(() => null),
      getStaffKycAPI(staff.id).catch(() => null),
      getStaffBankAPI(staff.id).catch(() => null),
    ])
      .then(async ([profile, address, kyc, bank]) => {
        const places = await resolvePlaceNames(address);
        if (!cancelled) setDetails({ profile, address, places, kyc, bank });
      })
      // Show what's on the staff row rather than spinning forever.
      .catch(() => !cancelled && setDetails({}))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [isOpen, staff]);

  const { profile, address, places, kyc, bank } = details || {};
  const kycMasked = kyc && Object.values(kyc).some(isMasked);
  const bankMasked = isMasked(bank?.accountNumber);
  const active = staff?.status === "ACTIVE";
  const roles = staff?.roles || [];
  const canEdit = hasPermission("admin_staff", "edit");
  const detailsLoading = !staff?.superAdmin && (loading || !details);

  return (
    <AnimatePresence>
      {isOpen && staff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          />

          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 30 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 30 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="relative bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col"
          >
            {/* Header */}
            <div className="sticky top-0 bg-white dark:bg-slate-800 px-6 py-4 border-b border-slate-200 dark:border-slate-700 rounded-t-2xl z-10">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center space-x-4 min-w-0">
                  <div className="w-14 h-14 shrink-0 rounded-xl bg-blue-100 dark:bg-blue-900/20 flex items-center justify-center text-2xl font-bold text-blue-600 dark:text-blue-400">
                    {(staff.fullName || "?").charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-2xl font-bold text-slate-900 dark:text-slate-100 truncate flex items-center gap-2">
                      <span className="truncate">{staff.fullName}</span>
                      {staff.superAdmin && (
                        <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 bg-amber-100 text-amber-800 rounded-lg text-xs font-semibold">
                          <Crown size={13} /> Super Admin
                        </span>
                      )}
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                      <Mail size={14} className="shrink-0" />
                      <span className="truncate">{staff.email}</span>
                    </p>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  aria-label="Close"
                  className="p-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-6 py-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                <StatCard
                  icon={<AtSign className="text-blue-500" />}
                  label="Username"
                  value={staff.username ? `@${staff.username}` : "Not Provided"}
                />
                <StatCard
                  icon={<Phone className="text-green-500" />}
                  label="Phone"
                  value={staff.phone || "Not Provided"}
                />
                <StatCard
                  icon={<Shield className="text-indigo-500" />}
                  label="Roles"
                  value={staff.superAdmin ? "All access" : `${roles.length} assigned`}
                />
                <StatCard
                  icon={<Activity className="text-purple-500" />}
                  label="Status"
                  value={
                    <Badge
                      className={active ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}
                      label={active ? "Active" : "Disabled"}
                    />
                  }
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left column */}
                <div className="lg:col-span-2 space-y-6">
                  {staff.superAdmin ? (
                    <Card title="Profile Details" icon={<Crown className="text-amber-500" />}>
                      <EmptyState
                        icon={ShieldCheck}
                        text="Profile, address, KYC and bank details aren't kept for super-admin accounts."
                      />
                    </Card>
                  ) : detailsLoading ? (
                    <div className="bg-slate-50 dark:bg-slate-700/50 rounded-xl p-16 flex items-center justify-center">
                      <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                    </div>
                  ) : (
                    <>
                      <Card title="Personal Information" icon={<User className="text-indigo-500" />}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <DetailItem icon={<User size={16} />} label="Full Name" value={staff.fullName} />
                          <DetailItem
                            icon={<Cake size={16} />}
                            label="Date of Birth"
                            value={formatDate(profile?.dateOfBirth)}
                          />
                          <DetailItem icon={<Users size={16} />} label="Gender" value={GENDER[profile?.gender]} />
                          <DetailItem icon={<Mail size={16} />} label="Email" value={staff.email} />
                        </div>
                      </Card>

                      <Card title="Address" icon={<MapPin className="text-rose-500" />}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="md:col-span-2">
                            <DetailItem
                              icon={<MapPin size={16} />}
                              label="Street Address"
                              value={[address?.line1, address?.line2].filter(Boolean).join(", ")}
                            />
                          </div>
                          <DetailItem icon={<Building2 size={16} />} label="City" value={places?.cityName} />
                          <DetailItem icon={<Navigation size={16} />} label="State" value={places?.stateName} />
                          <DetailItem icon={<MapPinned size={16} />} label="Pincode" value={address?.pincode} />
                        </div>
                      </Card>

                      <Card
                        title="KYC & Statutory Details"
                        icon={<FileText className="text-blue-500" />}
                        right={kycMasked ? <MaskedChip /> : null}
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <DetailItem
                            icon={<Fingerprint size={16} />}
                            label="Aadhaar Number"
                            value={kyc?.aadhaarNumber}
                            mono
                          />
                          <DetailItem icon={<CreditCard size={16} />} label="PAN Number" value={kyc?.panNumber} mono />
                          <DetailItem icon={<Barcode size={16} />} label="UAN Number" value={kyc?.uanNumber} mono />
                          <DetailItem icon={<FileText size={16} />} label="PF Number" value={kyc?.pfNumber} mono />
                          <DetailItem icon={<ShieldCheck size={16} />} label="ESIC Number" value={kyc?.esicNumber} mono />
                        </div>
                      </Card>

                      <Card
                        title="Bank Details"
                        icon={<Landmark className="text-emerald-500" />}
                        right={bankMasked ? <MaskedChip /> : null}
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <DetailItem
                            icon={<User size={16} />}
                            label="Account Holder"
                            value={bank?.accountHolderName}
                          />
                          <DetailItem icon={<Landmark size={16} />} label="Bank Name" value={bank?.bankName} />
                          <DetailItem
                            icon={<Wallet size={16} />}
                            label="Account Number"
                            value={bank?.accountNumber}
                            mono
                          />
                          <DetailItem icon={<Building size={16} />} label="IFSC Code" value={bank?.ifscCode} mono />
                        </div>
                      </Card>
                    </>
                  )}
                </div>

                {/* Right column */}
                <div className="space-y-6">
                  <Card title="Roles" icon={<Shield className="text-indigo-500" />}>
                    {staff.superAdmin ? (
                      <p className="text-sm text-slate-600 dark:text-slate-300 flex items-center gap-2">
                        <Crown size={16} className="text-amber-500" /> Full access to everything.
                      </p>
                    ) : roles.length ? (
                      <div className="flex flex-wrap gap-2">
                        {roles.map((role) => (
                          <span
                            key={role.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-indigo-50 text-indigo-700 border border-indigo-100"
                          >
                            <Shield size={14} /> {role.name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <EmptyState icon={Shield} text="No roles assigned" />
                    )}
                  </Card>

                  <Card title="Account Activity" icon={<Clock className="text-amber-500" />}>
                    <div className="space-y-4">
                      <DetailItem
                        icon={<Clock size={16} />}
                        label="Last Login"
                        value={formatDate(staff.lastLoginAt, true) || "Never"}
                      />
                      <DetailItem
                        icon={<Calendar size={16} />}
                        label="Created On"
                        value={formatDate(staff.createdAt, true)}
                      />
                    </div>
                  </Card>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="sticky bottom-0 bg-white dark:bg-slate-800 px-6 py-4 border-t border-slate-200 dark:border-slate-700 rounded-b-2xl">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm text-slate-500 dark:text-slate-400">
                  {staff.createdAt ? `Member since ${formatDate(staff.createdAt)}` : ""}
                </div>
                <div className="flex space-x-3">
                  <button
                    onClick={onClose}
                    className="px-4 py-2 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    Close
                  </button>
                  {canEdit && (
                    <button
                      onClick={() => {
                        onClose();
                        navigate(`/admin/staff/edit/${staff.id}`);
                      }}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                      <Edit2 size={16} /> Edit Staff
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

const Badge = ({ className, label }) => (
  <span className={`inline-flex w-fit px-2.5 py-1 rounded-full text-xs font-medium ${className || "bg-gray-100 text-gray-700"}`}>
    {label}
  </span>
);

const MaskedChip = () => (
  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-slate-200/70 text-slate-600 dark:bg-slate-600 dark:text-slate-200">
    <Lock size={12} /> Masked
  </span>
);

const Card = ({ title, icon, right, children }) => (
  <div className="bg-slate-50 dark:bg-slate-700/50 rounded-xl p-6 hover:shadow-lg transition-shadow duration-300">
    <div className="flex items-center justify-between gap-2 mb-4">
      <h4 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center">
        {icon}
        <span className="ml-2">{title}</span>
      </h4>
      {right}
    </div>
    {children}
  </div>
);

const DetailItem = ({ icon, label, value, mono }) => (
  <div className="flex flex-col gap-1">
    <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
      {icon}
      <span>{label}</span>
    </div>
    <span
      className={`break-words ${
        value ? `text-slate-900 dark:text-slate-100 ${mono ? "font-mono tracking-wide" : "font-medium"}` : "text-slate-400"
      }`}
    >
      {value || "Not Provided"}
    </span>
  </div>
);

const StatCard = ({ icon, label, value }) => (
  <div className="bg-white dark:bg-slate-800 rounded-xl p-4 border border-slate-200 dark:border-slate-700 shadow-xs hover:shadow-md transition-all duration-300">
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">{label}</p>
        <div className="text-lg font-medium break-all text-slate-900 dark:text-slate-100">{value}</div>
      </div>
      <div className="p-2 bg-slate-100 dark:bg-slate-700 rounded-lg shrink-0">{icon}</div>
    </div>
  </div>
);

const EmptyState = ({ icon: Icon, text }) => (
  <div className="text-center py-4">
    <Icon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
    <p className="text-sm text-slate-500">{text}</p>
  </div>
);

export default StaffViewModal;
