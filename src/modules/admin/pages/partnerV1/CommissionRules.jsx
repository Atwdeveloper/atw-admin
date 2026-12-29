"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, CalendarClock, Crown, ListChecks, Pencil, Percent, Plus, Search, Users } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import { apiError } from "../../../../api/javaApi";
import {
  applyRuleToPartnersAPI,
  createCommissionRuleAPI,
  getCommissionRulesAPI,
  makeCommissionRuleDefaultAPI,
  previewApplyRuleAPI,
  renameCommissionRuleAPI,
  setCommissionRuleStatusAPI,
} from "../../../../api/adminV1/partnerAPI";
import { usePagedList } from "../../adminhooks/useEngineData";
import { MultiFilter } from "../../components/worker/ListingFilters";
import { showBulkSummary } from "../../utils/workerUtils";
import {
  AccessDenied,
  Field,
  ListHeader,
  Modal,
  ModalFooter,
  Notice,
  PageShell,
  Pagination,
  PrimaryButton,
  RowActions,
  StatusBadge,
  SubmitButton,
  TableCard,
  Td,
  TextArea,
  TextInput,
  Th,
  confirmAction,
  showApiError,
  statusAction,
  toast,
} from "../../components/engine/ui";
import { ACTIVE_STATUS_META, money, percent } from "../../utils/engineMeta";
import { tomorrowISO } from "../../utils/partnerUtils";

const PERM = "partner";
const STATUS_OPTIONS = [
  { id: "ACTIVE", name: "Active" },
  { id: "INACTIVE", name: "Inactive" },
];
const PCT = /^\d{1,3}(\.\d{1,2})?$/;
const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;

