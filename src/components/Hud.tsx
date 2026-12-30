import React from 'react';
import {
  Keyboard,
  Magnet,
  MousePointer2,
  Pause,
  Shield,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ActiveFlightInput, HudSnapshot, HudToast, MouseEmote, POWERUP_DURATION } from '../game/types';
import { Radar } from './Radar';
import { FlightControls } from './FlightControls';

const EMOTE_BUTTONS: { emote: MouseEmote; emoji: string; key: string; title: string }[] = [
  { emote: 'joy', emoji: '🤩', key: '1', title: 'Star Flip (1)' },
  { emote: 'hype', emoji: '🔥', key: '2', title: 'Turbo Mode (2)' },
  { emote: 'shock', emoji: '😱', key: '3', title: 'Hold On! (3)' },
  { emote: 'party', emoji: '🥳', key: '4', title: 'Victory Spin (4)' },
  { emote: 'love', emoji: '🫶', key: '5', title: 'Hey Pilot! (5)' },
  { emote: 'peace', emoji: '✌️', key: '6', title: 'Peace Out! (6)' },
];

interface HudProps {
  hud: HudSnapshot;
  toasts: HudToast[];
  showControls: boolean;
  onToggleControls: () => void;
  onVirtualInput: (key: keyof ActiveFlightInput, pressed: boolean) => void;
  onTriggerEmote: (emote: MouseEmote) => void;
  onPause: () => void;
  onToggleMute: () => void;
  onTogglePointer: () => void;
}

