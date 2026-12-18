import { useId } from 'react';

import type { TerrainProfile } from '@neuralcartographer/shared';

const WIDTH = 640;
const HEIGHT = 160;
const PAD = 14;

/**
 * Elevation cross-section of one row or column. The sea-level line only
 * appears when the slice actually dips below zero, and river/coast cells keep
 * their markers so the profile stays tied to the map.
 */
export function TerrainProfileChart({ profile }: { profile: TerrainProfile }) {
  const gradientId = useId().replace(/:/g, '');
  const points = profile.points;
  const min = Math.min(0, profile.minElevationM);
  const max = Math.max(1, profile.maxElevationM);
  const span = Math.max(1, max - min);

  const x = (index: number) =>
    PAD + (points.length === 1 ? (WIDTH - PAD * 2) / 2 : (index / (points.length - 1)) * (WIDTH - PAD * 2));
  const y = (value: number) => PAD + (HEIGHT - PAD * 2) * (1 - (value - min) / span);

  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.elevationM).toFixed(1)}`)
    .join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(min).toFixed(1)} L${x(0).toFixed(1)},${y(min).toFixed(1)} Z`;
  const seaLevel = min < 0 ? y(0) : null;

  return (
    <div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width="100%"
        height={HEIGHT}
        role="img"
        aria-label={`Terrain cross-section for ${profile.name}, ${profile.axis} ${profile.index}, relief ${profile.totalReliefM} metres`}
        preserveAspectRatio="none"
        className="overflow-visible"
      >
        <defs>
          <linearGradient id={`profile-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-brand-400)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--color-brand-400)" stopOpacity="0.03" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={PAD}
            x2={WIDTH - PAD}
            y1={PAD + (HEIGHT - PAD * 2) * ratio}
            y2={PAD + (HEIGHT - PAD * 2) * ratio}
            stroke="rgb(255 255 255 / 0.05)"
          />
        ))}

        {seaLevel !== null ? (
          <>
            <line
              x1={PAD}
              x2={WIDTH - PAD}
              y1={seaLevel}
              y2={seaLevel}
              stroke="#38bdf8"
              strokeOpacity="0.6"
              strokeDasharray="4 4"
            />
            <text x={WIDTH - PAD} y={seaLevel - 3} textAnchor="end" fontSize="8" fill="var(--color-ink-faint)">
              sea level
            </text>
          </>
        ) : null}

        <path d={area} fill={`url(#profile-${gradientId})`} />
        <path
          d={line}
          fill="none"
          stroke="var(--color-brand-300)"
          strokeWidth="1.8"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {points.map((point, index) =>
          point.isRiver || point.isCoast ? (
            <circle
              key={point.position}
              cx={x(index)}
              cy={y(point.elevationM)}
              r={point.isRiver ? 2.6 : 2}
              fill={point.isRiver ? '#3b9fd8' : '#8ab4c8'}
              stroke="var(--color-surface-sunken)"
              strokeWidth="0.8"
            >
              <title>{`${point.biome.replaceAll('_', ' ')} · ${point.elevationM.toLocaleString()} m${point.isRiver ? ' · river' : ''}${point.isCoast ? ' · coast' : ''}`}</title>
            </circle>
          ) : null
        )}
      </svg>
      <div className="mt-1 flex justify-between font-mono text-3xs text-ink-faint">
        <span>0</span>
        <span>{points.length - 1}</span>
      </div>
    </div>
  );
}
