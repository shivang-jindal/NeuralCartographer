import { Router, type Request } from 'express';
import { z } from 'zod';

import {
  chatRequestSchema,
  catalogQuerySchema,
  shareLinkSchema,
  simulationRequestSchema,
  simulationResultSchema,
  worldGenerationRequestSchema,
  type CatalogQuery
} from '@neuralcartographer/shared';

import { asyncHandler, validateBody, validateQuery } from './middleware.js';
import { workspaceStore } from '../store/workspaceStore.js';
import { generateWorld } from '../domain/world-generator.js';
import { fetchEarthClimate } from '../providers/nasaPower.js';
import {
  analyticsSummary,
  capabilities,
  decodeShareLink,
  encodeShareLink,
  getEntityDetail,
  listEntities,
  respondToChat,
  simulate
} from '../domain/engine.js';

export const apiRouter = Router();

function queryOf(req: Request): CatalogQuery {
  return (req as Request & { validatedQuery: CatalogQuery }).validatedQuery;
}

apiRouter.get('/v1/version', (_req, res) => {
  res.json({ name: 'NeuralCartographer', version: '1.0.0', apiVersion: 'v1' });
});

apiRouter.get('/v1/capabilities', (_req, res) => {
  res.json(capabilities());
});

apiRouter.get('/v1/catalog', validateQuery(catalogQuerySchema), (req, res) => {
  res.json(listEntities(queryOf(req)));
});

apiRouter.get('/v1/catalog/:id', (req, res, next) => {
  try {
    res.json(getEntityDetail(req.params.id ?? ''));
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/v1/analytics/summary', (_req, res) => {
  res.json(analyticsSummary());
});

apiRouter.get('/v1/worlds/earth-climate', asyncHandler(async (req, res) => {
  const point = z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) }).safeParse(req.query);
  if (!point.success) { res.status(400).json({ error: { code: 'INVALID_COORDINATES', message: 'Provide latitude (-90 to 90) and longitude (-180 to 180).' } }); return; }
  res.json(await fetchEarthClimate(point.data));
}));

const worldGenerationInput = worldGenerationRequestSchema.extend({ projectId: z.string().uuid().optional() });
apiRouter.post('/v1/worlds/generate', validateBody(worldGenerationInput), asyncHandler(async (req, res) => {
  const { projectId, ...request } = req.body;
  const world = generateWorld(request);
  if (!projectId) {
    res.status(201).json({ world, saved: false });
    return;
  }
  const project = await workspaceStore.addRun(projectId, `Generated world: ${world.name}`, world);
  res.status(201).json({ world, project, saved: true });
}));

const projectInput = z.object({
  name: z.string().trim().min(1).max(100),
  seed: z.string().trim().min(1).max(120),
  notes: z.string().trim().max(2000).default('')
});

const projectPatchInput = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    seed: z.string().trim().min(1).max(120).optional(),
    notes: z.string().trim().max(2000).optional()
  })
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), {
    message: 'Provide at least one of name, seed, or notes.'
  });

apiRouter.get('/v1/workspaces', asyncHandler(async (_req, res) => {
  res.json({ projects: await workspaceStore.list() });
}));

apiRouter.get('/v1/workspaces/:id', asyncHandler(async (req, res) => {
  res.json({ project: await workspaceStore.get(req.params.id ?? '') });
}));

apiRouter.post('/v1/workspaces', validateBody(projectInput), asyncHandler(async (req, res) => {
  const project = await workspaceStore.create(req.body);
  res.status(201).json({ project });
}));

apiRouter.patch('/v1/workspaces/:id', validateBody(projectPatchInput), asyncHandler(async (req, res) => {
  const project = await workspaceStore.update(req.params.id ?? '', req.body);
  res.json({ project });
}));

apiRouter.delete('/v1/workspaces/:id', asyncHandler(async (req, res) => {
  await workspaceStore.remove(req.params.id ?? '');
  res.status(204).end();
}));

apiRouter.delete('/v1/workspaces/:id/runs/:runId', asyncHandler(async (req, res) => {
  await workspaceStore.removeRun(req.params.id ?? '', req.params.runId ?? '');
  res.status(204).end();
}));

apiRouter.post('/v1/workspaces/:id/runs', validateBody(simulationRequestSchema), asyncHandler(async (req, res) => {
  const result = simulate(req.body);
  const project = await workspaceStore.addRun(req.params.id ?? '', result.actionLabel, result);
  res.status(201).json({ project, result });
}));

apiRouter.post('/v1/workspaces/:id/results', validateBody(simulationResultSchema), asyncHandler(async (req, res) => {
  const project = await workspaceStore.addRun(req.params.id ?? '', req.body.actionLabel, req.body);
  res.status(201).json({ project, result: req.body });
}));

apiRouter.post(
  '/v1/simulate',
  validateBody(simulationRequestSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(simulate(req.body));
  })
);

apiRouter.post(
  '/v1/ai/chat',
  validateBody(chatRequestSchema),
  asyncHandler(async (req, res) => {
    res.json(respondToChat(req.body));
  })
);

apiRouter.post(
  '/v1/share-links',
  validateBody(shareLinkSchema),
  asyncHandler(async (req, res) => {
    const token = encodeShareLink(req.body);
    res.status(201).json({ token, path: `/?share=${token}` });
  })
);

apiRouter.get('/v1/share-links/:token', (req, res, next) => {
  try {
    res.json({ payload: decodeShareLink(req.params.token ?? '') });
  } catch (error) {
    next(error);
  }
});
