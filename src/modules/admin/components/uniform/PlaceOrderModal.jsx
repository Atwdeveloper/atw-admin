"use client";

import { useEffect, useMemo, useState } from "react";
import { Gift, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { dressTypesAPI, placeUniformOrderAPI, uniformItemsAPI } from "../../../../api/adminV1/uniformAPI";
import { apiError } from "../../../../api/javaApi";
import { WorkerSelect } from "../engine/pickers";
import { Field, FieldError, Modal, ModalFooter, Notice, SelectInput, SubmitButton, TextInput, showApiError, toast } from "../engine/ui";
import { money } from "../../utils/engineMeta";
import EligibilityCard, { useUniformEligibility } from "./EligibilityCard";

let lineSeq = 0;
const newLine = () => ({ key: ++lineSeq, uniformItemId: "", size: "", quantity: "1" });

// Orderable catalog: ACTIVE items whose dress type is also ACTIVE (an inactive
// dress type hides its items from new orders).
const useOrderableCatalog = (open) => {
  const [state, setState] = useState({ items: [], loading: false, error: null });
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    Promise.all([
      uniformItemsAPI.list({ statuses: ["ACTIVE"], size: 100, sort: "name,asc" }),
      dressTypesAPI.list({ statuses: ["ACTIVE"], size: 100, sort: "name,asc" }),
    ])
      .then(([items, types]) => {
        const activeTypes = new Set((types?.content || []).map((t) => t.id));
        alive && setState({ items: (items?.content || []).filter((i) => activeTypes.has(i.dressTypeId)), loading: false, error: null });
      })
      .catch((e) => alive && setState({ items: [], loading: false, error: apiError(e, "Could not load the uniform catalog.") }));
    return () => {
      alive = false;
    };
  }, [open]);
  return state;
};

