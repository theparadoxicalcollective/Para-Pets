/**
 * usePetWalkController — reusable pet movement controller for walk-around scenes.
 *
 * Supports:
 *   - On-screen joystick (touch/pointer) for mobile
 *   - WASD / arrow-key keyboard movement for desktop
 *   - Smooth RAF-based movement with configurable speed
 *   - Sprite facing direction (left / right)
 *   - Editable walkable-boundary clamping
 */

import { useState, useRef, useEffect, useCallback } from "react";
import type { WorldWalkFrameSample } from "@/lib/worldWalkPerformance";
import type { WalkableBounds } from "@/lib/exploreLocations";
import { worldJoystickDirection, worldWalkFrameSeconds } from "@/lib/worldSceneInput";

export interface PetWalkPos {
  /** Fraction of the scene container width, 0–1. */
  x: number;
  /** Fraction of the scene container height, 0–1. */
  y: number;
}

interface Options {
  bounds: WalkableBounds;
  spawn: { x: number; y: number };
  /** Speed in scene-fraction units per second (default 0.28). */
  speed?: number;
  /** Temporarily suspend and clear all movement input. */
  enabled?: boolean;
  /** Published worlds use authored world units and transparent barrier masks. */
  resolveStep?: (from: PetWalkPos, attempted: PetWalkPos) => PetWalkPos;
  onPositionChange?: (position: PetWalkPos, source: "walk" | "reset") => void;
  keyboardEnabled?: boolean;
  /** Published-world input owns blur, cancellation and pointer capture. */
  externalPointerLifecycle?: boolean;
  /** World scenes render continuous position/joystick motion via a small DOM
   * sink. Legacy walk scenes retain their React position/offset updates. */
  renderMotion?: boolean;
  onJoystickOffsetChange?: (offset: PetWalkPos) => void;
  /** Imperative world rig owns its local idle/walk state. */
  onMovingChange?: (moving: boolean) => void;
  /** Optional local diagnostic, only sampled with movement input. */
  onFrameSample?: (sample: WorldWalkFrameSample) => void;
}

export interface PetWalkController {
  /** Current pet position as fractions of the scene container. */
  petPos: PetWalkPos;
  facingLeft: boolean;
  aimDirection: { dx: number; dy: number };
  isMoving: boolean;
  isJoystickActive: boolean;
  /** Pixel offset of joystick thumb from its base centre (for rendering). */
  joystickOffset: { x: number; y: number };
  beginJoystickPointer: (pointerId: number, origin: PetWalkPos) => boolean;
  onJoystickPointerDown: (e: React.PointerEvent, origin: { x: number; y: number }, capturePointer?: boolean) => boolean;
  onJoystickPointerMove: (e: React.PointerEvent) => void;
  /** Replay the latest held pointer sample when a floating joystick opens. */
  updateJoystickPointer: (pointerId: number, clientX: number, clientY: number) => void;
  onJoystickPointerUp: (e: React.PointerEvent) => void;
  /** Return the pet to the configured safe spawn and clear current movement input. */
  resetPosition: (position?: PetWalkPos) => void;
  stopMovement: () => void;
}

const MAX_JOY_RADIUS = 26; // px — compact 72px popup, thumb never outgrows the base
export function persistentAimDirection(current:{dx:number;dy:number},dx:number,dy:number){const length=Math.hypot(dx,dy);return length<.001?current:{dx:dx/length,dy:dy/length};}

function clamp(pos: PetWalkPos, b: WalkableBounds): PetWalkPos {
  return {
    x: Math.max(b.xMin, Math.min(b.xMax, pos.x)),
    y: Math.max(b.yMin, Math.min(b.yMax, pos.y)),
  };
}

