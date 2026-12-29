"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { BadgeCheck, Building2, Download, Eye, ListChecks, MapPin, PencilLine, Percent, Search, UserPlus, Users, UserRoundCheck, ShieldQuestion } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import {
  PARTNER_STATUSES,
  bulkChangePartnerStatusAPI,
  changePartnerStatusAPI,
  exportPartnersAPI,
  getPartnerAPI,
  getPartnerFilterOptionsAPI,
  getPartnersAPI,
} from "../../../../api/adminV1/partnerAPI";
import { usePagedList } from "../../adminhooks/useEngineData";
import { blobApiError, downloadBlob, showBulkSummary } from "../../utils/workerUtils";
import { MultiFilter, SelectFilter } from "../../components/worker/ListingFilters";
import { AccessDenied, FilterPanel, FilterToggle, ListHeader, PageShell, Pagination, PrimaryButton, RowActions, StatusBadge, TableCard, Td, Th, showApiError, toast } from "../../components/engine/ui";
import { PARTNER_STATUS_META, fmtDate } from "../../utils/engineMeta";
import { confirmPartnerStatus, partnerMoves } from "../../utils/partnerUtils";
import PartnerProfileModal from "../../components/partner/PartnerProfileModal";

const PERM = "partner";
const DEFAULT = { search: "", statuses: [], kyc: "", stateIds: [], cityIds: [], createdFrom: "", createdTo: "" };
const KYC_OPTIONS = [
  { key: "", label: "KYC: any" },
  { key: "true", label: "KYC verified" },
  { key: "false", label: "KYC not verified" },
];
const QUICK = [
  { key: "all", label: "All", statuses: [] },
  { key: "pending", label: "Pending approval", statuses: ["PENDING_APPROVAL"] },
  { key: "active", label: "Active", statuses: ["ACTIVE"] },
  { key: "suspended", label: "Suspended", statuses: ["SUSPENDED"] },
];
const BULK_MOVES = [
  { status: "ACTIVE", label: "Activate", tone: "green" },
  { status: "SUSPENDED", label: "Suspend", tone: "red" },
  { status: "REJECTED", label: "Reject", tone: "red" },
  { status: "TERMINATED", label: "Terminate", tone: "red" },
];

const toBody = (f) => ({
  search: f.search.trim() || undefined,
  status: f.statuses.length ? f.statuses : undefined,
  kycVerified: f.kyc === "" ? undefined : f.kyc === "true",
  stateId: f.stateIds.length ? f.stateIds : undefined,
  cityId: f.cityIds.length ? f.cityIds : undefined,
  createdFrom: f.createdFrom || undefined,
  createdTo: f.createdTo || undefined,
});

