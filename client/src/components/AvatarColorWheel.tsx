import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Pipette } from "lucide-react";
import "./AvatarColorWheel.css";

type Hsv = { h: number; s: number; v: number };
const clamp = (n: number) => Math.max(0, Math.min(1, n));

function fromHex(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  const h = d === 0 ? 0 : v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return { h: (h * 60 + 360) % 360, s: v === 0 ? 0 : d / v, v };
}

function toHex({ h, s, v }: Hsv): string {
  return "#" + [5, 3, 1].map(n => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))))
      .toString(16).padStart(2, "0");
  }).join("");
}

type EyeDropperConstructor = new () => {
  open(options: { signal: AbortSignal }): Promise<{ sRGBHex: string }>;
};

/** A lightweight HSV wheel. Only deliberate input updates the draft; no
 * canvas, frame loop, saved swatches, or separate requests. Native color input
 * remains the keyboard/mobile fallback when the browser lacks EyeDropper. */
export default function AvatarColorWheel({ value, label, disabled, onChange, onCommit, inputTestId }: {
  value: string; label: string; disabled: boolean;
  onChange: (color: string) => void; onCommit: () => void; inputTestId: string;
}) {
  const [last, setLast] = useState<{ hex: string; hsv: Hsv } | null>(null);
  const hsv = last?.hex === value ? last.hsv : fromHex(value);
  const picker = useRef<AbortController | null>(null);
  useEffect(() => () => picker.current?.abort(), []);
  useEffect(() => { if (disabled) picker.current?.abort(); }, [disabled]);
  const update = (next: Hsv) => {
    const hex = toHex(next);
    setLast({ hex, hsv: next });
    onChange(hex);
  };
  const choosePoint = (event: PointerEvent<HTMLDivElement>) => {
    const r = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - r.left - r.width / 2) / (r.width / 2);
    const y = (event.clientY - r.top - r.height / 2) / (r.height / 2);
    update({ ...hsv, h: (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360,
      s: clamp(Math.hypot(x, y)) });
  };
  const angle = hsv.h * Math.PI / 180;
  return (
    <div className="avatar-color-wheel" role="group" aria-label={label}>
      <div className="avatar-color-wheel__cluster">
        <div className="avatar-color-wheel__disc" data-testid={inputTestId + "-wheel"}
          role="slider" tabIndex={disabled ? -1 : 0} aria-disabled={disabled}
          aria-label={label + " hue and saturation"} aria-valuemin={0} aria-valuemax={359}
          aria-valuenow={Math.floor(hsv.h)}
          aria-valuetext={Math.round(hsv.h) + " degrees, " + Math.round(hsv.s * 100) + "% saturation"}
          style={{ backgroundImage: `linear-gradient(rgba(0,0,0,${1 - hsv.v}), rgba(0,0,0,${1 - hsv.v})), radial-gradient(circle, white, transparent 72%), conic-gradient(red, yellow, lime, cyan, blue, magenta, red)` }}
          onPointerDown={event => {
            if (disabled || !event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            choosePoint(event);
          }}
          onPointerMove={event => {
            if (!disabled && event.currentTarget.hasPointerCapture(event.pointerId)) choosePoint(event);
          }}
          onPointerUp={event => {
            if (!disabled && event.currentTarget.hasPointerCapture(event.pointerId)) {
              choosePoint(event);
              event.currentTarget.releasePointerCapture(event.pointerId);
              onCommit();
            }
          }}
          onKeyDown={event => {
            if (disabled) return;
            const step = event.shiftKey ? 15 : 3;
            let next: Hsv;
            switch (event.key) {
              case "ArrowLeft": next = { ...hsv, h: (hsv.h - step + 360) % 360 }; break;
              case "ArrowRight": next = { ...hsv, h: (hsv.h + step) % 360 }; break;
              case "ArrowUp": next = { ...hsv, s: clamp(hsv.s + step / 100) }; break;
              case "ArrowDown": next = { ...hsv, s: clamp(hsv.s - step / 100) }; break;
              case "Home": next = { ...hsv, h: 0 }; break;
              case "End": next = { ...hsv, h: 359 }; break;
              default: return;
            }
            event.preventDefault();
            update(next);
          }}>
          <span className="avatar-color-wheel__marker" aria-hidden="true"
            style={{ left: `calc(50% + ${Math.sin(angle) * hsv.s * 50}%)`,
              top: `calc(50% - ${Math.cos(angle) * hsv.s * 50}%)`, backgroundColor: value }} />
        </div>
        <label className="avatar-color-wheel__dropper" title="Pick a color">
          <Pipette size={19} aria-hidden="true" />
          <input type="color" aria-label={label + " eyedropper or custom color"} data-testid={inputTestId}
            value={value} disabled={disabled}
            onChange={event => { setLast(null); onChange(event.target.value); }}
            onClick={event => {
              const Dropper = (window as Window & { EyeDropper?: EyeDropperConstructor }).EyeDropper;
              if (!Dropper || disabled) return; // iOS opens its native color picker.
              event.preventDefault();
              if (picker.current) return;
              const controller = new AbortController();
              picker.current = controller;
              void (async () => {
                try {
                  const result = await new Dropper().open({ signal: controller.signal });
                  if (!controller.signal.aborted && /^#[0-9a-f]{6}$/i.test(result.sRGBHex)) {
                    setLast(null);
                    onChange(result.sRGBHex.toLowerCase());
                    onCommit();
                  }
                } catch { /* The user may cancel or the browser may deny screen sampling. */ }
                finally { if (picker.current === controller) picker.current = null; }
              })();
            }} />
        </label>
      </div>
      <label className="avatar-color-wheel__brightness">
        <span>Brightness</span>
        <input type="range" min={0} max={100} step={1} value={Math.round(hsv.v * 100)}
          aria-label={label + " brightness"} disabled={disabled}
          style={{ "--wheel-color": toHex({ ...hsv, v: 1 }) } as React.CSSProperties}
          onChange={event => update({ ...hsv, v: Number(event.target.value) / 100 })}
          onPointerUp={onCommit} />
      </label>
    </div>
  );
}
