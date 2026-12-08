"use client";

import { useEffect, useRef, useState } from "react";
import { Building2, Briefcase, CheckCircle, ChevronDown, Loader2, Search, User, X } from "lucide-react";
import { getCompaniesAPI, getCompanyAPI } from "../../../../api/adminV1/companyAPI";
import { getWorkersAPI } from "../../../../api/adminV1/workerAPI";
import { getVacanciesAPI, getVacancyApplicationsAPI } from "../../../../api/adminV1/vacancyAPI";
import { useDebounce } from "../../../../common/hooks/useDebounce";
import { primeName } from "../../adminhooks/useEngineData";
import { Field, FieldError } from "./ui";
import { VACANCY_TYPE_LABELS } from "../../utils/engineMeta";

// Searchable async single-select. search(term) -> [{ id, label, sub }].
export const AsyncSelect = ({ icon: Icon = Search, value, selectedLabel, onChange, search, placeholder, error, disabled, compact }) => {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const debounced = useDebounce(term, 300);
  const ref = useRef(null);
  const searchRef = useRef(search);
  searchRef.current = search;

  useEffect(() => {
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setLoading(true);
    searchRef
      .current(debounced.trim())
      .then((list) => alive && setItems(list))
      .catch(() => alive && setItems([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [debounced, open]);

  return (
    <div ref={ref} className="relative w-full">
      <div className={`relative flex items-center rounded-lg border bg-white ${error ? "border-red-500" : "border-gray-300"} ${disabled ? "bg-gray-100" : ""}`}>
        <Icon className="absolute left-3 text-gray-400" size={16} />
        <input
          type="text"
          disabled={disabled}
          value={open ? term : selectedLabel || ""}
          placeholder={placeholder}
          onFocus={() => {
            setTerm("");
            setOpen(true);
          }}
          onChange={(e) => {
            setTerm(e.target.value);
            setOpen(true);
          }}
          className={`w-full pl-9 pr-8 ${compact ? "py-1.5" : "py-2"} text-sm rounded-lg bg-transparent focus:outline-none disabled:cursor-not-allowed`}
        />
        {value && !disabled ? (
          <button type="button" onClick={() => onChange(null)} className="absolute right-2 p-0.5 text-gray-400 hover:text-gray-700" title="Clear">
            <X size={14} />
          </button>
        ) : (
          <ChevronDown className="absolute right-2 text-gray-400" size={14} />
        )}
      </div>
      {open && !disabled && (
        <div className="absolute z-30 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-64 overflow-y-auto">
          {loading ? (
            <div className="px-3 py-3 text-sm text-gray-500 flex items-center gap-2">
              <Loader2 size={14} className="animate-spin" /> Searching…
            </div>
          ) : items.length === 0 ? (
            <div className="px-3 py-3 text-sm text-gray-500 text-center">Nothing found</div>
          ) : (
            items.map((it) => (
              <button
                type="button"
                key={it.id}
                onClick={() => {
                  onChange(it);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-sm border-b border-gray-100 last:border-b-0 hover:bg-gray-50 flex items-center justify-between gap-2 ${it.id === value ? "bg-blue-50" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-gray-800">{it.label}</span>
                  {it.sub && <span className="block truncate text-xs text-gray-500">{it.sub}</span>}
                </span>
                {it.id === value && <CheckCircle className="w-4 h-4 text-green-600 shrink-0" />}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};

// ---- Company -------------------------------------------------------------------------
// activeOnly: vacancies can only be created for an ACTIVE company.
export const CompanySelect = ({ value, onChange, activeOnly = false, ...rest }) => {
  const [label, setLabel] = useState("");
  useEffect(() => {
    if (!value) return setLabel("");
    let alive = true;
    getCompanyAPI(value)
      .then((c) => {
        primeName("company", c.id, { name: c.name, code: c.companyCode });
        alive && setLabel(`${c.name} (${c.companyCode})`);
      })
      .catch(() => alive && setLabel("Selected company"));
    return () => {
      alive = false;
    };
  }, [value]);

  return (
    <AsyncSelect
      icon={Building2}
      value={value}
      selectedLabel={label}
      placeholder="Search company name or code…"
      search={(q) =>
        getCompaniesAPI({ search: q || undefined, size: 20, status: activeOnly ? ["ACTIVE"] : undefined }).then((p) =>
          (p?.content || []).map((c) => ({ id: c.id, label: c.name, sub: `${c.companyCode} · ${c.status}`, raw: c })),
        )
      }
      onChange={(it) => onChange(it ? it.raw : null)}
      {...rest}
    />
  );
};

// ---- Worker --------------------------------------------------------------------------
const workerName = (w) => [w.firstName, w.lastName].filter(Boolean).join(" ");
export const WorkerSelect = ({ value, onChange, activeOnly = false, initialLabel, ...rest }) => {
  const [label, setLabel] = useState(initialLabel || "");
  useEffect(() => {
    if (!value) setLabel("");
  }, [value]);
  return (
    <AsyncSelect
      icon={User}
      value={value}
      selectedLabel={label}
      placeholder="Search worker name, code or mobile…"
      search={(q) =>
        getWorkersAPI({ search: q || undefined, size: 20, status: activeOnly ? ["ACTIVE"] : undefined }).then((p) =>
          (p?.content || []).map((w) => ({
            id: w.id,
            label: workerName(w),
            sub: `${w.workerCode} · ${w.mobileNumber || ""} · ${w.status}`,
            raw: w,
          })),
        )
      }
      onChange={(it) => {
        if (it) {
          setLabel(`${it.label} (${it.raw.workerCode})`);
          primeName("worker", it.id, { name: it.label, code: it.raw.workerCode });
        }
        onChange(it ? it.raw : null);
      }}
      {...rest}
    />
  );
};

// ---- Vacancy (of one company) ----------------------------------------------------------
export const useCompanyVacancies = (companyId, statuses) => {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const statusKey = (statuses || []).join(",");
  useEffect(() => {
    if (!companyId) return setList([]);
    let alive = true;
    setLoading(true);
    getVacanciesAPI({ companyId, status: statusKey ? statusKey.split(",") : undefined, size: 200, sort: "createdAt,desc" })
      .then((p) => alive && setList(p?.content || []))
      .catch(() => alive && setList([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [companyId, statusKey]);
  return { vacancies: list, loading };
};

// ---- Assignments (applications) of one vacancy ---------------------------------------------
export const useVacancyAssignments = (vacancyId, { activeOnly = true } = {}) => {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!vacancyId) return setList([]);
    let alive = true;
    setLoading(true);
    getVacancyApplicationsAPI(vacancyId, { size: 500 })
      .then((p) => {
        const rows = p?.content || [];
        rows.forEach((r) => primeName("worker", r.worker?.id, { name: r.worker?.name, code: r.worker?.workerCode }));
        alive && setList(activeOnly ? rows.filter((r) => r.status === "ACCEPTED" && !r.assignmentEndedAt) : rows);
      })
      .catch(() => alive && setList([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [vacancyId, activeOnly, tick]);
  return { assignments: list, loading, reload: () => setTick((t) => t + 1) };
};

const vacancyLabel = (v) =>
  `${v.vacancyCode} · ${v.designation?.name || "—"} · ${VACANCY_TYPE_LABELS[v.vacancyType] || v.vacancyType}`;

// Company -> Vacancy -> Assignment(s). value: { company, vacancy, assignmentIds }.
// `multiple` lets bulk manual entry pick several active assignments at once.
export const AssignmentPicker = ({ value, onChange, multiple = false, errors = {}, vacancyStatuses = ["PUBLISHED"], requireAssignment = true, activeOnly = true }) => {
  const { company, vacancy, assignmentIds = [] } = value || {};
  const { vacancies, loading: vLoading } = useCompanyVacancies(company?.id, vacancyStatuses);
  const { assignments, loading: aLoading } = useVacancyAssignments(vacancy?.id, { activeOnly });

  const toggle = (id) =>
    onChange({
      ...value,
      assignmentIds: multiple ? (assignmentIds.includes(id) ? assignmentIds.filter((x) => x !== id) : [...assignmentIds, id]) : [id],
      assignments,
    });

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Field label="Company" required error={errors.company}>
        <CompanySelect value={company?.id} onChange={(c) => onChange({ company: c, vacancy: null, assignmentIds: [] })} error={errors.company} />
      </Field>
      <Field label="Vacancy" required error={errors.vacancy} hint={company && !vLoading && vacancies.length === 0 ? "This company has no published vacancies." : undefined}>
        <div className="relative">
          <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
          <select
            value={vacancy?.id || ""}
            disabled={!company || vLoading}
            onChange={(e) => onChange({ ...value, vacancy: vacancies.find((v) => v.id === e.target.value) || null, assignmentIds: [] })}
            className={`w-full pl-9 pr-3 py-2 rounded-lg border text-sm ${errors.vacancy ? "border-red-500" : "border-gray-300"} ${!company ? "bg-gray-100" : "bg-white"}`}
          >
            <option value="">{!company ? "Select a company first" : vLoading ? "Loading…" : "Select vacancy"}</option>
            {vacancies.map((v) => (
              <option key={v.id} value={v.id}>
                {vacancyLabel(v)}
              </option>
            ))}
          </select>
        </div>
      </Field>
      {requireAssignment && (
        <div className="md:col-span-2">
          <label className="text-sm text-slate-600 mb-1 flex items-center gap-1">
            {multiple ? "Workers (active assignments)" : activeOnly ? "Worker (active assignment)" : "Worker (assignment)"} <span className="text-red-500">*</span>
          </label>
          {!vacancy ? (
            <p className="text-sm text-gray-400 border border-dashed border-gray-300 rounded-lg px-3 py-3">Select a vacancy to see its active workers.</p>
          ) : aLoading ? (
            <p className="text-sm text-gray-500 px-3 py-3 flex items-center gap-2">
              <Loader2 size={14} className="animate-spin" /> Loading workers…
            </p>
          ) : assignments.length === 0 ? (
            <p className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg px-3 py-3">{activeOnly ? "No worker is currently assigned to this vacancy." : "No worker has been assigned to this vacancy yet."}</p>
          ) : (
            <div className={`border rounded-lg max-h-56 overflow-y-auto divide-y ${errors.assignment ? "border-red-500" : "border-gray-200"}`}>
              {multiple && (
                <label className="flex items-center gap-3 px-3 py-2 text-sm bg-gray-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignmentIds.length === assignments.length}
                    onChange={() => onChange({ ...value, assignmentIds: assignmentIds.length === assignments.length ? [] : assignments.map((a) => a.id), assignments })}
                  />
                  <span className="font-medium text-gray-700">Select all ({assignments.length})</span>
                </label>
              )}
              {assignments.map((a) => (
                <label key={a.id} className={`flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50 ${assignmentIds.includes(a.id) ? "bg-blue-50" : ""}`}>
                  <input type={multiple ? "checkbox" : "radio"} name="assignment" checked={assignmentIds.includes(a.id)} onChange={() => toggle(a.id)} />
                  <User size={14} className="text-gray-400" />
                  <span className="text-gray-800">{a.worker?.name}</span>
                  <span className="text-xs text-gray-500">{a.worker?.workerCode}</span>
                </label>
              ))}
            </div>
          )}
          <FieldError message={errors.assignment} />
        </div>
      )}
    </div>
  );
};
