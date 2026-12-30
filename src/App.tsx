import React, { useEffect, useRef, useState } from 'react';
import { GalaxySnakeEngine } from './game/engine';
import { HudSnapshot, HudToast } from './game/types';
import { Hud } from './components/Hud';
import { Overlay } from './components/Overlay';

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  worldMode: 'jungle',
  score: 0,
  highScore: 0,
  isNewRecord: false,
  length: 16,
  speed: 27,
  combo: 0,
  comboTimeRatio: 0,
  boost: 100,
  isBoosting: false,
  isBraking: false,
  hasShield: false,
  magnetRatio: 0,
  surgeRatio: 0,
  galaxyIndex: 0,
  galaxyNumeral: 'I',
  galaxyName: 'CANOPY DAWN',
  galaxySubtitle: 'Sunlit Emerald Rainforest',
  galaxyAccent: '#ffd166',
  coresCollected: 0,
  coresRequired: 6,
  portalActive: false,
  muted: false,
  pointerMode: false,
  invertPitch: false,
  turnSensitivity: 1.0,
  activeInput: {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    brake: false,
  },
  deathReason: '',
  totalCoresRun: 0,
  galaxiesCrossed: 0,
  bestCombo: 0,
  radar: [],
  waypoint: {
    visible: false,
    onScreen: false,
    screenX: 0,
    screenY: 0,
    angleRad: 0,
    distance: 0,
    kind: 'core',
  },
  mouseBubble: {
    visible: false,
    screenX: 0,
    screenY: 0,
    emoji: '😎',
    label: 'Cruising',
    emote: 'cool',
    pulseKey: 0,
  },
  bannerNonce: 0,
};

export function App(): React.ReactElement {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GalaxySnakeEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [toasts, setToasts] = useState<HudToast[]>([]);
  const [showControls, setShowControls] = useState(true);
  const [warpFlash, setWarpFlash] = useState(false);
  const [hitFlash, setHitFlash] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const timeouts = new Set<number>();

    const engine = new GalaxySnakeEngine(el, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onToast: (toast) => {
        setToasts((prev) => [...prev.slice(-2), toast]);
        const tid = window.setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== toast.id));
          timeouts.delete(tid);
        }, 1200);
        timeouts.add(tid);
      },
      onFlash: (kind) => {
        if (kind === 'warp') {
          setWarpFlash(true);
          const tid = window.setTimeout(() => {
            setWarpFlash(false);
            timeouts.delete(tid);
          }, 260);
          timeouts.add(tid);
        } else {
          setHitFlash(true);
          const tid = window.setTimeout(() => {
            setHitFlash(false);
            timeouts.delete(tid);
          }, 340);
          timeouts.add(tid);
        }
      },
    });
    engineRef.current = engine;

    return () => {
      timeouts.forEach((t) => clearTimeout(t));
      timeouts.clear();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const edgeColor =
    hud.surgeRatio > 0 ? 'rgba(255, 200, 75, 0.48)' : 'rgba(50, 245, 230, 0.36)';

  return (
    <div className="app-shell">
      <div
        ref={hostRef}
        className={`canvas-host ${hud.phase === 'menu' ? 'is-menu' : ''}`}
      />
      <div className="vignette" />
      <div
        className={`boost-edge ${hud.isBoosting && hud.phase === 'playing' ? 'active' : ''}`}
        style={{ '--edge-color': edgeColor } as React.CSSProperties}
      />
      <div className={`warp-flash ${warpFlash ? 'active' : ''}`} />
      <div className={`hit-flash ${hitFlash ? 'active' : ''}`} />

      {(hud.phase === 'playing' || hud.phase === 'warping') && (
        <Hud
          hud={hud}
          toasts={toasts}
          showControls={showControls}
          onToggleControls={() => setShowControls((v) => !v)}
          onVirtualInput={(key, pressed) => engineRef.current?.setVirtualInput(key, pressed)}
          onTriggerEmote={(emote) => engineRef.current?.triggerMouseEmote(emote, true)}
          onPause={() => engineRef.current?.pause()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePointer={() => engineRef.current?.togglePointerMode()}
        />
      )}

      <Overlay
        hud={hud}
        onStart={() => engineRef.current?.startNewRun()}
        onResume={() => engineRef.current?.resume()}
        onReturnMenu={() => engineRef.current?.returnToMenu()}
        onSelectMode={(mode) => engineRef.current?.setWorldMode(mode)}
        onToggleMute={() => engineRef.current?.toggleMute()}
        onToggleInvertPitch={() => engineRef.current?.toggleInvertPitch()}
        onTogglePointer={() => engineRef.current?.togglePointerMode()}
        onChangeSensitivity={(val) => engineRef.current?.setTurnSensitivity(val)}
      />
    </div>
  );
}

export default App;
