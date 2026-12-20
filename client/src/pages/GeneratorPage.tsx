import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Dice5, Download, FolderOpen, Mountain, Share2, Sparkles, Thermometer, Users } from 'lucide-react';

import type {
  CivilizationHistory,
  GeneratedWorld,
  TerrainProfile,
  WorldExport
} from '@neuralcartographer/shared';

import { CivilizationHistoryPanel } from '../components/CivilizationHistoryPanel';
import { TerrainProfileChart } from '../components/TerrainProfileChart';
import { ErrorNote, EmptyState, Field, Panel, SectionHeading, Segmented, Spinner } from '../components/ui';
import { useToast } from '../components/Toast';
import { apiGet, apiPost } from '../lib/api';
import { cx, copyText, downloadJson, downloadText } from '../lib/format';
import { tokenColor, tokenColors } from '../lib/palette';

type Project = { id: string; name: string; seed: string };
type GenerationResponse = { world: GeneratedWorld; saved: boolean };
type EarthClimate = {
  coordinates: { latitude: number; longitude: number };
  months: Array<{ month: string; temperatureC: number | null; precipitationMmPerDay: number | null }>;
  source: { name: string; url: string; docs: string; resolution: string };
  fetchedAt: string;
  note: string;
};
type ViewMode = 'biome' | 'elevation' | 'temperature' | 'rainfall';
type WorldCell = GeneratedWorld['cells'][number];
type Settlement = GeneratedWorld['settlements'][number];

const MIN_WIDTH = 12;
const MAX_WIDTH = 48;
const MIN_HEIGHT = 8;
const MAX_HEIGHT = 24;

const BIOME_TOKENS: Record<string, string> = {
  ocean: '--color-map-biome-ocean',
  polar_ice: '--color-map-biome-polar-ice',
  tundra: '--color-map-biome-tundra',
  desert: '--color-map-biome-desert',
  grassland: '--color-map-biome-grassland',
  temperate_forest: '--color-map-biome-temperate-forest',
  rainforest: '--color-map-biome-rainforest',
  alpine: '--color-map-biome-alpine'
};

const SEA_STOPS = ['--color-map-sea-0', '--color-map-sea-1', '--color-map-sea-2'] as const;
const LAND_STOPS = [
  '--color-map-land-0',
  '--color-map-land-1',
  '--color-map-land-2',
  '--color-map-land-3',
  '--color-map-land-4'
] as const;
const TEMPERATURE_STOPS = [
  '--color-map-temperature-0',
  '--color-map-temperature-1',
  '--color-map-temperature-2',
  '--color-map-temperature-3',
  '--color-map-temperature-4',
  '--color-map-temperature-5'
] as const;
const RAINFALL_STOPS = [
  '--color-map-rainfall-0',
  '--color-map-rainfall-1',
  '--color-map-rainfall-2',
  '--color-map-rainfall-3',
  '--color-map-rainfall-4'
] as const;

const VIEW_OPTIONS: Array<{ value: ViewMode; label: string }> = [
  { value: 'biome', label: 'Biome' },
  { value: 'elevation', label: 'Elevation' },
  { value: 'temperature', label: 'Temp' },
  { value: 'rainfall', label: 'Rain' }
];

const PROFILE_AXES: Array<{ value: 'row' | 'column'; label: string }> = [
  { value: 'row', label: 'Row (E–W)' },
  { value: 'column', label: 'Column (N–S)' }
];

function mix(from: string, to: string, t: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(from) || !/^#[0-9a-f]{6}$/i.test(to)) return to || from;
  const a = Number.parseInt(from.slice(1), 16);
  const b = Number.parseInt(to.slice(1), 16);
  const channel = (shift: number, delta: number) => {
    const start = (a >> shift) & 255;
    const end = (b >> shift) & 255;
    return Math.round(start + (end - start) * delta).toString(16).padStart(2, '0');
  };
  return `#${channel(16, t)}${channel(8, t)}${channel(0, t)}`;
}

