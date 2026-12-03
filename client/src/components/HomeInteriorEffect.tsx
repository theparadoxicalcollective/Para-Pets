import { isHomeAttachedLamp } from "@/lib/homeItemEffects";
import { useId, type PointerEvent as ReactPointerEvent } from "react";
import { HOUSE_INTERIOR_DARKNESS_MAX, HOUSE_INTERIOR_DARKNESS_MIN, getHouseInteriorLightCutoutStrength, getHouseInteriorLightRadiusRatio, isHouseInteriorLightEffectType, isHouseOutdoorEffectType, type HouseInteriorEffect, type HouseInteriorEffectType, type HouseOutdoorEffectType } from "@shared/housing";

import { WORLD_INTERIOR_LAMP_FALLOFF, worldInteriorLampRadius, isWorldInteriorRoomLight } from "@/lib/worldInteriorLighting";

export const HOME_INTERIOR_EFFECT_OPTIONS: Array<{
  type: HouseInteriorEffectType;
  label: string;
  description: string;
  defaultSize: number;
}> = [
  { type: "fire", label: "Campfire", description: "Natural open flame only — no logs or base", defaultSize: 14 },
  { type: "candle_light", label: "Candle Light", description: "Small focused flame for candles and lanterns", defaultSize: 10 },
  { type: "lamp_light", label: "Lamp Light", description: "Warm lamp glow with a small visible light source in the center", defaultSize: 16 },
  { type: "warm_glow", label: "Sunlight", description: "Soft broad daylight for windows and naturally lit areas", defaultSize: 18 },
  { type: "sparkles", label: "Sparkles", description: "Soft magical twinkle", defaultSize: 14 },
  { type: "dust_motes", label: "Dust Motes", description: "Subtle floating room particles", defaultSize: 18 },
  { type: "soft_mist", label: "Soft Mist", description: "Low translucent atmospheric haze", defaultSize: 22 },
  { type: "sleep", label: "Sleep Square", description: "Drop a pet here to make it sleep", defaultSize: 18 },
];

export const HOME_OUTDOOR_EFFECT_OPTIONS = HOME_INTERIOR_EFFECT_OPTIONS.filter(
  (option): option is typeof option & { type: HouseOutdoorEffectType } => isHouseOutdoorEffectType(option.type),
);

type EffectPointerHandler = (
  event: ReactPointerEvent<HTMLDivElement>,
  effect: HouseInteriorEffect,
) => void;

type EffectToggleHandler = (effect: HouseInteriorEffect) => void;

export function isPlayerToggleableInteriorEffect(type: HouseInteriorEffectType): boolean {
  // Sunlight is a daylight ambience, not a switchable lamp. This also
  // removes its player hit-target/keyboard toggle in homes and park rooms.
  return type !== "warm_glow" && isHouseInteriorLightEffectType(type);
}

interface HomeInteriorEffectsLayerProps {
  effects: HouseInteriorEffect[];
  panX: number;
  imgWidth: number;
  sceneHeight: number;
  selectedId?: string | null;
  interactive?: boolean;
  onEffectPointerDown?: EffectPointerHandler;
  onEffectPointerMove?: EffectPointerHandler;
  onEffectPointerUp?: EffectPointerHandler;
  onEffectPointerCancel?: EffectPointerHandler;
  offEffectIds?: ReadonlySet<string>;
  onToggleEffect?: EffectToggleHandler;
  sunlightStrength?: number;
  zIndex?: number;
}

