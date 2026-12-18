import { createRng, hashSeed } from './engine.js';
import {
  civilizationHistorySchema,
  generatedWorldSchema,
  terrainProfileSchema,
  type CivilizationHistory,
  type CivilizationRequest,
  type GeneratedWorld,
  type TerrainProfile,
  type TerrainProfileRequest,
  type WorldGenerationRequest
} from '@neuralcartographer/shared';

type LandSeed = { x: number; y: number; radius: number; strength: number };
type WorldCell = GeneratedWorld['cells'][number];
type Settlement = GeneratedWorld['settlements'][number];

const BIOMES = ['ocean', 'polar_ice', 'tundra', 'desert', 'grassland', 'temperate_forest', 'rainforest', 'alpine'] as const;
const PREFIXES = ['Ael', 'Bry', 'Cor', 'Dun', 'Ely', 'Fen', 'Gal', 'Ith', 'Kel', 'Lyr', 'Mor', 'Nym', 'Pyr', 'Syl', 'Thal', 'Vey'];
const SUFFIXES = ['ara', 'or', 'eth', 'is', 'um', 'vale', 'reach', 'spire', 'mere', 'wold', 'deep', 'crown'];
const MAX_SETTLEMENTS = 6;

function round(value: number, digits = 1): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function choose<T>(values: readonly T[], random: () => number): T {
  return values[Math.floor(random() * values.length)] ?? values[0]!;
}

/** Bounded 8-neighbourhood indices for a grid cell (no wraparound). */
function neighboursOf(index: number, width: number, height: number): number[] {
  const x = index % width;
  const y = Math.floor(index / width);
  const result: number[] = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) result.push(ny * width + nx);
    }
  }
  return result;
}

interface Hydrology {
  flow: number[];
  river: boolean[];
  coast: boolean[];
}

/**
 * Deterministic drainage sketch: every land cell routes to its steepest lower
 * neighbour, flow accumulates downstream, the wettest ~6% become rivers, and
 * land touching the ocean becomes coastline. This is a design aid, not a
 * physical hydrology model.
 */
function computeHydrology(cells: WorldCell[], width: number, height: number): Hydrology {
  const flow = cells.map(() => 0);
  const land = cells
    .map((cell, index) => ({ cell, index }))
    .filter(({ cell }) => cell.elevationM > 0)
    .sort((a, b) => b.cell.elevationM - a.cell.elevationM || a.index - b.index);

  for (const { index } of land) flow[index] = (flow[index] ?? 0) + 1;

  for (const { index, cell } of land) {
    let target = -1;
    let lowest = cell.elevationM;
    for (const neighbour of neighboursOf(index, width, height)) {
      const candidate = cells[neighbour];
      if (candidate && candidate.elevationM < lowest) {
        lowest = candidate.elevationM;
        target = neighbour;
      }
    }
    if (target >= 0) flow[target] = (flow[target] ?? 0) + (flow[index] ?? 0);
  }

  const landFlows = land.map(({ index }) => flow[index] ?? 0).sort((a, b) => b - a);
  const cutoff = landFlows.length > 0
    ? landFlows[Math.min(landFlows.length - 1, Math.floor(landFlows.length * 0.06))] ?? 0
    : Number.POSITIVE_INFINITY;

  const river = cells.map((cell, index) => cell.elevationM > 0 && (flow[index] ?? 0) >= Math.max(2, cutoff));
  const coast = cells.map(
    (cell, index) =>
      cell.elevationM > 0 && neighboursOf(index, width, height).some((neighbour) => (cells[neighbour]?.elevationM ?? 0) <= 0)
  );

  return { flow, river, coast };
}

