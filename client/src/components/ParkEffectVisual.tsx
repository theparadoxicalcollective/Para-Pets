import * as React from "react";
import { HomeOutdoorEffectVisual } from "@/components/HomeInteriorEffect";
import { ParkFireflyPreview } from "@/components/ParkFireflySwarm";
import { isParkOutdoorEffect, parkLightColor, type ParkEffectType } from "@shared/petParkEffects";
export type { ParkWaterEffect } from "@shared/petParkEffects";

const MIST_CSS = [
  ".park-mist { position:relative; width:100%; height:100%; pointer-events:none; overflow:visible; }",
  ".park-mist svg { display:block; width:100%; height:100%; overflow:visible; }",
  ".park-mist-cloud { transform-box:fill-box; transform-origin:center; animation:parkMistSpread 6s ease-out infinite; }",
  ".park-mist-cloud--back { --mist-x:-13px; animation-duration:7.8s; animation-delay:-4.6s; }",
  ".park-mist-cloud--front { --mist-x:8px; animation-duration:5.6s; animation-delay:-1.8s; }",
  ".park-mist-cloud--side { --mist-x:15px; animation-duration:6.9s; animation-delay:-3s; }",
  "@keyframes parkMistSpread { 0% { transform:translate(0,3px) scale(.84,.7); opacity:0; } 28% { opacity:.95; } 65% { opacity:.7; } 100% { transform:translate(var(--mist-x),-17px) scale(1.15,1.24); opacity:0; } }",
  ".park-mist--still .park-mist-cloud { animation:none !important; opacity:.78; }",
  "@media (prefers-reduced-motion: reduce) { .park-mist-cloud { animation:none !important; opacity:.78; } }",
].join("\n");

function ParkWaterfallMist({ reducedMotion }: { reducedMotion: boolean }) {
  const id = React.useId().replace(/:/g, "-");
  const mist = id + "-mist";
  const shade = id + "-shade";
  const blur = id + "-soften";
  return <div aria-hidden="true" className={"park-mist park-water-effect--waterfall_mist" + (reducedMotion ? " park-mist--still" : "")}>
    <style>{MIST_CSS}</style>
    <svg viewBox="0 0 240 180" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        {/* Aqua shadows give white vapor definition even against white waterfall foam. */}
        <radialGradient id={shade}>
          <stop offset="0%" stopColor="#247987" stopOpacity=".52" />
          <stop offset="48%" stopColor="#54a6aa" stopOpacity=".22" />
          <stop offset="100%" stopColor="#6eaca8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={mist}>
          <stop offset="0%" stopColor="#f6fffc" stopOpacity=".94" />
          <stop offset="46%" stopColor="#dbf7f4" stopOpacity=".48" />
          <stop offset="100%" stopColor="#e7f5f2" stopOpacity="0" />
        </radialGradient>
        <filter id={blur} x="-30%" y="-60%" width="160%" height="220%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
      </defs>
      <g filter={"url(#" + blur + ")"}>
        <g className="park-mist-cloud park-mist-cloud--back">
          <path d="M28 138 C41 119 62 132 76 111 S95 93 109 101 C124 109 124 123 143 119 S172 99 185 121 Q204 128 218 140 Q146 160 85 147 Z" fill={"url(#" + shade + ")"} />
          <path d="M27 125 Q51 103 71 115 Q92 96 113 111 Q143 97 161 118 Q190 110 216 137 Q177 147 145 137 Q114 147 88 135 Q57 145 27 125 Z" fill={"url(#" + mist + ")"} />
        </g>
        <g className="park-mist-cloud park-mist-cloud--side">
          <path d="M3 144 Q21 121 42 129 Q62 109 78 126 Q94 122 111 144 Q91 160 68 151 Q34 166 3 144 Z M132 143 Q153 114 172 125 Q191 112 208 128 Q224 128 239 148 Q216 164 184 150 Q159 166 132 143 Z" fill={"url(#" + shade + ")"} />
          <path d="M8 139 Q25 122 44 131 Q58 118 73 131 Q89 126 101 143 Q76 155 54 144 Q31 156 8 139 Z M140 141 Q158 122 175 132 Q193 119 205 134 Q225 133 237 148 Q214 156 192 146 Q169 157 140 141 Z" fill={"url(#" + mist + ")"} />
        </g>
        <g className="park-mist-cloud park-mist-cloud--front">
          <path d="M5 157 Q26 140 51 145 Q74 124 92 138 Q120 119 145 138 Q175 124 194 144 Q216 140 238 158 Q217 176 180 164 Q147 178 116 164 Q83 178 61 166 Q25 174 5 157 Z" fill={"url(#" + shade + ")"} />
          <path d="M11 153 Q35 140 57 148 Q77 132 95 145 Q119 130 144 144 Q172 134 194 149 Q213 146 232 157 Q207 168 178 158 Q148 167 117 157 Q91 168 64 158 Q33 169 11 153 Z" fill={"url(#" + mist + ")"} />
        </g>
      </g>
    </svg>
  </div>;
}

