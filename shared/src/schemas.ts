import { z } from 'zod';

import { ACTION_IDS, CATEGORIES, REGIONS, STATUSES } from './constants.js';

export const entitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(CATEGORIES),
  region: z.enum(REGIONS),
  status: z.enum(STATUSES),
  summary: z.string().min(1),
  metrics: z.record(z.number()),
  tags: z.array(z.string())
});

export const catalogQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.enum(CATEGORIES).optional(),
  region: z.enum(REGIONS).optional(),
  status: z.enum(STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
  sort: z.enum(['name', 'risk']).default('name')
});

export const entityDetailSchema = z.object({
  entity: entitySchema,
  riskScore: z.number().min(0).max(100),
  history: z.array(
    z.object({
      period: z.string(),
      value: z.number()
    })
  ),
  related: z.array(entitySchema)
});

export const simulationRequestSchema = z.object({
  action: z.enum(ACTION_IDS),
  targetId: z.string().min(1).max(120),
  seed: z.string().trim().min(1).max(120).optional(),
  intensity: z.number().min(0).max(1).default(0.5),
  horizonHours: z.number().int().min(1).max(72).default(24)
});

export const worldGenerationRequestSchema = z.object({
  seed: z.string().trim().min(1).max(120),
  width: z.number().int().min(12).max(48).default(24),
  height: z.number().int().min(8).max(24).default(12)
});

export const generatedWorldSchema = z.object({
  seed: z.string(),
  hash: z.string(),
  name: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  landPercent: z.number().min(0).max(100),
  biomeCounts: z.record(z.number().int().nonnegative()),
  riverCells: z.number().int().nonnegative().default(0),
  settlements: z.array(z.object({
    id: z.string(),
    name: z.string(),
    x: z.number().int(),
    y: z.number().int(),
    kind: z.enum(['harbor', 'river_town', 'highland']),
    population: z.number().int().nonnegative()
  })).default([]),
  cells: z.array(z.object({
    id: z.string(),
    x: z.number().int(),
    y: z.number().int(),
    lon: z.number(),
    lat: z.number(),
    elevationM: z.number(),
    temperatureC: z.number(),
    rainfallMm: z.number().nonnegative(),
    biome: z.string(),
    flowAccumulation: z.number().int().nonnegative().default(0),
    isRiver: z.boolean().default(false),
    isCoast: z.boolean().default(false)
  }))
});

/* -------------------------------------------------------------------------- */
/* Terrain profiles, civilisation history, world export                       */
/* -------------------------------------------------------------------------- */

export const WORLD_VIEW_MODES = ['biome', 'elevation', 'temperature', 'rainfall'] as const;
export type WorldViewMode = (typeof WORLD_VIEW_MODES)[number];

export const terrainProfileRequestSchema = worldGenerationRequestSchema
  .extend({
    axis: z.enum(['row', 'column']).default('row'),
    index: z.number().int().nonnegative().default(0)
  })
  .refine((value) => value.index < (value.axis === 'row' ? value.height : value.width), {
    message: 'index must be inside the world grid for the chosen axis'
  });

export const terrainProfilePointSchema = z.object({
  position: z.number().int().nonnegative(),
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  elevationM: z.number(),
  temperatureC: z.number(),
  rainfallMm: z.number().nonnegative(),
  biome: z.string(),
  isRiver: z.boolean(),
  isCoast: z.boolean()
});

export const terrainProfileSchema = z.object({
  seed: z.string(),
  name: z.string(),
  hash: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  axis: z.enum(['row', 'column']),
  index: z.number().int().nonnegative(),
  points: z.array(terrainProfilePointSchema).min(1),
  minElevationM: z.number(),
  maxElevationM: z.number(),
  totalReliefM: z.number().nonnegative(),
  landShare: z.number().min(0).max(100),
  biomeSequence: z.array(z.string())
});

export const civilizationRequestSchema = worldGenerationRequestSchema.extend({
  eras: z.number().int().min(2).max(12).default(8)
});

export const civilizationSettlementStateSchema = z.object({
  id: z.string(),
  name: z.string(),
  x: z.number().int(),
  y: z.number().int(),
  kind: z.enum(['harbor', 'river_town', 'highland']),
  population: z.number().int().nonnegative(),
  capacity: z.number().int().nonnegative(),
  radius: z.number().nonnegative(),
  controlledCells: z.number().int().nonnegative()
});

export const civilizationEraSchema = z.object({
  era: z.number().int().nonnegative(),
  label: z.string(),
  totalPopulation: z.number().int().nonnegative(),
  dominant: z.string().nullable(),
  expansionCells: z.number().int().nonnegative(),
  /** Settlement index per grid cell (row-major), or -1 for unclaimed land and water. */
  territory: z.array(z.number().int()),
  settlements: z.array(civilizationSettlementStateSchema)
});