const EFFECT_STYLES = `
@keyframes para-home-fire-flicker {
  0%, 100% { transform: scale(0.95, 1.02) translateY(1%); filter: blur(0.4px); opacity: 0.92; }
  35% { transform: scale(1.05, 0.94) translateY(-3%); filter: blur(0.9px); opacity: 1; }
  70% { transform: scale(0.98, 1.06) translateY(-1%); filter: blur(0.2px); opacity: 0.88; }
}
@keyframes para-home-flame-a {
  0%, 100% { transform: translate(-50%, 0) scale(0.96, 1.02) rotate(-2deg); }
  28% { transform: translate(-48%, -3%) scale(1.04, 0.96) rotate(3deg); }
  58% { transform: translate(-52%, -7%) scale(0.92, 1.08) rotate(-4deg); }
  82% { transform: translate(-49%, -2%) scale(1.02, 0.98) rotate(2deg); }
}
@keyframes para-home-flame-b {
  0%, 100% { transform: translate(-50%, 0) scale(1, 1) rotate(2deg); }
  35% { transform: translate(-54%, -5%) scale(0.9, 1.1) rotate(-5deg); }
  68% { transform: translate(-47%, -2%) scale(1.07, 0.94) rotate(4deg); }
}
@keyframes para-home-flame-c {
  0%, 100% { transform: translate(-50%, 0) scale(0.94, 1.04) rotate(-1deg); opacity: 0.9; }
  40% { transform: translate(-49%, -8%) scale(1.05, 0.92) rotate(4deg); opacity: 1; }
  72% { transform: translate(-53%, -3%) scale(0.9, 1.12) rotate(-3deg); opacity: 0.88; }
}
@keyframes para-home-glow-pulse {
  0%, 100% { transform: scale(0.96); opacity: 0.72; }
  50% { transform: scale(1.05); opacity: 0.96; }
}
@keyframes para-park-lamp-breathe {
  0%, 100% { transform: scale(0.98); opacity: 0.82; }
  50% { transform: scale(1.025); opacity: 0.96; }
}
@keyframes para-home-twinkle {
  0%, 100% { opacity: 0.16; transform: scale(0.55) rotate(0deg); }
  45% { opacity: 1; transform: scale(1.12) rotate(18deg); }
}
@keyframes para-home-dust-float {
  0% { transform: translate3d(0, 16%, 0); opacity: 0; }
  20% { opacity: 0.55; }
  75% { opacity: 0.3; }
  100% { transform: translate3d(12%, -38%, 0); opacity: 0; }
}
@keyframes para-home-mist-drift {
  0%, 100% { transform: translateX(-6%) scaleX(0.92); opacity: 0.18; }
  50% { transform: translateX(7%) scaleX(1.04); opacity: 0.34; }
}
@keyframes para-home-sleep-glint {
  0%, 100% { opacity: 0.18; transform: scale(0.62) rotate(0deg); }
  42% { opacity: 0.9; transform: scale(1.05) rotate(12deg); }
  70% { opacity: 0.34; transform: scale(0.78) rotate(-8deg); }
}
`;

const HOME_INTERIOR_EXIT_SPARKLE_STYLES = `
@keyframes para-home-exit-sparkle-pulse {
  0%, 100% { opacity: .72; transform: translate(-50%, -50%) scale(.92); }
  50% { opacity: 1; transform: translate(-50%, -50%) scale(1.04); }
}
@keyframes para-home-exit-sparkle-twinkle {
  0%, 100% { opacity: .14; transform: translate(-50%, -50%) scale(.5) rotate(0deg); }
  42% { opacity: 1; transform: translate(-50%, -50%) scale(1.18) rotate(36deg); }
  68% { opacity: .42; transform: translate(-50%, -50%) scale(.78) rotate(58deg); }
}
@media (prefers-reduced-motion: reduce) {
  .para-home-exit-sparkle-pulse,
  .para-home-exit-sparkle-twinkle { animation: none !important; }
}
`;

const HOME_INTERIOR_EXIT_SPARKS = [
  { left: "50%", top: "16%", size: 3.4, delay: 0 },
  { left: "72%", top: "27%", size: 2.2, delay: 0.42 },
  { left: "82%", top: "50%", size: 3.1, delay: 0.86 },
  { left: "67%", top: "72%", size: 2.5, delay: 0.18 },
  { left: "45%", top: "82%", size: 3.0, delay: 0.68 },
  { left: "24%", top: "66%", size: 2.1, delay: 1.02 },
  { left: "18%", top: "42%", size: 2.8, delay: 0.31 },
  { left: "36%", top: "30%", size: 2.0, delay: 0.76 },
  { left: "54%", top: "49%", size: 3.8, delay: 0.12 },
] as const;