const WATER_CSS = [
  ".park-water-effect { width:100%; height:100%; position:relative; overflow:hidden; pointer-events:none; isolation:isolate; }",
  ".park-water-effect--water_ripple:before,.park-water-effect--water_ripple:after { content:\"\"; position:absolute; inset:25% 10%; border:3px solid var(--park-ripple-rim,rgba(232,252,255,.7)); border-radius:47% 53% 44% 56% / 54% 45% 55% 46%; box-shadow:0 0 0 1px var(--park-ripple-edge,rgba(21,107,124,.45)),0 0 9px var(--park-ripple-glow,rgba(179,247,255,.5)),inset 0 0 8px var(--park-ripple-inner,rgba(45,123,139,.3)); animation:parkRipple 4.5s ease-out infinite; }",
  // Inherit the world palette even for nested artwork and editor previews.
  '[data-world-water-style="haunted"] .park-water-effect--water_ripple { --park-ripple-rim:rgba(190,197,239,.8); --park-ripple-edge:rgba(65,68,125,.55); --park-ripple-glow:rgba(147,154,232,.65); --park-ripple-inner:rgba(113,119,187,.4); }',
  '[data-world-water-style="volcanic"] .park-water-effect--water_ripple { --park-ripple-rim:rgba(255,196,95,.8); --park-ripple-edge:rgba(157,43,26,.55); --park-ripple-glow:rgba(255,124,50,.65); --park-ripple-inner:rgba(222,91,33,.4); }',
  ".park-water-effect--water_ripple:after { animation-delay:-2.25s; }",
  "@keyframes parkRipple { 0% { transform:scale(.22); opacity:0; } 25% { opacity:.8; } 100% { transform:scale(1.4); opacity:0; } }",
  // One discreet droplet, no heavy rain or splash. A long idle phase keeps
  // waterfalls, fireplaces and character art visually dominant.
  ".park-water-effect--water_drop { overflow:visible; }",
  '.park-water-effect--water_drop:before { content:""; position:absolute; left:50%; top:23%; width:7px; height:10px; border-radius:55% 55% 55% 5%; background:linear-gradient(135deg,rgba(245,255,255,.85),rgba(122,205,220,.52) 65%,rgba(90,170,190,.15)); box-shadow:0 0 4px rgba(213,247,251,.25); opacity:0; transform:translate3d(-50%,-12px,0) rotate(-45deg); animation:parkSingleDrop 7.2s ease-in infinite; }',
  "@keyframes parkSingleDrop { 0%,22% { opacity:0; transform:translate3d(-50%,-12px,0) rotate(-45deg) scale(.75); } 29% { opacity:.58; } 61% { opacity:.52; transform:translate3d(-50%,16px,0) rotate(-45deg) scale(1); } 69%,100% { opacity:0; transform:translate3d(-50%,23px,0) rotate(-45deg) scale(.85); } }",
  ".park-water-effect--still:before,.park-water-effect--still:after { animation:none !important; }",
  "@media (prefers-reduced-motion: reduce) { .park-water-effect:before,.park-water-effect:after { animation:none !important; } }",
].join("\n");

