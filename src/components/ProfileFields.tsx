import { ALLERGENS, CITIES, DIETS, type Me } from "./api";

export function readProfile(form: FormData) {
  const budget = String(form.get("budget") ?? "").trim();
  return { diet: form.get("diet"), allergens: form.getAll("allergens"), city: form.get("city"), address: form.get("address"), budget: budget ? Number(budget) : null };
}

export function ProfileFields({ me }: { me?: Me }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">Diet
          <select name="diet" defaultValue={me?.diet ?? "veg"} className="field">{DIETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm font-medium">City
          <select name="city" defaultValue={me?.city ?? "Bengaluru"} className="field">{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Allergies</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map(([v, l]) => (
            <label key={v} className="flex min-h-11 items-center gap-2 rounded-lg border border-leaf-200 bg-white px-3 text-sm has-checked:border-leaf-600 has-checked:bg-leaf-100">
              <input type="checkbox" name="allergens" value={v} defaultChecked={me?.allergens.includes(v)} className="size-4 accent-leaf-600" />{l}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1 text-sm font-medium">Delivery address
        <input name="address" required maxLength={200} defaultValue={me?.address} autoComplete="street-address" placeholder="Flat, street, area" className="field" />
      </label>
      <label className="grid gap-1 text-sm font-medium">Usual budget per order, in rupees (optional)
        <input name="budget" type="number" min={1} step={1} defaultValue={me?.budget ?? ""} placeholder="500" className="field" />
      </label>
    </>
  );
}