export function HomeInteriorExitSparkle() {
  const sparkleSize = 28;
  return (
    <>
      <style>{HOME_INTERIOR_EXIT_SPARKLE_STYLES}</style>
      <span
        data-testid="home-interior-exit-sparkle"
        aria-hidden="true"
        className="para-home-exit-sparkle-pulse absolute left-1/2 top-1/2 block"
        style={{
          width: sparkleSize,
          height: sparkleSize,
          transform: "translate(-50%, -50%)",
          animation: "para-home-exit-sparkle-pulse 2.5s ease-in-out infinite",
          filter: "drop-shadow(0 0 3px rgba(255,235,156,.86)) drop-shadow(0 0 7px rgba(255,190,44,.45))",
          pointerEvents: "none",
        }}
      >
        {HOME_INTERIOR_EXIT_SPARKS.map((spark, index) => (
          <span
            key={index}
            className="para-home-exit-sparkle-twinkle absolute block"
            style={{
              left: spark.left,
              top: spark.top,
              width: spark.size,
              height: spark.size,
              transform: "translate(-50%, -50%)",
              clipPath: "polygon(50% 0%, 63% 37%, 100% 50%, 63% 63%, 50% 100%, 37% 63%, 0% 50%, 37% 37%)",
              background: index % 3 === 0 ? "#fff8d6" : "#ffe79a",
              boxShadow: "0 0 3px rgba(255,211,80,.72)",
              animation: `para-home-exit-sparkle-twinkle ${1.65 + (index % 3) * 0.24}s ease-in-out ${spark.delay}s infinite`,
            }}
          />
        ))}
      </span>
    </>
  );
}

function CampfireVisual() {
  const tongues = [
    { left: "50%", bottom: "8%", width: "52%", height: "80%", animation: "para-home-flame-a 0.86s ease-in-out infinite", bg: "linear-gradient(180deg, rgba(255,244,183,0.06) 0%, #ffd458 36%, #ff8a1f 67%, rgba(207,45,8,0.9) 100%)", clip: "polygon(52% 0%, 68% 20%, 63% 37%, 83% 51%, 77% 75%, 55% 100%, 28% 83%, 17% 58%, 36% 36%)" },
    { left: "36%", bottom: "9%", width: "33%", height: "59%", animation: "para-home-flame-b 0.72s ease-in-out -0.18s infinite", bg: "linear-gradient(180deg, #ffd96b 0%, #ff9e27 54%, rgba(218,58,10,0.86) 100%)", clip: "polygon(55% 0%, 80% 31%, 69% 48%, 86% 70%, 62% 100%, 27% 90%, 14% 59%, 35% 34%)" },
    { left: "65%", bottom: "10%", width: "31%", height: "55%", animation: "para-home-flame-c 0.78s ease-in-out -0.33s infinite", bg: "linear-gradient(180deg, #ffe47c 0%, #ff9d23 52%, rgba(221,62,9,0.82) 100%)", clip: "polygon(45% 0%, 72% 24%, 66% 43%, 87% 62%, 71% 91%, 42% 100%, 16% 70%, 28% 38%)" },
    { left: "50%", bottom: "10%", width: "26%", height: "54%", animation: "para-home-flame-b 0.64s ease-in-out -0.41s infinite", bg: "linear-gradient(180deg, rgba(255,255,232,0.98) 0%, #fff08c 38%, #ffc134 73%, rgba(255,130,24,0.88) 100%)", clip: "polygon(50% 0%, 73% 35%, 65% 54%, 79% 73%, 58% 100%, 31% 92%, 20% 65%, 37% 38%)" },
  ];

  return (
    <div aria-hidden style={{ position: "absolute", inset: 0 }}>
      <div
        style={{
          position: "absolute",
          left: "11%",
          right: "11%",
          bottom: "1%",
          height: "44%",
          borderRadius: "50%",
          background: "radial-gradient(ellipse at 50% 76%, rgba(255,124,23,0.32), rgba(255,69,12,0.12) 45%, transparent 72%)",
          filter: "blur(5px)",
          mixBlendMode: "screen",
        }}
      />
      {tongues.map((tongue, index) => (
        <div
          key={index}
          style={{
            position: "absolute",
            left: tongue.left,
            bottom: tongue.bottom,
            width: tongue.width,
            height: tongue.height,
            transformOrigin: "50% 100%",
            animation: tongue.animation,
            background: tongue.bg,
            clipPath: tongue.clip,
            filter: index === 3
              ? "drop-shadow(0 0 3px rgba(255,222,102,0.85))"
              : "drop-shadow(0 0 7px rgba(255,76,11,0.55))",
            mixBlendMode: "screen",
          }}
        />
      ))}
    </div>
  );
}

