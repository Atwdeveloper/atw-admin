"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Layers, ListChecks, MinusCircle, Percent, Plus, Scale, Settings2, SlidersHorizontal } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import { RATE_TYPES, SETTING_KEYS, STATUTORY_HEADS, payComponentsAPI, payrollRatesAPI, payrollSettingsAPI, statutoryMappingsAPI } from "../../../../api/adminV1/payrollAPI";
import { apiError } from "../../../../api/javaApi";
import { usePagedList } from "../../adminhooks/useEngineData";
import { showBulkSummary } from "../../utils/workerUtils";
import { MultiFilter } from "../../components/worker/ListingFilters";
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
  Segmented,
  SelectInput,
  StatusBadge,
  SubmitButton,
  TableCard,
  Tabs,
  Td,
  TextInput,
  Th,
  Toggle,
  confirmAction,
  showApiError,
  toast,
} from "../../components/engine/ui";
import { ACTIVE_STATUS_META, fmtDate, humanizeEnum, todayISO } from "../../utils/engineMeta";

const RATE_HINTS = {
  EMPLOYEE_PF_PERCENT: "Employee's EPF contribution %",
  EMPLOYER_EPF_PERCENT: "Employer's EPF cost %",
  EMPLOYER_EPS_PERCENT: "Employer's EPS (pension) %",
  EMPLOYER_EDLI_PERCENT: "Employer's EDLI (insurance) %",
  EMPLOYER_PF_ADMIN_PERCENT: "Employer's PF admin charges %",
  PF_WAGE_CEILING: "Wage ceiling PF is capped against (₹)",
  EMPLOYEE_ESIC_PERCENT: "Employee's ESIC contribution %",
  EMPLOYER_ESIC_PERCENT: "Employer's ESIC cost %",
  GRATUITY_PERCENT: "Gratuity accrual % of wages",
  STATUTORY_MIN_BONUS_PERCENT: "Statutory minimum bonus %",
  BONUS_BASE_CEILING: "Bonus calculation base ceiling (₹)",
  GST_PERCENT: "GST % for billing",
  STANDARD_MONTH_DAYS: "Working days per month",
  NORMAL_WORKING_DAY_HOURS: "Normal hours per day",
  TRIAL_MAX_DAYS_SALARY: "Max trial days (salary)",
  TRIAL_MAX_HOURS_OTHER: "Max trial hours (other types)",
  AUTO_EXIT_ABSENCE_DAYS: "Unexcused absences before auto-exit",
  GRACE_PERIOD_DEFAULT_MINUTES: "Default check-in grace (min)",
  GRACE_PERIOD_MIN_MINUTES: "Lowest grace a company may set (min)",
  GRACE_PERIOD_MAX_MINUTES: "Highest grace a company may set (min)",
  AUTO_REFILL_MIN_DAYS_REMAINING: "Min days left for a refill signal",
  DEFAULT_BONUS_PERCENT: "Bonus % for daily/hourly/piece-rate",
  DEFAULT_EL_PERCENT: "EL % of basic for daily/hourly/piece-rate",
};

