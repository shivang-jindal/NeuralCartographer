import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { WorkspaceStore } from '../src/store/workspaceStore.js';

describe('workspace disk persistence', () => {
  it('reloads projects and scenario reports from the configured file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'neuralcartographer-workspace-'));
    const file = join(directory, 'workspace.json');
    try {
      const first = new WorkspaceStore(file, false);
      const project = await first.create({ name: 'Persistence check', seed: 'seed-17', notes: 'Keep the study context.' });
      await first.addRun(project.id, 'Scenario report', { seed: project.seed, impactScore: 31 });
      const second = new WorkspaceStore(file, false);
      const loaded = await second.list();
      expect(loaded).toHaveLength(1);
      expect(loaded[0]).toMatchObject({ name: project.name, seed: project.seed, notes: project.notes });
      expect(loaded[0]?.runs[0]?.result).toEqual({ seed: 'seed-17', impactScore: 31 });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe('workspace project lifecycle', () => {
  it('reads, updates, and removes projects and their runs', async () => {
    const store = new WorkspaceStore(join(tmpdir(), 'unused-workspace.json'), true);
    const project = await store.create({ name: 'Lifecycle', seed: 'seed-1', notes: 'Initial brief' });

    const updated = await store.update(project.id, { name: 'Renamed', notes: 'Revised brief' });
    expect(updated).toMatchObject({ name: 'Renamed', notes: 'Revised brief', seed: 'seed-1' });
    expect((await store.get(project.id)).name).toBe('Renamed');

    const withRun = await store.addRun(project.id, 'Scenario', { id: 'run-result' });
    expect(withRun.runs).toHaveLength(1);
    const runId = withRun.runs[0]?.id ?? '';
    const afterRemove = await store.removeRun(project.id, runId);
    expect(afterRemove.runs).toHaveLength(0);
    expect((await store.get(project.id)).updatedAt).toBeTruthy();

    await expect(store.get('missing')).rejects.toMatchObject({ statusCode: 404 });
    await expect(store.update('missing', { name: 'x' })).rejects.toMatchObject({ statusCode: 404 });
    await expect(store.removeRun(project.id, 'missing-run')).rejects.toMatchObject({ statusCode: 404 });
  });
});
