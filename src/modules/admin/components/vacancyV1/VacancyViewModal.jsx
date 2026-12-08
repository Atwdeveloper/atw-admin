"use client";

import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import {
  Activity,
  Banknote,
  Briefcase,
  Building2,
  Calculator,
  CalendarDays,
  Clock,
  Edit2,
  FlaskConical,
  History,
  IndianRupee,
  Loader2,
  MapPin,
  Moon,
  Rocket,
  ShieldCheck,
  Snowflake,
  Trash2,
  Users,
  Utensils,
} from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import {
  deleteVacancyAPI,
  getVacancyAPI,
  getVacancyCostPreviewAPI,
  getVacancyStatusHistoryAPI,
  publishVacancyAPI,
} from "../../../../api/adminV1/vacancyAPI";
import { getCompanyAddressesAPI } from "../../../../api/adminV1/companyAPI";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { useGeoNames } from "../../adminhooks/useGeoNames";
import { describeCompanyAddress } from "../../utils/companyUtils";
import {
  PAY_RATE_UNIT,
  VACANCY_STATUS_META,
  VACANCY_TYPE_LABELS,
  fmtClock,
  fmtDate,
  fmtDateTime,
  humanizeEnum,
  money,
  percent,
} from "../../utils/engineMeta";
import { overlapsNightWindow } from "../../utils/vacancyUtils";
import ActorName from "../ActorName";
import { Card, DetailItem, EmptyState, Modal, ModalFooter, Notice, PrimaryButton, StatCard, StatusBadge, confirmAction, showApiError, toast } from "../engine/ui";

const yesNo = (v) => (v ? "Yes" : "No");

