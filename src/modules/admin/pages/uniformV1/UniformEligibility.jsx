"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Gift, Plus, ShoppingBag, UserSearch } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getUniformOrdersAPI } from "../../../../api/adminV1/uniformAPI";
import { usePagedList } from "../../adminhooks/useEngineData";
import { WorkerSelect } from "../../components/engine/pickers";
import { AccessDenied, EmptyState, Field, ListHeader, PageShell, Pagination, PrimaryButton, StatusBadge, TableCard, Td, Th } from "../../components/engine/ui";
import { UNIFORM_ORDER_STATUS_META, fmtDateTime, money } from "../../utils/engineMeta";
import EligibilityCard, { useUniformEligibility } from "../../components/uniform/EligibilityCard";
import OrderDetailModal from "../../components/uniform/OrderDetailModal";
import PlaceOrderModal from "../../components/uniform/PlaceOrderModal";

const workerLabel = (w) => `${[w.firstName, w.lastName].filter(Boolean).join(" ")} (${w.workerCode})`;

const UniformEligibility = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [worker, setWorker] = useState(null);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const elig = useUniformEligibility(worker?.id);
  const workerId = worker?.id || "";
  const orderFilters = useMemo(() => ({ workerId }), [workerId]);
  const orders = usePagedList({
    fetcher: getUniformOrdersAPI,
    filters: orderFilters,
    pageSize: 10,
    defaultSort: { key: "orderedAt", direction: "desc" },
    toQuery: (f) => (f.workerId ? { workerId: f.workerId } : null),
    errorTitle: "Failed to load this worker's orders",
  });

  if (!permLoading && !hasPermission("uniform_order", "view")) return <AccessDenied icon={Gift} message="You don't have permission to view uniform eligibility." />;
  const refreshAll = () => {
    orders.refresh();
    elig.reload();
  };

  return (
    <PageShell>
      <ListHeader title="Worker Uniform Eligibility" subtitle="Days worked toward the first free uniform, this year's free quota, and the worker's uniform orders.">
        {worker && hasPermission("uniform_order", "place") && (
          <PrimaryButton icon={Plus} disabled={worker.status !== "ACTIVE"} title={worker.status !== "ACTIVE" ? "Only ACTIVE workers can be given an order" : undefined} onClick={() => setPlaceOpen(true)}>
            Place Order
          </PrimaryButton>
        )}
      </ListHeader>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 mb-4">
        <Field label="Worker" hint={worker && worker.status !== "ACTIVE" ? `This worker is ${worker.status} — new orders can't be placed for them.` : undefined}>
          <div className="max-w-md">
            <WorkerSelect value={worker?.id} onChange={(w) => setWorker(w ? { id: w.id, status: w.status, label: workerLabel(w) } : null)} />
          </div>
        </Field>
      </div>

      {!worker ? (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8">
          <EmptyState icon={UserSearch} text="Pick a worker to see their uniform eligibility and orders." />
        </div>
      ) : (
        <>
          <div className="mb-6">
            <EligibilityCard eligibility={elig.eligibility} loading={elig.loading} error={elig.error} onReload={elig.reload} />
          </div>
          <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <ShoppingBag size={18} /> Orders for {worker.label}
          </h3>
          <TableCard
            colSpan={5}
            loading={orders.loading}
            isEmpty={orders.rows.length === 0}
            emptyIcon={ShoppingBag}
            emptyTitle="No uniform orders for this worker yet."
            head={
              <>
                <Th>Order</Th>
                <Th className="text-right">Units</Th>
                <Th>Payable</Th>
                <Th>Status</Th>
                <Th>Ordered</Th>
              </>
            }
          >
            {orders.rows.map((o, i) => (
              <motion.tr key={o.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} onClick={() => setDetail({ id: o.id })} className="border-b border-gray-200 hover:bg-gray-50 cursor-pointer">
                <Td className="font-mono text-gray-900">#{o.id.slice(0, 8).toUpperCase()}</Td>
                <Td className="text-right">{o.itemCount}</Td>
                <Td>{Number(o.totalAmount) > 0 ? money(o.totalAmount) : <span className="text-green-700 font-medium">Free</span>}</Td>
                <Td>
                  <StatusBadge meta={UNIFORM_ORDER_STATUS_META} value={o.status} size="sm" />
                </Td>
                <Td className="whitespace-nowrap">{fmtDateTime(o.orderedAt)}</Td>
              </motion.tr>
            ))}
          </TableCard>
          <Pagination page={orders.page} totalPages={orders.totalPages} onChange={orders.setPage} />
        </>
      )}

      <PlaceOrderModal
        open={placeOpen}
        initialWorker={worker}
        onClose={() => setPlaceOpen(false)}
        onPlaced={(order) => {
          refreshAll();
          setDetail({ id: order.id, initial: order });
        }}
      />
      <OrderDetailModal orderId={detail?.id} initialOrder={detail?.initial} onClose={() => setDetail(null)} onChanged={refreshAll} />
    </PageShell>
  );
};

export default UniformEligibility;
