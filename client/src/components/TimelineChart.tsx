import { useState } from 'react';

import type { SimulationResult } from '@neuralcartographer/shared';

import { cx } from '../lib/format';

type Point = SimulationResult['timeline'][number];

const SERIES = [
  { key: 'availability', label: 'Availability', stroke: 'stroke-brand-400', fill: 'fill-brand-400', swatch: 'bg-brand-400' },
  { key: 'load', label: 'Load', stroke: 'stroke-caution', fill: 'fill-caution', swatch: 'bg-caution' },
  { key: 'risk', label: 'Risk', stroke: 'stroke-danger', fill: 'fill-danger', swatch: 'bg-danger' }
] as const;

const WIDTH = 620;
const HEIGHT = 240;
const PAD = { left: 34, right: 12, top: 14, bottom: 28 };

export function TimelineChart({ points }: { points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const maxHour = Math.max(1, ...points.map((point) => point.hour));
  const usableW = WIDTH - PAD.left - PAD.right;
  const usableH = HEIGHT - PAD.top - PAD.bottom;

  const x = (hour: number) => PAD.left + (hour / maxHour) * usableW;
  const y = (value: number) => PAD.top + usableH - (Math.max(0, Math.min(100, value)) / 100) * usableH;

  const hovered = hover !== null ? points[hover] : null;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-3">
          {SERIES.map((series) => (
            <span key={series.key} className="inline-flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wide text-ink-muted">
              <span className={cx('h-1.5 w-4 rounded-full', series.swatch)} aria-hidden="true" />
              {series.label}
            </span>
          ))}
        </div>
        <span className="font-mono text-2xs text-ink-faint">
          {hovered
            ? `T+${hovered.hour}h · A ${Math.round(hovered.availability)} · L ${Math.round(hovered.load)} · R ${Math.round(hovered.risk)}`
            : 'hover a checkpoint'}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width="100%"
        height={HEIGHT}
        role="img"
        aria-label="Simulation timeline for availability, load, and risk"
      >
        {[0, 25, 50, 75, 100].map((value) => (
          <g key={value}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(value)} y2={y(value)} className="stroke-line" strokeWidth="1" />
            <text
              x={PAD.left - 7}
              y={y(value) + 3}
              textAnchor="end"
              className="fill-ink-faint"
              fontSize="8"
              fontFamily="monospace"
            >
              {value}
            </text>
          </g>
        ))}

        {points.map((point) => (
          <text
            key={`x-${point.hour}`}
            x={x(point.hour)}
            y={HEIGHT - 8}
            textAnchor="middle"
            className="fill-ink-faint"
            fontSize="8"
            fontFamily="monospace"
          >
            {point.hour}h
          </text>
        ))}

        {SERIES.map((series) => {
          const d = points
            .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.hour).toFixed(1)},${y(point[series.key]).toFixed(1)}`)
            .join(' ');
          return <path key={series.key} d={d} fill="none" className={series.stroke} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />;
        })}

        {hovered ? (
          <line
            x1={x(hovered.hour)}
            x2={x(hovered.hour)}
            y1={PAD.top}
            y2={HEIGHT - PAD.bottom}
            className="stroke-ink-faint"
            strokeDasharray="3 3"
          />
        ) : null}

        {points.map((point, index) => (
          <g key={`point-${index}`} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)}>
            <rect x={x(point.hour) - 10} y={PAD.top} width="20" height={usableH} fill="transparent" />
            {SERIES.map((series) => (
              <circle
                key={series.key}
                cx={x(point.hour)}
                cy={y(point[series.key])}
                r={hover === index ? 3.6 : 2}
                className={cx(series.fill, 'stroke-surface-sunken')}
                strokeWidth="1"
              />
            ))}
          </g>
        ))}
      </svg>

      <details className="mt-2 text-xs text-ink-muted">
        <summary className="cursor-pointer select-none text-ink-faint hover:text-ink">View timeline data</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="data-table min-w-[380px]">
            <thead>
              <tr>
                <th scope="col">Hour</th>
                <th scope="col">Availability</th>
                <th scope="col">Load</th>
                <th scope="col">Risk</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.hour}>
                  <td className="font-mono">{point.hour}</td>
                  <td className="font-mono">{point.availability}</td>
                  <td className="font-mono">{point.load}</td>
                  <td className="font-mono">{point.risk}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
