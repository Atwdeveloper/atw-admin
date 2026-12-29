"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRightLeft, Building2, History, Layers, Link2Off, PencilLine, Percent, UserRoundCheck, Users } from "lucide-react";
import { useNavigate, useParams } from "@/lib/navigation";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { apiError } from "../../../../api/javaApi";
import { changePartnerStatusAPI, endAllPartnerLinksAPI, getPartnerAPI, transferAllPartnerLinksAPI } from "../../../../api/adminV1/partnerAPI";
import { showBulkSummary } from "../../utils/workerUtils";
import { AccessDenied, ListHeader, Modal, ModalFooter, Notice, PageLoader, PageShell, PrimaryButton, RowActions, StatCard, StatusBadge, SubmitButton, Field, TextArea, Tabs, showApiError, toast } from "../../components/engine/ui";
import { PARTNER_STATUS_META, fmtDate } from "../../utils/engineMeta";
import { askReason, confirmPartnerStatus, partnerMoves } from "../../utils/partnerUtils";
import PartnerSelect from "../../components/partner/PartnerSelect";
import PartnerProfileModal from "../../components/partner/PartnerProfileModal";
import PartnerOverviewTab from "../../components/partner/PartnerOverviewTab";
import PartnerRulesTab from "../../components/partner/PartnerRulesTab";
import PartnerLinksTab from "../../components/partner/PartnerLinksTab";
import PartnerHistoryTab from "../../components/partner/PartnerHistoryTab";

const PERM = "partner";

const TransferAllModal = ({ open, partner, onClose, onDone }) => {
  const [to, setTo] = useState(null);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setTo(null);
      setReason("");
      setErrors({});
    }
  }, [open]);

  const submit = async () => {
    const e = {};
    if (!to) e.to = "Pick the successor";
    if (!reason.trim()) e.reason = "A reason is required";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const result = await transferAllPartnerLinksAPI(partner.id, to.id, reason.trim());
      onDone(result, `to ${to.fullName}`);
      onClose();
    } catch (err) {
      showApiError(err, "Could not transfer the links");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} busy={busy} size="sm" icon={ArrowRightLeft} title="Transfer all links" subtitle={partner.fullName} footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} onClick={submit}>Transfer all</SubmitButton></ModalFooter>}>
      <div className="space-y-4">
        <Notice tone="info">
          Moves all {partner.currentCompanyLinks} company and {partner.currentWorkerLinks} worker link(s) held today to another Active partner. Each link is its own transaction; any that fail are listed and you can run it again.
        </Notice>
        <Field label="Successor partner" required error={errors.to}>
          <PartnerSelect value={to?.id} onChange={setTo} activeOnly excludeId={partner.id} error={errors.to} />
        </Field>
        <Field label="Reason" required error={errors.reason}>
          <TextArea value={reason} maxLength={500} error={errors.reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Region handover" />
        </Field>
      </div>
    </Modal>
  );
};

const PartnerDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission, permissions, loading: permLoading } = useAdminPermissions();
  const [partner, setPartner] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("overview");
  const [editOpen, setEditOpen] = useState(false);
  const [transferAllOpen, setTransferAllOpen] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);

  const allowed = hasPermission(PERM, "view");
  const canEdit = hasPermission(PERM, "edit");
  const canVerify = hasPermission(PERM, "verify");
  const canStatus = hasPermission(PERM, "manage_status");
  const canLinks = hasPermission(PERM, "manage_links");
  const isSuperAdmin = !!permissions?.["*"];

  const load = useCallback(async () => {
    try {
      setPartner(await getPartnerAPI(id));
      setError(null);
    } catch (e) {
      setError(apiError(e));
    }
  }, [id]);
  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  if (permLoading) return null;
  if (!allowed) return <AccessDenied icon={Users} message="You don't have permission to view partners." backTo="/admin/dashboard" />;
  if (error)
    return (
      <AccessDenied icon={Users} message={error.code === "RESOURCE_NOT_FOUND" ? "This partner doesn't exist." : error.message} backTo="/admin/partners" backLabel="Back to Partners" />
    );
  if (!partner) return <PageLoader />;

  const refreshAll = () => {
    load();
    setHistoryKey((k) => k + 1);
  };
  const readOnly = partner.status === "TERMINATED";
  const hasLinks = partner.currentCompanyLinks + partner.currentWorkerLinks > 0;

  const move = async (m) => {
    const input = await confirmPartnerStatus({ move: m, name: partner.fullName });
    if (!input) return;
    try {
      await changePartnerStatusAPI(partner.id, m.status, input.reason);
      toast(`${partner.fullName}: ${PARTNER_STATUS_META[m.status].label}`);
      refreshAll();
    } catch (e) {
      showApiError(e, "Could not change the status");
    }
  };

  const bulkDone = (title, result, suffix = "") => {
    showBulkSummary({ title, verb: `moved ${suffix}`.trim(), result: { successCount: result.succeeded, failures: result.failures }, nameOf: (linkId) => `Link ${linkId.slice(0, 8)}`, noun: ["link", "links"] });
    refreshAll();
  };

  const endAll = async () => {
    const reason = await askReason({
      title: "End all links?",
      text: `${partner.fullName} will stop holding all ${partner.currentCompanyLinks} company and ${partner.currentWorkerLinks} worker link(s) from today. Use this before terminating a partner who has no successor.`,
      confirmText: "End all links",
      danger: true,
    });
    if (reason === null) return;
    try {
      const result = await endAllPartnerLinksAPI(partner.id, reason);
      showBulkSummary({ title: "End all links", verb: "ended", result: { successCount: result.succeeded, failures: result.failures }, nameOf: (linkId) => `Link ${linkId.slice(0, 8)}`, noun: ["link", "links"] });
      refreshAll();
    } catch (e) {
      showApiError(e, "Could not end the links");
    }
  };

  const tabs = [
    { key: "overview", label: "Overview", icon: Layers },
    { key: "rule", label: "Commission", icon: Percent },
    { key: "companies", label: `Companies (${partner.currentCompanyLinks})`, icon: Building2 },
    { key: "workers", label: `Workers (${partner.currentWorkerLinks})`, icon: UserRoundCheck },
    { key: "history", label: "Status history", icon: History },
  ];

  return (
    <PageShell>
      <ListHeader title={partner.fullName} subtitle={`${partner.partnerCode} · registered ${fmtDate(partner.createdAt)}`}>
        <StatusBadge meta={PARTNER_STATUS_META} value={partner.status} showHint />
        <PrimaryButton tone="outline" icon={ArrowLeft} onClick={() => navigate("/admin/partners")}>
          Back
        </PrimaryButton>
        {canEdit && !readOnly && (
          <PrimaryButton tone="outline" icon={PencilLine} onClick={() => setEditOpen(true)}>
            Edit profile
          </PrimaryButton>
        )}
        {canStatus &&
          partnerMoves(partner.status).map((m) => (
            <PrimaryButton key={m.status} tone={m.tone === "red" ? "red" : m.tone === "green" ? "green" : "blue"} icon={m.icon} onClick={() => move(m)}>
              {m.label}
            </PrimaryButton>
          ))}
        {canLinks && hasLinks && (
          <RowActions
            items={[
              { label: "Transfer all links…", icon: ArrowRightLeft, onClick: () => setTransferAllOpen(true) },
              { label: "End all links…", icon: Link2Off, danger: true, onClick: endAll },
            ]}
          />
        )}
      </ListHeader>

      {readOnly && (
        <Notice tone="neutral" className="mb-4">
          This partner is terminated and read-only. Their mobile and email are free for a new partner; the Aadhaar and PAN stay blocked.
        </Notice>
      )}
      {partner.status === "PENDING_APPROVAL" && !partner.kyc?.verified && (
        <Notice tone="warning" className="mb-4">
          KYC isn’t verified yet — an admin with the “verify” permission must verify it before this partner can be approved.
        </Notice>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard icon={<Percent size={18} />} label="Commission rule" value={partner.currentRule?.commissionRuleName || "—"} hint={partner.currentRule ? `since ${fmtDate(partner.currentRule.effectiveFrom)}` : undefined} />
        <StatCard icon={<Building2 size={18} />} label="Companies held" value={partner.currentCompanyLinks} />
        <StatCard icon={<UserRoundCheck size={18} />} label="Workers held" value={partner.currentWorkerLinks} />
        <StatCard icon={<Layers size={18} />} label="KYC" value={partner.kyc?.verified ? "Verified" : "Not verified"} hint={partner.kyc?.aadhaarVerifiedByEkyc ? "Aadhaar e-KYC checked" : undefined} />
      </div>

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === "overview" && <PartnerOverviewTab partner={partner} canEdit={canEdit} canVerify={canVerify} onChanged={refreshAll} />}
      {tab === "rule" && <PartnerRulesTab partner={partner} isSuperAdmin={isSuperAdmin} />}
      {tab === "companies" && <PartnerLinksTab key="company" kind="company" partner={partner} canManage={canLinks} onChanged={refreshAll} />}
      {tab === "workers" && <PartnerLinksTab key="worker" kind="worker" partner={partner} canManage={canLinks} onChanged={refreshAll} />}
      {tab === "history" && <PartnerHistoryTab partnerId={partner.id} refreshKey={historyKey} />}

      <PartnerProfileModal open={editOpen} partner={partner} onClose={() => setEditOpen(false)} onSaved={refreshAll} />
      <TransferAllModal open={transferAllOpen} partner={partner} onClose={() => setTransferAllOpen(false)} onDone={(result, suffix) => bulkDone("Transfer all links", result, suffix)} />
    </PageShell>
  );
};

export default PartnerDetail;
