import type { DecorRole, WorldDecorRole } from "@shared/decorSurface";

const OPTIONS: { value: DecorRole; label: string; description: string }[] = [
  { value: "barrier", label: "Barrier", description: "Default. The visible artwork blocks walking; transparent pixels stay open." },
  { value: "grass", label: "Grass", description: "Walk through the decoration normally." },
  { value: "ground", label: "Ground", description: "Walk over it. Draw above terrain tiles but beneath pets and other objects." },
  { value: "water", label: "Water Source", description: "Keep the garden-tool refill interaction." },
];

const FENCE_OPTION = { value: "fence", label: "Fence",
  description: "A narrow solid line along the fence’s ground edge. Players can walk in front of or behind it, not through it." } as const;

const ARCHWAY_OPTION = { value: "archway", label: "Archway",
  description: "Players can pass beneath the arch. The visible bases of the posts block walking." } as const;

type CommonProps = { includeWater?: boolean; disabled?: boolean; name: string; testId: string };
type SelectorProps = CommonProps & (
  { value: DecorRole; onChange: (value: DecorRole) => void; worldFootprint?: false; includeArchway?: false } |
  { value: WorldDecorRole; onChange: (value: WorldDecorRole) => void; worldFootprint: true; includeArchway?: boolean }
);

/** Single-choice controls make conflicting decor behavior settings impossible. */
export default function DecorSurfaceSelector(props: SelectorProps) {
  const { value, disabled = false, name, testId, worldFootprint = false } = props;
  const options = (worldFootprint ? [OPTIONS[0], FENCE_OPTION, ...(props.includeArchway ? [ARCHWAY_OPTION] : []), ...OPTIONS.slice(1)] : OPTIONS).filter(option => props.includeWater !== false || option.value !== "water");
  const choose = (role: WorldDecorRole) => {
    if (props.worldFootprint) props.onChange(role);
    else if (role !== "fence" && role !== "archway") props.onChange(role);
  };
  return <fieldset data-testid={testId}
    disabled={disabled}
    className="rounded-xl border border-[#c9a85d] bg-[#102c20] p-3 text-[#fae8b6]">
    <legend className="px-2 text-sm font-bold text-[#ffe4a1]">Decoration behavior</legend>
    <p className="mb-3 text-xs leading-relaxed text-[#f4dfad]">
      Choose one. Existing decorations default to Barrier. All copies of the same decoration share this setting.
    </p>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {options.map(option => {
        const selected = value === option.value;
        return <label key={option.value}
          className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-[#fff1be] disabled:opacity-50 ${
            selected ? "border-[#ffe6a4] bg-[#31543b]" : "border-[#8e7845] bg-[#193829]"
          }`}>
          <input type="radio" name={name} aria-label={option.label} value={option.value} checked={selected}
            disabled={disabled} onChange={() => choose(option.value)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#f2d17f]" />
          <span className="min-w-0">
            <strong className="block text-sm font-semibold leading-5 text-[#ffebba]">{props.includeWater === false && option.value === "ground" ? "Ground Object" : option.label}</strong>
            <span className="mt-0.5 block text-xs leading-snug text-[#f5e4bb]">{worldFootprint && option.value === "barrier" ? "Default. Blocks walking around the decoration’s ground footprint, while allowing walk-behind scenery." : option.description}</span>
          </span>
        </label>;
      })}
    </div>
  </fieldset>;
}
