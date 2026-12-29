"use client";

import { useEffect, useState } from "react";
import { Field, SelectInput, TextInput } from "../engine/ui";
import { loadCities, useStates } from "../../adminhooks/useGeoNames";

// One partner address block (line1, line2, state, city, pincode). Controlled:
// value = { line1, line2, stateId, cityId, pincode }; errors = { line1, ... }.
const AddressFields = ({ value, onChange, errors = {}, required = true, disabled }) => {
  const states = useStates();
  const [cities, setCities] = useState([]);
  const [loadingCities, setLoadingCities] = useState(false);

  useEffect(() => {
    if (!value.stateId) {
      setCities([]);
      return undefined;
    }
    let alive = true;
    setLoadingCities(true);
    loadCities(value.stateId)
      .then((c) => alive && setCities(c))
      .catch(() => alive && setCities([]))
      .finally(() => alive && setLoadingCities(false));
    return () => {
      alive = false;
    };
  }, [value.stateId]);

  const set = (patch) => onChange({ ...value, ...patch });

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Field label="Address line 1" required={required} error={errors.line1} className="md:col-span-2">
        <TextInput value={value.line1} maxLength={255} disabled={disabled} error={errors.line1} onChange={(e) => set({ line1: e.target.value })} placeholder="House / flat, building, street" />
      </Field>
      <Field label="Address line 2" error={errors.line2} className="md:col-span-2">
        <TextInput value={value.line2} maxLength={255} disabled={disabled} error={errors.line2} onChange={(e) => set({ line2: e.target.value })} placeholder="Landmark, area (optional)" />
      </Field>
      <Field label="State" required={required} error={errors.stateId}>
        <SelectInput
          value={value.stateId}
          disabled={disabled}
          error={errors.stateId}
          placeholder="Select state"
          options={states.map((s) => ({ value: s.id, label: s.name }))}
          onChange={(e) => set({ stateId: e.target.value, cityId: "" })}
        />
      </Field>
      <Field label="City" required={required} error={errors.cityId}>
        <SelectInput
          value={value.cityId}
          disabled={disabled || !value.stateId || loadingCities}
          error={errors.cityId}
          placeholder={!value.stateId ? "Select a state first" : loadingCities ? "Loading…" : "Select city"}
          options={cities.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(e) => set({ cityId: e.target.value })}
        />
      </Field>
      <Field label="Pincode" required={required} error={errors.pincode}>
        <TextInput value={value.pincode} inputMode="numeric" maxLength={6} disabled={disabled} error={errors.pincode} onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, "") })} placeholder="6 digits" />
      </Field>
    </div>
  );
};

export default AddressFields;
