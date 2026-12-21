"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { BarChart3, Briefcase, Building2, Edit2, Eye, Layers, Plus, Rocket, Trash2, Users } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { tableRowVariants } from "../../../../common/utils/motionVariants";
import { useAdminPermissions } from "../../../../common/hooks/useAdminPermissions";
import SortableHeader from "../../../../common/components/SortableHeader";
import { getDesignationsAPI } from "../../../../api/adminV1/masterdataAPI";
import { deleteVacancyAPI, getVacanciesAPI, VACANCY_STATUSES, VACANCY_TYPES } from "../../../../api/adminV1/vacancyAPI";
import { usePagedList } from "../../adminhooks/useEngineData";
import { MultiFilter, SelectFilter } from "../../components/worker/ListingFilters";
import { CompanySelect } from "../../components/engine/pickers";
import {
  AccessDenied,
  FilterPanel,
  FilterToggle,
  ListHeader,
  PageShell,
  Pagination,
  PrimaryButton,
  RowActions,
  StatusBadge,
  TableCard,
  Td,
  Th,
  confirmAction,
  showApiError,
  toast,
} from "../../components/engine/ui";
import VacancyViewModal from "../../components/vacancyV1/VacancyViewModal";
import { PAY_RATE_UNIT, VACANCY_STATUS_META, VACANCY_TYPE_LABELS, fmtDate, money } from "../../utils/engineMeta";

const DEFAULT_FILTERS = { search: "", status: "", types: [], companyId: "", designationIds: [] };
const toQuery = (f) => ({
  search: f.search.trim() || undefined,
  status: f.status ? [f.status] : undefined,
  vacancyType: f.types.length ? f.types : undefined,
  companyId: f.companyId || undefined,
  designationId: f.designationIds.length ? f.designationIds : undefined,
  sort: "createdAt,desc",
});
const STATUS_OPTIONS = [{ key: "", label: "All Status" }, ...VACANCY_STATUSES.map((s) => ({ key: s, label: VACANCY_STATUS_META[s].label }))];
const TYPE_OPTIONS = VACANCY_TYPES.map((t) => ({ id: t, name: VACANCY_TYPE_LABELS[t] }));

