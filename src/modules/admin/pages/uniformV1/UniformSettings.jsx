"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CalendarCheck2, Gift, ListChecks, Lock, Plus, Settings2, SlidersHorizontal } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { useAuthContext } from "../../../../common/context/AuthContext";
import SortableHeader from "../../../../common/components/SortableHeader";
import { UNIFORM_SETTING_TYPES, uniformSettingsAPI } from "../../../../api/adminV1/uniformAPI";
import { apiError } from "../../../../api/javaApi";
import { usePagedList } from "../../adminhooks/useEngineData";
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
  SelectInput,
  StatusBadge,
  SubmitButton,
  TableCard,
  Td,
  TextInput,
  Th,
  confirmAction,
  showApiError,
  toast,
} from "../../components/engine/ui";
import { ACTIVE_STATUS_META, UNIFORM_SETTING_META, fmtDate, todayISO } from "../../utils/engineMeta";

const settingLabel = (t) => UNIFORM_SETTING_META[t]?.label || t;
const ICONS = { MIN_DAYS_WORKED_FOR_FIRST_FREE: CalendarCheck2, FREE_UNITS_PER_YEAR: Gift };

// ---- New version (Super-Admin only) -------------------------------------------------------------
const CreateModal = ({ open, onClose, onSaved }) => {
  const blank = { settingType: UNIFORM_SETTING_TYPES[0], settingValue: "", effectiveFrom: todayISO() };
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(blank);
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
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
    if (!/^\d+$/.test(form.settingValue) || Number(form.settingValue) < 1) e.settingValue = "A whole number greater than 0";
    if (!form.effectiveFrom) e.effectiveFrom = "Effective date is required";
    setErrors(e);
    if (Object.keys(e).length) return;
    if (form.effectiveFrom < todayISO()) {
      const ok = await confirmAction({
        title: "Backdate this version?",
        text: "A past effective date changes which value applies to those past dates from now on.",
        confirmText: "Yes, backdate",
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await uniformSettingsAPI.create({ ...form, settingValue: Number(form.settingValue) });
      toast("Setting version created");
      onSaved();
      onClose();
    } catch (err) {
      const ae = apiError(err);
      if (Object.keys(ae.fieldErrors).length) setErrors((p) => ({ ...p, ...ae.fieldErrors }));
      showApiError(err, ae.code === "CONFLICT" ? "A version already exists for that date" : "Could not create");
    } finally {
      setBusy(false);
    }
  };

  const unit = UNIFORM_SETTING_META[form.settingType]?.unit;
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      icon={Settings2}
      title="New Setting Version"
      subtitle="Versions are never edited — a change is always a new version with its own effective date."
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={submit}>
            Create
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        <Field label="Setting" required>
          <SelectInput value={form.settingType} onChange={(e) => set({ settingType: e.target.value })} options={UNIFORM_SETTING_TYPES.map((t) => ({ value: t, label: settingLabel(t) }))} />
        </Field>
        <Field label={`Value${unit ? ` (${unit})` : ""}`} required error={errors.settingValue}>
          <TextInput inputMode="numeric" value={form.settingValue} onChange={(e) => /^\d{0,6}$/.test(e.target.value) && set({ settingValue: e.target.value })} error={errors.settingValue} />
        </Field>
        <Field label="Effective From" required error={errors.effectiveFrom} hint="Applies from this date onward. The current version stays in force until then.">
          <TextInput type="date" value={form.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} error={errors.effectiveFrom} />
        </Field>
        <Notice tone="warning">This changes the free-uniform rule for every worker on the platform.</Notice>
      </div>
    </Modal>
  );
};

