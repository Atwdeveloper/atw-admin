"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDebounce } from "../../../common/hooks/useDebounce";
import { useAuthContext } from "../../../common/context/AuthContext";
import { getWorkerAPI } from "../../../api/adminV1/workerAPI";
import { getCompanyAPI } from "../../../api/adminV1/companyAPI";
import { getStaffAPI } from "../../../api/adminV1/staffAPI";
import { showApiError } from "../components/engine/ui";

// ---- Paged list ---------------------------------------------------------------
// fetcher(params, { signal }) -> PageResponse. `toQuery(filters)` maps UI filter
// state to request params; returning null skips the fetch (e.g. a required
// filter isn't picked yet — the reports endpoints 500 on a missing param).
export const usePagedList = ({ fetcher, filters, toQuery = (f) => f, pageSize = 10, defaultSort = null, errorTitle = "Failed to load" }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [sortConfig, setSortConfig] = useState(defaultSort || { key: null, direction: "asc" });
  // Compare filters by value: a caller passing an inline object (`filters: { id }`)
  // would otherwise look "changed" every render and refetch in an endless loop.
  const filtersKey = JSON.stringify(filters);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableFilters = useMemo(() => filters, [filtersKey]);
  const debounced = useDebounce(stableFilters, 500);
  const abortRef = useRef(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const toQueryRef = useRef(toQuery);
  toQueryRef.current = toQuery;

  const load = useCallback(async () => {
    const query = toQueryRef.current(debounced);
    if (query === null) {
      setRows([]);
      setTotalRecords(0);
      setTotalPages(1);
      setLoading(false);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const result = await fetcherRef.current(
        { ...query, page: page - 1, size: pageSize, sort: sortConfig.key ? `${sortConfig.key},${sortConfig.direction}` : query.sort },
        { signal: controller.signal },
      );
      setRows(result?.content || []);
      setTotalRecords(result?.totalElements || 0);
      setTotalPages(Math.max(1, result?.totalPages || 1));
    } catch (error) {
      if (controller.signal.aborted || error?.code === "ERR_CANCELED") return;
      showApiError(error, errorTitle);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [debounced, page, pageSize, sortConfig, errorTitle]);

  useEffect(() => {
    load();
    return () => abortRef.current?.abort();
  }, [load]);

  useEffect(() => setPage(1), [debounced]);

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key !== key) return { key, direction: "asc" };
      if (prev.direction === "asc") return { key, direction: "desc" };
      return defaultSort || { key: null, direction: "asc" };
    });
    setPage(1);
  };

  const patchRow = (updated, match = (r) => r.id === updated.id) =>
    setRows((prev) => prev.map((r) => (match(r) ? { ...r, ...updated } : r)));

  return { rows, setRows, loading, page, setPage, totalPages, totalRecords, sortConfig, handleSort, refresh: load, patchRow };
};

// ---- id -> display name ------------------------------------------------------------------
// Credits, deductions and anomalies carry bare ids. Each id is resolved once per
// session and shared across screens; a failed lookup falls back gracefully.
const caches = { worker: new Map(), company: new Map(), admin: new Map() };
const inflight = { worker: new Map(), company: new Map(), admin: new Map() };
const loaders = {
  worker: (id) =>
    getWorkerAPI(id).then((w) => ({
      name: [w.firstName, w.middleName, w.lastName].filter(Boolean).join(" ") || "Unknown worker",
      code: w.workerCode,
    })),
  company: (id) => getCompanyAPI(id).then((c) => ({ name: c.name, code: c.companyCode })),
  admin: (id) => getStaffAPI(id).then((s) => ({ name: s.fullName || s.username || "Admin" })),
};
const FALLBACK = { worker: "Unknown worker", company: "Unknown company", admin: "Admin" };

export const primeName = (kind, id, value) => id && caches[kind].set(id, value);

const resolve = (kind, id) => {
  if (caches[kind].has(id)) return Promise.resolve(caches[kind].get(id));
  if (!inflight[kind].has(id)) {
    inflight[kind].set(
      id,
      loaders[kind](id)
        .catch(() => ({ name: FALLBACK[kind] }))
        .then((v) => {
          caches[kind].set(id, v);
          inflight[kind].delete(id);
          return v;
        }),
    );
  }
  return inflight[kind].get(id);
};

export const useEntityNames = ({ workerIds = [], companyIds = [], adminIds = [] }) => {
  const { user } = useAuthContext();
  const [, bump] = useState(0);
  const key = [workerIds, companyIds, adminIds].map((l) => [...new Set(l.filter(Boolean))].sort().join(",")).join("|");

  useEffect(() => {
    let alive = true;
    const [w, c, a] = key.split("|").map((s) => (s ? s.split(",") : []));
    const pending = [
      ...w.filter((id) => !caches.worker.has(id)).map((id) => resolve("worker", id)),
      ...c.filter((id) => !caches.company.has(id)).map((id) => resolve("company", id)),
      ...a.filter((id) => id !== user?.id && !caches.admin.has(id)).map((id) => resolve("admin", id)),
    ];
    if (pending.length) Promise.all(pending).then(() => alive && bump((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [key, user?.id]);

  const label = (kind) => (id) => {
    if (!id) return "—";
    if (kind === "admin" && id === user?.id) return "You";
    const v = caches[kind].get(id);
    return v ? v.name : "Loading…";
  };
  const code = (kind) => (id) => caches[kind].get(id)?.code || "";

  return {
    workerName: label("worker"),
    workerCode: code("worker"),
    companyName: label("company"),
    adminName: label("admin"),
    meId: user?.id,
    isSuperAdmin: !!user?.superAdmin,
  };
};