const VacancyListing = () => {
  const navigate = useNavigate();
  const { hasPermission, loading: permLoading } = useAdminPermissions();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [viewId, setViewId] = useState(null);
  const [designations, setDesignations] = useState([]);
  const list = usePagedList({ fetcher: getVacanciesAPI, filters, toQuery, errorTitle: "Failed to load vacancies" });

  useEffect(() => {
    getDesignationsAPI()
      .then((l) => setDesignations((l || []).map((d) => ({ id: d.id, name: d.name }))))
      .catch(() => setDesignations([]));
  }, []);

  const can = (a) => hasPermission("vacancy", a);
  if (!permLoading && !can("view")) return <AccessDenied icon={Briefcase} message="You don't have permission to view vacancies." />;

  const setFilter = (k, v) => setFilters((p) => ({ ...p, [k]: v }));

  const handleDelete = async (v) => {
    const ok = await confirmAction({
      title: `Delete ${v.vacancyCode}?`,
      text: "Draft vacancies are permanently deleted. This can't be undone.",
      confirmText: "Yes, delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteVacancyAPI(v.id);
      toast("Vacancy deleted");
      list.refresh();
    } catch (error) {
      showApiError(error, "Delete failed");
    }
  };

  return (
    <PageShell>
      <ListHeader
        title={filters.status ? `${VACANCY_STATUS_META[filters.status].label} Vacancies` : "Vacancy List"}
        count={list.totalRecords}
        countIcon={Briefcase}
        attached={filtersVisible}
      >
        <input
          type="text"
          placeholder="Search vacancy code (e.g. VAC0000123)…"
          value={filters.search}
          onChange={(e) => setFilter("search", e.target.value)}
          className="w-full sm:w-72 px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        <FilterToggle open={filtersVisible} onClick={() => setFiltersVisible((v) => !v)} />
        <PrimaryButton tone="outline" icon={BarChart3} onClick={() => navigate("/admin/vacancies/demo-dash")}>
          Demo Dash
        </PrimaryButton>
        {can("create") && (
          <PrimaryButton icon={Plus} onClick={() => navigate("/admin/vacancies/add")}>
            <span className="hidden sm:inline">Add New Vacancy</span>
            <span className="sm:hidden">Add</span>
          </PrimaryButton>
        )}
      </ListHeader>

      <FilterPanel visible={filtersVisible} onClear={() => setFilters(DEFAULT_FILTERS)}>
        <SelectFilter options={STATUS_OPTIONS} value={filters.status} onChange={(v) => setFilter("status", v)} width="w-44" />
        <MultiFilter icon={Layers} placeholder="Vacancy type" options={TYPE_OPTIONS} selected={filters.types} onChange={(v) => setFilter("types", v)} />
        <MultiFilter icon={Briefcase} placeholder="Search designation" options={designations} selected={filters.designationIds} onChange={(v) => setFilter("designationIds", v)} width="w-56" />
        <div className="w-72">
          <CompanySelect value={filters.companyId} onChange={(c) => setFilter("companyId", c?.id || "")} compact />
        </div>
      </FilterPanel>

      <TableCard
        colSpan={9}
        loading={list.loading}
        isEmpty={list.rows.length === 0}
        emptyIcon={Briefcase}
        emptyTitle="No vacancies found."
        emptyHint={can("create") ? "No admin has created one yet — use “Add New Vacancy” to draft the first." : undefined}
        head={
          <>
            <SortableHeader label="Code" sortKey="vacancyCode" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Designation</Th>
            <Th>Company</Th>
            <SortableHeader label="Type" sortKey="vacancyType" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <SortableHeader label="Status" sortKey="status" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Headcount</Th>
            <SortableHeader label="Pay Rate" sortKey="payRate" sortConfig={list.sortConfig} onSort={list.handleSort} className="text-right" />
            <SortableHeader label="Start" sortKey="startDate" sortConfig={list.sortConfig} onSort={list.handleSort} />
            <Th>Actions</Th>
          </>
        }
      >
        {list.rows.map((v, i) => (
          <motion.tr
            key={v.id}
            variants={tableRowVariants}
            initial="hidden"
            animate="visible"
            transition={{ delay: i * 0.04 }}
            onClick={() => setViewId(v.id)}
            className="cursor-pointer border-b border-gray-200 hover:bg-gray-50 transition-colors"
          >
            <Td className="font-medium text-gray-900 whitespace-nowrap">{v.vacancyCode}</Td>
            <Td>{v.designation?.name}</Td>
            <Td>
              <span className="flex items-center gap-1.5">
                <Building2 size={14} className="text-gray-400" /> {v.company?.name}
              </span>
            </Td>
            <Td className="whitespace-nowrap">{VACANCY_TYPE_LABELS[v.vacancyType]}</Td>
            <Td>
              <StatusBadge meta={VACANCY_STATUS_META} value={v.status} />
            </Td>
            <Td className="whitespace-nowrap">
              <span className={v.headcountFilled >= v.headcountRequired ? "text-green-700 font-medium" : ""}>
                {v.headcountFilled} / {v.headcountRequired}
              </span>
            </Td>
            <Td className="text-right whitespace-nowrap">
              {money(v.payRate)} <span className="text-xs text-gray-400">{PAY_RATE_UNIT[v.vacancyType]}</span>
            </Td>
            <Td className="whitespace-nowrap">{fmtDate(v.startDate)}</Td>
            <Td>
              <RowActions
                items={[
                  { label: "View Details", icon: Eye, onClick: () => setViewId(v.id) },
                  { label: "Edit Vacancy", icon: Edit2, onClick: () => navigate(`/admin/vacancies/edit/${v.id}`), hidden: !can("edit") },
                  {
                    label: "Manage Workers",
                    icon: Users,
                    onClick: () => navigate(`/admin/vacancies/${v.id}/workers`),
                    hidden: v.status !== "PUBLISHED" || !hasPermission("vacancy_application", "view"),
                  },
                  { label: "Publish", icon: Rocket, tone: "green", divider: true, onClick: () => setViewId(v.id), hidden: v.status !== "DRAFT" || !can("publish") },
                  { label: "Delete Draft", icon: Trash2, danger: true, divider: true, onClick: () => handleDelete(v), hidden: v.status !== "DRAFT" || !can("delete") },
                ]}
              />
            </Td>
          </motion.tr>
        ))}
      </TableCard>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />

      <VacancyViewModal vacancyId={viewId} isOpen={!!viewId} onClose={() => setViewId(null)} onChanged={(u) => (u ? list.patchRow(u) : list.refresh())} />
    </PageShell>
  );
};

export default VacancyListing;
