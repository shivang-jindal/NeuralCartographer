import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { ENTITIES } from '@neuralcartographer/shared';

import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/logger.js';
import { AuthService } from '../src/services/auth.service.js';
import { authStore } from '../src/store/authStore.js';

const config = loadConfig({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  PORT: '4200',
  CORS_ORIGIN: 'http://localhost:5173'
} as NodeJS.ProcessEnv);
const logger = createLogger(config);
const app = createApp({ config, logger });

const first = ENTITIES[0];
if (!first) throw new Error('Catalogue fixture is missing');

// Saved projects are per-account data; the generator itself is public.
let cookie: string;
beforeAll(async () => {
  const user = await authStore.upsertUser({ email: 'api-test@example.com', displayName: 'API Test' });
  const session = await new AuthService(authStore, 1).createSession(user.id);
  cookie = `neuralcartographer_session=${session.token}`;
});

/** Every request carries the test session; public routes simply ignore it. */
function authed() {
  return {
    get: (path: string) => request(app).get(path).set('Cookie', cookie),
    post: (path: string) => request(app).post(path).set('Cookie', cookie),
    patch: (path: string) => request(app).patch(path).set('Cookie', cookie),
    delete: (path: string) => request(app).delete(path).set('Cookie', cookie)
  };
}

describe('service metadata', () => {
  it('reports health and version', async () => {
    const health = await authed().get('/health').expect(200);
    expect(health.body.status).toBe('ok');

    const version = await authed().get('/api/v1/version').expect(200);
    expect(version.body).toMatchObject({ name: 'NeuralCartographer', version: '1.0.0', apiVersion: 'v1' });
  });

  it('exposes capabilities driven by the shared catalogue', async () => {
    const response = await authed().get('/api/v1/capabilities').expect(200);
    expect(response.body.entityLabel).toBe('worlds');
    expect(response.body.categories.length).toBeGreaterThan(3);
    expect(response.body.actions.length).toBe(6);
  });
});

describe('catalogue API', () => {
  it('lists the catalogue', async () => {
    const response = await authed().get('/api/v1/catalog').expect(200);
    expect(response.body.total).toBe(ENTITIES.length);
    expect(response.body.items[0]).toEqual(expect.objectContaining({ id: expect.any(String) }));
  });

  it('filters by category and query text', async () => {
    const response = await authed().get('/api/v1/catalog?category=Volcanic&pageSize=50').expect(200);
    expect(response.body.items.every((entity: { category: string }) => entity.category === 'Volcanic')).toBe(true);

    const search = await authed().get('/api/v1/catalog?q=permafrost').expect(200);
    expect(search.body.total).toBeGreaterThan(0);
  });

  it('rejects an unknown category', async () => {
    const response = await authed().get('/api/v1/catalog?category=Moon').expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns a detail with history and related worlds', async () => {
    const response = await authed().get(`/api/v1/catalog/${first.id}`).expect(200);
    expect(response.body.entity.name).toBe(first.name);
    expect(response.body.history).toHaveLength(12);
    expect(response.body.related).toHaveLength(3);
  });

  it('returns a typed 404 for an unknown id', async () => {
    const response = await authed().get('/api/v1/catalog/nope').expect(404);
    expect(response.body.error.code).toBe('ENTITY_NOT_FOUND');
  });

  it('reports analytics', async () => {
    const response = await authed().get('/api/v1/analytics/summary').expect(200);
    expect(response.body.total).toBe(ENTITIES.length);
    expect(response.body.topRisks).toHaveLength(5);
  });
});