// ---- Create / rename ----------------------------------------------------------------------------
const RuleModal = ({ open, rule, onClose, onSaved }) => {
  const editing = !!rule;
  const [form, setForm] = useState({ name: "", description: "", companySharePercent: "", workerSharePercent: "", monthlyCapPerCompany: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm({
      name: rule?.name || "",
      description: rule?.description || "",
      companySharePercent: rule ? String(rule.companySharePercent) : "",
      workerSharePercent: rule ? String(rule.workerSharePercent) : "",
      monthlyCapPerCompany: rule?.monthlyCapPerCompany != null ? String(rule.monthlyCapPerCompany) : "",
    });
  }, [open, rule]);
  const set = (patch) => {
    setForm((p) => ({ ...p, ...patch }));
    setErrors((p) => {
      const n = { ...p };
      Object.keys(patch).forEach((k) => delete n[k]);
      return n;
    });
  };

  const submit = async () => {
    const e = {};
    if (!form.name.trim()) e.name = "Name is required";
    else if (form.name.trim().length > 100) e.name = "At most 100 characters";
    if (form.description.length > 500) e.description = "At most 500 characters";
    if (!editing) {
      const c = form.companySharePercent;
      const w = form.workerSharePercent;
      if (!PCT.test(c) || Number(c) > 100) e.companySharePercent = "0–100, up to 2 decimals";
      if (!PCT.test(w) || Number(w) > 100) e.workerSharePercent = "0–100, up to 2 decimals";
      if (!e.companySharePercent && !e.workerSharePercent && Number(c) + Number(w) > 100) e.workerSharePercent = "Company + worker share can't exceed 100%";
      if (form.monthlyCapPerCompany !== "" && (!AMOUNT.test(form.monthlyCapPerCompany) || Number(form.monthlyCapPerCompany) <= 0)) e.monthlyCapPerCompany = "A positive amount, or leave empty for no cap";
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      if (editing) await renameCommissionRuleAPI(rule.id, { name: form.name.trim(), description: form.description.trim() || undefined });
      else
        await createCommissionRuleAPI({
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          companySharePercent: Number(form.companySharePercent),
          workerSharePercent: Number(form.workerSharePercent),
          monthlyCapPerCompany: form.monthlyCapPerCompany === "" ? undefined : Number(form.monthlyCapPerCompany),
        });
      toast(editing ? "Saved" : "Commission rule created");
      onSaved();
      onClose();
    } catch (err) {
      const apiErr = apiError(err);
      if (Object.keys(apiErr.fieldErrors).length) setErrors((p) => ({ ...p, ...apiErr.fieldErrors }));
      if (apiErr.code === "CONFLICT") setErrors((p) => ({ ...p, name: apiErr.message }));
      showApiError(err, editing ? "Could not save" : "Could not create");
    } finally {
      setBusy(false);
    }
  };

  const pctInput = (key) => (e) => /^\d{0,3}\.?\d{0,2}$/.test(e.target.value) && set({ [key]: e.target.value });

  return (
    <Modal open={open} onClose={onClose} busy={busy} size="sm" icon={Percent} title={editing ? "Rename commission rule" : "New commission rule"} footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} onClick={submit}>{editing ? "Save" : "Create"}</SubmitButton></ModalFooter>}>
      <div className="space-y-4">
        <Field label="Name" required error={errors.name} hint="Unique, ignoring case. e.g. “Pilot Standard 10/10”.">
          <TextInput value={form.name} maxLength={100} error={errors.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Description" error={errors.description}>
          <TextArea value={form.description} maxLength={500} error={errors.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        {editing ? (
          <Notice tone="info">The percentages and cap can never change — a past month’s commission must stay explainable from the rule it used. Create a new rule for new terms.</Notice>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Company share (%)" required error={errors.companySharePercent} hint="Of ATW's fee on the companies a partner holds.">
                <TextInput inputMode="decimal" value={form.companySharePercent} error={errors.companySharePercent} onChange={pctInput("companySharePercent")} placeholder="10" />
              </Field>
              <Field label="Worker share (%)" required error={errors.workerSharePercent} hint="Of ATW's fee on the workers they sourced. Paid from ATW's fee — worker pay is never reduced.">
                <TextInput inputMode="decimal" value={form.workerSharePercent} error={errors.workerSharePercent} onChange={pctInput("workerSharePercent")} placeholder="10" />
              </Field>
            </div>
            <Field label="Monthly cap per company (₹)" error={errors.monthlyCapPerCompany} hint="Optional — the most a partner can earn from one company in a month.">
              <TextInput inputMode="decimal" value={form.monthlyCapPerCompany} error={errors.monthlyCapPerCompany} onChange={(e) => /^\d*\.?\d{0,2}$/.test(e.target.value) && set({ monthlyCapPerCompany: e.target.value })} placeholder="No cap" />
            </Field>
            <Notice tone="warning">These terms are fixed once created. Company + worker share must not exceed 100%.</Notice>
          </>
        )}
      </div>
    </Modal>
  );
};

