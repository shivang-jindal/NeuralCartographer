import { describe, expect, it } from 'vitest';

import {
  civilizationHistorySchema,
  generatedWorldSchema,
  terrainProfileSchema,
  worldExportSchema
} from '@neuralcartographer/shared';

import { civilizationHistory, generateWorld, terrainProfile } from '../src/domain/world-generator.js';
import { exportWorld, renderWorldCsv, renderWorldSvg } from '../src/domain/world-export.js';

const BASE = { seed: 'emerald-drift', width: 32, height: 16 };

function neighbourCells(world: ReturnType<typeof generateWorld>, x: number, y: number) {
  return world.cells.filter(
    (cell) => Math.abs(cell.x - x) <= 1 && Math.abs(cell.y - y) <= 1 && !(cell.x === x && cell.y === y)
  );
}

describe('procedural world generator', () => {
  it('is deterministic for a seed and resolution', () => {
    expect(generateWorld(BASE)).toEqual(generateWorld(BASE));
  });

  it('produces a different world for a different seed', () => {
    const first = generateWorld(BASE);
    const second = generateWorld({ ...BASE, seed: 'solaris' });
    expect(first.cells.map((cell) => cell.biome)).not.toEqual(second.cells.map((cell) => cell.biome));
    expect(first.settlements.map((settlement) => settlement.name)).not.toEqual(
      second.settlements.map((settlement) => settlement.name)
    );
  });

  it('returns schema-valid output for every supported resolution', () => {
    for (const [width, height] of [[12, 8], [32, 16], [48, 24]] as const) {
      const world = generateWorld({ ...BASE, width, height });
      expect(generatedWorldSchema.safeParse(world).success).toBe(true);
      expect(world.cells).toHaveLength(width * height);
      expect(world.width).toBe(width);
      expect(world.height).toBe(height);
    }
  });

  it('keeps rivers and coastlines on land with downhill accumulation', () => {
    let riverWorlds = 0;
    for (const seed of ['emerald-drift', 'pangaea', 'cascadia', 'solaris']) {
      const world = generateWorld({ ...BASE, seed });
      for (const cell of world.cells) {
        if (cell.isRiver || cell.isCoast) expect(cell.elevationM).toBeGreaterThan(0);
        if (cell.isRiver) expect(cell.flowAccumulation).toBeGreaterThanOrEqual(2);
        if (cell.isCoast) {
          expect(neighbourCells(world, cell.x, cell.y).some((neighbour) => neighbour.elevationM <= 0)).toBe(true);
        }
        expect(cell.flowAccumulation).toBeGreaterThanOrEqual(0);
      }
      expect(world.cells.filter((cell) => cell.isRiver)).toHaveLength(world.riverCells);
      if (world.riverCells > 0) riverWorlds += 1;
    }
    // Fragmented archipelagos can drain straight to the ocean, but larger
    // landmasses must produce a river network.
    expect(riverWorlds).toBeGreaterThanOrEqual(2);
  });

  it('places distinct settlements on habitable land', () => {
    const world = generateWorld(BASE);
    expect(world.settlements.length).toBeGreaterThan(0);
    expect(world.settlements.length).toBeLessThanOrEqual(6);
    expect(new Set(world.settlements.map((settlement) => settlement.name)).size).toBe(world.settlements.length);
    expect(new Set(world.settlements.map((settlement) => settlement.id)).size).toBe(world.settlements.length);

    for (const settlement of world.settlements) {
      const cell = world.cells.find((candidate) => candidate.x === settlement.x && candidate.y === settlement.y);
      expect(cell?.elevationM).toBeGreaterThan(0);
      expect(cell?.isRiver || cell?.isCoast).toBe(true);
      expect(settlement.population).toBeGreaterThan(0);
    }

    for (const first of world.settlements) {
      for (const second of world.settlements) {
        if (first.id === second.id) continue;
        expect(Math.max(Math.abs(first.x - second.x), Math.abs(first.y - second.y))).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('terrain profiles', () => {
  it('slices a row and a column consistently with the world grid', () => {
    const world = generateWorld(BASE);

    const row = terrainProfile({ ...BASE, axis: 'row', index: 5 });
    expect(terrainProfileSchema.safeParse(row).success).toBe(true);
    expect(row.points).toHaveLength(world.width);
    expect(row.points.every((point) => point.y === 5)).toBe(true);
    expect(row.points.map((point) => point.x)).toEqual([...Array(world.width).keys()]);
    expect(row.minElevationM).toBe(Math.min(...row.points.map((point) => point.elevationM)));
    expect(row.maxElevationM).toBe(Math.max(...row.points.map((point) => point.elevationM)));
    expect(row.totalReliefM).toBe(row.maxElevationM - row.minElevationM);
    expect(row.landShare).toBeGreaterThanOrEqual(0);
    expect(row.landShare).toBeLessThanOrEqual(100);

    const column = terrainProfile({ ...BASE, axis: 'column', index: 3 });
    expect(column.points).toHaveLength(world.height);
    expect(column.points.every((point) => point.x === 3)).toBe(true);
    // The biome sequence is consecutive-deduplicated, never repeating a neighbour.
    for (let index = 1; index < column.biomeSequence.length; index += 1) {
      expect(column.biomeSequence[index]).not.toBe(column.biomeSequence[index - 1]);
    }
  });

  it('is deterministic and rejects an index outside the grid', () => {
    expect(terrainProfile({ ...BASE, axis: 'row', index: 2 })).toEqual(terrainProfile({ ...BASE, axis: 'row', index: 2 }));
    expect(() => terrainProfile({ ...BASE, axis: 'row', index: BASE.height })).toThrowError(/outside/);
  });
});

describe('civilisation history', () => {
  it('grows settlements logistically across eras with a territory map', () => {
    const history = civilizationHistory({ ...BASE, eras: 6 });
    expect(civilizationHistorySchema.safeParse(history).success).toBe(true);
    expect(history.eras).toHaveLength(6);
    expect(history.eras[0]?.era).toBe(0);
    expect(history.eras.map((era) => era.era)).toEqual([0, 1, 2, 3, 4, 5]);

    for (const era of history.eras) {
      expect(era.territory).toHaveLength(BASE.width * BASE.height);
      expect(era.totalPopulation).toBe(era.settlements.reduce((sum, settlement) => sum + settlement.population, 0));
      era.settlements.forEach((settlement, index) => {
        expect(settlement.population).toBeLessThanOrEqual(settlement.capacity);
        expect(settlement.controlledCells).toBe(era.territory.filter((value) => value === index).length);
      });
    }

    const first = history.eras[0]?.totalPopulation ?? 0;
    const last = history.eras[history.eras.length - 1]?.totalPopulation ?? 0;
    expect(last).toBeGreaterThanOrEqual(first);
    expect(history.peakPopulation).toBe(Math.max(...history.eras.map((era) => era.totalPopulation)));
    expect(history.growthPercent).toBeGreaterThanOrEqual(0);
  });

  it('is deterministic for a seed and era count', () => {
    expect(civilizationHistory({ ...BASE, eras: 4 })).toEqual(civilizationHistory({ ...BASE, eras: 4 }));
  });
});

describe('world export bundle', () => {
  it('renders a deterministic standalone SVG with one rect per cell', () => {
    const bundle = exportWorld({ ...BASE, view: 'biome' });
    expect(worldExportSchema.safeParse(bundle).success).toBe(true);
    expect(bundle.world).toEqual(generateWorld(BASE));
    expect(bundle.jsonFilename).toMatch(/\.json$/);
    expect(bundle.svgFilename).toMatch(/-biome\.svg$/);
    expect(bundle.svg.startsWith('<svg')).toBe(true);
    expect(bundle.svg).toContain(`viewBox="0 0 ${BASE.width * 20} ${BASE.height * 20}"`);
    // One background rect plus one rect per cell.
    expect((bundle.svg.match(/<rect /g) ?? []).length).toBe(BASE.width * BASE.height + 1);
    for (const settlement of bundle.world.settlements) expect(bundle.svg).toContain(settlement.name);
    expect(exportWorld({ ...BASE, view: 'biome' }).svg).toBe(bundle.svg);
  });

  it('changes the image with the view and escapes untrusted names', () => {
    const world = generateWorld(BASE);
    expect(renderWorldSvg(world, 'biome')).not.toBe(renderWorldSvg(world, 'elevation'));
    expect(renderWorldSvg(world, 'temperature')).not.toBe(renderWorldSvg(world, 'rainfall'));

    const escaped = renderWorldSvg(generateWorld({ ...BASE, seed: 'a & b <c>' }), 'biome');
    expect(escaped).toContain('&amp;');
    expect(escaped).toContain('&lt;');
    expect(escaped).not.toContain('<c>');
  });

  it('exports the grid as a heightmap-friendly CSV', () => {
    const bundle = exportWorld({ ...BASE, view: 'biome' });
    expect(bundle.csvFilename).toMatch(/-grid\.csv$/);
    const lines = bundle.csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
    expect(lines[0]).toBe('x,y,elevation_m,temperature_c,rainfall_mm,biome,is_river,is_coast,flow_accumulation');
    // One header plus one row per cell.
    expect(lines).toHaveLength(BASE.width * BASE.height + 1);
    const firstRow = lines[1]!.split(',');
    expect(firstRow).toHaveLength(9);
    expect(Number.isFinite(Number(firstRow[2]))).toBe(true);
    expect(renderWorldCsv(generateWorld(BASE))).toBe(bundle.csv);
  });
});