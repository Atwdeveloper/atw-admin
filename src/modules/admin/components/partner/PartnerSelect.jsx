"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { getPartnerAPI, getPartnersAPI } from "../../../../api/adminV1/partnerAPI";
import { AsyncSelect } from "../engine/pickers";

// Searchable partner picker. onChange receives the partner summary row (or null).
// activeOnly: transfers can only go to an ACTIVE partner. excludeId hides one partner (the current holder).
const PartnerSelect = ({ value, onChange, activeOnly = false, excludeId, ...rest }) => {
  const [label, setLabel] = useState("");
  useEffect(() => {
    if (!value) return setLabel("");
    let alive = true;
    getPartnerAPI(value)
      .then((p) => alive && setLabel(`${p.fullName} (${p.partnerCode})`))
      .catch(() => alive && setLabel("Selected partner"));
    return () => {
      alive = false;
    };
  }, [value]);

  return (
    <AsyncSelect
      icon={Users}
      value={value}
      selectedLabel={label}
      placeholder="Search partner name, code or mobile…"
      search={(q) =>
        getPartnersAPI({ search: q || undefined, size: 20, status: activeOnly ? ["ACTIVE"] : undefined }).then((p) =>
          (p?.content || [])
            .filter((x) => x.id !== excludeId)
            .map((x) => ({ id: x.id, label: x.fullName, sub: `${x.partnerCode} · ${x.mobileNumber} · ${x.status}`, raw: x })),
        )
      }
      onChange={(it) => {
        if (it) setLabel(`${it.label} (${it.raw.partnerCode})`);
        onChange(it ? it.raw : null);
      }}
      {...rest}
    />
  );
};

export default PartnerSelect;