const PlaceOrderModal = ({ open, onClose, onPlaced, initialWorker = null }) => {
  const [worker, setWorker] = useState(null);
  const [lines, setLines] = useState([newLine()]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const catalog = useOrderableCatalog(open);
  const { eligibility, loading: eLoading, error: eError, reload } = useUniformEligibility(open ? worker?.id : null);

  useEffect(() => {
    if (open) {
      setWorker(initialWorker);
      setLines([newLine()]);
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const itemById = useMemo(() => new Map(catalog.items.map((i) => [i.id, i])), [catalog.items]);
  const groups = useMemo(() => {
    const g = new Map();
    catalog.items.forEach((i) => {
      if (!g.has(i.dressTypeName)) g.set(i.dressTypeName, []);
      g.get(i.dressTypeName).push(i);
    });
    return [...g.entries()].sort(([a], [b]) => String(a).localeCompare(String(b)));
  }, [catalog.items]);

  const setLine = (key, patch) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setErrors((e) => {
      const n = { ...e };
      Object.keys(patch).forEach((f) => delete n[`${key}.${f}`]);
      delete n.lines;
      return n;
    });
  };

  const totalUnits = lines.reduce((s, l) => s + (parseInt(l.quantity, 10) || 0), 0);
  const freeLeft = eligibility?.freeUnitsRemainingThisYear ?? null;
  const willBeFree = freeLeft === null ? null : Math.min(freeLeft, totalUnits);

  const validate = () => {
    const e = {};
    if (!worker) e.worker = "Pick a worker";
    else if (worker.status && worker.status !== "ACTIVE") e.worker = "Only an ACTIVE worker can be given a uniform order";
    if (!lines.length) e.lines = "Add at least one item";
    lines.forEach((l) => {
      if (!l.uniformItemId) e[`${l.key}.uniformItemId`] = "Pick an item";
      if (!l.size.trim()) e[`${l.key}.size`] = "Enter a size";
      const q = Number(l.quantity);
      if (!/^\d+$/.test(l.quantity) || q < 1) e[`${l.key}.quantity`] = "At least 1";
      else if (q > 99) e[`${l.key}.quantity`] = "At most 99";
    });
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async () => {
    if (!validate()) return;
    setBusy(true);
    try {
      const order = await placeUniformOrderAPI(
        worker.id,
        lines.map((l) => ({ uniformItemId: l.uniformItemId, size: l.size.trim(), quantity: Number(l.quantity) })),
      );
      toast("Uniform order placed");
      onPlaced?.(order);
      onClose();
    } catch (err) {
      showApiError(err, "Could not place the order");
      reload();
    } finally {
      setBusy(false);
    }
  };

  const noCatalog = !catalog.loading && !catalog.error && catalog.items.length === 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      icon={ShoppingBag}
      title="Place Uniform Order"
      subtitle="Placed on the worker's behalf. Free units are applied automatically; the rest is charged at the ATW catalog price."
      footer={
        <ModalFooter
          onCancel={onClose}
          busy={busy}
          left={
            totalUnits > 0 && willBeFree !== null ? (
              <span className="flex items-center gap-1.5">
                <Gift size={14} className="text-green-600" />
                {totalUnits} unit(s) · up to <b className="text-green-700">{willBeFree}</b> free
              </span>
            ) : null
          }
        >
          <SubmitButton busy={busy} disabled={catalog.loading || !!catalog.error || noCatalog} onClick={submit}>
            Place Order
          </SubmitButton>
        </ModalFooter>
      }
    >
      <div className="space-y-5">
        <Field label="Worker" required error={errors.worker} hint={initialWorker ? undefined : "Only ACTIVE workers are listed."}>
          <WorkerSelect
            value={worker?.id}
            initialLabel={initialWorker ? initialWorker.label : undefined}
            activeOnly
            disabled={!!initialWorker}
            error={errors.worker}
            onChange={(w) => {
              setWorker(w ? { id: w.id, status: w.status, label: `${[w.firstName, w.lastName].filter(Boolean).join(" ")} (${w.workerCode})` } : null);
              setErrors((e) => ({ ...e, worker: undefined }));
            }}
          />
        </Field>

        {worker && <EligibilityCard eligibility={eligibility} loading={eLoading} error={eError} onReload={reload} compact />}

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm text-slate-600">
              Items <span className="text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={() => setLines((ls) => [...ls, newLine()])}
              disabled={lines.length >= 20}
              className="text-sm text-blue-600 hover:underline flex items-center gap-1 disabled:opacity-40"
            >
              <Plus size={14} /> Add item
            </button>
          </div>

          {catalog.error ? (
            <Notice tone="danger">
              {catalog.error.code === "ACCESS_DENIED"
                ? "Picking items needs the Uniform Catalog → View permission as well. Ask a super admin to grant it."
                : catalog.error.message}
            </Notice>
          ) : noCatalog ? (
            <Notice tone="warning">No active catalog items yet. Add priced items under Uniform → Catalog first.</Notice>
          ) : (
            <div className="space-y-3">
              {lines.map((l, idx) => {
                const item = itemById.get(l.uniformItemId);
                return (
                  <div key={l.key} className="grid grid-cols-12 gap-3 items-start bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <div className="col-span-12 md:col-span-6">
                      <Field label={`Item ${idx + 1}`} error={errors[`${l.key}.uniformItemId`]} hint={item ? `${money(item.price)} each (catalog price)` : undefined}>
                        <select
                          value={l.uniformItemId}
                          disabled={catalog.loading}
                          onChange={(e) => setLine(l.key, { uniformItemId: e.target.value })}
                          className={`w-full px-3 py-2 rounded-lg border text-sm bg-white ${errors[`${l.key}.uniformItemId`] ? "border-red-500" : "border-gray-300"}`}
                        >
                          <option value="">{catalog.loading ? "Loading catalog…" : "Select item"}</option>
                          {groups.map(([type, items]) => (
                            <optgroup key={type} label={type}>
                              {items.map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.name} — {money(i.price)}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </Field>
                    </div>
                    <div className="col-span-5 md:col-span-3">
                      <Field label="Size" error={errors[`${l.key}.size`]}>
                        <TextInput value={l.size} maxLength={20} placeholder="e.g. L, 42" onChange={(e) => setLine(l.key, { size: e.target.value })} error={errors[`${l.key}.size`]} />
                      </Field>
                    </div>
                    <div className="col-span-5 md:col-span-2">
                      <Field label="Qty" error={errors[`${l.key}.quantity`]}>
                        <TextInput inputMode="numeric" value={l.quantity} onChange={(e) => /^\d{0,2}$/.test(e.target.value) && setLine(l.key, { quantity: e.target.value })} error={errors[`${l.key}.quantity`]} />
                      </Field>
                    </div>
                    <div className="col-span-2 md:col-span-1 pt-6 flex justify-end">
                      <button
                        type="button"
                        title="Remove item"
                        disabled={lines.length === 1}
                        onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                        className="p-2 rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
              <FieldError message={errors.lines} />
            </div>
          )}
        </div>

        <Notice tone="info">
          The server decides the free/paid split (free units are used in the order the items are listed) and the payable amount. A line that only partly fits the free quota comes back as two lines.
        </Notice>
      </div>
    </Modal>
  );
};

export default PlaceOrderModal;