/** Place up to six settlements on habitable river or coastal cells, spread apart. */
function placeSettlements(seed: string, cells: WorldCell[], hydrology: Hydrology): Settlement[] {
  const random = createRng(hashSeed(`${seed}:settlements`));
  const candidates = cells
    .map((cell, index) => ({ cell, index }))
    .filter(({ cell }) => cell.elevationM > 0 && cell.biome !== 'polar_ice')
    .filter(({ index }) => hydrology.river[index] === true || hydrology.coast[index] === true)
    .map(({ cell, index }) => {
      const coastal = hydrology.coast[index] === true;
      const river = hydrology.river[index] === true;
      const comfort = Math.max(0, 26 - Math.abs(cell.temperatureC - 16));
      const score = (hydrology.flow[index] ?? 0) + (coastal ? 10 : 0) + (river ? 6 : 0) + comfort + cell.rainfallMm / 300;
      return { cell, index, coastal, score };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const settlements: Settlement[] = [];
  const usedNames = new Set<string>();

  for (const candidate of candidates) {
    if (settlements.length >= MAX_SETTLEMENTS) break;
    if (settlements.some((settlement) => Math.max(Math.abs(settlement.x - candidate.cell.x), Math.abs(settlement.y - candidate.cell.y)) < 2)) {
      continue;
    }
    let name = `${choose(PREFIXES, random)}${choose(SUFFIXES, random)}`;
    for (let attempt = 0; usedNames.has(name) && attempt < 8; attempt += 1) {
      name = `${choose(PREFIXES, random)}${choose(SUFFIXES, random)}`;
    }
    if (usedNames.has(name)) name = `${name} ${settlements.length + 1}`;
    usedNames.add(name);

    const kind: Settlement['kind'] = candidate.coastal
      ? 'harbor'
      : candidate.cell.elevationM > 1800
        ? 'highland'
        : 'river_town';
    const population = Math.min(
      2_000_000,
      Math.round(
        600 +
          (hydrology.flow[candidate.index] ?? 0) * 140 +
          candidate.cell.rainfallMm * 5 +
          Math.max(0, 24 - Math.abs(candidate.cell.temperatureC - 18)) * 900 +
          random() * 2200
      )
    );

    settlements.push({
      id: `settlement-${candidate.cell.x}-${candidate.cell.y}`,
      name,
      x: candidate.cell.x,
      y: candidate.cell.y,
      kind,
      population
    });
  }

  return settlements;
}

/**
 * Generates a fictional, globally gridded world from one stable seed.
 * This is a procedural art/design tool, not a physical climate or terrain model.
 */
export function generateWorld(request: WorldGenerationRequest): GeneratedWorld {
  const seed = request.seed.trim();
  const seedHash = hashSeed(seed);
  const random = createRng(seedHash);
  const width = request.width;
  const height = request.height;
  const continents: LandSeed[] = Array.from({ length: 8 }, () => ({
    x: random(), y: random(), radius: 0.08 + random() * 0.22, strength: 0.48 + random() * 0.42
  }));
  const name = `${choose(PREFIXES, random)}${choose(SUFFIXES, random)} ${choose(SUFFIXES, random)}`;
  const biomeCounts: Record<string, number> = Object.fromEntries(BIOMES.map((biome) => [biome, 0]));
  const cells: WorldCell[] = [];
  let landCells = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const nx = (x + 0.5) / width;
      const ny = (y + 0.5) / height;
      let continentField = -1;
      for (const continent of continents) {
        const dx = Math.min(Math.abs(nx - continent.x), 1 - Math.abs(nx - continent.x)) * Math.cos((ny - 0.5) * Math.PI);
        const dy = (ny - continent.y) * 1.4;
        const distance = Math.sqrt(dx * dx + dy * dy);
        continentField = Math.max(continentField, continent.strength - distance / continent.radius);
      }
      const detail = 0.12 * Math.sin(nx * 42 + seedHash % 31) + 0.08 * Math.cos(ny * 37 + seedHash % 19) +
        0.05 * Math.sin((nx + ny) * 71 + seedHash % 13);
      const elevationSignal = continentField + detail - 0.30;
      const isLand = elevationSignal > 0;
      const lat = round(90 - ny * 180, 2);
      const lon = round(-180 + nx * 360, 2);
      const latitudeFactor = Math.abs(lat) / 90;
      const temperatureC = round(30 - latitudeFactor * 46 - Math.max(0, elevationSignal) * 18 + 3 * Math.sin(nx * 18 + seedHash));
      const rainfallMm = round(Math.max(0, Math.min(4200, 180 + 1600 * (1 - latitudeFactor) + 900 * Math.sin(nx * 11 + ny * 9 + seedHash) - Math.max(0, elevationSignal) * 700)), 0);
      const elevationM = round(isLand ? Math.min(7200, Math.max(5, elevationSignal * 7200)) : -Math.min(8200, Math.max(20, Math.abs(elevationSignal) * 5100)), 0);
      const biome = !isLand ? 'ocean'
        : elevationM > 3600 ? 'alpine'
          : temperatureC < -12 ? 'polar_ice'
            : temperatureC < 2 ? 'tundra'
              : rainfallMm < 260 ? 'desert'
                : rainfallMm > 1900 && temperatureC > 18 ? 'rainforest'
                  : rainfallMm > 850 ? 'temperate_forest' : 'grassland';
      biomeCounts[biome] = (biomeCounts[biome] ?? 0) + 1;
      if (isLand) landCells += 1;
      cells.push({ id: `${x}-${y}`, x, y, lon, lat, elevationM, temperatureC, rainfallMm, biome, flowAccumulation: 0, isRiver: false, isCoast: false });
    }
  }

  const hydrology = computeHydrology(cells, width, height);
  const enrichedCells = cells.map((cell, index) => ({
    ...cell,
    flowAccumulation: Math.round(hydrology.flow[index] ?? 0),
    isRiver: hydrology.river[index] === true,
    isCoast: hydrology.coast[index] === true
  }));
  const settlements = placeSettlements(seed, enrichedCells, hydrology);

  return generatedWorldSchema.parse({
    seed,
    hash: `0x${seedHash.toString(16).toUpperCase().padStart(8, '0')}`,
    name,
    width,
    height,
    landPercent: round(landCells / (width * height) * 100, 1),
    biomeCounts,
    riverCells: enrichedCells.filter((cell) => cell.isRiver).length,
    settlements,
    cells: enrichedCells
  });
}

