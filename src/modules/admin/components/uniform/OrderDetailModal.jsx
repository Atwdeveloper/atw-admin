"use client";

import { useEffect, useState } from "react";
import { Ban, Calendar, Gift, History, IndianRupee, Package, ShoppingBag, User } from "lucide-react";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getUniformOrderAPI } from "../../../../api/adminV1/uniformAPI";
import { useEntityNames } from "../../adminhooks/useEngineData";
import { Card, DetailItem, EmptyState, Modal, ModalFooter, Notice, PageLoader, PrimaryButton, StatusBadge, showApiError } from "../engine/ui";
import { UNIFORM_ORDER_STATUS_META, fmtDateTime, metaLabel, money } from "../../utils/engineMeta";
import { availableActions, runOrderAction } from "./orderActions";
import WorkerContactCard from "./WorkerContactCard";

const shortId = (id) => (id ? `#${id.slice(0, 8).toUpperCase()}` : "");

const OrderDetailModal = ({ orderId, initialOrder = null, onClose, onChanged }) => {
  const { hasPermission } = useAdminPermissions();
  const [order, setOrder] = useState(initialOrder);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = !!orderId;

  const load = () => {
    if (!orderId) return undefined;
    let alive = true;
    setLoading(true);
    getUniformOrderAPI(orderId)
      .then((o) => alive && setOrder(o))
      .catch((e) => {
        if (!alive) return;
        showApiError(e, "Could not load the order");
        onClose();
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  };

  useEffect(() => {
    // A freshly placed order already carries the full detail — skip the refetch.
    if (initialOrder && initialOrder.id === orderId) {
      setOrder(initialOrder);
      return undefined;
    }
    setOrder(null);
    return load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const names = useEntityNames({
    adminIds: order
      ? [order.placedByAdminId, order.approvedByAdminId, order.dispatchedByAdminId, order.receivedRecordedByAdminId, order.cancelledByAdminId]
      : [],
  });

  const act = async (action) => {
    setBusy(true);
    const updated = await runOrderAction(action, order);
    setBusy(false);
    if (updated) {
      setOrder(updated);
      onChanged?.(updated);
    } else if (updated === false) {
      load();
      onChanged?.();
    }
  };

  const actions = order ? availableActions(order, hasPermission) : [];
  const items = order?.items || [];
  const units = items.reduce((s, i) => s + i.quantity, 0);
  const freeUnits = items.filter((i) => i.free).reduce((s, i) => s + i.quantity, 0);
  const history = [...(order?.statusHistory || [])].sort((a, b) => new Date(b.changedAt) - new Date(a.changedAt));

  const steps = order
    ? [
        { label: "Ordered", at: order.orderedAt, by: order.placedByAdminId },
        { label: "Approved", at: order.approvedAt, by: order.approvedByAdminId },
        { label: "Dispatched", at: order.dispatchedAt, by: order.dispatchedByAdminId },
        { label: "Received", at: order.receivedAt, by: order.receivedRecordedByAdminId },
      ]
    : [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      icon={ShoppingBag}
      title={order ? `Uniform Order ${shortId(order.id)}` : "Uniform Order"}
      subtitle={order ? `${order.workerFullName || "Worker"} · ${order.workerCode || ""}` : undefined}
      badge={order && <StatusBadge meta={UNIFORM_ORDER_STATUS_META} value={order.status} size="sm" />}
      footer={
        order && (
          <ModalFooter onCancel={onClose} cancelLabel="Close" busy={busy} left={actions.length === 0 && order.status !== "RECEIVED" && order.status !== "CANCELLED" ? "You don't have permission for the next step." : null}>
            {actions.map((a) => (
              <PrimaryButton key={a.key} icon={a.icon} tone={a.danger ? "red" : a.tone === "green" ? "green" : "blue"} disabled={busy} onClick={() => act(a)}>
                {a.label}
              </PrimaryButton>
            ))}
          </ModalFooter>
        )
      }
    >
      {!order || loading ? (
        <PageLoader />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <DetailItem icon={<User size={14} />} label="Worker" value={order.workerFullName} />
            <DetailItem icon={<Calendar size={14} />} label="Ordered" value={fmtDateTime(order.orderedAt)} />
            <DetailItem icon={<Package size={14} />} label="Units" value={`${units} (${freeUnits} free)`} />
            <DetailItem
              icon={<IndianRupee size={14} />}
              label="Payable"
              value={Number(order.totalAmount) > 0 ? money(order.totalAmount) : <span className="text-green-700 font-semibold">Free (₹0.00)</span>}
            />
          </div>

          <WorkerContactCard workerId={order.workerId} fallbackName={order.workerFullName} />

          {order.status === "CANCELLED" && (
            <Notice tone="danger" icon={Ban}>
              Cancelled {fmtDateTime(order.cancelledAt)} by {names.adminName(order.cancelledByAdminId)}
              {order.cancellationReason && <span className="block mt-0.5">“{order.cancellationReason}”</span>}
              <span className="block text-xs mt-1 opacity-80">
                {Number(order.totalAmount) > 0 ? "The wallet debit for this order is flagged for refund." : "Its free units went back to the worker's yearly quota."}
              </span>
            </Notice>
          )}

          <Card title="Items" icon={<Package size={18} className="text-blue-600" />}>
            <div className="overflow-x-auto -mx-2">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="px-2 py-2 font-medium">Item</th>
                    <th className="px-2 py-2 font-medium">Size</th>
                    <th className="px-2 py-2 font-medium text-right">Qty</th>
                    <th className="px-2 py-2 font-medium">Pricing</th>
                    <th className="px-2 py-2 font-medium text-right">Unit price</th>
                    <th className="px-2 py-2 font-medium text-right">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-2 py-2">
                        <p className="font-medium text-slate-900">{i.itemNameSnapshot}</p>
                        <p className="text-xs text-slate-500">{i.dressTypeNameSnapshot}</p>
                      </td>
                      <td className="px-2 py-2">{i.size || "—"}</td>
                      <td className="px-2 py-2 text-right">{i.quantity}</td>
                      <td className="px-2 py-2">
                        {i.free ? (
                          <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border bg-[#DCFCE7] text-[#16A34A] border-[#86EFAC]">
                            <Gift size={11} /> Free
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]">
                            <IndianRupee size={11} /> Paid
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap">{money(i.unitPriceSnapshot)}</td>
                      <td className="px-2 py-2 text-right whitespace-nowrap font-medium">{money(i.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5} className="px-2 pt-3 text-right text-slate-600">
                      Order total (paid lines only)
                    </td>
                    <td className="px-2 pt-3 text-right font-semibold text-slate-900 whitespace-nowrap">{money(order.totalAmount)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="text-[11px] text-slate-400 mt-2">Names and prices are snapshots from when the order was placed — later catalog changes don't affect them.</p>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card title="Progress" icon={<ShoppingBag size={18} className="text-blue-600" />}>
              <ol className="space-y-3">
                {steps.map((s) => (
                  <li key={s.label} className="flex items-start gap-3">
                    <span className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${s.at ? "bg-green-500" : "bg-slate-300"}`} />
                    <div className="text-sm">
                      <p className={s.at ? "font-medium text-slate-900" : "text-slate-400"}>{s.label}</p>
                      {s.at && (
                        <p className="text-xs text-slate-500">
                          {fmtDateTime(s.at)} · {names.adminName(s.by)}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>

            <Card title="Status history" icon={<History size={18} className="text-blue-600" />}>
              {history.length === 0 ? (
                <EmptyState text="No history recorded." />
              ) : (
                <ol className="space-y-3">
                  {history.map((h, idx) => (
                    <li key={`${h.changedAt}-${idx}`} className="text-sm border-l-2 border-slate-200 pl-3">
                      <p className="text-slate-900">
                        {h.fromStatus ? `${metaLabel(UNIFORM_ORDER_STATUS_META, h.fromStatus)} → ` : ""}
                        <b>{metaLabel(UNIFORM_ORDER_STATUS_META, h.toStatus)}</b>
                      </p>
                      <p className="text-xs text-slate-500">
                        {fmtDateTime(h.changedAt)} · {h.changedByAdminEmail || "—"}
                      </p>
                      {h.reason && <p className="text-xs text-slate-600 mt-0.5">“{h.reason}”</p>}
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default OrderDetailModal;
