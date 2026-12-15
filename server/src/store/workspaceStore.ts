import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

export interface WorldProject {
  id: string;
  name: string;
  seed: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  runs: Array<{ id: string; scenario: string; result: unknown; createdAt: string }>;
}

export interface WorldProjectPatch {
  name?: string;
  seed?: string;
  notes?: string;
}

interface WorkspaceFile { version: 1; projects: WorldProject[] }

const STORE_PATH = process.env.WORKSPACE_FILE ?? fileURLToPath(new URL('../../../.data/workspaces.json', import.meta.url));

function emptyState(): WorkspaceFile {
  return { version: 1, projects: [] };
}

function projectNotFound(): Error {
  return Object.assign(new Error('World project not found'), { statusCode: 404, code: 'PROJECT_NOT_FOUND' });
}

export class WorkspaceStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly path = STORE_PATH, private readonly memory = process.env.NODE_ENV === 'test') {}

  private async read(): Promise<WorkspaceFile> {
    if (this.memory) return this.memoryState;
    try {
      const parsed: unknown = JSON.parse(await readFile(this.path, 'utf8'));
      if (typeof parsed === 'object' && parsed !== null && 'version' in parsed &&
          (parsed as WorkspaceFile).version === 1 && Array.isArray((parsed as WorkspaceFile).projects)) {
        return parsed as WorkspaceFile;
      }
      throw new Error('Workspace file has an unsupported format');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyState();
      throw error;
    }
  }

  private memoryState: WorkspaceFile = emptyState();

  private async write(state: WorkspaceFile): Promise<void> {
    if (this.memory) { this.memoryState = state; return; }
    await mkdir(dirname(this.path), { recursive: true });
    const temp = `${this.path}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    await rename(temp, this.path);
  }

  private async transact<T>(fn: (state: WorkspaceFile) => T): Promise<T> {
    const run = this.queue.then(async () => {
      const state = await this.read();
      const result = fn(state);
      await this.write(state);
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  async list(): Promise<WorldProject[]> {
    await this.queue;
    return (await this.read()).projects;
  }

  async get(projectId: string): Promise<WorldProject> {
    await this.queue;
    const project = (await this.read()).projects.find((item) => item.id === projectId);
    if (!project) throw projectNotFound();
    return project;
  }

  async create(input: { name: string; seed: string; notes: string }): Promise<WorldProject> {
    return this.transact((state) => {
      if (state.projects.length >= 200) throw Object.assign(new Error('This server has reached its 200-project limit.'), { statusCode: 409, code: 'PROJECT_LIMIT_REACHED' });
      const now = new Date().toISOString();
      const project: WorldProject = {
        id: randomUUID(), name: input.name, seed: input.seed, notes: input.notes,
        createdAt: now, updatedAt: now, runs: []
      };
      state.projects.unshift(project);
      return project;
    });
  }

  async update(projectId: string, patch: WorldProjectPatch): Promise<WorldProject> {
    return this.transact((state) => {
      const project = state.projects.find((item) => item.id === projectId);
      if (!project) throw projectNotFound();
      if (patch.name !== undefined) project.name = patch.name;
      if (patch.seed !== undefined) project.seed = patch.seed;
      if (patch.notes !== undefined) project.notes = patch.notes;
      project.updatedAt = new Date().toISOString();
      return project;
    });
  }

  async addRun(projectId: string, scenario: string, result: unknown): Promise<WorldProject> {
    return this.transact((state) => {
      const project = state.projects.find((item) => item.id === projectId);
      if (!project) throw projectNotFound();
      if (project.runs.length >= 250) throw Object.assign(new Error('This project has reached its 250-run limit.'), { statusCode: 409, code: 'RUN_LIMIT_REACHED' });
      const now = new Date().toISOString();
      project.runs.unshift({ id: randomUUID(), scenario, result, createdAt: now });
      project.updatedAt = now;
      return project;
    });
  }

  async removeRun(projectId: string, runId: string): Promise<WorldProject> {
    return this.transact((state) => {
      const project = state.projects.find((item) => item.id === projectId);
      if (!project) throw projectNotFound();
      const index = project.runs.findIndex((run) => run.id === runId);
      if (index < 0) throw Object.assign(new Error('Scenario run not found'), { statusCode: 404, code: 'RUN_NOT_FOUND' });
      project.runs.splice(index, 1);
      project.updatedAt = new Date().toISOString();
      return project;
    });
  }

  async remove(projectId: string): Promise<void> {
    await this.transact((state) => {
      const index = state.projects.findIndex((item) => item.id === projectId);
      if (index < 0) throw projectNotFound();
      state.projects.splice(index, 1);
    });
  }
}

export const workspaceStore = new WorkspaceStore();