export const civilizationHistorySchema = z.object({
  seed: z.string(),
  name: z.string(),
  hash: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  eras: z.array(civilizationEraSchema).min(2),
  peakPopulation: z.number().int().nonnegative(),
  growthPercent: z.number()
});

export const worldExportRequestSchema = worldGenerationRequestSchema.extend({
  view: z.enum(WORLD_VIEW_MODES).default('biome')
});

export const worldExportSchema = z.object({
  seed: z.string(),
  name: z.string(),
  hash: z.string(),
  view: z.enum(WORLD_VIEW_MODES),
  jsonFilename: z.string().min(1),
  svgFilename: z.string().min(1),
  csvFilename: z.string().min(1),
  world: generatedWorldSchema,
  svg: z.string().min(1),
  csv: z.string().min(1)
});

export const simulationResultSchema = z.object({
  id: z.string().uuid(),
  action: z.string(),
  actionLabel: z.string(),
  targetId: z.string(),
  seed: z.string().optional(),
  targetName: z.string(),
  impactScore: z.number().min(0).max(100),
  affected: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: z.string(),
      severity: z.enum(['low', 'medium', 'high', 'critical'])
    })
  ),
  timeline: z.array(
    z.object({
      hour: z.number().int().min(0),
      availability: z.number().min(0).max(100),
      load: z.number().min(0).max(100),
      risk: z.number().min(0).max(100)
    })
  ),
  recommendations: z.array(z.string()),
  createdAt: z.string()
});

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1).max(600),
  conversationId: z.string().uuid().optional(),
  model: z.string().max(60).default('cartographer-1')
});

export const chatActionSchema = z.object({
  type: z.enum(['focus_entity', 'open_page', 'run_simulation', 'answer']),
  label: z.string(),
  params: z.record(z.unknown()).default({})
});

export const chatResponseSchema = z.object({
  message: z.string(),
  conversationId: z.string().uuid(),
  actions: z.array(chatActionSchema),
  metadata: z.object({
    model: z.string(),
    tokensUsed: z.number().int().nonnegative(),
    latencyMs: z.number().int().nonnegative()
  })
});

export const shareLinkSchema = z.object({
  entityId: z.string().min(1).optional(),
  category: z.enum(CATEGORIES).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.number().int().min(1).optional(),
  /** A shareable world: the generator request, not catalog filters. */
  world: worldGenerationRequestSchema.optional()
});

export const analyticsSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  byStatus: z.record(z.number().int().nonnegative()),
  byCategory: z.record(z.number().int().nonnegative()),
  averageRisk: z.number().min(0).max(100),
  topRisks: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: z.string(),
      risk: z.number().min(0).max(100)
    })
  )
});

export type CatalogQuery = z.infer<typeof catalogQuerySchema>;
export type EntityDetail = z.infer<typeof entityDetailSchema>;
export type SimulationRequest = z.infer<typeof simulationRequestSchema>;
export type WorldGenerationRequest = z.infer<typeof worldGenerationRequestSchema>;
export type GeneratedWorld = z.infer<typeof generatedWorldSchema>;
export type TerrainProfileRequest = z.infer<typeof terrainProfileRequestSchema>;
export type TerrainProfile = z.infer<typeof terrainProfileSchema>;
export type TerrainProfilePoint = z.infer<typeof terrainProfilePointSchema>;
export type CivilizationRequest = z.infer<typeof civilizationRequestSchema>;
export type CivilizationHistory = z.infer<typeof civilizationHistorySchema>;
export type CivilizationEra = z.infer<typeof civilizationEraSchema>;
export type CivilizationSettlementState = z.infer<typeof civilizationSettlementStateSchema>;
export type WorldExportRequest = z.infer<typeof worldExportRequestSchema>;
export type WorldExport = z.infer<typeof worldExportSchema>;
export type SimulationResult = z.infer<typeof simulationResultSchema>;
export type ChatRequest = z.infer<typeof chatRequestSchema>;
export type ChatResponse = z.infer<typeof chatResponseSchema>;
export type ShareLink = z.infer<typeof shareLinkSchema>;
export type AnalyticsSummary = z.infer<typeof analyticsSummarySchema>;

/* -------------------------------------------------------------------------- */
/* Auth                                                                        */
/* -------------------------------------------------------------------------- */

/** A Firebase ID token is a JWT; bound its size before any parsing. */
export const googleSignInSchema = z.object({
  idToken: z.string().trim().min(20).max(10_000)
});

export const sessionUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  displayName: z.string().min(1).max(120),
  createdAt: z.string()
});

/** The payload every auth endpoint returns for a signed-in caller. */
export const authSessionSchema = z.object({
  user: sessionUserSchema
});

export type GoogleSignIn = z.infer<typeof googleSignInSchema>;
export type SessionUser = z.infer<typeof sessionUserSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