// ---- Apply to all partners (preview first) ------------------------------------------------------------
const ApplyModal = ({ open, rule, onClose, onDone }) => {
  const [date, setDate] = useState(tomorrowISO());
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setDate(tomorrowISO());
      setReason("");
      setPreview(null);
      setError("");
    }
  }, [open]);

  useEffect(() => {
    if (!open || !rule || !date || date < tomorrowISO()) {
      setPreview(null);
      return undefined;
    }
    let alive = true;
    setPreviewing(true);
    previewApplyRuleAPI(rule.id, date)
      .then((p) => alive && setPreview(p))
      .catch((e) => alive && (setPreview(null), setError(apiError(e).message)))
      .finally(() => alive && setPreviewing(false));
    return () => {
      alive = false;
    };
  }, [open, rule, date]);

  const submit = async () => {
    if (!reason.trim()) return setError("A reason is required");
    const ok = await confirmAction({
      title: `Move ${preview?.willMove ?? "all"} partner(s) to “${rule.name}”?`,
      text: `From ${date}. This changes how much money partners earn. Each change can be cancelled before it starts from the partner's page.`,
      confirmText: "Yes, apply",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      onDone(await applyRuleToPartnersAPI(rule.id, { effectiveFrom: date, reason: reason.trim() }));
      onClose();
    } catch (err) {
      showApiError(err, "Could not apply the rule");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} busy={busy} size="md" icon={Users} title="Apply to all partners" subtitle={rule?.name} footer={<ModalFooter onCancel={onClose} busy={busy}><SubmitButton busy={busy} disabled={!preview} tone="red" onClick={submit}>Apply to all</SubmitButton></ModalFooter>}>
      <div className="space-y-4">
        <Notice tone="info">Schedules this rule for every partner who isn’t terminated. Partners with a different change on the same date are skipped (cancel theirs first). Safe to run again. New partners use the default rule — use “Make default” for those.</Notice>
        <Field label="Effective from" required hint="Tomorrow or later (India date).">
          <TextInput type="date" min={tomorrowISO()} value={date} onChange={(e) => { setDate(e.target.value); setError(""); }} />
        </Field>
        {previewing && <p className="text-sm text-slate-500">Checking the impact…</p>}
        {preview && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm text-slate-600 mb-3">Impact preview for {preview.effectiveFrom}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {[
                ["Eligible", preview.eligiblePartners],
                ["Will move", preview.willMove],
                ["Already on it", preview.alreadyOnRule],
                ["Skipped (same-date change)", preview.sameDateConflicts],
              ].map(([label, n]) => (
                <div key={label} className="bg-white rounded-lg border border-slate-200 p-2">
                  <p className="text-lg font-bold text-slate-900">{n}</p>
                  <p className="text-[11px] text-slate-500">{label}</p>
                </div>
              ))}
            </div>
            {preview.currentRules?.length > 0 && (
              <div className="mt-3 text-xs text-slate-600">
                Today they’re on: {preview.currentRules.map((r) => `${r.ruleName} (${r.partnerCount})`).join(" · ")}
              </div>
            )}
          </div>
        )}
        <Field label="Reason" required error={error}>
          <TextArea value={reason} maxLength={500} error={error} onChange={(e) => { setReason(e.target.value); setError(""); }} placeholder="e.g. New partner terms from FY 2027-28" />
        </Field>
      </div>
    </Modal>
  );
};

