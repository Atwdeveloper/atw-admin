"use client";

import { useMemo } from "react";
import { History } from "lucide-react";
import { motion } from "framer-motion";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { getPartnerStatusHistoryAPI } from "../../../../api/adminV1/partnerAPI";
import { usePagedList } from "../../adminhooks/useEngineData";
import { Pagination, StatusBadge, TableCard, Td, Th } from "../engine/ui";
import { PARTNER_STATUS_META, fmtDateTime } from "../../utils/engineMeta";

// Append-only audit of status changes, newest first. `refreshKey` reloads after a status change.
const PartnerHistoryTab = ({ partnerId, refreshKey }) => {
  const filters = useMemo(() => ({ refreshKey }), [refreshKey]);
  const list = usePagedList({
    fetcher: (params, options) => getPartnerStatusHistoryAPI(partnerId, { page: params.page, size: params.size }, options),
    filters,
    toQuery: () => ({}),
    pageSize: 20,
    errorTitle: "Failed to load the status history",
  });
  return (
    <>
      <TableCard
        colSpan={4}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={History}
        emptyTitle="No status history."
        head={
          <>
            <Th>When</Th>
            <Th>Change</Th>
            <Th>Reason</Th>
            <Th>By</Th>
          </>
        }
      >
        {list.rows.map((h, i) => (
          <motion.tr key={h.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} className="border-b border-gray-200 hover:bg-gray-50">
            <Td className="whitespace-nowrap text-xs text-gray-500">{fmtDateTime(h.changedAt)}</Td>
            <Td>
              <div className="flex items-center gap-2 flex-wrap">
                {h.fromStatus ? <StatusBadge meta={PARTNER_STATUS_META} value={h.fromStatus} size="sm" /> : <span className="text-xs text-gray-400">Registered</span>}
                <span className="text-gray-400">→</span>
                <StatusBadge meta={PARTNER_STATUS_META} value={h.toStatus} size="sm" />
              </div>
            </Td>
            <Td className="max-w-sm">{h.reason || "—"}</Td>
            <Td>{h.changedBy?.name || "—"}</Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
    </>
  );
};

export default PartnerHistoryTab;
