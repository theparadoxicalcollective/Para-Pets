import { getHeadAlignmentParts, HEAD_TYPES, type HeadType } from "@shared/petHeadAlignment";
import { getAlphaBounds } from "@/lib/alphaBounds";
import { suggestHeadAlignment } from "@/lib/petHeadAlignment";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Part = { id: string; partType: string; imageUrl: string; posY: number; height: number; rotation?: number };

export default function PetHeadAlignmentControls({ parts, head, offsetY, pending, onChange, onSave, playerPreview }: {
  parts: Part[];
  head: HeadType;
  offsetY: number;
  pending: boolean;
  onChange: (head: HeadType, offsetY: number) => void;
  onSave: () => void;
  playerPreview: ReactNode;
}) {
  const [suggesting, setSuggesting] = useState(false);
  const [note, setNote] = useState("");
  const [showPlayerPreview, setShowPlayerPreview] = useState(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const available = HEAD_TYPES.filter(type => getHeadAlignmentParts(parts, type).length > 0);
  const chosen = available.includes(head) ? head : available[0];
  const selectedHead = parts.find(p => p.partType === chosen);
  const body = parts.find(p => p.partType === "body");
  const canSuggest = parts.filter(p => HEAD_TYPES.some(type => type === p.partType)).length === 1 &&
    parts.filter(p => p.partType === "body").length === 1 && chosen === "head" && selectedHead && body &&
    !parts.some(p => /(^|_)neck($|_)/.test(p.partType));
  const disabled = pending || suggesting || !chosen;

  return <section className="space-y-2 rounded-lg border border-amber-500/35 p-3 text-xs text-amber-100" data-testid="pet-head-alignment">
    <p className="font-semibold">Align head to body</p>
    <p>Move the whole head, including eyes, mouth frames, ears, hair and head wings. The body, feet and other heads stay in place. This is a preview until saved.</p>
    {available.length === 0 ? <p>No unique head slot found. Use individual part editing for duplicate legacy head layers.</p> : <>
      <label className="flex items-center gap-2">Head
        <select className="rounded bg-[#30230d] p-2" value={chosen} disabled={disabled} onChange={event => { setNote(""); onChange(event.target.value as HeadType, 0); }}>
          {available.map(type => <option key={type} value={type}>{type === "head" ? "Head One" : type === "h2_head" ? "Head Two" : "Head Three"}</option>)}
        </select>
      </label>
      {canSuggest && <button type="button" className="rounded border border-amber-500/50 p-2" disabled={disabled}
        onClick={async () => {
          setSuggesting(true); setNote("");
          try {
            const [headBounds, bodyBounds] = await Promise.all([getAlphaBounds(selectedHead.imageUrl), getAlphaBounds(body.imageUrl)]);
            if (!mounted.current) return;
            const suggestion = suggestHeadAlignment(selectedHead, headBounds, body, bodyBounds);
            if (suggestion === null) setNote("No clear gap detected. Adjust the head manually if needed.");
            else onChange(chosen, suggestion);
          } finally { if (mounted.current) setSuggesting(false); }
        }}>{suggesting ? "Checking artwork…" : "Suggest closing the gap"}</button>}
      <label className="block">Vertical adjustment: {offsetY > 0 ? "+" : ""}{offsetY} / 1000
        <input type="range" aria-label="Head vertical adjustment" className="block w-full" min={-500} max={500} step={1}
          value={offsetY} disabled={disabled} onChange={event => onChange(chosen, Number(event.target.value))} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded border border-amber-500/50 p-2" disabled={disabled || offsetY <= -500} onClick={() => onChange(chosen, Math.max(-500, offsetY - 5))}>Up 5</button>
        <button type="button" className="rounded border border-amber-500/50 p-2" disabled={disabled || offsetY >= 500} onClick={() => onChange(chosen, Math.min(500, offsetY + 5))}>Down 5</button>
        <button type="button" className="rounded border border-amber-500/50 p-2" disabled={disabled || offsetY === 0} onClick={() => onChange(chosen, 0)}>Reset preview</button>
        <button type="button" className="rounded border border-emerald-500/50 bg-emerald-900 p-2 disabled:opacity-50" disabled={disabled || offsetY === 0} onClick={onSave}>{pending ? "Saving…" : "Save head alignment"}</button>
      </div>
      {note && <p role="status">{note}</p>}
      <button type="button" className="rounded border border-amber-500/50 p-2" onClick={() => setShowPlayerPreview(value => !value)} aria-expanded={showPlayerPreview}>
        {showPlayerPreview ? "Hide" : "Preview"} saved player animation
      </button>
      {showPlayerPreview && <div>
        <p className="text-[10px]">Player view uses saved positions, not the unsaved adjustment above.</p>
        {playerPreview}
      </div>}
      <p>After saving, check the animated pet and re-save the assembled view if used. Independently placed adornments may need adjustment.</p>
    </>}
  </section>;
}
