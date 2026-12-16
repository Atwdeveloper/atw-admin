"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, ListChecks, MinusCircle, Pencil, Plus, Search, Shirt, Tags, Trash2 } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import { dressTypesAPI, uniformItemsAPI } from "../../../../api/adminV1/uniformAPI";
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
  RowActions,
  SelectInput,
  StatusBadge,
  SubmitButton,
  TableCard,
  Tabs,
  Td,
  TextInput,
  Th,
  confirmAction,
  showApiError,
  toast,
} from "../../components/engine/ui";
import { ACTIVE_STATUS_META, money } from "../../utils/engineMeta";

const PERM = "uniform_catalog";
const STATUS_OPTIONS = [
  { id: "ACTIVE", name: "Active" },
  { id: "INACTIVE", name: "Inactive" },
];

const RESOURCES = {
  types: {
    label: "Dress Types",
    noun: "dress type",
    icon: Tags,
    api: dressTypesAPI,
    blurb: "Categories (Shirt, Trousers, Cap…). Deactivating one stops its items from being newly ordered.",
    deleteBlocked: "Deactivate it instead, or delete its catalog items first.",
  },
  items: {
    label: "Catalog Items",
    noun: "catalog item",
    icon: Shirt,
    api: uniformItemsAPI,
    blurb: "The ATW price list. Name and price are copied onto each order line when ordered, so editing here never changes a past order.",
    deleteBlocked: "It's used by existing orders — deactivate it instead.",
  },
};

// ---- Create / edit modal ----------------------------------------------------------------------
const EditModal = ({ kind, open, row, onClose, onSaved, dressTypes }) => {
  const res = RESOURCES[kind];
  const editing = !!row;
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      kind === "types"
        ? { name: row?.name || "" }
        : { name: row?.name || "", dressTypeId: row?.dressTypeId || "", price: row?.price !== undefined && row?.price !== null ? String(row.price) : "" },
    );
  }, [open, row, kind]);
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
    const max = kind === "types" ? 100 : 150;
    if (!form.name?.trim()) e.name = "Name is required";
    else if (form.name.trim().length > max) e.name = `At most ${max} characters`;
    if (kind === "items") {
      if (!form.dressTypeId) e.dressTypeId = "Pick a dress type";
      if (!form.price) e.price = "Price is required";
      else if (!/^\d{1,8}(\.\d{1,2})?$/.test(form.price) || Number(form.price) <= 0) e.price = "A positive amount with at most 2 decimals";
    }
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async () => {
    if (!validate()) return;
    setBusy(true);
    const body = kind === "types" ? { name: form.name.trim() } : { name: form.name.trim(), dressTypeId: form.dressTypeId, price: Number(form.price) };
    try {
      if (editing) await res.api.update(row.id, body);
      else await res.api.create(body);
      toast(editing ? "Saved" : `${res.noun.charAt(0).toUpperCase()}${res.noun.slice(1)} created`);
      onSaved();
      onClose();
    } catch (err) {
      const e = apiError(err);
      if (Object.keys(e.fieldErrors).length) setErrors((p) => ({ ...p, ...e.fieldErrors }));
      if (e.code === "CONFLICT") setErrors((p) => ({ ...p, name: e.message }));
      showApiError(err, editing ? "Could not save" : "Could not create");
    } finally {
      setBusy(false);
    }
  };

  const typeOptions = dressTypes
    .filter((t) => t.status === "ACTIVE" || t.id === form.dressTypeId)
    .map((t) => ({ value: t.id, label: t.status === "ACTIVE" ? t.name : `${t.name} (inactive)` }));

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      icon={res.icon}
      title={editing ? `Edit ${res.noun}` : `New ${res.noun}`}
      footer={
        <ModalFooter onCancel={onClose} busy={busy}>
          <SubmitButton busy={busy} onClick={submit}>
            {editing ? "Save" : "Create"}
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-4">
        <Field label="Name" required error={errors.name} hint={kind === "types" ? "Must be unique across dress types." : "Must be unique within its dress type."}>
          <TextInput value={form.name || ""} maxLength={kind === "types" ? 100 : 150} placeholder={kind === "types" ? "e.g. Rain Coat" : "e.g. Half-Sleeve Shirt – Blue"} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
        </Field>
        {kind === "items" && (
          <>
            <Field label="Dress Type" required error={errors.dressTypeId}>
              <SelectInput value={form.dressTypeId || ""} onChange={(e) => set({ dressTypeId: e.target.value })} options={typeOptions} placeholder="Select dress type" error={errors.dressTypeId} />
            </Field>
            <Field label="Price (₹)" required error={errors.price} hint="ATW's price per unit, charged once a worker's free quota is used up.">
              <TextInput inputMode="decimal" value={form.price || ""} placeholder="300.00" onChange={(e) => /^\d*\.?\d{0,2}$/.test(e.target.value) && set({ price: e.target.value })} error={errors.price} />
            </Field>
            {editing && <Notice tone="info">Orders already placed keep the name and price they were placed with.</Notice>}
          </>
        )}
      </div>
    </Modal>
  );
};