function CandleLightVisual() {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: "50%",
        animation: "para-home-fire-flicker 1.15s ease-in-out infinite",
        background:
          "radial-gradient(ellipse at 50% 72%, rgba(255,251,196,0.98) 0 9%, rgba(255,207,72,0.96) 15%, rgba(255,123,31,0.88) 31%, rgba(224,52,11,0.5) 48%, rgba(118,19,4,0.08) 65%, transparent 72%)",
        boxShadow: "0 0 22px rgba(255,117,24,0.48), 0 0 42px rgba(255,82,18,0.2)",
        mixBlendMode: "screen",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: "34%",
          top: "20%",
          width: "32%",
          height: "54%",
          borderRadius: "55% 45% 55% 45%",
          transform: "rotate(8deg)",
          background: "linear-gradient(180deg, rgba(255,251,196,0.1), rgba(255,235,128,0.92) 38%, rgba(255,133,26,0.66) 78%, transparent)",
          filter: "blur(0.4px)",
        }}
      />
    </div>
  );
}

function LampLightVisual({ warmSceneLamp = false, orbColor }: { warmSceneLamp?: boolean; orbColor?: string }) {
  // Only the orb and close halo use the chosen color; surrounding scenery
  // remains lit exclusively by the neutral mask in the outdoor renderer.
  const channels = orbColor && /^#[0-9a-fA-F]{6}$/.test(orbColor)
    ? [1, 3, 5].map(index => Number.parseInt(orbColor.slice(index, index + 2), 16))
    : null;
  const tint = (alpha: number) => channels
    ? `rgba(${channels[0]}, ${channels[1]}, ${channels[2]}, ${alpha})` : null;
  return (
    <div
      aria-hidden
      data-testid="home-lamp-light-visual"
      style={{
        position: "absolute",
        inset: "-38%",
        borderRadius: "50%",
        animation: warmSceneLamp
          ? "para-park-lamp-breathe 3.6s ease-in-out infinite"
          : "para-home-glow-pulse 2.7s ease-in-out infinite",
        pointerEvents: "none",
      }}
    >
      <div
        data-testid="home-lamp-light-diffusion"
        style={{
          position: "absolute",
          inset: "2%",
          borderRadius: "50%",
          background: channels
            ? `radial-gradient(circle at 50% 50%, ${tint(.20)} 0%, ${tint(.15)} 28%, ${tint(.08)} 54%, ${tint(.02)} 78%, transparent 100%)`
            : warmSceneLamp
            ? "radial-gradient(circle at 50% 50%, rgba(255,197,89,0.20) 0%, rgba(247,165,57,0.16) 28%, rgba(230,139,39,0.09) 54%, rgba(205,109,26,0.03) 78%, transparent 100%)"
            : "radial-gradient(circle at 50% 50%, rgba(255,244,190,0.16) 0%, rgba(255,219,126,0.15) 24%, rgba(255,183,74,0.09) 48%, rgba(255,148,48,0.035) 68%, transparent 84%)",
          filter: "blur(6px)",
          mixBlendMode: "screen",
          opacity: warmSceneLamp ? 0.40 : 0.9,
        }}
      />
      <div
        data-testid="home-lamp-light-halo"
        style={{
          position: "absolute",
          inset: "22%",
          borderRadius: "50%",
          background: channels
            ? `radial-gradient(circle at 50% 50%, ${tint(.23)} 0%, ${tint(.14)} 36%, ${tint(.055)} 70%, transparent 100%)`
            : warmSceneLamp
            ? "radial-gradient(circle at 50% 50%, rgba(255,206,101,0.21) 0%, rgba(247,171,58,0.16) 36%, rgba(221,130,32,0.065) 70%, transparent 100%)"
            : "radial-gradient(circle at 50% 50%, rgba(255,247,207,0.19) 0%, rgba(255,224,143,0.16) 32%, rgba(255,188,80,0.07) 62%, transparent 86%)",
          filter: "blur(4px)",
          mixBlendMode: "screen",
          opacity: warmSceneLamp ? 0.46 : 0.78,
        }}
      />
      <div
        data-testid="home-lamp-light-core"
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: warmSceneLamp ? "34%" : "16%",
          height: warmSceneLamp ? "34%" : "16%",
          borderRadius: "50%",
          transform: "translate(-50%, -50%)",
          background: channels
            ? `radial-gradient(circle, ${tint(.56)} 0%, ${tint(.36)} 44%, ${tint(.12)} 78%, transparent 100%)`
            : warmSceneLamp
            ? "radial-gradient(circle, rgba(255,212,117,0.56) 0%, rgba(251,186,71,0.37) 44%, rgba(236,155,45,0.13) 78%, transparent 100%)"
            : "radial-gradient(circle, rgba(255,253,229,0.34) 0%, rgba(255,236,174,0.26) 34%, rgba(255,202,103,0.13) 68%, transparent 100%)",
          boxShadow: channels
            ? `0 0 7px ${tint(.13)}, 0 0 15px ${tint(.07)}`
            : warmSceneLamp
            ? "0 0 7px rgba(255,184,75,0.13), 0 0 15px rgba(235,148,44,0.07)"
            : "0 0 7px rgba(255,232,159,0.22), 0 0 15px rgba(255,193,82,0.12)",
          filter: "blur(2px)",
          opacity: warmSceneLamp ? 0.66 : 0.57,
          mixBlendMode: "screen",
        }}
      />
    </div>
  );
}