// SVG is deliberately confined to each already-placeable effect item. Paths have
// irregular spacing and alpha-faded edges; only group transforms/opacity animate.
const WATER_ART_CSS = [
  ".park-water-art { position:relative; width:100%; height:100%; pointer-events:none; isolation:isolate; overflow:visible; }",
  ".park-water-art svg { display:block; width:100%; height:100%; overflow:visible; }",
  ".park-water-art--flow { overflow:hidden; }",
  ".park-water-art--flow svg { width:72%; margin:0 auto; }",
  ".park-surface-caustic { transform-box:fill-box; transform-origin:center; animation:parkSurfaceDrift 4.9s ease-in-out infinite; }",
  ".park-surface-caustic--far { animation-duration:8.7s; animation-delay:-3.6s; }",
  "@keyframes parkSurfaceDrift { 0%,100% { transform:translate(-3px,1px) scaleX(.86); opacity:.15; } 46% { transform:translate(2px,-1px) scaleX(1.04); opacity:.88; } 74% { opacity:.42; } }",
  ".park-flow-stream { transform-box:fill-box; animation:parkFlowFall 2.2s linear infinite; }",
  ".park-flow-stream--far { animation-duration:3.1s; animation-delay:-1.5s; }",
  "@keyframes parkFlowFall { 0% { transform:translate3d(0,-16px,0); opacity:.24; } 28% { opacity:.92; } 78% { opacity:.84; } 100% { transform:translate3d(0,27px,0); opacity:.18; } }",
  ".park-water-effect--still .park-surface-caustic,.park-water-effect--still .park-flow-stream { animation:none !important; opacity:.8; }",
  "@media (prefers-reduced-motion: reduce) { .park-surface-caustic,.park-flow-stream { animation:none !important; opacity:.8; } }",
].join("\n");

function ParkWaterShimmer({ reducedMotion }: { reducedMotion: boolean }) {
  const id = React.useId().replace(/:/g, "-");
  const edge = id + "-surface-edge";
  const mask = id + "-surface-mask";
  return <div aria-hidden="true" className={"park-water-effect park-water-art park-water-effect--water_shimmer" + (reducedMotion ? " park-water-effect--still" : "")}>
    <style>{WATER_ART_CSS}</style>
    <svg viewBox="0 0 240 160" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id={edge} cx="50%" cy="52%" r="68%">
          <stop offset="0%" stopColor="white" stopOpacity="1" />
          <stop offset="62%" stopColor="white" stopOpacity=".94" />
          <stop offset="100%" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="160">
          <rect width="240" height="160" fill={"url(#" + edge + ")"} />
        </mask>
      </defs>
      <g mask={"url(#" + mask + ")"} fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g className="park-surface-caustic park-surface-caustic--far">
          <path d="M29 62q9 -3 17 -1m5 0 6 1 M131 45q12 -3 23 0 M148 98q10 -2 19 0m6 0 5 1 M58 119q8 -2 16 0" stroke="#1c7a88" strokeWidth="2.5" strokeOpacity=".42"/>
          <path d="M31 60q8 -2 15 -1 M134 43q9 -2 16 0 M150 96q8 -2 16 0 M61 117l9 -1" stroke="#cdf2ed" strokeWidth="1.6"/>
        </g>
        <g className="park-surface-caustic park-surface-caustic--near">
          <path d="M69 48q10 -2 17 0m4 0 4 1 M47 92q8 -3 18 -1 M102 78q13 -4 25 -1m4 0 7 1 M170 66q9 -2 16 0 M109 113q7 -2 13 -1" stroke="#e1ffff" strokeWidth="2"/>
          <path d="M75 51l6 -.5 M111 81q5 -1 10 0 M176 69l5 -.5" stroke="#abdfd9" strokeWidth="1" />
        </g>
      </g>
    </svg>
  </div>;
}