// ---- One tab ---------------------------------------------------------------------------------------
const ResourceTab = ({ kind, dressTypes, onTypesChanged }) => {
  const res = RESOURCES[kind];
  const { hasPermission } = useAdminPermissions();
  const [search, setSearch] = useState("");
  const [statuses, setStatuses] = useState([]);
  const [typeIds, setTypeIds] = useState([]);
  const [selected, setSelected] = useState([]);
  const [modal, setModal] = useState(null); // { row } | {}
  const filters = useMemo(() => ({ search, statuses, typeIds }), [search, statuses, typeIds]);
  const list = usePagedList({
    fetcher: res.api.list,
    filters,
    pageSize: 20,
    defaultSort: { key: "name", direction: "asc" },
    toQuery: (f) => ({
      search: f.search.trim() || undefined,
      statuses: f.statuses.length ? f.statuses : undefined,
      ...(kind === "items" && f.typeIds.length ? { dressTypeIds: f.typeIds } : {}),
    }),
    errorTitle: `Failed to load ${res.label.toLowerCase()}`,
  });
  useEffect(() => setSelected([]), [list.rows]);

  const canCreate = hasPermission(PERM, "create");
  const canEdit = hasPermission(PERM, "edit");
  const canToggle = hasPermission(PERM, "toggle_status");
  const canDelete = hasPermission(PERM, "delete");
  const canSelect = canToggle || canDelete;
  const changed = () => {
    list.refresh();
    if (kind === "types") onTypesChanged();
  };
  const nameOf = (id) => list.rows.find((r) => r.id === id)?.name || id.slice(0, 8);

  const toggleStatus = async (row) => {
    const target = row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    if (target === "INACTIVE") {
      const ok = await confirmAction({
        title: `Deactivate “${row.name}”?`,
        text: kind === "types" ? "Its catalog items can't be newly ordered while it's inactive. Existing orders are unaffected." : "It can't be newly ordered while inactive. Existing orders are unaffected.",
        confirmText: "Deactivate",
        danger: true,
      });
      if (!ok) return;
    }
    try {
      list.patchRow(await res.api.setStatus(row.id, target));
      if (kind === "types") onTypesChanged();
      toast(target === "ACTIVE" ? "Activated" : "Deactivated");
    } catch (e) {
      showApiError(e, "Could not change status");
    }
  };

  const remove = async (row) => {
    const ok = await confirmAction({
      title: `Delete “${row.name}”?`,
      text: `This permanently deletes the ${res.noun}. If it's still in use the delete is refused — deactivating is the safe alternative.`,
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await res.api.remove(row.id);
      toast("Deleted");
      changed();
    } catch (e) {
      const err = apiError(e);
      showApiError(e, err.code === "CONFLICT" ? `Can't delete this ${res.noun}` : "Could not delete", res.deleteBlocked);
    }
  };

  const bulkStatus = async (status) => {
    const ok = await confirmAction({ title: `${status === "ACTIVE" ? "Activate" : "Deactivate"} ${selected.length} ${res.noun}(s)?`, confirmText: "Yes", danger: status === "INACTIVE" });
    if (!ok) return;
    try {
      const result = await res.api.bulkStatus(selected, status);
      showBulkSummary({ title: "Bulk status", verb: "updated", result, nameOf, noun: [res.noun, `${res.noun}s`] });
      changed();
    } catch (e) {
      showApiError(e, "Bulk update failed");
    }
  };

  const bulkDelete = async () => {
    const ok = await confirmAction({
      title: `Delete ${selected.length} ${res.noun}(s)?`,
      text: "Rows still in use are skipped and listed afterwards.",
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      const result = await res.api.bulkDelete(selected);
      showBulkSummary({ title: "Bulk delete", verb: "deleted", result, nameOf, noun: [res.noun, `${res.noun}s`] });
      changed();
    } catch (e) {
      showApiError(e, "Bulk delete failed");
    }
  };

  const cols = kind === "items" ? 6 : 4;
  return (
    <>
      <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-64">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name…" className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg" />
        </div>
        {kind === "items" && (
          <MultiFilter icon={Tags} placeholder="Dress type" options={dressTypes.map((t) => ({ id: t.id, name: t.name }))} selected={typeIds} onChange={setTypeIds} width="w-52" />
        )}
        <MultiFilter icon={ListChecks} placeholder="Status" options={STATUS_OPTIONS} selected={statuses} onChange={setStatuses} width="w-40" />
        <div className="flex-1" />
        {selected.length > 0 && (
          <>
            {canToggle && (
              <>
                <PrimaryButton tone="outline" icon={CheckCircle2} onClick={() => bulkStatus("ACTIVE")}>
                  Activate {selected.length}
                </PrimaryButton>
                <PrimaryButton tone="outline" icon={MinusCircle} onClick={() => bulkStatus("INACTIVE")}>
                  Deactivate {selected.length}
                </PrimaryButton>
              </>
            )}
            {canDelete && (
              <PrimaryButton tone="outline" icon={Trash2} className="!text-red-600" onClick={bulkDelete}>
                Delete {selected.length}
              </PrimaryButton>
            )}
          </>
        )}
        {canCreate && (
          <PrimaryButton icon={Plus} onClick={() => setModal({})}>
            {kind === "types" ? "New Dress Type" : "New Item"}
          </PrimaryButton>
        )}
      </div>
      <p className="text-sm text-gray-500 mb-3">{res.blurb}</p>

      <TableCard
        colSpan={cols}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={res.icon}
        emptyTitle={`No ${res.label.toLowerCase()} found.`}
        emptyHint={kind === "items" && canCreate ? "A fresh install has dress types but no priced items — add the first one above." : undefined}
        head={
          <>
            <Th>
              {canSelect && (
                <input type="checkbox" checked={list.rows.length > 0 && selected.length === list.rows.length} onChange={() => setSelected(selected.length === list.rows.length ? [] : list.rows.map((r) => r.id))} />
              )}
            </Th>
            <SortableHeader label="Name" sortKey="name" sortConfig={list.sortConfig} onSort={list.handleSort} />
            {kind === "items" && <Th>Dress Type</Th>}
            {kind === "items" && <SortableHeader label="Price" sortKey="price" sortConfig={list.sortConfig} onSort={list.handleSort} />}
            <SortableHeader label="Status" sortKey="status" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((r, i) => (
          <motion.tr key={r.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} className="border-b border-gray-200 hover:bg-gray-50">
            <Td>{canSelect && <input type="checkbox" checked={selected.includes(r.id)} onChange={() => setSelected((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))} />}</Td>
            <Td className="font-medium text-gray-900">{r.name}</Td>
            {kind === "items" && <Td>{r.dressTypeName || "—"}</Td>}
            {kind === "items" && <Td className="whitespace-nowrap">{money(r.price)}</Td>}
            <Td>
              <StatusBadge meta={ACTIVE_STATUS_META} value={r.status} size="sm" />
            </Td>
            <Td>
              <RowActions
                items={[
                  { label: "Edit", icon: Pencil, hidden: !canEdit, onClick: () => setModal({ row: r }) },
                  {
                    label: r.status === "ACTIVE" ? "Deactivate" : "Activate",
                    icon: r.status === "ACTIVE" ? MinusCircle : CheckCircle2,
                    tone: r.status === "ACTIVE" ? undefined : "green",
                    hidden: !canToggle,
                    onClick: () => toggleStatus(r),
                  },
                  { label: "Delete", icon: Trash2, danger: true, divider: true, hidden: !canDelete, onClick: () => remove(r) },
                ]}
              />
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
      <EditModal kind={kind} open={!!modal} row={modal?.row} onClose={() => setModal(null)} onSaved={changed} dressTypes={dressTypes} />
    </>
  );
};

// ---- Page ------------------------------------------------------------------------------------------
const UniformCatalog = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [tab, setTab] = useState("items");
  const [dressTypes, setDressTypes] = useState([]);
  const [typesTick, setTypesTick] = useState(0);
  const allowed = hasPermission(PERM, "view");

  useEffect(() => {
    if (!allowed) return;
    dressTypesAPI
      .list({ size: 100, sort: "name,asc" })
      .then((p) => setDressTypes(p?.content || []))
      .catch(() => setDressTypes([]));
  }, [allowed, typesTick]);

  if (!permLoading && !allowed) return <AccessDenied icon={Shirt} message="You don't have permission to view the uniform catalog." />;
  if (permLoading) return null;

  return (
    <PageShell>
      <ListHeader title="Uniform Catalog" subtitle="Dress types and the ATW-priced items workers can order." />
      <Tabs
        tabs={[
          { key: "items", label: "Catalog Items", icon: Shirt },
          { key: "types", label: "Dress Types", icon: Tags },
        ]}
        value={tab}
        onChange={setTab}
      />
      <ResourceTab key={tab} kind={tab} dressTypes={dressTypes} onTypesChanged={() => setTypesTick((t) => t + 1)} />
    </PageShell>
  );
};

export default UniformCatalog;