/* -------------------------------------------------------------------------- */
/* Terrain profiles                                                           */
/* -------------------------------------------------------------------------- */

/**
 * One row or column of a generated world, with the stats a cross-section
 * needs: relief, land share, and the compressed biome sequence.
 */
export function terrainProfile(request: TerrainProfileRequest): TerrainProfile {
  const world = generateWorld(request);
  const points = world.cells
    .filter((cell) => (request.axis === 'row' ? cell.y === request.index : cell.x === request.index))
    .sort((a, b) => (request.axis === 'row' ? a.x - b.x : a.y - b.y))
    .map((cell, position) => ({
      position,
      x: cell.x,
      y: cell.y,
      elevationM: cell.elevationM,
      temperatureC: cell.temperatureC,
      rainfallMm: cell.rainfallMm,
      biome: cell.biome,
      isRiver: cell.isRiver,
      isCoast: cell.isCoast
    }));

  if (points.length === 0) {
    throw Object.assign(new Error('Profile index is outside the world grid'), {
      statusCode: 400,
      code: 'INVALID_PROFILE_INDEX'
    });
  }

  const elevations = points.map((point) => point.elevationM);
  const minElevationM = Math.min(...elevations);
  const maxElevationM = Math.max(...elevations);
  const biomeSequence = points.reduce<string[]>((sequence, point) => {
    if (sequence[sequence.length - 1] !== point.biome) sequence.push(point.biome);
    return sequence;
  }, []);

  return terrainProfileSchema.parse({
    seed: world.seed,
    name: world.name,
    hash: world.hash,
    width: world.width,
    height: world.height,
    axis: request.axis,
    index: request.index,
    points,
    minElevationM,
    maxElevationM,
    totalReliefM: maxElevationM - minElevationM,
    landShare: round((points.filter((point) => point.elevationM > 0).length / points.length) * 100, 1),
    biomeSequence
  });
}

/* -------------------------------------------------------------------------- */
/* Civilisation expansion                                                     */
/* -------------------------------------------------------------------------- */

/** How readily a settlement can grow into a biome. Water is handled separately. */
function biomeSuitability(biome: string): number {
  switch (biome) {
    case 'grassland':
      return 0.9;
    case 'temperate_forest':
      return 0.85;
    case 'rainforest':
      return 0.8;
    case 'tundra':
      return 0.35;
    case 'desert':
      return 0.25;
    case 'alpine':
      return 0.2;
    case 'polar_ice':
      return 0.08;
    default:
      return 0;
  }
}