// ---- Page -----------------------------------------------------------------------------------------------------
const CommissionRules = () => {
  const navigate = useNavigate();
  const { hasPermission, permissions, loading: permLoading } = useAdminPermissions();
  const [search, setSearch] = useState("");
  const [statuses, setStatuses] = useState([]);
  const [modal, setModal] = useState(null); // { row? }
  const [applyRule, setApplyRule] = useState(null);
  const allowed = hasPermission(PERM, "view");
  const isSuperAdmin = !!permissions?.["*"];
  const filters = useMemo(() => ({ search, statuses }), [search, statuses]);
  const list = usePagedList({
    fetcher: getCommissionRulesAPI,
    filters,
    pageSize: 20,
    defaultSort: { key: "name", direction: "asc" },
    toQuery: (f) => ({ search: f.search.trim() || undefined, statuses: f.statuses.length ? f.statuses : undefined }),
    errorTitle: "Failed to load commission rules",
  });

  if (!permLoading && !allowed) return <AccessDenied icon={Percent} message="You don't have permission to view commission rules." />;

  const makeDefault = async (row) => {
    const ok = await confirmAction({
      title: `Make “${row.name}” the default?`,
      text: "Partners registered from now on start on this rule. Existing partners keep theirs — use “Apply to all partners” to move them.",
      confirmText: "Make default",
    });
    if (!ok) return;
    try {
      await makeCommissionRuleDefaultAPI(row.id);
      toast("Default rule changed");
      list.refresh();
    } catch (e) {
      showApiError(e, "Could not change the default");
    }
  };

  const toggle = async (row) => {
    const target = row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    if (target === "INACTIVE") {
      const ok = await confirmAction({ title: `Deactivate “${row.name}”?`, text: "It can't be assigned or made default while inactive. Partners already on it keep it.", confirmText: "Deactivate", danger: true });
      if (!ok) return;
    }
    try {
      list.patchRow(await setCommissionRuleStatusAPI(row.id, target));
      toast(target === "ACTIVE" ? "Activated" : "Deactivated");
    } catch (e) {
      showApiError(e, "Could not change the status");
    }
  };

  const applied = (result) => {
    if (result.failures?.length) {
      showBulkSummary({
        title: "Apply to all partners",
        verb: "moved to the new rule",
        result: { successCount: result.assigned, failures: result.failures },
        nameOf: (id) => id.slice(0, 8),
        noun: ["partner", "partners"],
      });
    } else {
      toast(`${result.assigned} partner(s) moved · ${result.alreadyOnRule} already on it · ${result.skippedSameDateConflicts} skipped (same-date change)`);
    }
  };

  return (
    <PageShell>
      <ListHeader title="Commission Rules" count={list.totalRecords} countIcon={Percent} subtitle="Named plans that decide a partner's share of ATW's fee. Terms never change once created. No commission is calculated or paid yet.">
        <div className="relative w-full sm:w-56">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search rule name…" className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg" />
        </div>
        <MultiFilter icon={ListChecks} placeholder="Status" options={STATUS_OPTIONS} selected={statuses} onChange={setStatuses} width="w-40" />
        <PrimaryButton tone="outline" icon={ArrowLeft} onClick={() => navigate("/admin/partners")}>
          Partners
        </PrimaryButton>
        {isSuperAdmin && (
          <PrimaryButton icon={Plus} onClick={() => setModal({})}>
            New Rule
          </PrimaryButton>
        )}
      </ListHeader>

      {!isSuperAdmin && !permLoading && <Notice tone="info" className="mb-4">Commission terms are money decisions — creating, renaming, activating or applying a rule is for a Super Admin only.</Notice>}

      <TableCard
        colSpan={7}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={Percent}
        emptyTitle="No commission rules found."
        emptyHint={isSuperAdmin ? "No partner can be registered until a default rule exists — create one and make it the default." : undefined}
        head={
          <>
            <SortableHeader label="Rule" sortKey="name" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Company share" sortKey="companySharePercent" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Worker share" sortKey="workerSharePercent" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Monthly cap / company</Th>
            <SortableHeader label="Status" sortKey="status" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((r, i) => (
          <motion.tr key={r.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} className="border-b border-gray-200 hover:bg-gray-50">
            <Td>
              <p className="font-medium text-gray-900 flex items-center gap-2 flex-wrap">
                {r.name}
                {r.defaultRule && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200" title="New partners start on this rule">
                    <Crown size={11} /> Default
                  </span>
                )}
              </p>
              {r.description && <p className="text-xs text-gray-500 max-w-sm truncate" title={r.description}>{r.description}</p>}
            </Td>
            <Td>{percent(r.companySharePercent)}</Td>
            <Td>{percent(r.workerSharePercent)}</Td>
            <Td className="whitespace-nowrap">{r.monthlyCapPerCompany != null ? money(r.monthlyCapPerCompany) : <span className="text-gray-400">No cap</span>}</Td>
            <Td><StatusBadge meta={ACTIVE_STATUS_META} value={r.status} size="sm" /></Td>
            <Td>
              <RowActions
                items={[
                  { label: "Rename", icon: Pencil, hidden: !isSuperAdmin, onClick: () => setModal({ row: r }) },
                  { label: "Make default", icon: Crown, hidden: !isSuperAdmin || r.defaultRule || r.status !== "ACTIVE", onClick: () => makeDefault(r) },
                  { label: "Apply to all partners…", icon: CalendarClock, hidden: !isSuperAdmin || r.status !== "ACTIVE", onClick: () => setApplyRule(r) },
                  {
                    ...(({ label, icon, tone }) => ({ label, icon, tone }))(statusAction(r.status === "ACTIVE")),
                    hidden: !isSuperAdmin || r.defaultRule,
                    divider: true,
                    onClick: () => toggle(r),
                  },
                ]}
              />
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />

      <RuleModal open={!!modal} rule={modal?.row} onClose={() => setModal(null)} onSaved={() => list.refresh()} />
      <ApplyModal open={!!applyRule} rule={applyRule} onClose={() => setApplyRule(null)} onDone={applied} />
    </PageShell>
  );
};

export default CommissionRules;