// ---- Page ---------------------------------------------------------------------------------------------
const UniformSettings = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const { user } = useAuthContext();
  const isSuper = !!user?.superAdmin;
  const allowed = hasPermission("uniform_setting", "view");
  const [current, setCurrent] = useState({ rows: [], loading: false });
  const [types, setTypes] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const filters = useMemo(() => ({ types, statuses }), [types, statuses]);
  const list = usePagedList({
    fetcher: uniformSettingsAPI.list,
    filters,
    pageSize: 20,
    defaultSort: { key: "effectiveFrom", direction: "desc" },
    toQuery: (f) => (allowed ? { settingTypes: f.types.length ? f.types : undefined, statuses: f.statuses.length ? f.statuses : undefined } : null),
    errorTitle: "Failed to load uniform settings",
  });

  const loadCurrent = useCallback(() => {
    if (!allowed) return;
    setCurrent((c) => ({ ...c, loading: true }));
    uniformSettingsAPI
      .current()
      .then((rows) => setCurrent({ rows: rows || [], loading: false }))
      .catch((e) => {
        setCurrent({ rows: [], loading: false });
        showApiError(e, "Failed to load current settings");
      });
  }, [allowed]);
  useEffect(() => loadCurrent(), [loadCurrent]);

  if (!permLoading && !allowed) return <AccessDenied icon={Settings2} message="You don't have permission to view uniform settings." />;
  if (permLoading) return null;

  const refresh = () => {
    list.refresh();
    loadCurrent();
  };

  const toggleStatus = async (row) => {
    const target = row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    const ok = await confirmAction({
      title: target === "INACTIVE" ? "Retract this version?" : "Reactivate this version?",
      text:
        target === "INACTIVE"
          ? "It's skipped by every lookup from now on, even once its effective date arrives."
          : "If another active version exists for the same type and date, this will be refused.",
      confirmText: target === "INACTIVE" ? "Retract" : "Reactivate",
      danger: target === "INACTIVE",
    });
    if (!ok) return;
    try {
      await uniformSettingsAPI.setStatus(row.id, target);
      toast(target === "INACTIVE" ? "Retracted" : "Reactivated");
      refresh();
    } catch (e) {
      showApiError(e, "Could not change status");
    }
  };

  const inForce = (t) => current.rows.find((r) => r.settingType === t);

  return (
    <PageShell>
      <ListHeader title="Uniform Settings" subtitle="The free-uniform program rules. Effective-dated and append-only, so the history is never lost.">
        {isSuper ? (
          <PrimaryButton icon={Plus} onClick={() => setCreateOpen(true)}>
            New Version
          </PrimaryButton>
        ) : (
          <span className="flex items-center gap-1.5 text-sm text-gray-500">
            <Lock size={14} /> Only a Super Admin can change these
          </span>
        )}
      </ListHeader>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        {UNIFORM_SETTING_TYPES.map((t) => {
          const row = inForce(t);
          const Icon = ICONS[t];
          return (
            <div key={t} className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500">{settingLabel(t)}</p>
                <p className="text-3xl font-bold text-gray-900 mt-1">
                  {current.loading ? "…" : row ? row.settingValue : "—"}
                  {row && <span className="text-base font-medium text-gray-500 ml-1">{UNIFORM_SETTING_META[t].unit}</span>}
                </p>
                <p className="text-xs text-gray-400 mt-1">{row ? `In force since ${fmtDate(row.effectiveFrom)}` : current.loading ? "" : "Nothing in force today"}</p>
              </div>
              <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                <Icon size={22} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm mb-4 flex flex-wrap items-center gap-3">
        <h3 className="font-semibold text-gray-800 mr-2">Version history</h3>
        <MultiFilter icon={SlidersHorizontal} placeholder="Setting" options={UNIFORM_SETTING_TYPES.map((t) => ({ id: t, name: settingLabel(t) }))} selected={types} onChange={setTypes} width="w-64" />
        <MultiFilter icon={ListChecks} placeholder="Status" options={[{ id: "ACTIVE", name: "Active" }, { id: "INACTIVE", name: "Inactive" }]} selected={statuses} onChange={setStatuses} width="w-40" />
      </div>

      <TableCard
        colSpan={5}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={Settings2}
        emptyTitle="No setting versions found."
        head={
          <>
            <SortableHeader label="Setting" sortKey="settingType" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Value" sortKey="settingValue" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Effective From" sortKey="effectiveFrom" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Status" sortKey="status" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((r, i) => {
          const live = inForce(r.settingType)?.id === r.id;
          return (
            <motion.tr key={r.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} className="border-b border-gray-200 hover:bg-gray-50">
              <Td className="font-medium text-gray-900">
                {settingLabel(r.settingType)}
                {live && <span className="ml-2 text-[10px] uppercase tracking-wide bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">In force</span>}
              </Td>
              <Td>
                <span className="font-semibold">{r.settingValue}</span> <span className="text-xs text-gray-500">{UNIFORM_SETTING_META[r.settingType]?.unit}</span>
              </Td>
              <Td className="whitespace-nowrap">
                {fmtDate(r.effectiveFrom)}
                {r.effectiveFrom > todayISO() && <span className="block text-xs text-amber-600">Scheduled</span>}
              </Td>
              <Td>
                <StatusBadge meta={ACTIVE_STATUS_META} value={r.status} size="sm" />
              </Td>
              <Td>
                {isSuper ? (
                  <button onClick={() => toggleStatus(r)} className={`text-sm font-medium hover:underline ${r.status === "ACTIVE" ? "text-red-600" : "text-green-600"}`}>
                    {r.status === "ACTIVE" ? "Retract" : "Reactivate"}
                  </button>
                ) : (
                  <span className="text-xs text-gray-400">—</span>
                )}
              </Td>
            </motion.tr>
          );
        })}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
      <CreateModal open={createOpen} onClose={() => setCreateOpen(false)} onSaved={refresh} />
    </PageShell>
  );
};

export default UniformSettings;