function WarmGlowVisual() {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: "-18%",
        borderRadius: "50%",
        animation: "para-home-glow-pulse 2.6s ease-in-out infinite",
        background:
          "radial-gradient(circle, rgba(255,232,128,0.42) 0%, rgba(255,202,70,0.24) 25%, rgba(255,158,44,0.075) 52%, transparent 76%)",
        filter: "blur(2px)",
        mixBlendMode: "screen",
        opacity: 0.72,
      }}
    />
  );
}

function SparklesVisual() {
  const positions = [
    [18, 30], [46, 14], [72, 28], [84, 58], [56, 74], [28, 68], [48, 48],
  ];
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0 }}>
      {positions.map(([left, top], index) => (
        <span
          key={index}
          style={{
            position: "absolute",
            left: `${left}%`,
            top: `${top}%`,
            color: index % 2 === 0 ? "rgba(255,245,184,0.95)" : "rgba(255,255,255,0.92)",
            fontSize: `${index % 3 === 0 ? 18 : index % 3 === 1 ? 12 : 9}%`,
            lineHeight: 1,
            textShadow: "0 0 8px rgba(255,220,110,0.9)",
            animation: `para-home-twinkle ${1.45 + index * 0.13}s ease-in-out ${index * 0.16}s infinite`,
          }}
        >
          ✦
        </span>
      ))}
    </div>
  );
}

