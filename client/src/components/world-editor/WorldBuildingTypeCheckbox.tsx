import { Check } from "lucide-react";

export default function WorldBuildingTypeCheckbox({ label, checked, disabled, onChange, ariaLabel }: {
  label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void; ariaLabel?: string;
}) {
  return <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#b99a4c]/55 bg-[#173b2a]/85 p-3 text-sm font-semibold text-[#f5d98e] has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
    <span>{label}</span>
    <span className="relative grid h-6 w-6 shrink-0 place-items-center rounded border border-[#b99a4c] bg-[#10291d] focus-within:ring-2 focus-within:ring-amber-200">
      <input type="checkbox" aria-label={ariaLabel ?? label} checked={checked} disabled={disabled}
        onChange={e => onChange(e.target.checked)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"/>
      {checked && <Check aria-hidden="true" className="pointer-events-none text-green-400" size={22} strokeWidth={3}/>}
    </span>
  </label>;
}