/**
 * Logistic settlement growth over N eras, with a per-era territory map.
 *
 * Capacity comes from the terrain around each settlement (biome suitability,
 * rivers, coast), growth is logistic toward that capacity, and territory is
 * assigned to the strongest settlement within its radius. It is a design
 * sketch of expansion, not a demographic model.
 */
export function civilizationHistory(request: CivilizationRequest): CivilizationHistory {
  const world = generateWorld(request);
  const random = createRng(hashSeed(`${request.seed}:civilization`));

  const settlements = world.settlements.map((settlement) => {
    let support = 0;
    for (const cell of world.cells) {
      const distance = Math.hypot(cell.x - settlement.x, cell.y - settlement.y);
      if (distance > 7) continue;
      const falloff = Math.max(0, 1 - distance / 7);
      const water = cell.isRiver ? 0.35 : cell.isCoast ? 0.25 : 0;
      support += (biomeSuitability(cell.biome) + water) * falloff;
    }
    const capacity = Math.round(
      Math.max(settlement.population * 1.15, settlement.population * (1.6 + random() * 0.8) + support * settlement.population * 0.05)
    );
    return { ...settlement, population: settlement.population, capacity };
  });

  const eras: CivilizationHistory['eras'] = [];
  let previousTerritory: number[] = world.cells.map(() => -1);

  for (let era = 0; era < request.eras; era += 1) {
    if (era > 0) {
      for (const settlement of settlements) {
        const room = Math.max(0, settlement.capacity - settlement.population);
        const rate = 0.16 + era * 0.02;
        settlement.population = Math.round(Math.min(settlement.capacity, settlement.population + room * rate));
      }
    }

    const states = settlements.map((settlement) => ({
      ...settlement,
      radius: round(1 + Math.sqrt(settlement.population / 18_000), 2),
      controlledCells: 0
    }));

    const territory = world.cells.map((cell) => {
      if (cell.elevationM <= 0) return -1;
      let best = -1;
      let bestScore = 0;
      states.forEach((state, index) => {
        const distance = Math.hypot(cell.x - state.x, cell.y - state.y);
        if (distance > state.radius) return;
        const score = (state.population / (1 + distance)) * (0.4 + biomeSuitability(cell.biome));
        if (score > bestScore) {
          bestScore = score;
          best = index;
        }
      });
      return best;
    });

    states.forEach((state, index) => {
      state.controlledCells = territory.filter((value) => value === index).length;
    });

    const totalPopulation = states.reduce((sum, state) => sum + state.population, 0);
    const totalCapacity = states.reduce((sum, state) => sum + state.capacity, 0);
    const occupancy = totalPopulation / Math.max(1, totalCapacity);
    const label =
      era === 0
        ? 'founding'
        : occupancy < 0.3
          ? 'frontier'
          : occupancy < 0.6
            ? 'expansion'
            : occupancy < 0.85
              ? 'consolidation'
              : 'high tide';

    eras.push({
      era,
      label,
      totalPopulation,
      dominant: [...states].sort((a, b) => b.population - a.population)[0]?.name ?? null,
      expansionCells: territory.filter((value, index) => value >= 0 && previousTerritory[index] === -1).length,
      territory,
      settlements: states.map(({ id, name, x, y, kind, population, capacity, radius, controlledCells }) => ({
        id,
        name,
        x,
        y,
        kind,
        population,
        capacity,
        radius,
        controlledCells
      }))
    });
    previousTerritory = territory;
  }

  const firstPopulation = eras[0]?.totalPopulation ?? 0;
  const lastPopulation = eras[eras.length - 1]?.totalPopulation ?? 0;

  return civilizationHistorySchema.parse({
    seed: world.seed,
    name: world.name,
    hash: world.hash,
    width: world.width,
    height: world.height,
    eras,
    peakPopulation: Math.max(...eras.map((era) => era.totalPopulation)),
    growthPercent: round(firstPopulation === 0 ? 0 : ((lastPopulation - firstPopulation) / firstPopulation) * 100, 1)
  });
}