function DustMotesVisual() {
  const positions = [
    [12, 64], [23, 42], [35, 72], [47, 36], [58, 58], [68, 28], [76, 68], [88, 46], [52, 82],
  ];
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0 }}>
      {positions.map(([left, top], index) => (
        <span
          key={index}
          style={{
            position: "absolute",
            left: `${left}%`,
            top: `${top}%`,
            width: index % 3 === 0 ? 4 : 2.5,
            height: index % 3 === 0 ? 4 : 2.5,
            borderRadius: "50%",
            background: "rgba(255,238,184,0.82)",
            boxShadow: "0 0 5px rgba(255,224,149,0.65)",
            animation: `para-home-dust-float ${3.4 + index * 0.25}s ease-in-out ${index * 0.28}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

function SoftMistVisual() {
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "visible" }}>
      {[18, 42, 66].map((top, index) => (
        <div
          key={top}
          style={{
            position: "absolute",
            left: "-12%",
            top: `${top}%`,
            width: "124%",
            height: index === 1 ? "25%" : "19%",
            borderRadius: "50%",
            background: "linear-gradient(90deg, transparent, rgba(240,244,247,0.34), rgba(255,255,255,0.16), transparent)",
            filter: "blur(6px)",
            animation: `para-home-mist-drift ${4.4 + index * 0.7}s ease-in-out ${index * 0.6}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

function SleepSquareVisual() {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: "16%",
        background: "linear-gradient(145deg, rgba(85,104,180,0.16), rgba(42,53,105,0.23))",
        border: "1.5px dashed rgba(181,196,255,0.72)",
        boxShadow: "inset 0 0 18px rgba(130,153,255,0.12), 0 0 12px rgba(115,137,230,0.18)",
      }}
    >
      <span
        style={{
          position: "absolute",
          right: "12%",
          top: "9%",
          color: "rgba(218,226,255,0.78)",
          fontFamily: "Georgia, serif",
          fontWeight: 700,
          fontSize: "0.19em",
          letterSpacing: "0.02em",
          textShadow: "0 0 7px rgba(126,149,255,0.55)",
        }}
      >
        Zz
      </span>
    </div>
  );
}

function SleepSpotHintVisual() {
  const glints = [
    { left: "46%", top: "46%", delay: "0s", size: "0.10em" },
    { left: "54%", top: "51%", delay: "0.8s", size: "0.07em" },
    { left: "50%", top: "55%", delay: "1.45s", size: "0.055em" },
  ];
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {glints.map((glint, index) => (
        <span
          key={index}
          style={{
            position: "absolute",
            left: glint.left,
            top: glint.top,
            color: "rgba(238,240,255,0.78)",
            fontSize: glint.size,
            lineHeight: 1,
            textShadow: "0 0 5px rgba(160,175,255,0.62)",
            animation: `para-home-sleep-glint 2.4s ease-in-out ${glint.delay} infinite`,
          }}
        >
          ✦
        </span>
      ))}
    </div>
  );
}

function EffectVisual({ type, adminPreview, warmSceneLamp = false, orbColor }: { type: HouseInteriorEffectType; adminPreview: boolean; warmSceneLamp?: boolean; orbColor?: string }) {
  if (type === "fire") return <CampfireVisual />;
  if (type === "candle_light") return <CandleLightVisual />;
  if (type === "lamp_light") return <LampLightVisual warmSceneLamp={warmSceneLamp} orbColor={orbColor} />;
  if (type === "warm_glow") return <WarmGlowVisual />;
  if (type === "sparkles") return <SparklesVisual />;
  if (type === "dust_motes") return <DustMotesVisual />;
  if (type === "soft_mist") return <SoftMistVisual />;
  return adminPreview ? <SleepSquareVisual /> : <SleepSpotHintVisual />;
}

/** Reuse the Home Bundle effect artwork for world-scene effect objects.
 * Placement, sizing, and hit targets remain owned by each scene editor. */
export function HomeOutdoorEffectVisual({ type, reducedMotion = false, adminPreview = false, warmSceneLamp = false, orbColor }: { type: HouseOutdoorEffectType; reducedMotion?: boolean; adminPreview?: boolean; warmSceneLamp?: boolean; orbColor?: string }) {
  return <div className={`relative h-full w-full pointer-events-none ${reducedMotion ? "home-outdoor-effect-still" : ""}`} data-testid={`home-outdoor-effect-${type}`}>
    <style>{EFFECT_STYLES}</style>
    <style>{`
      .home-outdoor-effect-still *, .home-outdoor-effect-still *::before, .home-outdoor-effect-still *::after { animation: none !important; }
      @media (prefers-reduced-motion: reduce) {
        [data-testid^="home-outdoor-effect-"] *, [data-testid^="home-outdoor-effect-"] *::before, [data-testid^="home-outdoor-effect-"] *::after { animation: none !important; }
      }
    `}</style>
    <EffectVisual type={type} adminPreview={adminPreview} warmSceneLamp={warmSceneLamp} orbColor={orbColor} />
  </div>;
}

export function HomeInteriorDarknessLayer({
  darkness,
  effects,
  offEffectIds,
  panX,
  imgWidth,
  sceneHeight,
  sunlightStrength = 1,
  zIndex = 2,
  transitionMs = 260,
  keepMaskMounted = false,
  worldRoomCutouts = false,
}: {
  darkness: number;
  effects?: readonly HouseInteriorEffect[];
  offEffectIds?: ReadonlySet<string>;
  panX?: number;
  imgWidth?: number;
  sceneHeight?: number;
  sunlightStrength?: number;
  zIndex?: number;
  transitionMs?: number;
  /** Keep one SVG darkness surface when the last scene light is added/removed. */
  keepMaskMounted?: boolean;
  /** Authored world-room lamps and campfires clear the nearby darkness. */
  worldRoomCutouts?: boolean;
}) {
  const numericDarkness = Number(darkness);
  const safeDarkness = Number.isFinite(numericDarkness)
    ? Math.max(HOUSE_INTERIOR_DARKNESS_MIN, Math.min(HOUSE_INTERIOR_DARKNESS_MAX, numericDarkness))
    : 0;
  const safeSunlight = Math.max(0, Math.min(1, Number.isFinite(sunlightStrength) ? sunlightStrength : 1));
  const rawId = useId();
  const maskId = `home-darkness-mask-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  // Keep the transparent darkness surface mounted at 0 so transitions to and
  // from daylight can animate instead of popping when the layer mounts/unmounts.
  const useImageSpace = Number.isFinite(panX) && Number.isFinite(imgWidth) && Number.isFinite(sceneHeight)
    && (imgWidth ?? 0) > 0 && (sceneHeight ?? 0) > 0;
  const activeLights = effects?.filter(effect =>
    isHouseInteriorLightEffectType(effect.type) &&
    (effect.type === "warm_glow" || !offEffectIds?.has(effect.id))
  ) ?? [];

  if (!useImageSpace || (!keepMaskMounted && activeLights.length === 0)) {
    return (
      <div
        aria-hidden
        data-testid="home-interior-darkness-layer"
        style={{
          position: "absolute",
          ...(useImageSpace ? {
            left: panX,
            top: 0,
            width: imgWidth,
            height: sceneHeight,
          } : { inset: 0 }),
          zIndex,
          pointerEvents: "none",
          background: `rgba(0,0,0,${safeDarkness / 100})`,
          transition: `background ${transitionMs}ms linear`,
        }}
      />
    );
  }

  const width = imgWidth ?? 1;
  const height = sceneHeight ?? 1;
  const isWorldRoomLight = (effect: HouseInteriorEffect) => (worldRoomCutouts && isWorldInteriorRoomLight(effect)) || isHomeAttachedLamp(effect);
  const lightRadius = (effect: HouseInteriorEffect) => isWorldRoomLight(effect)
    ? worldInteriorLampRadius(effect, height)
    : Math.max(12, getHouseInteriorLightRadiusRatio(effect) * height);

  return (
    <svg
      aria-hidden
      colorInterpolation="sRGB"
      data-testid="home-interior-darkness-layer"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      style={{
        position: "absolute",
        left: panX,
        top: 0,
        width,
        height,
        zIndex,
        pointerEvents: "none",
        overflow: "visible",
      }}
    >
      <defs>
        {activeLights.map((effect, index) => {
          const gradientId = `${maskId}-light-${index}`;
          const radius = lightRadius(effect);
          const strength = getHouseInteriorLightCutoutStrength(effect.type)
            * (effect.type === "warm_glow" ? safeSunlight : 1);
          return (
            <radialGradient
              key={gradientId}
              id={gradientId}
              gradientUnits="userSpaceOnUse"
              cx={effect.x * width}
              cy={effect.y * height}
              r={radius}
            >
              {isWorldRoomLight(effect) ? WORLD_INTERIOR_LAMP_FALLOFF.map(([offset, reveal]) => (
                <stop key={offset} offset={`${offset}%`} stopColor="black" stopOpacity={reveal} />
              )) : <>
                <stop offset="0%" stopColor="black" stopOpacity={strength} />
                <stop offset="38%" stopColor="black" stopOpacity={strength * 0.7} />
                <stop offset="72%" stopColor="black" stopOpacity={strength * 0.25} />
                <stop offset="100%" stopColor="black" stopOpacity={0} />
              </>}
            </radialGradient>
          );
        })}
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          maskContentUnits="userSpaceOnUse"
          x={0}
          y={0}
          width={width}
          height={height}
          style={{ maskType: "luminance" }}
        >
          <rect x={0} y={0} width={width} height={height} fill="white" />
          {activeLights.map((effect, index) => {
            const radius = lightRadius(effect);
            return (
              <circle
                key={effect.id}
                cx={effect.x * width}
                cy={effect.y * height}
                r={radius}
                fill={`url(#${maskId}-light-${index})`}
              />
            );
          })}
        </mask>
      </defs>
      <rect
        x={0}
        y={0}
        width={width}
        height={height}
        fill="black"
        mask={`url(#${maskId})`}
        style={{
          fillOpacity: safeDarkness / 100,
          transition: `fill-opacity ${transitionMs}ms linear`,
        }}
      />
    </svg>
  );
}