describe('simulation API', () => {
  const body = {
    action: 'climate_shift',
    targetId: first.id,
    intensity: 0.7,
    horizonHours: 24
  };

  it('creates a deterministic simulation', async () => {
    const firstRun = await authed().post('/api/v1/simulate').send(body).expect(201);
    const secondRun = await authed().post('/api/v1/simulate').send(body).expect(201);
    expect(firstRun.body.timeline).toEqual(secondRun.body.timeline);
    expect(firstRun.body.impactScore).toBeGreaterThan(0);
    expect(firstRun.body.recommendations.length).toBeGreaterThan(0);
  });

  it('rejects an unknown action', async () => {
    const response = await authed()
      .post('/api/v1/simulate')
      .send({ ...body, action: 'supernova' })
      .expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an out-of-range intensity', async () => {
    const response = await authed().post('/api/v1/simulate').send({ ...body, intensity: 3 }).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('persists reproducible world projects and their scenario reports', async () => {
    const created = await authed().post('/api/v1/workspaces').send({ name: 'Delta archive', seed: 'delta-42', notes: 'Compare a warm coastal world.' }).expect(201);
    const projectId = created.body.project.id as string;
    const saved = await authed().post(`/api/v1/workspaces/${projectId}/runs`).send({ ...body, seed: 'delta-42' }).expect(201);
    expect(saved.body.project.runs).toHaveLength(1);
    expect(saved.body.result.seed).toBe('delta-42');
    const listed = await authed().get('/api/v1/workspaces').expect(200);
    expect(listed.body.projects.find((item: { id: string }) => item.id === projectId).runs[0].result.seed).toBe('delta-42');
    await authed().delete(`/api/v1/workspaces/${projectId}`).expect(204);
  });

  it('edits projects, stores exact results, and removes runs', async () => {
    const created = await authed().post('/api/v1/workspaces').send({ name: 'Lifecycle archive', seed: 'life-7', notes: 'First draft' }).expect(201);
    const projectId = created.body.project.id as string;

    const updated = await authed()
      .patch(`/api/v1/workspaces/${projectId}`)
      .send({ name: 'Lifecycle archive v2', notes: 'Revised brief' })
      .expect(200);
    expect(updated.body.project).toMatchObject({ name: 'Lifecycle archive v2', seed: 'life-7', notes: 'Revised brief' });

    const simulated = await authed()
      .post('/api/v1/simulate')
      .send({ action: 'seed_fork', targetId: first.id, intensity: 0.4, horizonHours: 12 })
      .expect(201);
    const saved = await authed().post(`/api/v1/workspaces/${projectId}/results`).send(simulated.body).expect(201);
    expect(saved.body.project.runs).toHaveLength(1);
    expect(saved.body.project.runs[0].result.id).toBe(simulated.body.id);
    expect(saved.body.project.runs[0].scenario).toBe(simulated.body.actionLabel);

    const fetched = await authed().get(`/api/v1/workspaces/${projectId}`).expect(200);
    expect(fetched.body.project.runs).toHaveLength(1);

    const runId = fetched.body.project.runs[0].id as string;
    await authed().delete(`/api/v1/workspaces/${projectId}/runs/${runId}`).expect(204);
    const after = await authed().get(`/api/v1/workspaces/${projectId}`).expect(200);
    expect(after.body.project.runs).toHaveLength(0);

    await authed().patch(`/api/v1/workspaces/${projectId}`).send({}).expect(400);
    await authed().get('/api/v1/workspaces/does-not-exist').expect(404);
    await authed().delete(`/api/v1/workspaces/${projectId}`).expect(204);
  });
});

describe('world generation API', () => {
  it('generates a deterministic fictional world with hydrology and settlements', async () => {
    const payload = { seed: 'api-green', width: 24, height: 12 };
    const firstRun = await authed().post('/api/v1/worlds/generate').send(payload).expect(201);
    const secondRun = await authed().post('/api/v1/worlds/generate').send(payload).expect(201);

    expect(firstRun.body.saved).toBe(false);
    expect(firstRun.body.world.cells).toHaveLength(24 * 12);
    expect(firstRun.body.world.cells).toEqual(secondRun.body.world.cells);
    expect(firstRun.body.world).toMatchObject({
      seed: 'api-green',
      riverCells: expect.any(Number),
      settlements: expect.any(Array)
    });

    const project = await authed().post('/api/v1/workspaces').send({ name: 'Generator archive', seed: 'api-green', notes: '' }).expect(201);
    const saved = await authed()
      .post('/api/v1/worlds/generate')
      .send({ ...payload, projectId: project.body.project.id })
      .expect(201);
    expect(saved.body.saved).toBe(true);
    expect(saved.body.project.runs).toHaveLength(1);
    await authed().delete(`/api/v1/workspaces/${project.body.project.id}`).expect(204);
  });

  it('rejects an out-of-range resolution', async () => {
    const response = await authed().post('/api/v1/worlds/generate').send({ seed: 'x', width: 4, height: 2 }).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('serves terrain profiles for a row and a column', async () => {
    const row = await authed()
      .post('/api/v1/worlds/profile')
      .send({ seed: 'api-green', width: 24, height: 12, axis: 'row', index: 4 })
      .expect(201);
    expect(row.body.points).toHaveLength(24);
    expect(row.body.points.every((point: { y: number }) => point.y === 4)).toBe(true);
    expect(row.body.totalReliefM).toBe(row.body.maxElevationM - row.body.minElevationM);

    const column = await authed()
      .post('/api/v1/worlds/profile')
      .send({ seed: 'api-green', width: 24, height: 12, axis: 'column', index: 2 })
      .expect(201);
    expect(column.body.points).toHaveLength(12);

    await authed()
      .post('/api/v1/worlds/profile')
      .send({ seed: 'api-green', width: 24, height: 12, axis: 'row', index: 12 })
      .expect(400);
  });

  it('projects civilisation expansion across eras', async () => {
    const response = await authed()
      .post('/api/v1/worlds/civilization')
      .send({ seed: 'api-green', width: 24, height: 12, eras: 5 })
      .expect(201);
    expect(response.body.eras).toHaveLength(5);
    expect(response.body.eras[0].territory).toHaveLength(24 * 12);
    expect(response.body.peakPopulation).toBeGreaterThan(0);

    await authed()
      .post('/api/v1/worlds/civilization')
      .send({ seed: 'api-green', width: 24, height: 12, eras: 1 })
      .expect(400);
  });

  it('exports the world JSON and a standalone SVG map', async () => {
    const response = await authed()
      .post('/api/v1/worlds/export')
      .send({ seed: 'api-green', width: 24, height: 12, view: 'elevation' })
      .expect(201);
    expect(response.body.world.cells).toHaveLength(24 * 12);
    expect(response.body.view).toBe('elevation');
    expect(response.body.jsonFilename).toMatch(/\.json$/);
    expect(response.body.svgFilename).toMatch(/-elevation\.svg$/);
    expect(response.body.svg.startsWith('<svg')).toBe(true);
    expect(response.body.svg).toContain('<rect');

    await authed()
      .post('/api/v1/worlds/export')
      .send({ seed: 'api-green', width: 24, height: 12, view: 'hologram' })
      .expect(400);
  });
});

describe('assistant API', () => {
  it('answers with actions', async () => {
    const response = await authed()
      .post('/api/v1/ai/chat')
      .send({ message: `Tell me about ${first.name}` })
      .expect(200);
    expect(response.body.message).toContain(first.name);
    expect(response.body.actions.length).toBeGreaterThan(0);
  });

  it('requires a non-empty message', async () => {
    const response = await authed().post('/api/v1/ai/chat').send({ message: '   ' }).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('share links', () => {
  it('creates and decodes a share link', async () => {
    const created = await authed()
      .post('/api/v1/share-links')
      .send({ entityId: first.id, category: first.category })
      .expect(201);
    expect(created.body.token).toBeTruthy();

    const decoded = await authed().get(`/api/v1/share-links/${created.body.token}`).expect(200);
    expect(decoded.body.payload).toMatchObject({ entityId: first.id });
  });

  it('rejects an invalid token', async () => {
    const response = await authed().get('/api/v1/share-links/not-a-token').expect(400);
    expect(response.body.error.code).toBe('INVALID_SHARE_LINK');
  });
});

describe('unknown routes', () => {
  it('returns a structured 404', async () => {
    const response = await authed().get('/api/v1/nope').expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