const PartnerListing = () => {
  const navigate = useNavigate();
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [filters, setFilters] = useState(DEFAULT);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [options, setOptions] = useState({ states: [], cities: [] });
  const [selected, setSelected] = useState([]);
  const [editing, setEditing] = useState(null); // full partner being edited

  const allowed = hasPermission(PERM, "view");
  const canCreate = hasPermission(PERM, "create");
  const canEdit = hasPermission(PERM, "edit");
  const canStatus = hasPermission(PERM, "manage_status");
  const canExport = hasPermission(PERM, "export");

  const list = usePagedList({
    fetcher: getPartnersAPI,
    filters,
    pageSize: 20,
    defaultSort: { key: "createdAt", direction: "desc" },
    toQuery: toBody,
    errorTitle: "Failed to load partners",
  });
  useEffect(() => setSelected([]), [list.rows]);
  useEffect(() => {
    if (!allowed) return;
    getPartnerFilterOptionsAPI()
      .then((o) => setOptions({ states: o?.states || [], cities: o?.cities || [] }))
      .catch(() => {});
  }, [allowed]);

  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));
  const quick = useMemo(() => QUICK.find((q) => q.statuses.join() === filters.statuses.join())?.key, [filters.statuses]);

  if (!permLoading && !allowed) return <AccessDenied icon={Users} message="You don't have permission to view partners." />;

  const nameOf = (id) => {
    const r = list.rows.find((x) => x.id === id);
    return r ? `${r.fullName} (${r.partnerCode})` : id.slice(0, 8);
  };

  const changeStatus = async (row, move) => {
    const input = await confirmPartnerStatus({ move, name: row.fullName });
    if (!input) return;
    try {
      await changePartnerStatusAPI(row.id, move.status, input.reason);
      toast(`${row.fullName}: ${PARTNER_STATUS_META[move.status].label}`);
      list.refresh();
    } catch (e) {
      showApiError(e, "Could not change the status");
    }
  };

  const bulkStatus = async (move) => {
    const input = await confirmPartnerStatus({
      move: { ...move, text: "Partners that can't make this move are skipped and listed afterwards." },
      name: `${selected.length} partner(s)`,
    });
    if (!input) return;
    try {
      const result = await bulkChangePartnerStatusAPI(selected, move.status, input.reason);
      showBulkSummary({ title: "Bulk status", verb: `set to ${PARTNER_STATUS_META[move.status].label}`, result, nameOf, noun: ["partner", "partners"] });
      setSelected([]);
      list.refresh();
    } catch (e) {
      showApiError(e, "Bulk update failed");
    }
  };

  const runExport = async (body, name) => {
    try {
      const blob = await exportPartnersAPI(body);
      downloadBlob(blob, `${name}-${new Date().toISOString().split("T")[0]}.xlsx`);
      toast("Export ready");
    } catch (error) {
      const err = await blobApiError(error, "Unable to export partners.");
      toast(err.message, "error");
    }
  };

  const openEdit = async (row) => {
    try {
      setEditing(await getPartnerAPI(row.id));
    } catch (e) {
      showApiError(e, "Could not open the partner");
    }
  };

  const open = (id) => navigate(`/admin/partners/${id}`);
  const hasFilters = JSON.stringify(filters) !== JSON.stringify(DEFAULT);

  return (
    <PageShell>
      <ListHeader title="Partners" count={list.totalRecords} countIcon={Users} attached={filtersVisible} subtitle="Individuals who bring companies and workers to ATW and earn a share of ATW's fee.">
        <div className="relative w-full sm:w-64">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={filters.search} onChange={(e) => set("search", e.target.value)} placeholder="Name, code, mobile or email…" className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg" />
        </div>
        <FilterToggle open={filtersVisible} onClick={() => setFiltersVisible((v) => !v)} />
        <PrimaryButton tone="outline" icon={Percent} onClick={() => navigate("/admin/partners/commission-rules")}>
          Commission Rules
        </PrimaryButton>
        {canExport && (
          <PrimaryButton tone="outline" icon={Download} onClick={() => runExport(hasFilters ? toBody(filters) : {}, "partners")}>
            Export
          </PrimaryButton>
        )}
        {canCreate && (
          <PrimaryButton icon={UserPlus} onClick={() => navigate("/admin/partners/add")}>
            Add Partner
          </PrimaryButton>
        )}
      </ListHeader>

      <FilterPanel visible={filtersVisible} onClear={() => setFilters(DEFAULT)}>
        <MultiFilter icon={ListChecks} placeholder="Status" options={PARTNER_STATUSES.map((s) => ({ id: s, name: PARTNER_STATUS_META[s].label }))} selected={filters.statuses} onChange={(v) => set("statuses", v)} />
        <SelectFilter width="w-44" options={KYC_OPTIONS} value={filters.kyc} onChange={(v) => set("kyc", v)} />
        <MultiFilter icon={MapPin} placeholder="State" options={options.states} selected={filters.stateIds} onChange={(v) => set("stateIds", v)} />
        <MultiFilter icon={MapPin} placeholder="City" options={options.cities} selected={filters.cityIds} onChange={(v) => set("cityIds", v)} />
        <label className="flex items-center gap-2 text-sm text-gray-600">
          Registered
          <input type="date" value={filters.createdFrom} max={filters.createdTo || undefined} onChange={(e) => set("createdFrom", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
          to
          <input type="date" value={filters.createdTo} min={filters.createdFrom || undefined} onChange={(e) => set("createdTo", e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm" />
        </label>
      </FilterPanel>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {QUICK.map((q) => (
          <button
            key={q.key}
            onClick={() => set("statuses", q.statuses)}
            className={`px-3 py-1.5 rounded-full text-sm border transition ${quick === q.key ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"}`}
          >
            {q.label}
          </button>
        ))}
        <div className="flex-1" />
        {selected.length > 0 && (
          <>
            <span className="text-sm text-gray-500">{selected.length} selected</span>
            {canStatus && BULK_MOVES.map((m) => (
              <PrimaryButton key={m.status} tone="outline" className={m.tone === "red" ? "!text-red-600" : "!text-green-700"} onClick={() => bulkStatus(m)}>
                {m.label}
              </PrimaryButton>
            ))}
            {canExport && (
              <PrimaryButton tone="outline" icon={Download} onClick={() => runExport({ ids: selected }, "selected-partners")}>
                Export selected
              </PrimaryButton>
            )}
          </>
        )}
      </div>

      <TableCard
        colSpan={9}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={Users}
        emptyTitle="No partners found."
        emptyHint={canCreate ? "Register the first one with “Add Partner”. A default commission rule must exist first." : undefined}
        head={
          <>
            <Th>
              {(canStatus || canExport) && (
                <input type="checkbox" checked={list.rows.length > 0 && selected.length === list.rows.length} onChange={() => setSelected(selected.length === list.rows.length ? [] : list.rows.map((r) => r.id))} />
              )}
            </Th>
            <SortableHeader label="Partner" sortKey="fullName" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Contact</Th>
            <SortableHeader label="Experience" sortKey="workExperienceYears" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>KYC</Th>
            <Th>Holds</Th>
            <SortableHeader label="Status" sortKey="status" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Registered" sortKey="createdAt" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((p, i) => (
          <motion.tr key={p.id} variants={tableRowVariants} initial="hidden" animate="visible" transition={{ delay: i * 0.02 }} onClick={() => open(p.id)} className="border-b border-gray-200 hover:bg-gray-50 cursor-pointer">
            <Td onClick={(e) => e.stopPropagation()}>
              {(canStatus || canExport) && (
                <input type="checkbox" checked={selected.includes(p.id)} onChange={() => setSelected((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))} />
              )}
            </Td>
            <Td>
              <p className="font-medium text-gray-900">{p.fullName}</p>
              <p className="text-xs text-gray-500 font-mono">{p.partnerCode}</p>
            </Td>
            <Td>
              <p>{p.mobileNumber}</p>
              <p className="text-xs text-gray-500">{p.email || "No email"}</p>
            </Td>
            <Td className="whitespace-nowrap">{p.workExperienceYears != null ? `${p.workExperienceYears} yr${p.workExperienceYears === 1 ? "" : "s"}` : "—"}</Td>
            <Td>
              {p.kycVerified ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
                  <BadgeCheck size={14} /> Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600">
                  <ShieldQuestion size={14} /> Not verified
                </span>
              )}
            </Td>
            <Td className="whitespace-nowrap">
              <p className="flex items-center gap-1.5">
                <Building2 size={13} className="text-gray-400" /> {p.currentCompanyLinks} {p.currentCompanyLinks === 1 ? "company" : "companies"}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-gray-500">
                <UserRoundCheck size={13} className="text-gray-400" /> {p.currentWorkerLinks} {p.currentWorkerLinks === 1 ? "worker" : "workers"}
              </p>
            </Td>
            <Td>
              <StatusBadge meta={PARTNER_STATUS_META} value={p.status} size="sm" />
            </Td>
            <Td className="whitespace-nowrap text-xs text-gray-500">{fmtDate(p.createdAt)}</Td>
            <Td>
              <RowActions
                items={[
                  { label: "View details", icon: Eye, onClick: () => open(p.id) },
                  { label: "Edit profile", icon: PencilLine, hidden: !canEdit || p.status === "TERMINATED", onClick: () => openEdit(p) },
                  ...(canStatus ? partnerMoves(p.status) : []).map((m, idx) => ({ label: m.label, icon: m.icon, tone: m.tone, divider: idx === 0, onClick: () => changeStatus(p, m) })),
                ]}
              />
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />

      <PartnerProfileModal open={!!editing} partner={editing} onClose={() => setEditing(null)} onSaved={() => list.refresh()} />
    </PageShell>
  );
};

export default PartnerListing;
