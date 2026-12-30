import React from 'react';
import { ArrowUpDown, Play, RotateCcw, Sparkles, Trees, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot, WorldMode } from '../game/types';

interface OverlayProps {
  hud: HudSnapshot;
  onStart: () => void;
  onResume: () => void;
  onReturnMenu: () => void;
  onSelectMode: (mode: WorldMode) => void;
  onToggleMute: () => void;
  onToggleInvertPitch: () => void;
  onTogglePointer: () => void;
  onChangeSensitivity: (val: number) => void;
}

export const Overlay: React.FC<OverlayProps> = ({
  hud,
  onStart,
  onResume,
  onReturnMenu,
  onSelectMode,
  onToggleMute,
  onToggleInvertPitch,
  onTogglePointer,
  onChangeSensitivity,
}) => {
  if (hud.phase === 'playing' || hud.phase === 'warping') return null;

  const isJungle = hud.worldMode === 'jungle';

  if (hud.phase === 'menu') {
    return (
      <div className="overlay-backdrop" style={{ pointerEvents: 'none' }}>
        <div className="menu-stage">
          <div className="menu-hero">
            <div className="menu-kicker">
              {isJungle ? 'Rainforest Free Roam' : 'Astral Serpent'}
            </div>
            <h1 className="menu-title">OPHIDIA</h1>
            <p className="menu-subtitle">
              {isJungle
                ? 'Roam freely with your mouse crew. Gather golden orchids. Discover ancient temple ruins.'
                : 'Weave through spiral galaxies. Devour star cores. Cross the awakened gates.'}
            </p>
          </div>

          <div className="menu-cta-block">
            <div className="mode-toggle" role="group" aria-label="World theme">
              <button
                type="button"
                className={`mode-pill ${isJungle ? 'active jungle' : ''}`}
                onClick={() => onSelectMode('jungle')}
              >
                <Trees size={15} />
                Jungle
              </button>
              <button
                type="button"
                className={`mode-pill ${!isJungle ? 'active space' : ''}`}
                onClick={() => onSelectMode('space')}
              >
                <Sparkles size={15} />
                Space
              </button>
            </div>

            <button type="button" className="primary-btn" onClick={onStart}>
              <Play size={18} fill="currentColor" />
              {isJungle ? 'Explore Jungle' : 'Launch Flight'}
            </button>

            {hud.highScore > 0 && (
              <div className="menu-best">High Score · {hud.highScore.toLocaleString()}</div>
            )}

            <div className="controls-bar">
              <span className="key-chip">
                <span className="kbd">WASD</span> / <span className="kbd">Arrows</span> {isJungle ? 'Move' : 'Steer'}
              </span>
              <span className="key-chip">
                <span className="kbd">Shift</span> / <span className="kbd">Space</span> {isJungle ? 'Sprint' : 'Boost'}
              </span>
              <span className="key-chip">
                <span className="kbd">Ctrl</span> / <span className="kbd">C</span> {isJungle ? 'Sneak' : 'Slow'}
              </span>
              <span className="key-chip">
                <span className="kbd">Drag</span> {isJungle ? 'Move' : 'Mouse Glide'}
              </span>
              <span className="key-chip">
                <span className="kbd">P</span> / <span className="kbd">Esc</span> Pause
              </span>
              <span className="key-chip">
                <span className="kbd">M</span> Mute
              </span>
              <span className="key-chip">
                <span className="kbd">1–6</span> Emotes
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'paused') {
    return (
      <div className="overlay-backdrop dimmed">
        <div className="modal-card">
          <div className="eyebrow">Flight Suspended</div>
          <h2 className="modal-title" style={{ marginTop: 6 }}>
            PAUSED
          </h2>
          <p className="modal-sub">
            Sector {hud.galaxyNumeral} · {hud.galaxyName} — {hud.galaxySubtitle}
          </p>

          <div className="stats-grid">
            <div className="stat-tile">
              <div className="eyebrow">Score</div>
              <div className="stat-tile-val">{hud.score.toLocaleString()}</div>
            </div>
            <div className="stat-tile">
              <div className="eyebrow">Length</div>
              <div className="stat-tile-val">{hud.length}</div>
            </div>
          </div>

          <div className="sensitivity-panel">
            <div className="boost-label-row">
              <span>Turn Sensitivity</span>
              <span>{hud.turnSensitivity.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min="0.6"
              max="1.5"
              step="0.1"
              value={hud.turnSensitivity}
              onChange={(e) => onChangeSensitivity(Number(e.target.value))}
              className="range-slider"
              aria-label="Turn sensitivity"
            />
          </div>

          <div className="modal-buttons">
            <button type="button" className="primary-btn" onClick={onResume}>
              <Play size={16} fill="currentColor" />
              Resume Flight
            </button>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 4 }}>
              <button type="button" className="secondary-btn" onClick={onTogglePointer}>
                Steer: {hud.pointerMode ? 'Pointer' : 'Keys'}
              </button>
              <button type="button" className="secondary-btn" onClick={onToggleInvertPitch}>
                <ArrowUpDown size={14} />
                Pitch: {hud.invertPitch ? 'Inverted' : 'Normal'}
              </button>
              <button type="button" className="secondary-btn" onClick={onToggleMute}>
                {hud.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                {hud.muted ? 'Muted' : 'Sound'}
              </button>
            </div>
            <button type="button" className="secondary-btn" onClick={onReturnMenu}>
              Main Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="overlay-backdrop dimmed">
      <div className="modal-card">
        <div className="eyebrow">{isJungle ? 'Canopy Lost' : 'Star-Coil Lost'}</div>
        <h2 className="modal-title" style={{ marginTop: 6 }}>
          {isJungle ? 'HUNT ENDED' : 'DRIFT ENDED'}
        </h2>
        <p className="modal-sub">
          {hud.deathReason ||
            (isJungle
              ? 'Your journey through the rainforest has ended.'
              : 'Your flight has ended among the stars.')}
        </p>
        {hud.isNewRecord && <div className="new-record">New High Score</div>}

        <div className="stats-grid">
          <div className="stat-tile">
            <div className="eyebrow">Score</div>
            <div className="stat-tile-val">{hud.score.toLocaleString()}</div>
          </div>
          <div className="stat-tile">
            <div className="eyebrow">{isJungle ? 'Biomes' : 'Galaxies'}</div>
            <div className="stat-tile-val">{hud.galaxiesCrossed + 1}</div>
          </div>
          <div className="stat-tile">
            <div className="eyebrow">{isJungle ? 'Orchids' : 'Star Cores'}</div>
            <div className="stat-tile-val">{hud.totalCoresRun}</div>
          </div>
          <div className="stat-tile">
            <div className="eyebrow">Best Combo</div>
            <div className="stat-tile-val">×{Math.max(1, hud.bestCombo)}</div>
          </div>
        </div>

        <div className="modal-buttons">
          <button type="button" className="primary-btn" onClick={onStart}>
            <RotateCcw size={16} />
            {isJungle ? 'Slither Again' : 'Fly Again'}
          </button>
          <button type="button" className="secondary-btn" onClick={onReturnMenu}>
            {isJungle ? 'Return to Canopy' : 'Return to Orbit'}
          </button>
        </div>
      </div>
    </div>
  );
};
