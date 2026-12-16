"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Eye, ListChecks, Plus, ShoppingBag } from "lucide-react";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import { UNIFORM_ORDER_STATUSES, getUniformOrdersAPI } from "../../../../api/adminV1/uniformAPI";
import { usePagedList } from "../../adminhooks/useEngineData";
import { MultiFilter } from "../../components/worker/ListingFilters";
import { WorkerSelect } from "../../components/engine/pickers";
import { AccessDenied, FilterPanel, FilterToggle, ListHeader, PageShell, Pagination, PrimaryButton, RowActions, StatusBadge, TableCard, Td, Th } from "../../components/engine/ui";
import { UNIFORM_ORDER_STATUS_META, ageing, fmtDateTime, money } from "../../utils/engineMeta";
import OrderDetailModal from "../../components/uniform/OrderDetailModal";
import PlaceOrderModal from "../../components/uniform/PlaceOrderModal";
import { availableActions, runOrderAction } from "../../components/uniform/orderActions";

const DEFAULT = { workerId: "", statuses: [] };
const QUICK = [
  { key: "all", label: "All", statuses: [] },
  { key: "approval", label: "Awaiting approval", statuses: ["ORDERED"] },
  { key: "dispatch", label: "To dispatch", statuses: ["APPROVED"] },
  { key: "transit", label: "Dispatched", statuses: ["DISPATCHED"] },
];

const lastUpdate = (o) => o.cancelledAt || o.receivedAt || o.dispatchedAt || o.approvedAt || o.orderedAt;

const UniformOrders = () => {
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [filters, setFilters] = useState(DEFAULT);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [detail, setDetail] = useState(null); // { id, initial }
  const list = usePagedList({
    fetcher: getUniformOrdersAPI,
    filters,
    pageSize: 20,
    defaultSort: { key: "orderedAt", direction: "desc" },
    toQuery: (f) => ({ workerId: f.workerId || undefined, statuses: f.statuses.length ? f.statuses : undefined }),
    errorTitle: "Failed to load uniform orders",
  });

  if (!permLoading && !hasPermission("uniform_order", "view")) return <AccessDenied icon={ShoppingBag} message="You don't have permission to view uniform orders." />;
  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));
  const quick = QUICK.find((q) => q.statuses.join() === filters.statuses.join())?.key;

  const act = async (action, row) => {
    const updated = await runOrderAction(action, row);
    if (updated !== null) list.refresh();
  };

  return (
    <PageShell>
      <ListHeader title="Uniform Orders" count={list.totalRecords} countIcon={ShoppingBag} attached={filtersVisible} subtitle="Every order goes Ordered → Approved → Dispatched → Received. Placed and confirmed by admins on the worker's behalf.">
        <FilterToggle open={filtersVisible} onClick={() => setFiltersVisible((v) => !v)} />
        {hasPermission("uniform_order", "place") && (
          <PrimaryButton icon={Plus} onClick={() => setPlaceOpen(true)}>
            Place Order
          </PrimaryButton>
        )}
      </ListHeader>

      <FilterPanel visible={filtersVisible} onClear={() => setFilters(DEFAULT)}>
        <div className="w-72">
          <WorkerSelect value={filters.workerId} onChange={(w) => set("workerId", w?.id || "")} compact />
        </div>
        <MultiFilter
          icon={ListChecks}
          placeholder="Status"
          options={UNIFORM_ORDER_STATUSES.map((s) => ({ id: s, name: UNIFORM_ORDER_STATUS_META[s].label }))}
          selected={filters.statuses}
          onChange={(v) => set("statuses", v)}
        />
      </FilterPanel>

      <div className="flex flex-wrap gap-2 mb-4">
        {QUICK.map((q) => (
          <button
            key={q.key}
            onClick={() => set("statuses", q.statuses)}
            className={`px-3 py-1.5 rounded-full text-sm border transition ${quick === q.key ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"}`}
          >
            {q.label}
          </button>
        ))}
      </div>

      <TableCard
        colSpan={7}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={ShoppingBag}
        emptyTitle="No uniform orders found."
        emptyHint={hasPermission("uniform_order", "place") ? "Place one with “Place Order” above." : undefined}
        head={
          <>
            <SortableHeader label="Order" sortKey="orderedAt" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Worker</Th>
            <Th className="text-right">Units</Th>
            <SortableHeader label="Payable" sortKey="totalAmount" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Status" sortKey="status" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Last update</Th>
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((o, i) => (
          <motion.tr
            key={o.id}
            variants={tableRowVariants}
            initial="hidden"
            animate="visible"
            transition={{ delay: i * 0.02 }}
            onClick={() => setDetail({ id: o.id })}
            className="border-b border-gray-200 hover:bg-gray-50 cursor-pointer"
          >
            <Td className="whitespace-nowrap">
              <p className="font-mono text-gray-900">#{o.id.slice(0, 8).toUpperCase()}</p>
              <p className="text-xs text-gray-500">{fmtDateTime(o.orderedAt)}</p>
            </Td>
            <Td>
              <p className="font-medium text-gray-900">{o.workerFullName || "—"}</p>
              <p className="text-xs text-gray-500">{o.workerCode}</p>
            </Td>
            <Td className="text-right">{o.itemCount}</Td>
            <Td className="whitespace-nowrap">{Number(o.totalAmount) > 0 ? money(o.totalAmount) : <span className="text-green-700 font-medium">Free</span>}</Td>
            <Td>
              <StatusBadge meta={UNIFORM_ORDER_STATUS_META} value={o.status} size="sm" />
            </Td>
            <Td className="whitespace-nowrap text-xs text-gray-500">
              {fmtDateTime(lastUpdate(o))}
              {o.status === "ORDERED" && <span className="block text-amber-600">waiting {ageing(o.orderedAt)}</span>}
            </Td>
            <Td>
              <RowActions
                items={[
                  { label: "View details", icon: Eye, onClick: () => setDetail({ id: o.id }) },
                  ...availableActions(o, hasPermission).map((a, idx) => ({
                    label: a.label,
                    icon: a.icon,
                    danger: a.danger,
                    tone: a.tone,
                    divider: idx === 0,
                    onClick: () => act(a, o),
                  })),
                ]}
              />
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />

      <PlaceOrderModal
        open={placeOpen}
        onClose={() => setPlaceOpen(false)}
        onPlaced={(order) => {
          list.refresh();
          setDetail({ id: order.id, initial: order });
        }}
      />
      <OrderDetailModal orderId={detail?.id} initialOrder={detail?.initial} onClose={() => setDetail(null)} onChanged={() => list.refresh()} />
    </PageShell>
  );
};

export default UniformOrders;