function ParkVerticalWaterFlow({ reducedMotion }: { reducedMotion: boolean }) {
  const id = React.useId().replace(/:/g, "-");
  const edge = id + "-flow-edge";
  const mask = id + "-flow-mask";
  return <div aria-hidden="true" className={"park-water-effect park-water-art park-water-art--flow park-water-effect--water_flow" + (reducedMotion ? " park-water-effect--still" : "")}>
    <style>{WATER_ART_CSS}</style>
    <svg viewBox="0 0 160 240" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id={edge} cx="50%" cy="48%" r="68%">
          <stop offset="0%" stopColor="white" stopOpacity=".99" />
          <stop offset="53%" stopColor="white" stopOpacity=".91" />
          <stop offset="100%" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="160" height="240">
          <rect width="160" height="240" fill={"url(#" + edge + ")"} />
        </mask>
      </defs>
      <g mask={"url(#" + mask + ")"} fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g className="park-flow-stream park-flow-stream--far">
          <path d="M19 -8 Q12 29 22 61 T22 123 Q17 171 28 242 M51 -10 Q58 37 50 77 T55 155 Q49 193 57 243 M98 -12 Q90 36 102 79 T102 159 Q94 204 101 245 M144 -5 Q136 41 144 83 T137 162 Q148 210 139 244" stroke="#287d8a" strokeOpacity=".52" strokeWidth="7" />
          <path d="M21 -7 Q15 32 24 63 T24 126 Q20 172 29 241 M53 -10 Q60 39 52 80 T57 155 Q51 193 59 244 M100 -11 Q93 37 104 79 T103 161 Q97 205 103 244 M146 -5 Q138 41 146 85 T139 165 Q149 207 141 242" stroke="#c0ffff" strokeOpacity=".8" strokeWidth="2.3" />
        </g>
        <g className="park-flow-stream park-flow-stream--near">
          <path d="M37 1 Q44 39 36 72 T42 142 Q37 190 43 244 M74 -9 Q66 40 76 82 T72 161 Q78 204 72 246 M120 -5 Q111 35 122 75 T116 156 Q122 198 117 247" stroke="#1f7181" strokeOpacity=".6" strokeWidth="6" />
          <path d="M39 0 Q46 38 38 71 T44 139 Q39 192 45 243 M76 -9 Q69 40 78 83 T74 159 Q80 204 74 247 M122 -4 Q113 35 124 77 T118 156 Q124 198 119 244" stroke="#e6ffff" strokeOpacity=".9" strokeWidth="2.4" />
          <path d="M30 34 Q33 50 30 69 M64 97 Q69 117 65 131 M89 22 Q94 44 91 56 M107 164 Q103 184 108 201 M132 96 Q127 115 131 135" stroke="#70eaeb" strokeOpacity=".7" strokeWidth="2" />
        </g>
      </g>
    </svg>
  </div>;
}


export function ParkEffectVisual({ type, reducedMotion = false, adminPreview = false, color, fireflyStrength = 1, sceneFireflies = false, interior = false }: { type: ParkEffectType; reducedMotion?: boolean; adminPreview?: boolean; color?: string; fireflyStrength?: number; sceneFireflies?: boolean; interior?: boolean }) {
  // The live scene draws a single synchronized visual and illumination pair
  // inside its darkness SVG. The separate art stays available for editors.
  if (type === "fireflies") return sceneFireflies ? null
    : <ParkFireflyPreview reducedMotion={reducedMotion || fireflyStrength <= 0} />;
  if (type === "colored_light") return <HomeOutdoorEffectVisual type="lamp_light"
    reducedMotion={reducedMotion} adminPreview={adminPreview}
    warmSceneLamp={!interior} orbColor={parkLightColor(color)} />;
  if (isParkOutdoorEffect(type)) return <HomeOutdoorEffectVisual type={type} reducedMotion={reducedMotion} adminPreview={adminPreview} warmSceneLamp={!interior} orbColor={type === "lamp_light" && color ? parkLightColor(color) : undefined} />;
  if (type === "waterfall_mist") return <ParkWaterfallMist reducedMotion={reducedMotion} />;
  if (type === "water_shimmer") return <ParkWaterShimmer reducedMotion={reducedMotion} />;
  if (type === "water_flow") return <ParkVerticalWaterFlow reducedMotion={reducedMotion} />;
  return <div aria-hidden="true" className={"park-water-effect park-water-effect--" + type + (reducedMotion ? " park-water-effect--still" : "")}>
    <style>{WATER_CSS}</style>
  </div>;
}