function interpolate(stops: readonly string[], t: number): string {
  const colors = tokenColors(stops);
  const clamped = Math.max(0, Math.min(1, t));
  const position = clamped * (colors.length - 1);
  const index = Math.min(colors.length - 2, Math.floor(position));
  return mix(colors[index] ?? colors[0] ?? 'transparent', colors[index + 1] ?? colors[colors.length - 1] ?? 'transparent', position - index);
}

function cellColor(cell: WorldCell, view: ViewMode): string {
  if (view === 'elevation') {
    return cell.elevationM <= 0
      ? interpolate(SEA_STOPS, Math.min(1, Math.abs(cell.elevationM) / 8000))
      : interpolate(LAND_STOPS, Math.min(1, cell.elevationM / 7000));
  }
  if (view === 'temperature') return interpolate(TEMPERATURE_STOPS, (cell.temperatureC + 30) / 60);
  if (view === 'rainfall') return interpolate(RAINFALL_STOPS, cell.rainfallMm / 2600);
  const token = BIOME_TOKENS[cell.biome];
  return token ? tokenColor(token) : tokenColor('--color-map-biome-alpine');
}

function ScaleLegend({
  stops,
  low,
  high,
  label
}: {
  stops: readonly string[];
  low: string;
  high: string;
  label: string;
}) {
  const colors = tokenColors(stops);
  return (
    <div className="mt-3">
      <div
        className="h-2 rounded-full border border-line"
        style={{ background: `linear-gradient(90deg, ${colors.join(', ')})` }}
        role="img"
        aria-label={`${label} scale from ${low} to ${high}`}
      />
      <div className="mt-1 flex justify-between text-2xs text-ink-faint">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}

function LegendSymbol({ swatch, children }: { swatch: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-2xs text-ink-muted">
      <span className={cx('h-2 w-2 rounded-full', swatch)} aria-hidden="true" />
      {children}
    </span>
  );
}

function clampDimension(value: string, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

export function GeneratorPage() {
  const [searchParams] = useSearchParams();
  const [seed, setSeed] = useState(() => searchParams.get('seed') ?? 'emerald-drift');
  const [widthDraft, setWidthDraft] = useState(() => {
    const param = searchParams.get('width');
    return param ? String(clampDimension(param, MIN_WIDTH, MAX_WIDTH, 32)) : '32';
  });
  const [heightDraft, setHeightDraft] = useState(() => {
    const param = searchParams.get('height');
    return param ? String(clampDimension(param, MIN_HEIGHT, MAX_HEIGHT, 16)) : '16';
  });
  const [selectedCellId, setSelectedCellId] = useState('');
  const [projectId, setProjectId] = useState(() => searchParams.get('project') ?? '');
  const [world, setWorld] = useState<GeneratedWorld | null>(null);
  const [view, setView] = useState<ViewMode>('biome');
  const [profileAxis, setProfileAxis] = useState<'row' | 'column'>('row');
  const [profileIndex, setProfileIndex] = useState(0);
  const [referencePoint, setReferencePoint] = useState({ latitude: '37.77', longitude: '-122.42' });
  const appliedProject = useRef<string | null>(null);
  const { addToast } = useToast();

  const projects = useQuery({ queryKey: ['workspaces'], queryFn: () => apiGet<{ projects: Project[] }>('/workspaces') });
  const selectedProject = projects.data?.projects.find((project) => project.id === projectId);

  useEffect(() => {
    if (!selectedProject || appliedProject.current === selectedProject.id) return;
    appliedProject.current = selectedProject.id;
    setSeed(selectedProject.seed);
  }, [selectedProject?.id, selectedProject?.seed]);

  useEffect(() => {
    if (!projects.data || !projectId) return;
    if (!projects.data.projects.some((project) => project.id === projectId)) setProjectId('');
  }, [projects.data, projectId]);

  const climate = useMutation({
    mutationFn: () =>
      apiGet<EarthClimate>(
        `/worlds/earth-climate?latitude=${encodeURIComponent(referencePoint.latitude)}&longitude=${encodeURIComponent(referencePoint.longitude)}`
      )
  });

  const widthValue = Number(widthDraft);
  const heightValue = Number(heightDraft);
  const widthValid = Number.isInteger(widthValue) && widthValue >= MIN_WIDTH && widthValue <= MAX_WIDTH;
  const heightValid = Number.isInteger(heightValue) && heightValue >= MIN_HEIGHT && heightValue <= MAX_HEIGHT;
  const seedValid = seed.trim().length > 0 && seed.trim().length <= 120;

  const generate = useMutation({
    mutationFn: () =>
      apiPost<GenerationResponse>('/worlds/generate', {
        seed: seed.trim(),
        width: widthValue,
        height: heightValue,
        ...(projectId ? { projectId } : {})
      }),
    onSuccess: ({ world: generated, saved }) => {
      setWorld(generated);
      setProfileIndex(0);
      setSelectedCellId(generated.cells[Math.floor(generated.cells.length / 2)]?.id ?? '');
      addToast({ type: 'success', title: saved ? 'World generated and saved' : 'World generated', message: generated.name });
      if (saved) void projects.refetch();
    },
    onError: (error: Error) => addToast({ type: 'error', title: 'Generation failed', message: error.message })
  });

  const share = useMutation({
    mutationFn: async () => {
      const { token } = await apiPost<{ token: string }>('/share-links', {
        world: { seed: seed.trim(), width: widthValue, height: heightValue }
      });
      const url = `${window.location.origin}/?share=${encodeURIComponent(token)}`;
      const copied = await copyText(url);
      addToast({
        type: copied ? 'success' : 'info',
        title: copied ? 'World link copied' : 'World link created',
        message: copied ? 'Anyone with the link can regenerate this world.' : url
      });
    },
    onError: (error: Error) => addToast({ type: 'error', title: 'Could not create world link', message: error.message })
  });

  const profileMax = world ? (profileAxis === 'row' ? world.height - 1 : world.width - 1) : 0;
  const profilePosition = Math.min(profileIndex, profileMax);

  const profile = useQuery({
    queryKey: ['world-profile', world?.seed, world?.width, world?.height, profileAxis, profilePosition],
    queryFn: () =>
      apiPost<TerrainProfile>('/worlds/profile', {
        seed: world?.seed ?? '',
        width: world?.width ?? 0,
        height: world?.height ?? 0,
        axis: profileAxis,
        index: profilePosition
      }),
    enabled: Boolean(world)
  });

  const civilization = useQuery({
    queryKey: ['world-civilization', world?.seed, world?.width, world?.height],
    queryFn: () =>
      apiPost<CivilizationHistory>('/worlds/civilization', {
        seed: world?.seed ?? '',
        width: world?.width ?? 0,
        height: world?.height ?? 0,
        eras: 8
      }),
    enabled: Boolean(world)
  });

  const exportBundle = useMutation({
    mutationFn: () =>
      apiPost<WorldExport>('/worlds/export', {
        seed: world?.seed ?? '',
        width: world?.width ?? 0,
        height: world?.height ?? 0,
        view
      }),
    onSuccess: (bundle) => {
      downloadJson(bundle.jsonFilename, bundle.world);
      downloadText(bundle.svgFilename, bundle.svg, 'image/svg+xml');
      downloadText(bundle.csvFilename, bundle.csv, 'text/csv');
      addToast({
        type: 'success',
        title: 'World exported',
        message: `${bundle.jsonFilename} + ${bundle.svgFilename} + ${bundle.csvFilename}`
      });
    },
    onError: (error: Error) => addToast({ type: 'error', title: 'Export failed', message: error.message })
  });

  const latitudeValue = Number(referencePoint.latitude);
  const longitudeValue = Number(referencePoint.longitude);
  const latitudeError =
    referencePoint.latitude.trim() === ''
      ? 'Latitude is required.'
      : !Number.isFinite(latitudeValue) || latitudeValue < -90 || latitudeValue > 90
        ? 'Use a number between −90 and 90.'
        : undefined;
  const longitudeError =
    referencePoint.longitude.trim() === ''
      ? 'Longitude is required.'
      : !Number.isFinite(longitudeValue) || longitudeValue < -180 || longitudeValue > 180
        ? 'Use a number between −180 and 180.'
        : undefined;

  const biomeRows = useMemo(
    () => (world ? Object.entries(world.biomeCounts).filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]) : []),
    [world]
  );
  const selectedCell = world?.cells.find((cell) => cell.id === selectedCellId);
  const settlementByCell = useMemo(
    () => new Map(world?.settlements.map((settlement) => [`${settlement.x}-${settlement.y}`, settlement]) ?? []),
    [world]
  );
  const riverCount = world?.cells.filter((cell) => cell.isRiver).length ?? 0;
  const coastCount = world?.cells.filter((cell) => cell.isCoast).length ?? 0;

  const generateReason = generate.isPending
    ? 'Generating…'
    : !seedValid
      ? seed.trim()
        ? 'Seeds are limited to 120 characters.'
        : 'Add a seed to generate a world.'
      : !widthValid
        ? `Longitude must be a whole number from ${MIN_WIDTH} to ${MAX_WIDTH}.`
        : !heightValid
          ? `Latitude must be a whole number from ${MIN_HEIGHT} to ${MAX_HEIGHT}.`
          : undefined;

  function selectSettlement(settlement: Settlement) {
    const id = `${settlement.x}-${settlement.y}`;
    setSelectedCellId(id);
    window.requestAnimationFrame(() => document.getElementById(`map-cell-${id}`)?.focus());
  }

  function handleMapKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!world) return;
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const current = world.cells.findIndex((cell) => cell.id === selectedCellId);
    const index = current >= 0 ? current : 0;
    const x = index % world.width;
    const y = Math.floor(index / world.width);
    let nextX = x;
    let nextY = y;
    if (event.key === 'ArrowLeft') nextX = Math.max(0, x - 1);
    if (event.key === 'ArrowRight') nextX = Math.min(world.width - 1, x + 1);
    if (event.key === 'ArrowUp') nextY = Math.max(0, y - 1);
    if (event.key === 'ArrowDown') nextY = Math.min(world.height - 1, y + 1);
    if (event.key === 'Home') nextX = 0;
    if (event.key === 'End') nextX = world.width - 1;
    const next = world.cells[nextY * world.width + nextX];
    if (!next) return;
    setSelectedCellId(next.id);
    window.requestAnimationFrame(() => document.getElementById(`map-cell-${next.id}`)?.focus());
  }

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Procedural cartography"
        title="A world, from one signal."
        description="Turn a seed into a navigable biome atlas with drainage, coastlines, and settlements. Inspect any cell to reveal its coordinates and fictional environmental profile."
        actions={
          <Link className="btn text-xs" to="/workspaces">
            World projects
            <FolderOpen className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <Panel
        title="Set the world DNA"
        description="The same seed and resolution always produce the same fictional atlas, including rivers, coastlines, and settlements."
      >
        <div className="grid gap-3 md:grid-cols-[1fr_auto_auto_1fr_auto] md:items-end">
          <Field id="generator-seed" label="Seed" hint="Any phrase, up to 120 characters.">
            <input
              id="generator-seed"
              className="input font-mono"
              maxLength={120}
              value={seed}
              onChange={(event) => setSeed(event.target.value)}
              aria-invalid={!seedValid && seed.length > 0 ? true : undefined}
            />
          </Field>

          <Field id="generator-width" label="Longitude cells" error={!widthValid ? `Enter ${MIN_WIDTH}–${MAX_WIDTH} cells.` : undefined}>
            <input
              id="generator-width"
              className="input w-24"
              type="number"
              inputMode="numeric"
              min={MIN_WIDTH}
              max={MAX_WIDTH}
              value={widthDraft}
              onChange={(event) => setWidthDraft(event.target.value)}
              onBlur={() => setWidthDraft(String(clampDimension(widthDraft, MIN_WIDTH, MAX_WIDTH, 32)))}
              aria-invalid={!widthValid || undefined}
              aria-describedby={!widthValid ? 'generator-width-error' : undefined}
            />
          </Field>

          <Field id="generator-height" label="Latitude cells" error={!heightValid ? `Enter ${MIN_HEIGHT}–${MAX_HEIGHT} cells.` : undefined}>
            <input
              id="generator-height"
              className="input w-24"
              type="number"
              inputMode="numeric"
              min={MIN_HEIGHT}
              max={MAX_HEIGHT}
              value={heightDraft}
              onChange={(event) => setHeightDraft(event.target.value)}
              onBlur={() => setHeightDraft(String(clampDimension(heightDraft, MIN_HEIGHT, MAX_HEIGHT, 16)))}
              aria-invalid={!heightValid || undefined}
              aria-describedby={!heightValid ? 'generator-height-error' : undefined}
            />
          </Field>

          <Field
            id="generator-project"
            label="Save under project"
            hint={projectId ? 'The generated world is saved to the selected project.' : 'Preview only keeps the result in this view.'}
          >
            <select
              id="generator-project"
              className="select"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              disabled={projects.isPending}
            >
              <option value="">Preview only</option>
              {projects.data?.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </Field>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn"
              title="Create a new random seed"
              aria-label="Create a new random seed"
              onClick={() => setSeed(`world-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`)}
            >
              <Dice5 className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={Boolean(generateReason) || generate.isPending}
              title={generateReason}
              onClick={() => generate.mutate()}
            >
              <Sparkles className="h-4 w-4" />
              {generate.isPending ? 'Generating…' : projectId ? 'Generate & save' : 'Generate'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={!seedValid || share.isPending}
              title="Copy a link that reopens this seed and resolution"
              aria-label="Share this world"
              onClick={() => share.mutate()}
            >
              <Share2 className="h-4 w-4" />
              {share.isPending ? 'Sharing…' : 'Share'}
            </button>
          </div>
        </div>

        {generateReason && !generate.isPending ? <p className="mt-2 text-2xs text-ink-faint">{generateReason}</p> : null}
        {projects.isPending ? <div className="mt-3"><Spinner label="Loading projects…" /></div> : null}
        {projects.isError ? <div className="mt-3"><ErrorNote message={(projects.error as Error).message} onRetry={() => void projects.refetch()} /></div> : null}
      </Panel>

      <Panel
        title="Earth climate reference"
        description="Compare a real Earth location with your fictional world. NASA climatology stays separate from generated cell values."
        actions={<Thermometer className="h-4 w-4 text-brand-300" aria-hidden="true" />}
      >
        <form
          className="flex flex-wrap items-start gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!latitudeError && !longitudeError) climate.mutate();
          }}
        >
          <Field id="reference-latitude" label="Latitude" error={latitudeError} className="w-32">
            <input
              id="reference-latitude"
              className="input"
              type="number"
              min="-90"
              max="90"
              step="any"
              value={referencePoint.latitude}
              onChange={(event) => setReferencePoint((point) => ({ ...point, latitude: event.target.value }))}
              aria-invalid={Boolean(latitudeError)}
              aria-describedby={latitudeError ? 'reference-latitude-error' : undefined}
            />
          </Field>
          <Field id="reference-longitude" label="Longitude" error={longitudeError} className="w-32">
            <input
              id="reference-longitude"
              className="input"
              type="number"
              min="-180"
              max="180"
              step="any"
              value={referencePoint.longitude}
              onChange={(event) => setReferencePoint((point) => ({ ...point, longitude: event.target.value }))}
              aria-invalid={Boolean(longitudeError)}
              aria-describedby={longitudeError ? 'reference-longitude-error' : undefined}
            />
          </Field>
          <div className="pt-5">
            <button className="btn btn-primary" disabled={Boolean(latitudeError || longitudeError) || climate.isPending}>
              {climate.isPending ? 'Loading NASA data…' : 'Load Earth reference'}
            </button>
          </div>
        </form>

        {climate.isError ? <div className="mt-3"><ErrorNote message={(climate.error as Error).message} onRetry={() => climate.mutate()} /></div> : null}

        {climate.data ? (
          <div className="mt-4">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {climate.data.months.map((month) => (
                <div key={month.month} className="rounded-lg border border-line bg-surface-sunken p-2">
                  <p className="text-2xs uppercase tracking-wide text-ink-faint">{month.month}</p>
                  <p className="mt-1 font-mono text-sm text-ink">{month.temperatureC === null ? '—' : `${month.temperatureC.toFixed(1)}°`}</p>
                  <p className="font-mono text-2xs text-ink-muted">
                    {month.precipitationMmPerDay === null ? '—' : `${month.precipitationMmPerDay.toFixed(1)} mm/d`}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-2xs leading-relaxed text-ink-faint">
              {climate.data.note} · Fetched {new Date(climate.data.fetchedAt).toLocaleString()} ·{' '}
              <a className="underline hover:text-ink-muted" href={climate.data.source.docs} target="_blank" rel="noreferrer">
                NASA POWER source and methodology
              </a>
            </p>
          </div>
        ) : null}
      </Panel>

      {generate.isError ? <ErrorNote message={(generate.error as Error).message} onRetry={() => generate.mutate()} /> : null}

      {world ? (
        <>
          <Panel
            title={world.name}
            description={`Seed ${world.seed} · ${world.hash} · ${world.width} × ${world.height} fictional cells`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Segmented value={view} onChange={setView} label="Map layer" options={VIEW_OPTIONS} />
                <button
                  type="button"
                  className="btn text-xs"
                  disabled={exportBundle.isPending}
                  onClick={() => exportBundle.mutate()}
                  title="Download the world JSON and a standalone SVG map of the current layer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {exportBundle.isPending ? 'Exporting…' : 'Export JSON + map'}
                </button>
              </div>
            }
          >
            <div className="grid gap-5 xl:grid-cols-[1.5fr_0.5fr]">
              <div>
                <div className="overflow-hidden rounded-xl border border-line bg-surface-sunken p-2 sm:p-3">
                  <div className="overflow-x-auto">
                    <div
                      role="group"
                      aria-label={`World map for ${world.name}. Select a cell with the pointer, or use the arrow keys to move between cells.`}
                      className="grid min-w-[520px] gap-px overflow-hidden rounded-md"
                      style={{
                        gridTemplateColumns: `repeat(${world.width}, minmax(0, 1fr))`,
                        gridTemplateRows: `repeat(${world.height}, minmax(0, 1fr))`,
                        aspectRatio: `${world.width} / ${world.height}`
                      }}
                      onKeyDown={handleMapKeyDown}
                    >
                      {world.cells.map((cell) => {
                        const settlement = settlementByCell.get(cell.id);
                        const selected = cell.id === selectedCellId;
                        return (
                          <button
                            type="button"
                            key={cell.id}
                            id={`map-cell-${cell.id}`}
                            tabIndex={selected ? 0 : -1}
                            aria-pressed={selected}
                            aria-label={`Cell ${cell.x}, ${cell.y}: ${cell.biome.replaceAll('_', ' ')}${cell.isRiver ? ', river' : ''}${cell.isCoast ? ', coast' : ''}${settlement ? `, settlement ${settlement.name}` : ''}`}
                            title={`${cell.biome.replaceAll('_', ' ')} · ${cell.elevationM.toLocaleString()} m · ${cell.temperatureC} °C${cell.isRiver ? ` · river (flow ${cell.flowAccumulation})` : ''}${settlement ? ` · ${settlement.name}` : ''}`}
                            onClick={() => setSelectedCellId(cell.id)}
                            className={cx(
                              'relative flex min-h-0 min-w-0 items-center justify-center transition-colors duration-150 hover:z-10 hover:ring-1 hover:ring-ink/60 focus-visible:z-20',
                              selected ? 'z-10 ring-2 ring-ink ring-offset-1 ring-offset-surface-sunken' : 'opacity-90 hover:opacity-100'
                            )}
                            style={{ backgroundColor: cellColor(cell, view) }}
                          >
                            {cell.isRiver ? (
                              <span aria-hidden className="pointer-events-none absolute inset-x-1 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-info/90" />
                            ) : null}
                            {cell.isCoast ? (
                              <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[2px] border border-info/30" />
                            ) : null}
                            {settlement ? (
                              <span aria-hidden className="relative h-1.5 w-1.5 rounded-full border border-surface-sunken bg-caution" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {view === 'elevation' ? (
                    <ScaleLegend stops={[...SEA_STOPS, ...LAND_STOPS]} low="−8,000 m (ocean)" high="7,000 m (peak)" label="Elevation" />
                  ) : view === 'temperature' ? (
                    <ScaleLegend stops={TEMPERATURE_STOPS} low="−30 °C" high="30 °C" label="Temperature" />
                  ) : view === 'rainfall' ? (
                    <ScaleLegend stops={RAINFALL_STOPS} low="0 mm" high="2,600 mm" label="Rainfall" />
                  ) : (
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                      <LegendSymbol swatch="bg-info">River</LegendSymbol>
                      <LegendSymbol swatch="border border-info/50">Coast</LegendSymbol>
                      <LegendSymbol swatch="bg-caution">Settlement</LegendSymbol>
                      <span className="text-2xs text-ink-faint">Arrow keys move between cells.</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="rounded-xl border border-line bg-surface-sunken p-3">
                  <p className="text-xs text-ink-muted">Grid land coverage</p>
                  <p className="mt-1 font-mono text-2xl text-ink">{world.landPercent}%</p>
                  <p className="text-2xs text-ink-faint">Share of generated cells classified as land</p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="font-mono text-sm text-info">{riverCount}</p>
                      <p className="text-2xs uppercase text-ink-faint">river cells</p>
                    </div>
                    <div>
                      <p className="font-mono text-sm text-info">{coastCount}</p>
                      <p className="text-2xs uppercase text-ink-faint">coastal cells</p>
                    </div>
                    <div>
                      <p className="font-mono text-sm text-caution">{world.settlements.length}</p>
                      <p className="text-2xs uppercase text-ink-faint">settlements</p>
                    </div>
                  </div>
                </div>

                {selectedCell ? (
                  <div className="rounded-xl border border-brand-400/25 bg-brand-400/5 p-3">
                    <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-brand-300">
                      Selected cell · {selectedCell.x}:{selectedCell.y}
                    </p>
                    <p className="mt-1 text-base font-semibold capitalize text-ink">{selectedCell.biome.replaceAll('_', ' ')}</p>
                    <p className="mt-1 font-mono text-xs text-ink-muted">
                      {selectedCell.lat.toFixed(1)}° / {selectedCell.lon.toFixed(1)}°
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div>
                        <p className="font-mono text-sm text-ink">{selectedCell.elevationM.toLocaleString()}</p>
                        <p className="text-2xs uppercase text-ink-faint">fictional m</p>
                      </div>
                      <div>
                        <p className="font-mono text-sm text-ink">{selectedCell.temperatureC}°</p>
                        <p className="text-2xs uppercase text-ink-faint">fictional °C</p>
                      </div>
                      <div>
                        <p className="font-mono text-sm text-ink">{Math.round(selectedCell.rainfallMm)}</p>
                        <p className="text-2xs uppercase text-ink-faint">fictional mm</p>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="chip">drainage {selectedCell.flowAccumulation}</span>
                      {selectedCell.isRiver ? <span className="chip border-info/35 text-info">river</span> : null}
                      {selectedCell.isCoast ? <span className="chip border-info/35 text-info">coast</span> : null}
                      {settlementByCell.get(selectedCell.id) ? (
                        <span className="chip border-caution/35 text-caution">{settlementByCell.get(selectedCell.id)?.name}</span>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {world.settlements.length ? (
                  <div className="rounded-xl border border-line bg-surface-sunken p-3">
                    <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Settlements</p>
                    <ul className="mt-2 space-y-1.5">
                      {world.settlements.map((settlement) => (
                        <li key={settlement.id}>
                          <button
                            type="button"
                            onClick={() => selectSettlement(settlement)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2 py-1.5 text-left transition-colors hover:border-brand-400/40"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-ink">{settlement.name}</span>
                              <span className="block text-2xs capitalize text-ink-faint">
                                {settlement.kind.replaceAll('_', ' ')} · {settlement.x}:{settlement.y}
                              </span>
                            </span>
                            <span className="font-mono text-2xs text-ink-muted">{settlement.population.toLocaleString()}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  {biomeRows.map(([biome, count]) => (
                    <div key={biome} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface-sunken px-2.5 py-2">
                      <span className="flex items-center gap-2 text-xs capitalize text-ink-muted">
                        <i
                          className="h-2.5 w-2.5 rounded-sm border border-line"
                          style={{ backgroundColor: BIOME_TOKENS[biome] ? tokenColor(BIOME_TOKENS[biome] ?? '') : undefined }}
                          aria-hidden="true"
                        />
                        {biome.replaceAll('_', ' ')}
                      </span>
                      <span className="font-mono text-xs text-ink">{count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

          <Panel
            title="Terrain cross-section"
            description="Slice the generated grid along a row or column. Sea level and river/coast cells stay marked."
            actions={<Mountain className="h-4 w-4 text-brand-300" aria-hidden="true" />}
          >
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <span className="label">Axis</span>
                <Segmented
                  value={profileAxis}
                  onChange={(value) => {
                    setProfileAxis(value);
                    setProfileIndex(0);
                  }}
                  label="Profile axis"
                  options={PROFILE_AXES}
                />
              </div>
              <div className="min-w-44 flex-1">
                <label className="label" htmlFor="profile-index">
                  Index · {profilePosition}
                </label>
                <input
                  id="profile-index"
                  type="range"
                  min={0}
                  max={profileMax}
                  value={profilePosition}
                  onChange={(event) => setProfileIndex(Number(event.target.value))}
                  className="w-full accent-brand-500"
                />
              </div>
              {profile.data ? (
                <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-2xs text-ink-faint">
                  <span>min {profile.data.minElevationM.toLocaleString()} m</span>
                  <span>max {profile.data.maxElevationM.toLocaleString()} m</span>
                  <span>relief {profile.data.totalReliefM.toLocaleString()} m</span>
                  <span>land {profile.data.landShare}%</span>
                </div>
              ) : null}
            </div>

            <div className="mt-3">
              {profile.isPending ? (
                <Spinner label="Slicing the grid…" />
              ) : profile.isError ? (
                <ErrorNote message={(profile.error as Error).message} onRetry={() => void profile.refetch()} />
              ) : profile.data ? (
                <>
                  <TerrainProfileChart profile={profile.data} />
                  <div className="mt-2 flex flex-wrap gap-1">
                    {profile.data.biomeSequence.map((biome, index) => (
                      <span key={`${biome}-${index}`} className="chip text-3xs capitalize">
                        {biome.replaceAll('_', ' ')}
                      </span>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </Panel>

          <Panel
            title="Civilisation expansion"
            description="Logistic settlement growth across eight eras; territory is assigned from terrain suitability, rivers, and coasts."
            actions={<Users className="h-4 w-4 text-brand-300" aria-hidden="true" />}
          >
            {civilization.isPending ? (
              <Spinner label="Growing settlements…" />
            ) : civilization.isError ? (
              <ErrorNote message={(civilization.error as Error).message} onRetry={() => void civilization.refetch()} />
            ) : civilization.data ? (
              <CivilizationHistoryPanel history={civilization.data} world={world} />
            ) : null}
          </Panel>

          <Panel title="Interpretation" description="A generated design artifact, not a planetary science product.">
            <p className="text-sm leading-relaxed text-ink-muted">
              The generator uses a seeded pseudo-random process and broad latitude, rainfall, and elevation rules to create an
              internally repeatable map sketch. Rivers are a deterministic steepest-descent drainage sketch, coastlines mark
              land touching water, and settlements are placed on habitable river or coastal cells. It does not use real
              elevation, climate, hydrology, tectonics, or imagery data; its numeric values are fictional parameters intended
              for worldbuilding and game or story prototyping.
            </p>
          </Panel>
        </>
      ) : (
        <Panel>
          <EmptyState
            icon={<Sparkles className="h-5 w-5" />}
            title="No world generated yet"
            description="Choose a seed and resolution above, then generate. Save it to a project to keep the output with your design notes."
          />
        </Panel>
      )}
    </div>
  );
}
