import { describe, expect, it } from 'vitest';

import { generatedWorldSchema } from '@neuralcartographer/shared';

import { generateWorld } from '../src/domain/world-generator.js';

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
