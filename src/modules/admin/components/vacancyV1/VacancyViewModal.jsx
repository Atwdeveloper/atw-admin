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
  Lock,
  Trash2,
  Users,
  Utensils,
} from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import {
  deleteVacancyAPI,
  getVacancyAPI,
  getPayOptionsAPI,
  getVacancyCostPreviewAPI,
  getVacancyPayTermsAPI,
  getVacancyStatusHistoryAPI,
  publishVacancyAPI,
} from "../../../../api/adminV1/vacancyAPI";
import { getCompanyAddressesAPI } from "../../../../api/adminV1/companyAPI";
import { apiError } from "../../../../api/javaApi";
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
} from "../../utils/engineMeta";
import QuotePanel from "./QuotePanel";
import PayTermsCard from "./PayTermsCard";
import ActorName from "../ActorName";
import { Card, DetailItem, EmptyState, Modal, ModalFooter, Notice, PrimaryButton, StatCard, StatusBadge, confirmAction, showApiError, toast } from "../engine/ui";

const yesNo = (v) => (v ? "Yes" : "No");

const VacancyViewModal = ({ vacancyId, isOpen, onClose, onChanged }) => {
  const navigate = useNavigate();
  const { hasPermission } = useAdminPermissions();
  const [vacancy, setVacancy] = useState(null);
  const [cost, setCost] = useState(null);
  const [costError, setCostError] = useState(null);
  const [payTerms, setPayTerms] = useState(undefined); // undefined = loading, null = none yet (a draft)
  const [payNames, setPayNames] = useState({}); // componentId -> name, for the vacancy's own picks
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
      // Show the server's own text for every error.
      setCostError(apiError(error, "Cost preview is unavailable right now.").message);
    }
  }, []);

  // A published vacancy has locked pay terms; a draft has none (404): show that as a state.
  // Names for the vacancy's own picks come from the latest period, or the pay options for a draft.
  const loadPayTerms = useCallback(async (v) => {
    setPayTerms(undefined);
    setPayNames({});
    if (v.status === "DRAFT") {
      setPayTerms(null);
      getPayOptionsAPI(v.vacancyType)
        .then((o) => setPayNames(Object.fromEntries((o?.options || []).map((x) => [x.componentId, x.name]))))
        .catch(() => {});
      return;
    }
    try {
      const t = await getVacancyPayTermsAPI(v.id);
      setPayTerms(t);
      const last = t?.periods?.[t.periods.length - 1];
      setPayNames(Object.fromEntries((last?.values || []).map((x) => [x.componentId, x.name])));
    } catch {
      setPayTerms(null);
    }
  }, []);

  const load = useCallback(async () => {
    if (!vacancyId) return;
    setLoading(true);
    try {
      const v = await getVacancyAPI(vacancyId);
      setVacancy(v);
      loadCost(v.id);
      loadPayTerms(v);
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
      setPayTerms(undefined);
      setHistory([]);
      load();
    }
  }, [isOpen, vacancyId, load]);

  const handlePublish = async () => {
    const blocked = cost?.quote?.blocks || [];
    const ok = await confirmAction({
      title: `Publish ${vacancy.vacancyCode}?`,
      html: `<div class="text-sm text-gray-700 text-left space-y-2">
        <p>Publishing checks the pay against the minimum wage, the legal limits, the trial and the designation's gross-pay cap, and <b>locks the vacancy's pay terms</b>.</p>
        ${blocked.length ? `<p class="text-red-700">The cost preview already shows ${blocked.length} problem(s) that would refuse it.</p>` : ""}
        <p>Once published, structural terms and pay options are <b>locked forever</b>, pay rate and headcount can only increase, and the vacancy can no longer be deleted.</p></div>`,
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
      loadPayTerms(published);
      getVacancyStatusHistoryAPI(published.id, { size: 20 }).then((h) => setHistory(h?.content || []));
      // warnings exist ONLY on this response — show them now.
      const warnings = published.warnings || [];
      await Swal.fire({
        icon: warnings.length ? "warning" : "success",
        title: "Vacancy published",
        html: `<div class="text-left text-sm text-gray-700 space-y-3">
          ${warnings.length ? `<div class="rounded-lg border border-amber-300 bg-amber-50 p-3"><p class="font-semibold text-amber-800 mb-1">Warnings</p><ul class="list-disc pl-5 text-amber-800">${warnings.map((w) => `<li>${String(w).replace(/</g, "&lt;")}</li>`).join("")}</ul></div>` : ""}
          ${warnings.length ? '<p class="text-xs text-gray-500">These warnings are shown only once, at publish time.</p>' : ""}</div>`,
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
  const nightShift = !!cost?.quote?.nightShift;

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
                  <DetailItem label="Overtime" value={yesNo(v.overtimeAllowed)} />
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
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs uppercase font-semibold text-slate-500 mb-1">The company's pay picks</p>
                  {(v.payValues || []).length === 0 ? (
                    <p className="text-sm text-slate-500">None: every Pay Structure default applies.</p>
                  ) : (
                    <ul className="text-sm text-slate-700 space-y-0.5">
                      {v.payValues.map((p) => (
                        <li key={p.componentId}>
                          {payNames[p.componentId] || "Pay value"}: <b>{p.value}</b>
                          {p.startsAfterHours != null ? ` · starts after ${p.startsAfterHours} h` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>

              <Card title={v.status === "DRAFT" ? "Cost (per worker)" : "Cost (per worker, locked pay terms)"} icon={<Calculator className="text-blue-500" />}>
                {costError ? (
                  <Notice tone="warning">{costError}</Notice>
                ) : !cost ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  </div>
                ) : (
                  <>
                    <QuotePanel quote={cost.quote} headcount={cost.headcountRequired} totalForHeadcount={cost.totalForHeadcount} />
                    <p className="text-xs text-slate-500 mt-3">
                      {cost.locked ? "Uses the locked pay terms with today's law, settings and minimum wage, and the current pay rate." : "Uses today's Pay Structure and your picks: what a publish would quote right now."} The service fee and GST are included.
                    </p>
                  </>
                )}
              </Card>

              <PayTermsCard vacancy={v} payTerms={payTerms} onChanged={() => { loadPayTerms(v); loadCost(v.id); }} />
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
