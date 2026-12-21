"use client";

import { useEffect, useState } from "react";
import { Loader2, Mail, MapPin, Phone, User } from "lucide-react";
import { getWorkerAPI, getWorkerAddressAPI } from "../../../../api/adminV1/workerAPI";
import { getCitiesAPI, getStatesAPI } from "../../../../api/adminV1/geographyAPI";
import { asList } from "../../utils/workerUtils";
import { Card, DetailItem } from "../engine/ui";

const hasAddress = (a) => !!a && !!(a.formattedAddress || a.line1 || a.line2 || a.cityId || a.stateId || a.pincode);

// "line1, line2, City, State pincode" — the backend's formattedAddress when set.
const describe = async (a) => {
  if (a.formattedAddress) return a.formattedAddress;
  let state = null;
  let city = null;
  if (a.stateId) {
    const [states, cities] = await Promise.all([getStatesAPI().catch(() => []), getCitiesAPI(a.stateId).catch(() => [])]);
    state = asList(states).find((s) => s.id === a.stateId)?.name;
    city = asList(cities).find((c) => c.id === a.cityId)?.name;
  }
  const parts = [a.line1, a.line2, city, [state, a.pincode].filter(Boolean).join(" ")].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
};

// The uniform order only carries the worker's id/code/name, so contact details
// come from the worker module. Delivery goes to the CURRENT (working) address;
// the PERMANENT one is the fallback when no current address is saved.
export const useWorkerContact = (workerId) => {
  const [state, setState] = useState({ loading: false, worker: null, address: null, addressType: null, failed: false });
  useEffect(() => {
    if (!workerId) return undefined;
    let alive = true;
    setState({ loading: true, worker: null, address: null, addressType: null, failed: false });
    (async () => {
      const [w, current, permanent] = await Promise.allSettled([
        getWorkerAPI(workerId),
        getWorkerAddressAPI(workerId, "CURRENT"),
        getWorkerAddressAPI(workerId, "PERMANENT"),
      ]);
      const cur = current.status === "fulfilled" ? current.value : null;
      const perm = permanent.status === "fulfilled" ? permanent.value : null;
      const pickType = hasAddress(cur) ? "CURRENT" : hasAddress(perm) ? "PERMANENT" : null;
      const address = pickType ? await describe(pickType === "CURRENT" ? cur : perm) : null;
      if (!alive) return;
      setState({
        loading: false,
        worker: w.status === "fulfilled" ? w.value : null,
        address,
        addressType: pickType,
        failed: w.status === "rejected",
      });
    })();
    return () => {
      alive = false;
    };
  }, [workerId]);
  return state;
};

const WorkerContactCard = ({ workerId, fallbackName }) => {
  const { loading, worker, address, addressType, failed } = useWorkerContact(workerId);
  const name = worker ? [worker.firstName, worker.middleName, worker.lastName].filter(Boolean).join(" ") : fallbackName;

  return (
    <Card title="Worker contact" icon={<User size={18} className="text-blue-600" />}>
      {loading ? (
        <p className="text-sm text-slate-500 flex items-center gap-2">
          <Loader2 size={14} className="animate-spin" /> Loading contact details…
        </p>
      ) : failed ? (
        <p className="text-sm text-slate-500">Contact details couldn't be loaded — you may not have permission to view workers.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <DetailItem icon={<User size={14} />} label="Name" value={name} />
          <DetailItem
            icon={<Phone size={14} />}
            label="Phone"
            value={worker?.mobileNumber ? <a href={`tel:${worker.mobileNumber}`} className="text-blue-600 hover:underline">{worker.mobileNumber}</a> : null}
          />
          <DetailItem
            icon={<Mail size={14} />}
            label="Email"
            value={worker?.personalEmail ? <a href={`mailto:${worker.personalEmail}`} className="text-blue-600 hover:underline break-all">{worker.personalEmail}</a> : null}
          />
          <div className="md:col-span-3">
            <DetailItem
              icon={<MapPin size={14} />}
              label={addressType === "PERMANENT" ? "Address (permanent — no current address saved)" : "Address (current)"}
              value={address}
            />
          </div>
        </div>
      )}
    </Card>
  );
};

export default WorkerContactCard;