export function HomeInteriorEffectsLayer({
  effects,
  panX,
  imgWidth,
  sceneHeight,
  selectedId = null,
  interactive = false,
  onEffectPointerDown,
  onEffectPointerMove,
  onEffectPointerUp,
  onEffectPointerCancel,
  offEffectIds,
  onToggleEffect,
  sunlightStrength = 1,
  zIndex = 3,
}: HomeInteriorEffectsLayerProps) {
  if (imgWidth <= 0 || sceneHeight <= 0 || effects.length === 0) return null;
  const safeSunlight = Math.max(0, Math.min(1, Number.isFinite(sunlightStrength) ? sunlightStrength : 1));

  return (
    <>
      <style>{EFFECT_STYLES}</style>
      {effects.map(effect => {
        const sizePx = Math.max(24, sceneHeight * effect.size / 100);
        const selected = selectedId === effect.id;
        const isSleep = effect.type === "sleep";
        const daylightOpacity = effect.type === "warm_glow" && !interactive ? safeSunlight : 1;
        const playerToggleable = !interactive && !!onToggleEffect && isPlayerToggleableInteriorEffect(effect.type);
        const isOff = playerToggleable && offEffectIds?.has(effect.id) === true;
        // Only lamps and flames keep a player hit target. Sunlight must
        // neither intercept taps nor expose a toggle at any brightness.
        const hitSizePx = playerToggleable ? Math.max(48, sizePx) : sizePx;
        return (
          <div
            key={effect.id}
            data-testid={`home-interior-effect-${effect.id}`}
            data-sunlight-synced-toggle={effect.type === "warm_glow" && playerToggleable ? "true" : undefined}
            style={{
              position: "absolute",
              left: panX + effect.x * imgWidth,
              top: effect.y * sceneHeight,
              width: hitSizePx,
              height: hitSizePx,
              transform: "translate(-50%, -50%)",
              zIndex,
              pointerEvents: interactive || playerToggleable ? "auto" : "none",
              touchAction: "none",
              cursor: interactive ? "grab" : playerToggleable ? "pointer" : "default",
              borderRadius: isSleep ? "16%" : "50%",
              outline: selected ? "1.5px dashed rgba(255,215,0,0.9)" : "none",
              outlineOffset: selected ? 5 : 0,
              filter: selected ? "drop-shadow(0 0 7px rgba(255,215,0,0.8))" : "none",
            }}
            onPointerDown={interactive && onEffectPointerDown ? event => onEffectPointerDown(event, effect) : undefined}
            onPointerMove={interactive && onEffectPointerMove ? event => onEffectPointerMove(event, effect) : undefined}
            onPointerUp={interactive && onEffectPointerUp ? event => onEffectPointerUp(event, effect) : undefined}
            onPointerCancel={interactive && onEffectPointerCancel ? event => onEffectPointerCancel(event, effect) : undefined}
            onLostPointerCapture={interactive && onEffectPointerCancel ? event => onEffectPointerCancel(event, effect) : undefined}
            onClick={interactive ? event => event.stopPropagation() : undefined}
            data-player-toggle-effect-id={playerToggleable ? effect.id : undefined}
            role={playerToggleable ? "button" : undefined}
            tabIndex={playerToggleable ? 0 : undefined}
            onKeyDown={playerToggleable ? event => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              event.stopPropagation();
              onToggleEffect?.(effect);
            } : undefined}
            aria-label={playerToggleable ? `${isOff ? "Turn on" : "Turn off"} ${effect.type.replaceAll("_", " ")} effect` : undefined}
            data-effect-off={isOff ? "true" : undefined}
          >
            {!isOff && (
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: sizePx,
                  height: sizePx,
                  transform: "translate(-50%, -50%)",
                  fontSize: sizePx,
                  opacity: daylightOpacity,
                  transition: effect.type === "warm_glow" && !interactive ? "opacity 30s linear" : undefined,
                  pointerEvents: "none",
                }}
              >
                <EffectVisual type={effect.type} adminPreview={interactive} />
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