export const Hud: React.FC<HudProps> = ({
  hud,
  toasts,
  showControls,
  onToggleControls,
  onVirtualInput,
  onTriggerEmote,
  onPause,
  onToggleMute,
  onTogglePointer,
}) => {
  const progressPct = Math.min(100, (hud.coresCollected / Math.max(1, hud.coresRequired)) * 100);
  const wpColor = hud.waypoint.kind === 'portal' ? '#ffe082' : '#58f3ff';

  return (
    <>
      {/* Subtle forward reticle */}
      {hud.phase === 'playing' && (
        <div className="reticle" aria-hidden="true">
          <div className="reticle-ring" />
          <div className="reticle-dot" />
        </div>
      )}

      {/* 3D-Tracked Mouse Rider Live Emoji Bubble */}
      {hud.mouseBubble.visible && (
        <div
          className={`mouse-emote-bubble emote-${hud.mouseBubble.emote}`}
          style={{
            left: `${hud.mouseBubble.screenX}px`,
            top: `${hud.mouseBubble.screenY}px`,
          }}
        >
          <span
            key={hud.mouseBubble.pulseKey}
            className={`mouse-emote-emoji ${hud.mouseBubble.emote !== 'cool' ? 'is-action' : ''}`}
          >
            {hud.mouseBubble.emoji}
          </span>
          {hud.mouseBubble.emote !== 'cool' && (
            <span className="mouse-emote-label">{hud.mouseBubble.label}</span>
          )}
        </div>
      )}

      {/* Off-screen / portal waypoint chevron */}
      {hud.phase === 'playing' && hud.waypoint.visible && (
        <div
          className="waypoint-indicator"
          style={
            {
              left: `${hud.waypoint.screenX}px`,
              top: `${hud.waypoint.screenY}px`,
              '--wp-color': wpColor,
            } as React.CSSProperties
          }
        >
          {hud.waypoint.onScreen ? (
            <div
              style={{
                width: 14,
                height: 14,
                borderRadius: '50%',
                border: `2px solid ${wpColor}`,
                boxShadow: `0 0 14px ${wpColor}`,
              }}
            />
          ) : (
            <div
              className="waypoint-arrow"
              style={{ transform: `rotate(${hud.waypoint.angleRad}rad)` }}
            />
          )}
          <span className="waypoint-dist">
            {hud.waypoint.kind === 'portal' ? 'GATE ' : ''}
            {hud.waypoint.distance}m
          </span>
        </div>
      )}

      {/* Sector Arrival Banner */}
      {hud.bannerNonce > 0 && (hud.phase === 'playing' || hud.phase === 'warping') && (
        <div
          key={`banner-${hud.bannerNonce}`}
          className="sector-banner"
          style={{ '--banner-glow': hud.galaxyAccent } as React.CSSProperties}
        >
          <div className="sector-banner-eyebrow">
            {hud.worldMode === 'jungle' ? 'Jungle Biome' : 'Galaxy Sector'} {hud.galaxyNumeral}
          </div>
          <div className="sector-banner-title">{hud.galaxyName}</div>
        </div>
      )}

      {/* Floating event feed */}
      <div className="floating-feed">
        {toasts.map((t) => (
          <div key={t.id} className={`feed-item ${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>

      {/* Main Edge-Pinned HUD */}
      <div className="hud-layer">
        <div className="hud-top">
          {/* Score & Combo */}
          <div className="glass-pill score-block">
            <div className="eyebrow">Score</div>
            <div className="score-row">
              <span className="score-value">{hud.score.toLocaleString()}</span>
              {hud.combo > 1 && <span className="combo-badge">×{hud.combo}</span>}
            </div>
            {hud.combo > 0 && (
              <div className="combo-timer-track">
                <div
                  className="combo-timer-fill"
                  style={{ width: `${Math.round(hud.comboTimeRatio * 100)}%` }}
                />
              </div>
            )}
          </div>

          {/* Galaxy Sector Progress */}
          <div
            className="glass-pill sector-card"
            style={{ '--sector-accent': hud.galaxyAccent } as React.CSSProperties}
          >
            <div className="eyebrow">Sector {hud.galaxyNumeral}</div>
            <div className="sector-name">{hud.galaxyName}</div>
            <div className="portal-track">
              <div
                className="portal-fill"
                style={{
                  width: `${hud.portalActive ? 100 : progressPct}%`,
                  background: hud.portalActive
                    ? 'linear-gradient(90deg, #ffbd4a, #fff4be)'
                    : `linear-gradient(90deg, ${hud.galaxyAccent}, #ffffff)`,
                  boxShadow: hud.portalActive
                    ? '0 0 14px rgba(255, 220, 110, 0.8)'
                    : `0 0 10px ${hud.galaxyAccent}`,
                }}
              />
            </div>
            <div className={`portal-status ${hud.portalActive ? 'ready' : ''}`}>
              {hud.portalActive
                ? hud.worldMode === 'jungle'
                  ? 'Temple Gate Open'
                  : 'Galaxy Gate Open'
                : `${hud.coresCollected} / ${hud.coresRequired} ${
                    hud.worldMode === 'jungle' ? 'Orchids' : 'Star Cores'
                  }`}
            </div>
          </div>

          {/* Action Controls */}
          <div className="hud-actions">
            <button
              type="button"
              className={`icon-btn ${showControls ? 'active' : ''}`}
              onClick={onToggleControls}
              title="Show / Hide on-screen controls"
              aria-label="Toggle on-screen controls"
            >
              <Keyboard size={17} />
            </button>
            <button
              type="button"
              className={`icon-btn ${hud.pointerMode ? 'active' : ''}`}
              onClick={onTogglePointer}
              title="Toggle pointer steering"
              aria-label="Toggle pointer steering"
            >
              <MousePointer2 size={17} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleMute}
              title="Mute / Unmute (M)"
              aria-label="Toggle audio"
            >
              {hud.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onPause}
              title="Pause (P / Esc)"
              aria-label="Pause game"
            >
              <Pause size={17} />
            </button>
          </div>
        </div>

        {hud.phase === 'playing' && showControls && (
          <FlightControls
            activeInput={hud.activeInput}
            onInput={onVirtualInput}
            invertPitch={hud.invertPitch}
            worldMode={hud.worldMode}
          />
        )}

        <div className="hud-bottom">
          {/* Bottom-left telemetry + boost gauge */}
          <div className="glass-pill telemetry-block">
            <div className="telemetry-metrics">
              <div className="mini-stat">
                <span className="eyebrow">{hud.worldMode === 'jungle' ? 'Squad' : 'Length'}</span>
                <span className="mini-val">{hud.length}</span>
              </div>
              <div className="mini-stat">
                <span className="eyebrow">{hud.worldMode === 'jungle' ? 'Pace' : 'Velocity'}</span>
                <span className="mini-val">{hud.speed} u/s</span>
              </div>
              <div className="mini-stat">
                <span className="eyebrow">Best</span>
                <span className="mini-val">{hud.highScore.toLocaleString()}</span>
              </div>
            </div>
            <div className="boost-label-row">
              <span>
                {hud.surgeRatio > 0
                  ? hud.worldMode === 'jungle'
                    ? 'Golden Surge'
                    : 'Starlight Surge'
                  : hud.worldMode === 'jungle'
                  ? 'Sprint'
                  : 'Boost'}
              </span>
              <span>{Math.round(hud.boost)}%</span>
            </div>
            <div className="boost-track">
              <div
                className={`boost-fill ${hud.surgeRatio > 0 ? 'surge' : ''}`}
                style={{ width: `${Math.round(hud.boost)}%` }}
              />
            </div>
          </div>

          {/* Center active powerups + Pippin Emoji Action Bar */}
          <div className="bottom-center-stack">
            <div className="powerup-strip">
              {hud.hasShield && (
                <div className="powerup-pill shield">
                  <Shield size={14} /> Phase Shield
                </div>
              )}
              {hud.magnetRatio > 0 && (
                <div className="powerup-pill magnet">
                  <Magnet size={14} /> Magnet {Math.ceil(hud.magnetRatio * POWERUP_DURATION.magnet)}s
                </div>
              )}
              {hud.surgeRatio > 0 && (
                <div className="powerup-pill surge">
                  <Zap size={14} /> Surge 2× {Math.ceil(hud.surgeRatio * POWERUP_DURATION.surge)}s
                </div>
              )}
            </div>

            {hud.phase === 'playing' && (
              <div className="glass-pill emote-bar" aria-label="Mouse rider emoji actions">
                {EMOTE_BUTTONS.map((btn) => (
                  <button
                    key={btn.emote}
                    type="button"
                    className={`emote-btn ${hud.mouseBubble.emote === btn.emote ? 'is-active' : ''}`}
                    title={btn.title}
                    aria-label={btn.title}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onTriggerEmote(btn.emote);
                    }}
                  >
                    <span className="emote-btn-icon">{btn.emoji}</span>
                    <span className="emote-btn-key">{btn.key}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Bottom-right spatial radar */}
          <Radar blips={hud.radar} accentHex={hud.galaxyAccent} />
        </div>
      </div>
    </>
  );
};
