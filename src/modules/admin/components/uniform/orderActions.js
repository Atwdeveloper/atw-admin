"use client";

import Swal from "sweetalert2";
import { Ban, CheckCircle2, PackageCheck, Truck } from "lucide-react";
import {
  approveUniformOrderAPI,
  cancelUniformOrderAPI,
  dispatchUniformOrderAPI,
  markUniformOrderReceivedAPI,
} from "../../../../api/adminV1/uniformAPI";
import { confirmAction, showApiError, toast } from "../engine/ui";
import { money } from "../../utils/engineMeta";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Lifecycle: ORDERED -approve-> APPROVED -dispatch-> DISPATCHED -mark-received-> RECEIVED,
// and ORDERED/APPROVED -cancel-> CANCELLED. Each action is shown only from its one
// legal starting status and only when the admin holds its permission.
export const ORDER_ACTIONS = [
  {
    key: "approve",
    label: "Approve",
    icon: CheckCircle2,
    tone: "green",
    perm: "approve",
    from: ["ORDERED"],
    call: approveUniformOrderAPI,
    done: "Order approved",
    confirm: (o) => ({
      title: "Approve this uniform order?",
      html: `<p class="text-sm text-gray-700">${esc(o.workerFullName)} · ${o.itemCount ?? o.items?.reduce((s, i) => s + i.quantity, 0) ?? ""} unit(s) · ${Number(o.totalAmount) > 0 ? `<b>${money(o.totalAmount)}</b> payable` : "<b>fully free</b>"}</p>`,
      confirmText: "Approve",
      icon: "question",
    }),
  },
  {
    key: "dispatch",
    label: "Mark Dispatched",
    icon: Truck,
    perm: "dispatch",
    from: ["APPROVED"],
    call: dispatchUniformOrderAPI,
    done: "Order dispatched",
    confirm: () => ({
      title: "Mark this order as dispatched?",
      text: "Once dispatched, the order can no longer be cancelled.",
      confirmText: "Mark Dispatched",
    }),
  },
  {
    key: "receive",
    label: "Mark Received",
    icon: PackageCheck,
    tone: "green",
    perm: "mark_received",
    from: ["DISPATCHED"],
    call: markUniformOrderReceivedAPI,
    done: "Receipt recorded",
    confirm: () => ({
      title: "Record that the worker received this order?",
      text: "Only do this once the worker has confirmed receipt. Received is final.",
      confirmText: "Mark Received",
      icon: "question",
    }),
  },
  {
    key: "cancel",
    label: "Cancel Order",
    icon: Ban,
    danger: true,
    perm: "cancel",
    from: ["ORDERED", "APPROVED"],
  },
];

export const availableActions = (order, hasPermission) =>
  ORDER_ACTIONS.filter((a) => a.from.includes(order?.status) && hasPermission("uniform_order", a.perm));

const askCancelReason = async (order) => {
  const paid = Number(order.totalAmount) > 0;
  const { value, isConfirmed } = await Swal.fire({
    title: "Cancel this uniform order?",
    html: `<p class="text-sm text-gray-600">${
      paid
        ? `The ${money(order.totalAmount)} wallet debit for this order will be flagged for refund.`
        : "Any free units it used go back to the worker's yearly quota."
    }</p>`,
    input: "textarea",
    inputLabel: "Reason (required)",
    inputPlaceholder: "e.g. Worker requested a different size.",
    inputAttributes: { maxlength: 500 },
    showCancelButton: true,
    confirmButtonText: "Cancel Order",
    cancelButtonText: "Keep Order",
    confirmButtonColor: "#d33",
    inputValidator: (v) => (!v?.trim() ? "Please enter a reason." : v.trim().length > 500 ? "At most 500 characters." : undefined),
  });
  return isConfirmed ? value.trim() : null;
};

// Runs one action with its confirmation. Resolves to the updated order detail,
// null if the admin backed out, or false if the backend refused (the order may
// have moved on in another tab — callers reload it).
export const runOrderAction = async (action, order) => {
  try {
    if (action.key === "cancel") {
      const reason = await askCancelReason(order);
      if (!reason) return null;
      const updated = await cancelUniformOrderAPI(order.id, reason);
      toast("Order cancelled");
      return updated;
    }
    if (!(await confirmAction(action.confirm(order)))) return null;
    const updated = await action.call(order.id);
    toast(action.done);
    return updated;
  } catch (e) {
    showApiError(e, `Could not ${action.label.toLowerCase()}`);
    return false;
  }
};
