"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRightLeft, Building2, Link2Off, Plus, UserRoundCheck } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import SortableHeader from "../../../../common/components/SortableHeader";
import { apiError } from "../../../../api/javaApi";
import { partnerLinksAPI } from "../../../../api/adminV1/partnerAPI";
import { usePagedList } from "../../adminhooks/useEngineData";
import { CompanySelect, WorkerSelect } from "../engine/pickers";
import { Field, Modal, ModalFooter, Notice, Pagination, PrimaryButton, RowActions, Segmented, StatusBadge, SubmitButton, TableCard, Td, TextArea, Th, showApiError, toast } from "../engine/ui";
import { LINK_END_META, LINK_ORIGIN_META, fmtDate } from "../../utils/engineMeta";
import { askReason } from "../../utils/partnerUtils";
import PartnerSelect from "./PartnerSelect";

const KINDS = {
  company: { noun: "company", plural: "companies", icon: Building2, subject: (l) => l.company, label: (s) => s?.name || "Deleted company", code: (s) => s?.companyCode },
  worker: { noun: "worker", plural: "workers", icon: UserRoundCheck, subject: (l) => l.worker, label: (s) => s?.fullName || "Deleted worker", code: (s) => s?.workerCode },
};

// ---- Onboard ---------------------------------------------------------------------------------
const OnboardModal = ({ open, kind, partner, onClose, onSaved }) => {
  const k = KINDS[kind];
  const [subject, setSubject] = useState(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setSubject(null);
      setNote("");
      setError("");
    }
  }, [open]);

  const submit = async () => {
    if (!subject) return setError(`Pick a ${k.noun}`);
    setBusy(true);
    try {
      await partnerLinksAPI(kind).onboard(partner.id, subject.id, note.trim());
      toast(`${k.noun.charAt(0).toUpperCase()}${k.noun.slice(1)} onboarded`);
      onSaved();
      onClose();
    } catch (err) {
      setError(apiError(err).message);
      showApiError(err, `Could not onboard the ${k.noun}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} busy={busy} size="sm" icon={k.icon} title={`Onboard a ${k.noun}`} subtitle={`${partner.fullName} brought this ${k.noun} to ATW`} footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} onClick={submit}>Onboard</SubmitButton></ModalFooter>}>
      <div className="space-y-4">
        <Notice tone="info">
          {kind === "company"
            ? "Only a company that is still Pending verification can be onboarded. A company is onboarded once in its life."
            : "Only a worker who is still Registered or KYC pending can be onboarded, and never the partner themselves. A worker is onboarded once in its life."}{" "}
          The link starts today.
        </Notice>
        <Field label={kind === "company" ? "Company" : "Worker"} required error={error}>
          {kind === "company" ? <CompanySelect value={subject?.id} onChange={setSubject} error={error} /> : <WorkerSelect value={subject?.id} onChange={setSubject} error={error} />}
        </Field>
        <Field label="Note" hint="Optional — e.g. where they were met.">
          <TextArea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
};

// ---- Transfer ------------------------------------------------------------------------------------
const TransferModal = ({ open, kind, link, partnerId, onClose, onSaved }) => {
  const k = KINDS[kind];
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
    if (!to) e.to = "Pick the new partner";
    if (!reason.trim()) e.reason = "A reason is required";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await partnerLinksAPI(kind).transfer(link.id, to.id, reason.trim());
      toast(`Transferred to ${to.fullName}`);
      onSaved();
      onClose();
    } catch (err) {
      showApiError(err, "Could not transfer");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} busy={busy} size="sm" icon={ArrowRightLeft} title={`Transfer ${k.noun}`} subtitle={link ? k.label(k.subject(link)) : undefined} footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} onClick={submit}>Transfer</SubmitButton></ModalFooter>}>
      <div className="space-y-4">
        <Notice tone="info">The old link is closed today and a new one opens for the new partner — history is never rewritten.</Notice>
        <Field label="New partner" required error={errors.to}>
          <PartnerSelect value={to?.id} onChange={setTo} activeOnly excludeId={partnerId} error={errors.to} />
        </Field>
        <Field label="Reason" required error={errors.reason}>
          <TextArea value={reason} maxLength={500} error={errors.reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
};

// kind: "company" | "worker". canManage = partner.manage_links. onChanged refreshes the partner's link counts.
const PartnerLinksTab = ({ kind, partner, canManage, onChanged }) => {
  const k = KINDS[kind];
  const api = useMemo(() => partnerLinksAPI(kind), [kind]);
  const [scope, setScope] = useState("current"); // current | ended | all
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [transfer, setTransfer] = useState(null);
  const filters = useMemo(() => ({ scope, tick: 0 }), [scope]);
  const list = usePagedList({
    fetcher: (params, options) => api.list(partner.id, params, options),
    filters,
    pageSize: 20,
    defaultSort: { key: "effectiveFrom", direction: "desc" },
    toQuery: (f) => ({ current: f.scope === "current" ? true : f.scope === "ended" ? false : undefined }),
    errorTitle: `Failed to load ${k.plural}`,
  });

  const changed = () => {
    list.refresh();
    onChanged();
  };
  const writable = canManage && partner.status !== "TERMINATED";
  const canOnboard = writable && partner.status === "ACTIVE";

  const end = async (link) => {
    const reason = await askReason({ title: `End this ${k.noun} link?`, text: `${k.label(k.subject(link))} will no longer be held by ${partner.fullName} from today. It can be onboarded again only by a transfer.`, confirmText: "End link", danger: true });
    if (reason === null) return;
    try {
      await api.end(link.id, reason);
      toast("Link ended");
      changed();
    } catch (e) {
      showApiError(e, "Could not end the link");
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: "current", label: "Held now" },
            { value: "ended", label: "Ended" },
            { value: "all", label: "All" },
          ]}
        />
        {canOnboard && (
          <PrimaryButton icon={Plus} onClick={() => setOnboardOpen(true)}>
            Onboard a {k.noun}
          </PrimaryButton>
        )}
      </div>
      {writable && partner.status !== "ACTIVE" && <Notice tone="warning" className="mb-4">Only an Active partner can onboard new {k.plural}. Existing links can still be transferred or ended.</Notice>}
      <TableCard
        colSpan={7}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={k.icon}
        emptyTitle={scope === "current" ? `This partner holds no ${k.plural} right now.` : `No ${k.noun} links.`}
        head={
          <>
            <Th>{k.noun.charAt(0).toUpperCase() + k.noun.slice(1)}</Th>
            <Th>How</Th>
            <SortableHeader label="From" sortKey="effectiveFrom" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Until" sortKey="effectiveTo" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Note / reason</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((l, i) => {
          const s = k.subject(l);
          return (
            <motion.tr key={l.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} className="border-b border-gray-200 hover:bg-gray-50">
              <Td>
                <p className="font-medium text-gray-900">{k.label(s)}</p>
                <p className="text-xs text-gray-500 font-mono">{k.code(s)}</p>
              </Td>
              <Td><StatusBadge meta={LINK_ORIGIN_META} value={l.origin} size="sm" /></Td>
              <Td className="whitespace-nowrap">{fmtDate(l.effectiveFrom)}</Td>
              <Td className="whitespace-nowrap">{l.effectiveTo ? fmtDate(l.effectiveTo) : "—"}</Td>
              <Td className="max-w-xs">
                <p className="truncate" title={l.note}>{l.note || "—"}</p>
                {l.endReason && <p className="text-xs text-gray-500 truncate" title={l.endReason}>Ended: {l.endReason}</p>}
              </Td>
              <Td>{l.current ? <span className="text-xs font-medium text-green-700">Held now</span> : <StatusBadge meta={LINK_END_META} value={l.endType} size="sm" />}</Td>
              <Td>
                {writable && l.current && (
                  <RowActions
                    items={[
                      { label: "Transfer to another partner", icon: ArrowRightLeft, onClick: () => setTransfer(l) },
                      { label: "End link", icon: Link2Off, danger: true, divider: true, onClick: () => end(l) },
                    ]}
                  />
                )}
              </Td>
            </motion.tr>
          );
        })}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
      <OnboardModal open={onboardOpen} kind={kind} partner={partner} onClose={() => setOnboardOpen(false)} onSaved={changed} />
      <TransferModal open={!!transfer} kind={kind} link={transfer} partnerId={partner.id} onClose={() => setTransfer(null)} onSaved={changed} />
    </>
  );
};

export default PartnerLinksTab;
