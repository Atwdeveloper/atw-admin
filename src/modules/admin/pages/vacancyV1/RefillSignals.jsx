"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Building2, RefreshCw, Users } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import { getRefillSignalsAPI } from "../../../../api/adminV1/vacancyAPI";
import { useEntityNames, usePagedList } from "../../adminhooks/useEngineData";
import { CompanySelect } from "../../components/engine/pickers";
import { AccessDenied, ListHeader, MetaTag, Notice, PageShell, Pagination, PrimaryButton, StatusBadge, TableCard, Td, Th } from "../../components/engine/ui";
import { ENDED_REASON_META, REFILL_STATUS_META, ageing, fmtDateTime } from "../../utils/engineMeta";

const RefillSignals = () => {
  const navigate = useNavigate();
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [filters, setFilters] = useState({ companyId: "" });
  const list = usePagedList({
    fetcher: getRefillSignalsAPI,
    filters,
    toQuery: (f) => ({ companyId: f.companyId || undefined }),
    errorTitle: "Failed to load refill signals",
  });
  const names = useEntityNames({ companyIds: list.rows.map((r) => r.companyId) });

  if (!permLoading && !hasPermission("vacancy_refill", "view")) return <AccessDenied icon={RefreshCw} message="You don't have permission to view refill signals." />;

  return (
    <PageShell>
      <ListHeader title="Refill Signals" count={list.totalRecords} countIcon={RefreshCw} countLabel="Open" subtitle="Vacancies that lost a worker and are still worth refilling.">
        <div className="w-72">
          <CompanySelect value={filters.companyId} onChange={(c) => setFilters({ companyId: c?.id || "" })} compact />
        </div>
      </ListHeader>
      <Notice tone="info" className="mb-4">
        Detection only — nothing searches for or contacts a replacement. Assigning any worker to the vacancy closes its signal.
      </Notice>
      <TableCard
        colSpan={6}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={RefreshCw}
        emptyTitle="No vacancy needs a refill right now."
        head={
          <>
            <Th>Vacancy</Th>
            <Th>Company</Th>
            <Th>Status</Th>
            <Th>Triggered By</Th>
            <Th>Open For</Th>
            <Th>Action</Th>
          </>
        }
      >
        {list.rows.map((s, i) => (
          <motion.tr key={s.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.04 }} className="border-b border-gray-200 hover:bg-gray-50">
            <Td className="font-medium text-gray-900">{s.vacancyCode}</Td>
            <Td>
              <span className="flex items-center gap-1.5">
                <Building2 size={14} className="text-gray-400" />
                {names.companyName(s.companyId)}
              </span>
            </Td>
            <Td>
              <StatusBadge meta={REFILL_STATUS_META} value={s.status} />
            </Td>
            <Td>
              <MetaTag meta={ENDED_REASON_META} value={s.triggeredReason} />
              <p className="text-xs text-gray-400">{fmtDateTime(s.triggeredAt)}</p>
            </Td>
            <Td>{ageing(s.triggeredAt)}</Td>
            <Td>
              {hasPermission("vacancy_application", "view") && (
                <PrimaryButton tone="outline" icon={Users} onClick={() => navigate(`/admin/vacancies/${s.vacancyId}/workers`)}>
                  Refill
                </PrimaryButton>
              )}
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
    </PageShell>
  );
};

export default RefillSignals;