// ---- Per-resource configuration ------------------------------------------------------------
const RESOURCES = {
  rates: {
    label: "Payroll Rates",
    icon: Percent,
    perm: "payroll_rate",
    api: payrollRatesAPI,
    versioned: true,
    filterKey: "rateTypes",
    filterOptions: RATE_TYPES.map((t) => ({ id: t, name: humanizeEnum(t) })),
    sortable: ["rateType", "effectiveFrom", "rateValue", "status"],
    columns: [
      { key: "rateType", label: "Rate", render: (r) => (<><p className="font-medium text-gray-900">{humanizeEnum(r.rateType)}</p><p className="text-xs text-gray-500">{RATE_HINTS[r.rateType]}</p></>) },
      { key: "rateValue", label: "Value", render: (r) => <span className="font-mono">{r.rateValue}</span> },
    ],
  },
  settings: {
    label: "Payroll Settings",
    icon: Settings2,
    perm: "payroll_setting",
    api: payrollSettingsAPI,
    versioned: true,
    filterKey: "settingKeys",
    filterOptions: Object.keys(SETTING_KEYS).map((k) => ({ id: k, name: humanizeEnum(k) })),
    sortable: ["settingKey", "effectiveFrom", "settingValue", "status"],
    columns: [
      { key: "settingKey", label: "Setting", render: (r) => (<><p className="font-medium text-gray-900">{humanizeEnum(r.settingKey)}</p><p className="text-xs text-gray-500">Exceeding a designation's gross-pay cap at publish: warn or block</p></>) },
      { key: "settingValue", label: "Value", render: (r) => <span className="font-semibold">{r.settingValue}</span> },
    ],
  },
  components: {
    label: "Pay Components",
    icon: Layers,
    perm: "pay_component",
    api: payComponentsAPI,
    versioned: false,
    sortable: ["code", "name", "displayOrder", "status"],
    columns: [
      { key: "code", label: "Code", render: (r) => <span className="font-mono text-gray-900">{r.code}</span> },
      { key: "name", label: "Name", render: (r) => r.name },
      { key: "displayOrder", label: "Order", render: (r) => r.displayOrder },
    ],
  },
  mappings: {
    label: "Statutory Mappings",
    icon: Scale,
    perm: "pay_component_statutory_mapping",
    api: statutoryMappingsAPI,
    versioned: true,
    sortable: ["statutoryHead", "effectiveFrom", "excluded", "status"],
    columns: [
      { key: "payComponentId", label: "Pay Component", render: (r, ctx) => <span className="font-medium text-gray-900">{ctx.componentName(r.payComponentId)}</span> },
      { key: "statutoryHead", label: "Statutory Test", render: (r) => humanizeEnum(r.statutoryHead) },
      {
        key: "excluded",
        label: "Counts toward base?",
        render: (r) =>
          r.excluded ? (
            <span className="inline-flex items-center gap-1 text-xs text-slate-600"><MinusCircle size={13} /> Excluded</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-green-700"><CheckCircle2 size={13} /> Included</span>
          ),
      },
    ],
  },
};

// ---- Create modal ---------------------------------------------------------------------------
const CreateModal = ({ kind, open, onClose, onSaved, components }) => {
  const res = RESOURCES[kind];
  const blank = {
    rates: { rateType: "", rateValue: "", effectiveFrom: todayISO() },
    settings: { settingKey: "GROSS_PAY_CAP_ENFORCEMENT", settingValue: "", effectiveFrom: todayISO() },
    components: { code: "", name: "", displayOrder: "" },
    mappings: { payComponentId: "", statutoryHead: "WAGE_BASE_TEST", excluded: true, effectiveFrom: todayISO() },
  }[kind];
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(blank);
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind]);
  const set = (patch) => {
    setForm((p) => ({ ...p, ...patch }));
    setErrors((p) => {
      const n = { ...p };
      Object.keys(patch).forEach((k) => delete n[k]);
      return n;
    });
  };

  const validate = () => {
    const e = {};
    if (res.versioned && !form.effectiveFrom) e.effectiveFrom = "Effective date is required";
    if (kind === "rates") {
      if (!form.rateType) e.rateType = "Pick a rate type";
      if (form.rateValue === "") e.rateValue = "Value is required";
      else if (!/^\d{1,10}(\.\d{1,4})?$/.test(form.rateValue) || Number(form.rateValue) < 0.0001) e.rateValue = "Must be greater than 0, up to 10 digits and 4 decimals";
    }
    if (kind === "settings" && !form.settingValue) e.settingValue = "Pick a value";
    if (kind === "components") {
      if (!form.code.trim()) e.code = "Code is required";
      else if (!/^[A-Z][A-Z0-9_]{0,39}$/.test(form.code)) e.code = "Uppercase letters, digits and _ only (max 40)";
      if (!form.name.trim()) e.name = "Name is required";
      else if (form.name.length > 100) e.name = "At most 100 characters";
      if (form.displayOrder === "" || !/^\d+$/.test(form.displayOrder)) e.displayOrder = "Enter 0 or a positive whole number";
    }
    if (kind === "mappings" && !form.payComponentId) e.payComponentId = "Pick a pay component";
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async () => {
    if (!validate()) return;
    if (res.versioned && form.effectiveFrom < todayISO()) {
      const ok = await confirmAction({
        title: "Backdate this version?",
        text: "A past effective date changes what's resolved for those past dates from now on — but never recomputes credits that already exist.",
        confirmText: "Yes, backdate",
      });
      if (!ok) return;
    }
    setBusy(true);
    const body =
      kind === "rates"
        ? { ...form, rateValue: Number(form.rateValue) }
        : kind === "components"
          ? { code: form.code.trim(), name: form.name.trim(), displayOrder: Number(form.displayOrder) }
          : form;
    try {
      await res.api.create(body);
      toast(`${res.label.replace(/s$/, "")} created`);
      onSaved();
      onClose();
    } catch (err) {
      const e = apiError(err);
      if (Object.keys(e.fieldErrors).length) setErrors((p) => ({ ...p, ...e.fieldErrors }));
      showApiError(err, "Could not create");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      icon={res.icon}
      title={kind === "components" ? "New Pay Component" : `New ${res.label.replace(/s$/, "")} Version`}
      subtitle={res.versioned ? "Versions are immutable — a correction is always a new version with its own effective date." : "A component's code is permanent and can never be reused."}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={submit}>
            Create
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {kind === "rates" && (
          <>
            <Field label="Rate Type" required error={errors.rateType} className="md:col-span-2" hint={RATE_HINTS[form.rateType]}>
              <SelectInput value={form.rateType} onChange={(e) => set({ rateType: e.target.value })} options={RATE_TYPES.map((t) => ({ value: t, label: humanizeEnum(t) }))} placeholder="Select rate type" error={errors.rateType} />
            </Field>
            <Field label="Value" required error={errors.rateValue} hint="Percent, rupees or a count depending on the type.">
              <TextInput inputMode="decimal" value={form.rateValue} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && set({ rateValue: e.target.value })} error={errors.rateValue} />
            </Field>
          </>
        )}
        {kind === "settings" && (
          <Field label="Value" required error={errors.settingValue}>
            <SelectInput value={form.settingValue} onChange={(e) => set({ settingValue: e.target.value })} options={SETTING_KEYS[form.settingKey].map((v) => ({ value: v, label: v }))} placeholder="Select" error={errors.settingValue} />
          </Field>
        )}
        {kind === "components" && (
          <>
            <Field label="Code" required error={errors.code} hint="Permanent identity, e.g. SPECIAL_ALLOWANCE">
              <TextInput value={form.code} maxLength={40} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "") })} error={errors.code} />
            </Field>
            <Field label="Name" required error={errors.name}>
              <TextInput value={form.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
            </Field>
            <Field label="Display Order" required error={errors.displayOrder}>
              <TextInput inputMode="numeric" value={form.displayOrder} onChange={(e) => /^\d*$/.test(e.target.value) && set({ displayOrder: e.target.value })} error={errors.displayOrder} />
            </Field>
          </>
        )}
        {kind === "mappings" && (
          <>
            <Field label="Pay Component" required error={errors.payComponentId}>
              <SelectInput value={form.payComponentId} onChange={(e) => set({ payComponentId: e.target.value })} options={components.map((c) => ({ value: c.id, label: `${c.name} (${c.code})${c.status === "INACTIVE" ? " — inactive" : ""}` }))} placeholder="Select component" error={errors.payComponentId} />
            </Field>
            <Field label="Statutory Test" required>
              <SelectInput value={form.statutoryHead} onChange={(e) => set({ statutoryHead: e.target.value })} options={STATUTORY_HEADS.map((h) => ({ value: h, label: humanizeEnum(h) }))} />
            </Field>
            <div className="md:col-span-2">
              <Toggle checked={form.excluded} onChange={(v) => set({ excluded: v })} label="Exclude from the minimum-wage comparison base" hint="Base = pay rate minus every excluded component." />
            </div>
          </>
        )}
        {res.versioned && (
          <Field label="Effective From" required error={errors.effectiveFrom} hint="Applies to every lookup for this date onward.">
            <TextInput type="date" value={form.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} error={errors.effectiveFrom} />
          </Field>
        )}
      </div>
      {kind === "rates" && form.rateType === "GRACE_PERIOD_MIN_MINUTES" && (
        <Notice tone="warning" className="mt-4">
          “No grace period” (0) can't be entered here — the API requires a value above 0 for every rate type.
        </Notice>
      )}
    </Modal>
  );
};

