import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';

import type { CivilizationHistory, GeneratedWorld } from '@neuralcartographer/shared';

import { cx } from '../lib/format';

const SETTLEMENT_COLORS = ['#34d399', '#38bdf8', '#fbbf24', '#fb7185', '#a78bfa', '#f97316'];

/**
 * Era-by-era expansion of the generated world's settlements: a territory map,
 * per-settlement populations, and a clickable history strip. Everything is a
 * deterministic function of the seed, so the same era always shows the same
 * map.
 */
export function CivilizationHistoryPanel({
  history,
  world
}: {
  history: CivilizationHistory;
  world: GeneratedWorld;
}) {
  const [era, setEra] = useState(0);
  const [playing, setPlaying] = useState(false);
  const lastEra = history.eras.length - 1;

  useEffect(() => {
    setEra(0);
    setPlaying(false);
  }, [history]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setEra((current) => (current >= lastEra ? 0 : current + 1));
    }, 900);
    return () => window.clearInterval(timer);
  }, [playing, lastEra]);

  const current = history.eras[Math.min(era, lastEra)];
  if (!current) return null;
  const maxPopulation = Math.max(1, ...history.eras.map((item) => item.totalPopulation));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <div
            role="img"
            aria-label={`Territory in era ${current.era + 1}: ${current.label}, ${current.settlements.length} settlements`}
            className="grid gap-px overflow-hidden rounded-md border border-line"
            style={{
              gridTemplateColumns: `repeat(${history.width}, minmax(0, 1fr))`,
              aspectRatio: `${history.width} / ${history.height}`
            }}
          >
            {current.territory.map((owner, index) => {
              const cell = world.cells[index];
              const color =
                owner >= 0
                  ? SETTLEMENT_COLORS[owner % SETTLEMENT_COLORS.length]
                  : cell && cell.elevationM <= 0
                    ? '#123b69'
                    : 'var(--color-surface-sunken)';
              return (
                <span
                  key={index}
                  className="block min-h-0 min-w-0"
                  style={{ backgroundColor: color }}
                  title={
                    owner >= 0
                      ? `${current.settlements[owner]?.name ?? 'Settlement'} territory`
                      : cell && cell.elevationM <= 0
                        ? 'Water'
                        : 'Unclaimed land'
                  }
                />
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-3xs text-ink-faint">
            {current.settlements.map((settlement, index) => (
              <span key={settlement.id} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: SETTLEMENT_COLORS[index % SETTLEMENT_COLORS.length] }}
                  aria-hidden="true"
                />
                {settlement.name}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: '#123b69' }} aria-hidden="true" />
              water
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="rounded-lg border border-line bg-surface-sunken/60 px-3 py-2">
            <p className="text-3xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Era {current.era + 1} · {current.label}
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold text-ink">
              {current.totalPopulation.toLocaleString()}
            </p>
            <p className="text-2xs text-ink-muted">
              people · dominant {current.dominant ?? 'none'} · +{current.expansionCells} cells claimed
            </p>
          </div>

          <ul className="space-y-1">
            {current.settlements.map((settlement, index) => (
              <li
                key={settlement.id}
                className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: SETTLEMENT_COLORS[index % SETTLEMENT_COLORS.length] }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-ink">{settlement.name}</span>
                  <span className="block text-3xs text-ink-faint">
                    {settlement.controlledCells} cells · radius {settlement.radius}
                  </span>
                </span>
                <span className="font-mono text-2xs text-ink-muted">{settlement.population.toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn px-2"
            onClick={() => setEra((value) => Math.max(0, value - 1))}
            disabled={era === 0}
            aria-label="Previous era"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="btn btn-primary px-2.5"
            onClick={() => setPlaying((value) => !value)}
            aria-label={playing ? 'Pause era playback' : 'Play era playback'}
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            type="button"
            className="btn px-2"
            onClick={() => setEra((value) => Math.min(lastEra, value + 1))}
            disabled={era === lastEra}
            aria-label="Next era"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <input
            type="range"
            min={0}
            max={lastEra}
            value={Math.min(era, lastEra)}
            onChange={(event) => {
              setPlaying(false);
              setEra(Number(event.target.value));
            }}
            className="flex-1 accent-brand-500"
            aria-label="Era scrubber"
            aria-valuetext={`Era ${current.era + 1}: ${current.label}`}
          />
        </div>

        <div className="mt-2 flex h-16 items-end gap-1" aria-label="Population by era">
          {history.eras.map((item) => (
            <button
              key={item.era}
              type="button"
              onClick={() => {
                setPlaying(false);
                setEra(item.era);
              }}
              aria-label={`Go to era ${item.era + 1}: ${item.totalPopulation.toLocaleString()} people`}
              aria-pressed={item.era === current.era}
              title={`Era ${item.era + 1} · ${item.label} · ${item.totalPopulation.toLocaleString()} people`}
              className={cx(
                'flex-1 rounded-t transition-colors',
                item.era === current.era ? 'bg-brand-400' : 'bg-brand-500/35 hover:bg-brand-400/70'
              )}
              style={{ height: `${Math.max(4, (item.totalPopulation / maxPopulation) * 100)}%` }}
            />
          ))}
        </div>
        <p className="mt-1 text-2xs text-ink-faint">
          Peak {history.peakPopulation.toLocaleString()} people · {history.growthPercent >= 0 ? '+' : ''}
          {history.growthPercent}% from the founding era. Click a bar to jump to that era.
        </p>
      </div>
    </div>
  );
}
