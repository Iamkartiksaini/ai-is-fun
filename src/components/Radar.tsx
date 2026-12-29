import React from 'react';
import { RadarBlip } from '../game/types';

interface RadarProps {
  blips: RadarBlip[];
  accentHex: string;
}

export const Radar: React.FC<RadarProps> = ({ blips, accentHex }) => {
  const size = 104;
  const r = size / 2;
  const usable = r - 10;

  return (
    <div className="glass-pill radar-wrap" aria-label="Spatial compass">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <radialGradient id="radarBg" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(50, 120, 190, 0.14)" />
            <stop offset="100%" stopColor="rgba(4, 9, 22, 0.45)" />
          </radialGradient>
        </defs>

        <circle cx={r} cy={r} r={r - 2} fill="url(#radarBg)" stroke="rgba(180,210,255,0.22)" strokeWidth="1" />
        <circle cx={r} cy={r} r={usable * 0.55} fill="none" stroke="rgba(180,210,255,0.12)" strokeDasharray="3 3" />
        <line x1={r} y1={8} x2={r} y2={size - 8} stroke="rgba(180,210,255,0.09)" />
        <line x1={8} y1={r} x2={size - 8} y2={r} stroke="rgba(180,210,255,0.09)" />

        {/* Forward view cone */}
        <path
          d={`M ${r} ${r} L ${r - 18} ${r - 38} A 42 42 0 0 1 ${r + 18} ${r - 38} Z`}
          fill="rgba(255, 255, 255, 0.05)"
        />

        {blips.map((b, i) => {
          const cx = r + b.x * usable;
          const cy = r - b.y * usable;
          const op = 0.5 + Math.max(-0.4, Math.min(0.45, -Math.abs(b.dz) * 0.3 + 0.35));

          if (b.kind === 'portal') {
            return (
              <g key={`p-${i}`} transform={`translate(${cx}, ${cy})`}>
                <circle r="5.5" fill="none" stroke="#fff3c4" strokeWidth="1.6" />
                <circle r="2.6" fill={accentHex} />
              </g>
            );
          }
          if (b.kind === 'core') {
            return (
              <circle key={`c-${i}`} cx={cx} cy={cy} r="3" fill="#ffd970" opacity={Math.max(0.65, op)} />
            );
          }
          if (b.kind === 'powerup') {
            return (
              <rect
                key={`pw-${i}`}
                x={cx - 2.6}
                y={cy - 2.6}
                width="5.2"
                height="5.2"
                fill="#5ef6ff"
                transform={`rotate(45 ${cx} ${cy})`}
              />
            );
          }
          if (b.kind === 'mine') {
            return <circle key={`m-${i}`} cx={cx} cy={cy} r="2.4" fill="#ff476c" opacity={op} />;
          }
          return <circle key={`a-${i}`} cx={cx} cy={cy} r="1.5" fill="rgba(180,198,230,0.45)" />;
        })}

        {/* Serpent nose marker */}
        <polygon points={`${r},${r - 5} ${r - 4},${r + 4} ${r + 4},${r + 4}`} fill="#ffffff" />
      </svg>
    </div>
  );
};
