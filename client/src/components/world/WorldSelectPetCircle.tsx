import { useId } from "react";
import "./WorldSelectPetCircle.css";

/** A shallow, glowing magic circle projected onto the authored oval. No
 * opaque panel: the room's floor and rug show through the light. */
export default function WorldSelectPetCircle({ label = "Select Pet", occupied = false }: { label?: string; occupied?: boolean }) {
  const glow = useId();
  return <span className="world-select-pet-circle" data-testid="world-select-pet-circle">
    <svg aria-hidden="true" className="world-select-pet-glyph" viewBox="0 0 360 180" preserveAspectRatio="none">
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#e5f9cf" stopOpacity=".06"/>
          <stop offset=".70" stopColor="#64cfab" stopOpacity=".035"/>
          <stop offset=".89" stopColor="#c2f1bc" stopOpacity=".21"/>
          <stop offset="1" stopColor="#e9c874" stopOpacity=".02"/>
        </radialGradient>
      </defs>
      <ellipse cx="180" cy="90" rx="176" ry="86" fill={`url(#${glow})`}/>
      <g fill="none" className="world-select-pet-ring">
        <ellipse cx="180" cy="90" rx="170" ry="80" stroke="#e7c472" strokeWidth="1.6"/>
        <ellipse cx="180" cy="90" rx="159" ry="70" stroke="#a0e8bd" strokeWidth=".9" strokeOpacity=".65"/>
        <ellipse cx="180" cy="90" rx="150" ry="63" stroke="#f5d890" strokeWidth=".9" strokeDasharray="2 9" strokeOpacity=".7"/>
        <g stroke="#f5dda0" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M180 10 C165 28 148 22 135 15 Q124 8 118 18 Q116 29 132 30 C151 31 157 15 168 25 Q178 33 180 48 Q182 33 192 25 C203 15 209 31 228 30 Q244 29 242 18 Q236 8 225 15 C212 22 195 28 180 10"/>
          <path d="M180 170 C165 152 148 158 135 165 Q124 172 118 162 Q116 151 132 150 C151 149 157 165 168 155 Q178 147 180 132 Q182 147 192 155 C203 165 209 149 228 150 Q244 151 242 162 Q236 172 225 165 C212 158 195 152 180 170"/>
          <path d="M11 90 Q38 75 54 84 Q65 90 57 98 Q50 106 40 99 Q29 91 36 84 M349 90 Q322 75 306 84 Q295 90 303 98 Q310 106 320 99 Q331 91 324 84"/>
        </g>
        <g fill="#fff0b9" stroke="none"><path d="M180 6l4 7-4 7-4-7z M180 160l4 7-4 7-4-7z M9 90l7-3 7 3-7 3z M337 90l7-3 7 3-7 3z"/>
          <circle cx="60" cy="37" r="2"/><circle cx="300" cy="37" r="2"/><circle cx="60" cy="143" r="2"/><circle cx="300" cy="143" r="2"/>
        </g>
      </g>
    </svg>
    <span className={"world-select-pet-label" + (occupied ? " world-select-pet-label--occupied" : "")}>{label}</span>
  </span>;
}