const VacancyViewModal = ({ vacancyId, isOpen, onClose, onChanged }) => {
  const navigate = useNavigate();
  const { hasPermission } = useAdminPermissions();
  const [vacancy, setVacancy] = useState(null);
  const [cost, setCost] = useState(null);
  const [costError, setCostError] = useState(null);
  const [history, setHistory] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const geo = useGeoNames(addresses.map((a) => a.stateId));

  const loadCost = useCallback(async (id) => {
    setCostError(null);
    try {
      setCost(await getVacancyCostPreviewAPI(id));
    } catch (error) {
      setCost(null);
      const body = error?.response?.data?.error;
      setCostError(body?.code === "PAYROLL_RATE_NOT_CONFIGURED" ? body.message : "Cost preview is unavailable right now.");
    }
  }, []);

  const load = useCallback(async () => {
    if (!vacancyId) return;
    setLoading(true);
    try {
      const v = await getVacancyAPI(vacancyId);
      setVacancy(v);
      loadCost(v.id);
      getVacancyStatusHistoryAPI(v.id, { size: 20 })
        .then((h) => setHistory(h?.content || []))
        .catch(() => setHistory([]));
      getCompanyAddressesAPI(v.company?.id)
        .then((list) => setAddresses(Array.isArray(list) ? list : list?.content || []))
        .catch(() => setAddresses([]));
    } catch (error) {
      showApiError(error, "Could not load vacancy");
      onClose();
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vacancyId, loadCost]);

  useEffect(() => {
    if (isOpen && vacancyId) {
      setVacancy(null);
      setCost(null);
      setHistory([]);
      load();
    }
  }, [isOpen, vacancyId, load]);

  const handlePublish = async () => {
    const nightShift = overlapsNightWindow(vacancy.shiftStartTime?.slice(0, 5), vacancy.shiftEndTime?.slice(0, 5));
    const ok = await confirmAction({
      title: `Publish ${vacancy.vacancyCode}?`,
      html: `<div class="text-sm text-gray-700 text-left space-y-2">
        <p>Publishing runs the compliance gate: minimum wage, statutory bonus floor${nightShift ? ", night-shift transport safety" : ""} and the designation's gross-pay cap.</p>
        <p>Once published, structural terms are <b>locked forever</b>, pay rate and headcount can only increase, and the vacancy can no longer be deleted.</p></div>`,
      confirmText: "Yes, publish",
      icon: "question",
    });
    if (!ok) return;
    setPublishing(true);
    try {
      const published = await publishVacancyAPI(vacancy.id);
      setVacancy(published);
      onChanged?.(published);
      loadCost(published.id);
      getVacancyStatusHistoryAPI(published.id, { size: 20 }).then((h) => setHistory(h?.content || []));
      // hourlyEquivalentWageBase / warnings exist ONLY on this response — show them now.
      const warnings = published.warnings || [];
      await Swal.fire({
        icon: warnings.length ? "warning" : "success",
        title: "Vacancy published",
        html: `<div class="text-left text-sm text-gray-700 space-y-3">
          ${published.hourlyEquivalentWageBase != null ? `<p>Hourly-equivalent wage base: <b>₹${published.hourlyEquivalentWageBase}</b>${published.vacancyType === "PIECE_RATE" ? " <span class='text-gray-500'>(informational for piece-rate)</span>" : ""}</p>` : ""}
          ${warnings.length ? `<div class="rounded-lg border border-amber-300 bg-amber-50 p-3"><p class="font-semibold text-amber-800 mb-1">Warnings</p><ul class="list-disc pl-5 text-amber-800">${warnings.map((w) => `<li>${String(w).replace(/</g, "&lt;")}</li>`).join("")}</ul></div>` : ""}
          <p class="text-xs text-gray-500">This figure is shown only once, at publish time.</p></div>`,
      });
    } catch (error) {
      showApiError(error, "Publish blocked");
    } finally {
      setPublishing(false);
    }
  };

  const handleDelete = async () => {
    const ok = await confirmAction({
      title: `Delete ${vacancy.vacancyCode}?`,
      text: "Draft vacancies are permanently deleted, including their status history. This can't be undone.",
      confirmText: "Yes, delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteVacancyAPI(vacancy.id);
      toast("Vacancy deleted");
      onChanged?.(null);
      onClose();
    } catch (error) {
      showApiError(error, "Delete failed");
    }
  };

  const v = vacancy;
  const isDraft = v?.status === "DRAFT";
  const address = addresses.find((a) => a.id === v?.companyAddressId);
  const nightShift = v && overlapsNightWindow(v.shiftStartTime?.slice(0, 5), v.shiftEndTime?.slice(0, 5));

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      busy={publishing}
      size="xl"
      icon={Briefcase}
      title={v ? `${v.designation?.name || "Vacancy"} — ${v.vacancyCode}` : "Vacancy"}
      badge={v && <StatusBadge meta={VACANCY_STATUS_META} value={v.status} />}
      subtitle={v && <span className="flex items-center gap-1.5"><Building2 size={14} /> {v.company?.name}</span>}
      footer={
        v && (
          <ModalFooter left={`Created ${fmtDateTime(v.createdAt)}`} onCancel={onClose} cancelLabel="Close" busy={publishing}>
            {hasPermission("vacancy_application", "view") && v.status === "PUBLISHED" && (
              <PrimaryButton
                tone="outline"
                icon={Users}
                onClick={() => {
                  onClose();
                  navigate(`/admin/vacancies/${v.id}/workers`);
                }}
              >
                Manage Workers
              </PrimaryButton>
            )}
            {hasPermission("vacancy", "edit") && (
              <PrimaryButton
                icon={Edit2}
                onClick={() => {
                  onClose();
                  navigate(`/admin/vacancies/edit/${v.id}`);
                }}
              >
                Edit
              </PrimaryButton>
            )}
          </ModalFooter>
        )
      }
    >
      {loading || !v ? (
        <div className="p-16 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard icon={<Users className="text-blue-500" />} label="Headcount" value={`${v.headcountFilled} / ${v.headcountRequired}`} hint="filled / required" />
            <StatCard icon={<IndianRupee className="text-green-500" />} label="Pay Rate" value={money(v.payRate)} hint={PAY_RATE_UNIT[v.vacancyType]} />
            <StatCard icon={<Briefcase className="text-indigo-500" />} label="Vacancy Type" value={VACANCY_TYPE_LABELS[v.vacancyType]} />
            <StatCard icon={<CalendarDays className="text-purple-500" />} label="Runs" value={fmtDate(v.startDate)} hint={`to ${fmtDate(v.endDate)}`} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <Card title="Vacancy Information" icon={<Briefcase className="text-indigo-500" />}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <DetailItem icon={<Building2 size={16} />} label="Company" value={v.company?.name} />
                  <DetailItem icon={<MapPin size={16} />} label="Work Location" value={address ? describeCompanyAddress(address, geo) : "—"} />
                  <DetailItem icon={<Clock size={16} />} label="Shift" value={`${fmtClock(v.shiftStartTime)} – ${fmtClock(v.shiftEndTime)}`} />
                  <DetailItem icon={<CalendarDays size={16} />} label="Week-off Days" value={(v.weekOffDays || []).map(humanizeEnum).join(", ") || "None"} />
                  <DetailItem icon={<Utensils size={16} />} label="Lunch" value={`${v.lunchDurationMinutes} min · ${v.lunchPaid ? "Paid" : "Unpaid"} · Food ${v.foodProvided ? "provided" : "not provided"}`} />
                  <DetailItem icon={nightShift ? <Moon size={16} /> : <ShieldCheck size={16} />} label="Transport Safety" value={`${yesNo(v.transportSafetyConfirmed)}${nightShift ? " · night shift" : ""}`} />
                </div>
              </Card>

              <Card title="Pay & Trial Terms" icon={<Banknote className="text-emerald-500" />}>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <DetailItem label="Payout Frequency" value={v.payoutFrequency ? humanizeEnum(v.payoutFrequency) : null} />
                  <DetailItem label="Bonus" value={percent(v.bonusPercent, null)} />
                  <DetailItem label="EL Amount" value={v.elAmount != null ? money(v.elAmount) : null} />
                  <DetailItem label="Overtime" value={v.overtimeAllowed ? `×${v.overtimeRateMultiplier ?? "—"} after ${v.overtimeMinimumHours ?? "—"}h (${humanizeEnum(v.overtimeBase)})` : "Not allowed"} />
                  <DetailItem label="Night Allowance" value={v.nightAllowanceAmount != null ? money(v.nightAllowanceAmount) : null} />
                  <DetailItem
                    icon={<FlaskConical size={16} />}
                    label="Trial"
                    value={
                      v.trialPeriodDays || v.trialPeriodHours
                        ? `${v.trialPeriodDays ? `${v.trialPeriodDays} days` : `${v.trialPeriodHours} hours`} · ${v.trialPeriodPaid ? "Paid" : "Unpaid (credits held)"}`
                        : "No trial"
                    }
                  />
                  <DetailItem label="Minimum Rating" value={v.minimumRating} />
                  <DetailItem label="Auto-refill" value={yesNo(v.autoRefillEnabled)} />
                  <DetailItem label="First Worker Joined" value={v.firstApplicantAt ? fmtDateTime(v.firstApplicantAt) : "Not yet"} />
                </div>
              </Card>

              <Card title="Live Cost Preview (per worker)" icon={<Calculator className="text-blue-500" />}>
                {costError ? (
                  <Notice tone="warning">{costError}</Notice>
                ) : !cost ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                      <DetailItem label="Rate" value={money(cost.rate)} />
                      <DetailItem label="Bonus" value={money(cost.bonus)} />
                      <DetailItem label="EL" value={money(cost.el)} />
                      <DetailItem label="Employer PF" value={money(cost.employerPf)} />
                      <DetailItem label="Employer ESI" value={money(cost.employerEsi)} />
                      <DetailItem label="Gratuity" value={money(cost.gratuity)} />
                    </div>
                    <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="rounded-lg bg-white border border-slate-200 p-3">
                        <p className="text-xs text-slate-500">Per-worker subtotal</p>
                        <p className="text-lg font-semibold text-slate-900">{money(cost.perWorkerSubtotal)}</p>
                      </div>
                      <div className="rounded-lg bg-blue-50 border border-blue-200 p-3">
                        <p className="text-xs text-blue-700">Grand total · {cost.headcountRequired} worker(s)</p>
                        <p className="text-lg font-semibold text-blue-900">{money(cost.grandTotal)}</p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 mt-3">
                      {isDraft ? "Percentages are today's rates." : "PF/ESI/gratuity percentages are frozen from publish; pay rate, bonus and EL are current."} Platform fee and GST are
                      billed monthly and are not included.
                    </p>
                  </>
                )}
              </Card>

              <Card title="Publish-time Snapshot" icon={<Snowflake className="text-cyan-500" />}>
                {isDraft ? (
                  <EmptyState icon={Snowflake} text="Calculated at publish time — then frozen forever." />
                ) : (
                  <>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                      <DetailItem label="Published On" value={fmtDateTime(v.publishedAt)} />
                      <DetailItem label="Minimum Wage Used" value={money(v.minimumWageRateSnapshot, { na: "—" })} />
                      <DetailItem label="Cost Before Fee / Worker" value={money(v.costBeforeFeePerWorkerSnapshot, { na: "—" })} />
                      <DetailItem label="PF % Used" value={percent(v.costPfPercentUsed)} />
                      <DetailItem label="ESI % Used" value={percent(v.costEsiPercentUsed)} />
                      <DetailItem label="Gratuity % Used" value={percent(v.costGratuityPercentUsed)} />
                    </div>
                    <p className="text-xs text-slate-500 mt-3">As of publish — these never change, even if statutory rates do later.</p>
                  </>
                )}
              </Card>
            </div>

            <div className="space-y-6">
              {(isDraft && (hasPermission("vacancy", "publish") || hasPermission("vacancy", "delete"))) && (
                <Card title="Lifecycle" icon={<Activity className="text-purple-500" />}>
                  <div className="space-y-3">
                    {hasPermission("vacancy", "publish") && (
                      <PrimaryButton tone="green" icon={publishing ? Loader2 : Rocket} onClick={handlePublish} disabled={publishing} className="w-full">
                        {publishing ? "Publishing…" : "Publish Vacancy"}
                      </PrimaryButton>
                    )}
                    {hasPermission("vacancy", "delete") && (
                      <PrimaryButton tone="outline" icon={Trash2} onClick={handleDelete} disabled={publishing} className="w-full !text-red-600 !border-red-200 hover:!bg-red-50">
                        Delete Draft
                      </PrimaryButton>
                    )}
                    <p className="text-xs text-slate-500">Publishing is a fail-closed gate. Cancelling or completing a published vacancy isn't available yet.</p>
                  </div>
                </Card>
              )}

              <Card title="Status History" icon={<History className="text-amber-500" />}>
                {history.length ? (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {history.map((h) => (
                      <div key={h.id} className="p-2 rounded-lg bg-white border border-slate-200">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-slate-900 flex items-center gap-1 flex-wrap">
                            {h.fromStatus && (
                              <>
                                <StatusBadge meta={VACANCY_STATUS_META} value={h.fromStatus} size="sm" /> →
                              </>
                            )}
                            <StatusBadge meta={VACANCY_STATUS_META} value={h.toStatus} size="sm" />
                          </span>
                          <span className="text-xs text-slate-500 whitespace-nowrap">{fmtDate(h.changedAt)}</span>
                        </div>
                        {h.changedBy && (
                          <p className="text-xs text-slate-400 mt-1">
                            <ActorName actor={h.changedBy} prefix="by " />
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={History} text="No history records found" />
                )}
              </Card>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
};

export default VacancyViewModal;