export function usePetWalkController({ bounds, spawn, speed = 0.28, enabled = true, resolveStep, onPositionChange, keyboardEnabled = true, externalPointerLifecycle = false, renderMotion = true, onJoystickOffsetChange, onMovingChange, onFrameSample }: Options): PetWalkController {
  const [petPos, setPetPos]             = useState<PetWalkPos>(() => clamp(spawn, bounds));
  const [facingLeft, setFacingLeft]     = useState(false);
  const [aimDirection, setAimDirection] = useState({ dx: 1, dy: 0 });
  const [isMoving, setIsMoving]         = useState(false);
  const [isJoystickActive, setIsJoystickActive] = useState(false);
  const [joystickOffset, setJoystickOffset] = useState({ x: 0, y: 0 });

  // Mutable refs — updated every frame without triggering re-renders
  const posRef          = useRef<PetWalkPos>(clamp(spawn, bounds));
  const dirRef          = useRef({ dx: 0, dy: 0 });
  const aimRef          = useRef({ dx: 1, dy: 0 });
  const updateAim = useCallback((dx:number,dy:number) => { const next=persistentAimDirection(aimRef.current,dx,dy); if(Math.hypot(next.dx-aimRef.current.dx,next.dy-aimRef.current.dy)>.002){aimRef.current=next;if (motionRef.current.renderMotion) setAimDirection(next);}}, []);
  // A non-null pointer ID is the sole joystick ownership flag.
  // Only the pointer that began movement may move or end the joystick.
  // A second finger tapping combat controls must not steal its direction.
  const activePointerIdRef = useRef<number | null>(null);
  const joyOriginRef    = useRef({ x: 0, y: 0 });
  const movingRef       = useRef(false);
  const facingLeftRef   = useRef(false);
  const keysRef         = useRef<Set<string>>(new Set());
  const enabledRef      = useRef(enabled);
  enabledRef.current = enabled;
  const stepRef = useRef({ resolveStep, onPositionChange, onFrameSample });
  stepRef.current = { resolveStep, onPositionChange, onFrameSample };
  const motionRef = useRef({ renderMotion, onJoystickOffsetChange, onMovingChange });
  motionRef.current = { renderMotion, onJoystickOffsetChange, onMovingChange };
  const emitOffset = useCallback((offset: PetWalkPos) => {
    if (motionRef.current.renderMotion) setJoystickOffset(offset);
    motionRef.current.onJoystickOffsetChange?.(offset);
  }, []);

  const emitMoving = useCallback((moving: boolean) => {
    if(movingRef.current === moving) return;
    movingRef.current = moving;
    if(motionRef.current.renderMotion || !motionRef.current.onMovingChange) setIsMoving(moving);
    motionRef.current.onMovingChange?.(moving);
  }, []);
  const stopMovement = useCallback(() => {
    const wasActive = activePointerIdRef.current !== null;
    activePointerIdRef.current = null;
    dirRef.current = { dx: 0, dy: 0 };
    if (wasActive) {
      if (motionRef.current.renderMotion) setIsJoystickActive(false);
      emitOffset({ x: 0, y: 0 });
    }
    if (!motionRef.current.renderMotion) emitMoving(false);
  }, [emitOffset, emitMoving]);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      keysRef.current.clear();
      stopMovement();
      emitMoving(false);
    }
  }, [enabled, stopMovement, emitMoving]);

  // ── Keyboard input ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!keyboardEnabled) return;
    const MOVE_KEYS = new Set(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","w","s","a","d","W","S","A","D"]);

    const onKeyDown = (e: KeyboardEvent) => {
      if (!enabledRef.current || !MOVE_KEYS.has(e.key)) return;
      e.preventDefault();
      keysRef.current.add(e.key.toLowerCase() === "w" || e.key === "ArrowUp" ? "up"
        : e.key.toLowerCase() === "s" || e.key === "ArrowDown" ? "down"
        : e.key.toLowerCase() === "a" || e.key === "ArrowLeft" ? "left"
        : "right");
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const mapped = e.key.toLowerCase() === "w" || e.key === "ArrowUp" ? "up"
        : e.key.toLowerCase() === "s" || e.key === "ArrowDown" ? "down"
        : e.key.toLowerCase() === "a" || e.key === "ArrowLeft" ? "left"
        : e.key === "ArrowRight" || e.key.toLowerCase() === "d" ? "right" : null;
      if (mapped) keysRef.current.delete(mapped);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [keyboardEnabled]);

  // ── RAF movement loop ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!enabled) return;
    let lastTime: number | null = null;
    let lastProgressAt = -Infinity;
    let sampledPreviousInput = false;
    let frame: number;
    const tick = (t: number) => {
      // The swept world solver safely covers a short dropped frame without
      // discarding half the movement time. Legacy walk scenes keep their cap.
      const frameMs = lastTime !== null ? t - lastTime : 0;
      const dt = motionRef.current.renderMotion ? Math.min(frameMs / 1000, 0.05) : worldWalkFrameSeconds(frameMs);
      lastTime = t;

      let dx = 0;
      let dy = 0;
      let usingInput = false;

      if (!enabledRef.current) {
        usingInput = false;
      } else if (activePointerIdRef.current !== null) {
        // Joystick has priority
        dx = dirRef.current.dx;
        dy = dirRef.current.dy;
        usingInput = dx !== 0 || dy !== 0;
      } else {
        // Keyboard
        const keys = keysRef.current;
        if (keys.has("left"))  dx -= 1;
        if (keys.has("right")) dx += 1;
        if (keys.has("up"))    dy -= 1;
        if (keys.has("down"))  dy += 1;
        if (dx !== 0 && dy !== 0) {
          // Normalise diagonal
          const len = Math.sqrt(dx * dx + dy * dy);
          dx /= len; dy /= len;
        }
        usingInput = dx !== 0 || dy !== 0;
      }

      if (usingInput) {
        updateAim(dx, dy);
        // Published world avatars select front/rear art from resolved motion
        // in their own rig. Tiny joystick jitter must not flip the model or
        // trigger a scene commit. Legacy exploration retains its facing.
        if (motionRef.current.renderMotion) {
          if (dx < 0 && !facingLeftRef.current) { facingLeftRef.current = true; setFacingLeft(true); }
          if (dx > 0 && facingLeftRef.current) { facingLeftRef.current = false; setFacingLeft(false); }
        }
        const previous = posRef.current;
        const attempted = { x: previous.x + dx * speed * dt, y: previous.y + dy * speed * dt };
        const probe = stepRef.current.onFrameSample;
        const collisionStart = probe ? performance.now() : 0;
        const clamped = clamp(stepRef.current.resolveStep?.(previous, attempted) ?? attempted, bounds);
        const callbackStart = probe ? performance.now() : 0;
        const changed = previous.x !== clamped.x || previous.y !== clamped.y;
        if (changed) {
          lastProgressAt = t;
          posRef.current = clamped;
          if (motionRef.current.renderMotion) setPetPos(clamped);
          stepRef.current.onPositionChange?.(clamped, "walk");
        }
        // Legacy scenes keep their established movement animation semantics.
        const walking = !stepRef.current.resolveStep || changed ||
          (!motionRef.current.renderMotion && movingRef.current && t - lastProgressAt < 90);
        emitMoving(walking);
        // Exclude the first held sample's interval (it may span idle time).
        if (probe && sampledPreviousInput) probe({
          frameMs, collisionMs: callbackStart - collisionStart,
          callbackMs: performance.now() - callbackStart, position: previous,
        });
        sampledPreviousInput = !!probe;
      } else {
        sampledPreviousInput = false;
        lastProgressAt = -Infinity;
        emitMoving(false);
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds.xMin, bounds.xMax, bounds.yMin, bounds.yMax, speed, updateAim, enabled, emitMoving]);

  // ── Joystick handlers ─────────────────────────────────────────────────────
  useEffect(() => {
    if (externalPointerLifecycle) return;
    const onVisibility = () => { if (document.visibilityState !== "visible") stopMovement(); };
    window.addEventListener("blur", stopMovement);
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.removeEventListener("blur", stopMovement); document.removeEventListener("visibilitychange", onVisibility); stopMovement(); };
  }, [stopMovement, externalPointerLifecycle]);

  const beginJoystickPointer = useCallback((pointerId: number, origin: PetWalkPos) => {
    if (!enabledRef.current || activePointerIdRef.current !== null) return false;
    activePointerIdRef.current = pointerId;
    if (motionRef.current.renderMotion) setIsJoystickActive(true);
    joyOriginRef.current = origin;
    dirRef.current = { dx: 0, dy: 0 };
    return true;
  }, []);

  const onJoystickPointerDown = useCallback((e: React.PointerEvent, origin: { x: number; y: number }, capturePointer = true) => {
    if (!enabledRef.current || activePointerIdRef.current !== null) return false;
    // New world viewports own capture from pointerdown, rather than asking
    // Safari to transfer it in the middle of a drag. Legacy callers retain
    // their existing capture behavior.
    if (capturePointer) {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { stopMovement(); return false; }
    }
    return beginJoystickPointer(e.pointerId, origin);
  }, [stopMovement, beginJoystickPointer]);

  const updateJoystickPointer = useCallback((pointerId: number, clientX: number, clientY: number) => {
    if (pointerId !== activePointerIdRef.current) return;
    const rawDx = clientX - joyOriginRef.current.x;
    const rawDy = clientY - joyOriginRef.current.y;
    const dist = Math.sqrt(rawDx * rawDx + rawDy * rawDy);
    const capped = Math.min(dist, MAX_JOY_RADIUS);
    const nx = dist > 0 ? (rawDx / dist) * capped : 0;
    const ny = dist > 0 ? (rawDy / dist) * capped : 0;
    emitOffset({ x: nx, y: ny });
    dirRef.current = motionRef.current.renderMotion ? {
      dx: dist > 2 ? rawDx / Math.max(dist, MAX_JOY_RADIUS) : 0,
      dy: dist > 2 ? rawDy / Math.max(dist, MAX_JOY_RADIUS) : 0,
    } : worldJoystickDirection(rawDx, rawDy, MAX_JOY_RADIUS);
  }, [emitOffset]);

  const onJoystickPointerMove = useCallback((e: React.PointerEvent) => {
    updateJoystickPointer(e.pointerId, e.clientX, e.clientY);
  }, [updateJoystickPointer]);

  const onJoystickPointerUp = useCallback((e: React.PointerEvent) => {
    if (e.pointerId === activePointerIdRef.current) stopMovement();
  }, [stopMovement]);

  const resetPosition = useCallback((position?: PetWalkPos) => {
    const safe = clamp(position ?? spawn, bounds);
    posRef.current = safe;
    keysRef.current.clear(); stopMovement(); setPetPos({ ...safe });
    if (!motionRef.current.renderMotion) stepRef.current.onPositionChange?.(safe, "reset");
  }, [bounds, spawn, stopMovement]);

  return {
    petPos,
    facingLeft,
    aimDirection,
    isMoving,
    isJoystickActive,
    joystickOffset,
    beginJoystickPointer,
    onJoystickPointerDown,
    onJoystickPointerMove,
    updateJoystickPointer,
    onJoystickPointerUp,
    resetPosition,
    stopMovement,
  };
}
