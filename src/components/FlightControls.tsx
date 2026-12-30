import React from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Gauge,
  Zap,
} from 'lucide-react';
import { ActiveFlightInput, WorldMode } from '../game/types';

interface FlightControlsProps {
  activeInput: ActiveFlightInput;
  onInput: (key: keyof ActiveFlightInput, pressed: boolean) => void;
  invertPitch: boolean;
  worldMode: WorldMode;
}

export const FlightControls: React.FC<FlightControlsProps> = ({
  activeInput,
  onInput,
  invertPitch,
  worldMode,
}) => {
  const isJungle = worldMode === 'jungle';
  const bindHold = (key: keyof ActiveFlightInput) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      onInput(key, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onInput(key, false);
    },
    onPointerCancel: (e: React.PointerEvent) => {
      e.stopPropagation();
      onInput(key, false);
    },
    onLostPointerCapture: () => {
      onInput(key, false);
    },
  });

  return (
    <div className="flight-controls-layer" aria-label="On-screen flight controls">
      {/* Left: Directional Flight D-Pad */}
      <div className="dpad-cluster">
        <div className="dpad-row">
          <button
            type="button"
            className={`ctrl-key ${activeInput.up ? 'is-active' : ''}`}
            aria-label={isJungle ? 'Walk forward' : invertPitch ? 'Dive down' : 'Climb up'}
            title={isJungle ? 'Forward (W / ↑)' : invertPitch ? 'Dive (W / ↑)' : 'Climb (W / ↑)'}
            {...bindHold('up')}
          >
            <ChevronUp size={18} />
            <span className="ctrl-key-sub">W</span>
          </button>
        </div>
        <div className="dpad-row">
          <button
            type="button"
            className={`ctrl-key ${activeInput.left ? 'is-active' : ''}`}
            aria-label="Steer left"
            title="Steer left (A / ←)"
            {...bindHold('left')}
          >
            <ChevronLeft size={18} />
            <span className="ctrl-key-sub">A</span>
          </button>
          <button
            type="button"
            className={`ctrl-key ${activeInput.down ? 'is-active' : ''}`}
            aria-label={isJungle ? 'Walk back' : invertPitch ? 'Climb up' : 'Dive down'}
            title={isJungle ? 'Back (S / ↓)' : invertPitch ? 'Climb (S / ↓)' : 'Dive (S / ↓)'}
            {...bindHold('down')}
          >
            <ChevronDown size={18} />
            <span className="ctrl-key-sub">S</span>
          </button>
          <button
            type="button"
            className={`ctrl-key ${activeInput.right ? 'is-active' : ''}`}
            aria-label="Steer right"
            title="Steer right (D / →)"
            {...bindHold('right')}
          >
            <ChevronRight size={18} />
            <span className="ctrl-key-sub">D</span>
          </button>
        </div>
      </div>

      {/* Right: Thruster Boost & Precision Brake */}
      <div className="throttle-cluster">
        <button
          type="button"
          className={`ctrl-action boost-btn ${activeInput.boost ? 'is-active' : ''}`}
          aria-label={isJungle ? 'Sprint' : 'Starlight boost'}
          title={isJungle ? 'Hold to Sprint (Shift / Space)' : 'Hold to Boost (Shift / Space)'}
          {...bindHold('boost')}
        >
          <Zap size={16} />
          <span>{isJungle ? 'SPRINT' : 'BOOST'}</span>
          <span className="ctrl-key-sub">SPACE</span>
        </button>
        <button
          type="button"
          className={`ctrl-action brake-btn ${activeInput.brake ? 'is-active' : ''}`}
          aria-label={isJungle ? 'Sneak slowly' : 'Slow down / brake'}
          title={isJungle ? 'Hold to Sneak (C / Ctrl)' : 'Hold to Slow Down (C / Ctrl)'}
          {...bindHold('brake')}
        >
          <Gauge size={15} />
          <span>{isJungle ? 'SNEAK' : 'SLOW'}</span>
          <span className="ctrl-key-sub">CTRL</span>
        </button>
      </div>
    </div>
  );
};