// ---- One resource tab -----------------------------------------------------------------------------
const ResourceTab = ({ kind, components }) => {
  const res = RESOURCES[kind];
  const { hasPermission } = useAdminPermissions();
  const [view, setView] = useState(res.versioned ? "current" : "all");
  const [asOf, setAsOf] = useState(todayISO());
  const [typeFilter, setTypeFilter] = useState([]);
  const [statusFilter, setStatusFilter] = useState([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const current = res.versioned && view === "current";
  const filters = useMemo(() => ({ view, asOf, typeFilter, statusFilter, search }), [view, asOf, typeFilter, statusFilter, search]);
  const list = usePagedList({
    fetcher: (params, opts) => (current ? res.api.current(params, opts) : res.api.list(params, opts)),
    filters,
    pageSize: 20,
    defaultSort: res.versioned ? { key: "effectiveFrom", direction: "desc" } : { key: "displayOrder", direction: "asc" },
    toQuery: (f) => ({
      ...(res.filterKey && f.typeFilter.length ? { [res.filterKey]: f.typeFilter } : {}),
      ...(current ? { asOf: f.asOf || undefined } : { statuses: f.statusFilter.length ? f.statusFilter : undefined }),
      ...(kind === "components" && f.search.trim() ? { search: f.search.trim() } : {}),
    }),
    errorTitle: `Failed to load ${res.label.toLowerCase()}`,
  });
  useEffect(() => setSelected([]), [list.rows]);
  const canToggle = hasPermission(res.perm, "toggle_status");
  const ctx = { componentName: (id) => components.find((c) => c.id === id)?.name || "Unknown component" };

  const toggleStatus = async (row) => {
    const target = row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    const ok = await confirmAction({
      title: target === "INACTIVE" ? "Retract this version?" : "Reactivate this version?",
      text:
        target === "INACTIVE"
          ? "It stops being resolved for future lookups. Already-computed credits never change."
          : "If another active version exists for the same effective date, this will be refused.",
      confirmText: target === "INACTIVE" ? "Retract" : "Reactivate",
      danger: target === "INACTIVE",
    });
    if (!ok) return;
    try {
      list.patchRow(await res.api.setStatus(row.id, target));
      toast(target === "INACTIVE" ? "Retracted" : "Reactivated");
    } catch (e) {
      showApiError(e, "Could not change status");
    }
  };

  const bulk = async (status) => {
    const ok = await confirmAction({ title: `${status === "ACTIVE" ? "Activate" : "Deactivate"} ${selected.length} row(s)?`, confirmText: "Yes", danger: status === "INACTIVE" });
    if (!ok) return;
    try {
      const result = await res.api.bulkStatus(selected, status);
      showBulkSummary({ title: "Bulk status", verb: "updated", result, nameOf: (id) => id.slice(0, 8), noun: ["row", "rows"] });
      list.refresh();
    } catch (e) {
      showApiError(e, "Bulk update failed", "One row failed, so the whole batch was rolled back. Try fewer rows.");
    }
  };

  return (
    <>
      <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm mb-4 flex flex-wrap items-center gap-3">
        {res.versioned && (
          <Segmented
            value={view}
            onChange={(v) => setView(v)}
            options={[
              { value: "current", label: "In force" },
              { value: "all", label: "Full history" },
            ]}
          />
        )}
        {current && (
          <label className="flex items-center gap-2 text-sm text-gray-600">
            as of
            <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value || todayISO())} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
          </label>
        )}
        {res.filterKey && <MultiFilter icon={SlidersHorizontal} placeholder="Filter type" options={res.filterOptions} selected={typeFilter} onChange={setTypeFilter} width="w-60" />}
        {!current && <MultiFilter icon={ListChecks} placeholder="Status" options={[{ id: "ACTIVE", name: "Active" }, { id: "INACTIVE", name: "Inactive" }]} selected={statusFilter} onChange={setStatusFilter} width="w-40" />}
        {kind === "components" && (
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code or name…" className="w-56 px-3 py-1.5 text-sm border border-gray-300 rounded-lg" />
        )}
        <div className="flex-1" />
        {selected.length > 0 && canToggle && (
          <>
            <PrimaryButton tone="outline" onClick={() => bulk("ACTIVE")}>Activate {selected.length}</PrimaryButton>
            <PrimaryButton tone="outline" className="!text-red-600" onClick={() => bulk("INACTIVE")}>Deactivate {selected.length}</PrimaryButton>
          </>
        )}
        {hasPermission(res.perm, "create") && (
          <PrimaryButton icon={Plus} onClick={() => setCreateOpen(true)}>
            {kind === "components" ? "New Component" : "New Version"}
          </PrimaryButton>
        )}
      </div>
      {current && <Notice tone="info" className="mb-4">Exactly what the payroll engine resolves on {fmtDate(asOf)} — one row per {kind === "mappings" ? "component and test" : "type"}. A type with nothing in force simply doesn't appear.</Notice>}

      <TableCard
        colSpan={res.columns.length + 4}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={res.icon}
        emptyTitle="Nothing to show."
        head={
          <>
            <Th>
              {canToggle && !current && (
                <input type="checkbox" checked={list.rows.length > 0 && selected.length === list.rows.length} onChange={() => setSelected(selected.length === list.rows.length ? [] : list.rows.map((r) => r.id))} />
              )}
            </Th>
            {res.columns.map((c) =>
              res.sortable.includes(c.key) ? <SortableHeader key={c.key} label={c.label} sortKey={c.key} sortConfig={list.sortConfig} onSort={list.handleSort} /> : <Th key={c.key}>{c.label}</Th>,
            )}
            {res.versioned && <SortableHeader label="Effective From" sortKey="effectiveFrom" sortConfig={list.sortConfig} onSort={list.handleSort} />}
            {current ? <Th>Status</Th> : <SortableHeader label="Status" sortKey="status" sortConfig={list.sortConfig} onSort={list.handleSort} />}
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((r, i) => (
          <motion.tr key={r.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} className="border-b border-gray-200 hover:bg-gray-50">
            <Td>{canToggle && !current && <input type="checkbox" checked={selected.includes(r.id)} onChange={() => setSelected((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))} />}</Td>
            {res.columns.map((c) => (
              <Td key={c.key}>{c.render(r, ctx)}</Td>
            ))}
            {res.versioned && <Td className="whitespace-nowrap">{fmtDate(r.effectiveFrom)}</Td>}
            <Td>
              <StatusBadge meta={ACTIVE_STATUS_META} value={r.status} />
            </Td>
            <Td>
              {canToggle && (
                <button onClick={() => toggleStatus(r)} className={`text-sm font-medium ${r.status === "ACTIVE" ? "text-red-600 hover:underline" : "text-green-600 hover:underline"}`}>
                  {r.status === "ACTIVE" ? (res.versioned ? "Retract" : "Deactivate") : "Reactivate"}
                </button>
              )}
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
      <CreateModal kind={kind} open={createOpen} onClose={() => setCreateOpen(false)} onSaved={list.refresh} components={components} />
    </>
  );
};

// ---- Page ------------------------------------------------------------------------------------------
const PayrollConfiguration = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const tabs = Object.entries(RESOURCES)
    .filter(([, r]) => hasPermission(r.perm, "view"))
    .map(([key, r]) => ({ key, label: r.label, icon: r.icon }));
  const [tab, setTab] = useState(null);
  const [components, setComponents] = useState([]);
  const active = tab && tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key;

  useEffect(() => {
    if (!hasPermission("pay_component", "view")) return;
    payComponentsAPI
      .list({ size: 200, sort: "displayOrder,asc" })
      .then((p) => setComponents(p?.content || []))
      .catch(() => setComponents([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permLoading]);

  if (!permLoading && !tabs.length) return <AccessDenied icon={Settings2} message="You don't have permission to view payroll configuration." />;
  if (!active) return null;

  return (
    <PageShell>
      <ListHeader title="Payroll Configuration" subtitle="Platform-wide statutory constants and policy. Changing a value never rewrites an already-computed credit." />
      <Tabs tabs={tabs} value={active} onChange={setTab} />
      <ResourceTab key={active} kind={active} components={components} />
    </PageShell>
  );
};

export default PayrollConfiguration;
