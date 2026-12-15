import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Download, FolderPlus, Pencil, Save, Sparkles, Trash2, X } from 'lucide-react';

import { ConfirmDialog, EmptyState, ErrorNote, Field, Panel, SectionHeading, Spinner } from '../components/ui';
import { useToast } from '../components/Toast';
import { apiDelete, apiGet, apiPatch, apiPost } from '../lib/api';
import { downloadJson, timeAgo } from '../lib/format';

type SavedRun = { id: string; scenario: string; result: unknown; createdAt: string };
type WorldProject = { id: string; name: string; seed: string; notes: string; createdAt: string; updatedAt: string; runs: SavedRun[] };
type ProjectDraft = { name: string; seed: string; notes: string };
type PendingDelete = { kind: 'project'; project: WorldProject } | { kind: 'run'; project: WorldProject; run: SavedRun };

function seedOf(result: unknown): string | null {
  if (typeof result === 'object' && result !== null && 'seed' in result && typeof (result as { seed: unknown }).seed === 'string') {
    return (result as { seed: string }).seed;
  }
  return null;
}

export function WorkspacesPage() {
  const [name, setName] = useState('');
  const [seed, setSeed] = useState('');
  const [notes, setNotes] = useState('');
  const [createAttempted, setCreateAttempted] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProjectDraft>({ name: '', seed: '', notes: '' });
  const [editAttempted, setEditAttempted] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const { addToast } = useToast();
  const client = useQueryClient();
  const projects = useQuery({ queryKey: ['workspaces'], queryFn: () => apiGet<{ projects: WorldProject[] }>('/workspaces') });

  const createError = !name.trim() ? 'Project name is required.' : !seed.trim() ? 'Scenario seed is required.' : undefined;
  const editError = !draft.name.trim() ? 'Project name is required.' : !draft.seed.trim() ? 'Scenario seed is required.' : undefined;

  const create = useMutation({
    mutationFn: () => apiPost<{ project: WorldProject }>('/workspaces', { name: name.trim(), seed: seed.trim(), notes: notes.trim() }),
    onSuccess: () => {
      setName('');
      setSeed('');
      setNotes('');
      setCreateAttempted(false);
      void client.invalidateQueries({ queryKey: ['workspaces'] });
      addToast({ type: 'success', title: 'World project created' });
    },
    onError: (error: Error) => addToast({ type: 'error', title: 'Could not create project', message: error.message })
  });

  const update = useMutation({
    mutationFn: (input: { id: string; patch: ProjectDraft }) =>
      apiPatch<{ project: WorldProject }>(`/workspaces/${encodeURIComponent(input.id)}`, {
        name: input.patch.name.trim(),
        seed: input.patch.seed.trim(),
        notes: input.patch.notes.trim()
      }),
    onSuccess: () => {
      setEditingId(null);
      setEditAttempted(false);
      void client.invalidateQueries({ queryKey: ['workspaces'] });
      addToast({ type: 'success', title: 'World project updated' });
    },
    onError: (error: Error) => addToast({ type: 'error', title: 'Could not update project', message: error.message })
  });

  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/workspaces/${encodeURIComponent(id)}`),
    onSuccess: () => {
      setPendingDelete(null);
      void client.invalidateQueries({ queryKey: ['workspaces'] });
      addToast({ type: 'success', title: 'Project deleted' });
    },
    onError: (error: Error) => addToast({ type: 'error', title: 'Could not delete project', message: error.message })
  });

  const removeRun = useMutation({
    mutationFn: (input: { projectId: string; runId: string }) =>
      apiDelete(`/workspaces/${encodeURIComponent(input.projectId)}/runs/${encodeURIComponent(input.runId)}`),
    onSuccess: () => {
      setPendingDelete(null);
      void client.invalidateQueries({ queryKey: ['workspaces'] });
      addToast({ type: 'success', title: 'Scenario run deleted' });
    },
    onError: (error: Error) => addToast({ type: 'error', title: 'Could not delete run', message: error.message })
  });

  function startEditing(project: WorldProject) {
    setEditingId(project.id);
    setEditAttempted(false);
    setDraft({ name: project.name, seed: project.seed, notes: project.notes });
  }

  function submitCreate() {
    setCreateAttempted(true);
    if (createError) return;
    create.mutate();
  }

  function submitEdit(id: string) {
    setEditAttempted(true);
    if (editError) return;
    update.mutate({ id, patch: draft });
  }

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Persistent work"
        title="World projects"
        description="Keep a named world seed, design notes, and its scenario runs together. Saved projects live on this server installation and can be reopened after a restart."
        actions={
          <Link className="btn text-xs" to="/simulator">
            Open simulator <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <Panel title="Create a world project" description="The seed is the reproducible identity for the generated world. Notes capture the design goal or constraints.">
        <form
          className="grid gap-3 md:grid-cols-2"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submitCreate();
          }}
        >
          <Field
            id="project-name"
            label="Project name"
            error={createAttempted && !name.trim() ? 'Project name is required.' : undefined}
          >
            <input
              id="project-name"
              className="input"
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Archipelago climate study"
              aria-invalid={createAttempted && !name.trim() ? true : undefined}
              aria-describedby={createAttempted && !name.trim() ? 'project-name-error' : undefined}
            />
          </Field>
          <Field
            id="project-seed"
            label="Project scenario seed"
            error={createAttempted && !seed.trim() ? 'Scenario seed is required.' : undefined}
          >
            <input
              id="project-seed"
              className="input font-mono"
              maxLength={120}
              value={seed}
              onChange={(event) => setSeed(event.target.value)}
              placeholder="A reproducible seed"
              aria-invalid={createAttempted && !seed.trim() ? true : undefined}
              aria-describedby={createAttempted && !seed.trim() ? 'project-seed-error' : undefined}
            />
          </Field>
          <Field id="project-notes" label="Design notes" hint={`${notes.length}/2000 characters`} className="md:col-span-2">
            <textarea
              id="project-notes"
              className="textarea min-h-20"
              maxLength={2000}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="What are you trying to create or compare?"
            />
          </Field>
          <div className="md:col-span-2">
            <button type="submit" className="btn btn-primary" disabled={create.isPending}>
              <FolderPlus className="h-4 w-4" />
              {create.isPending ? 'Creating…' : 'Create project'}
            </button>
            {create.isError ? (
              <div className="mt-3">
                <ErrorNote message={(create.error as Error).message} onRetry={() => create.mutate()} />
              </div>
            ) : null}
          </div>
        </form>
      </Panel>

      {projects.isPending ? (
        <Panel>
          <Spinner label="Loading saved worlds…" />
        </Panel>
      ) : projects.isError ? (
        <ErrorNote message={(projects.error as Error).message} onRetry={() => void projects.refetch()} />
      ) : projects.data?.projects.length ? (
        <div className="space-y-3">
          {projects.data.projects.map((project) => (
            <Panel
              key={project.id}
              title={project.name}
              description={`Seed: ${project.seed} · ${project.runs.length} run${project.runs.length === 1 ? '' : 's'} · updated ${timeAgo(project.updatedAt)}`}
              actions={
                editingId === project.id ? (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      className="btn btn-primary text-xs"
                      disabled={update.isPending}
                      onClick={() => submitEdit(project.id)}
                    >
                      <Save className="h-3.5 w-3.5" />
                      {update.isPending ? 'Saving…' : 'Save'}
                    </button>
                    <button type="button" className="btn text-xs" onClick={() => setEditingId(null)}>
                      <X className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-1.5">
                    <Link
                      className="btn text-xs"
                      to={`/generator?project=${encodeURIComponent(project.id)}`}
                      title="Open this project's seed in the generator"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Generate
                    </Link>
                    <button
                      type="button"
                      className="btn btn-ghost px-2"
                      aria-label={`Edit ${project.name}`}
                      title="Edit name, seed, or notes"
                      onClick={() => startEditing(project)}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost px-2 hover:text-danger"
                      aria-label={`Delete ${project.name}`}
                      title="Delete project and its runs"
                      onClick={() => setPendingDelete({ kind: 'project', project })}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )
              }
            >
              {editingId === project.id ? (
                <form
                  className="grid gap-3 md:grid-cols-2"
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitEdit(project.id);
                  }}
                >
                  <Field
                    id={`edit-name-${project.id}`}
                    label="Project name"
                    error={editAttempted && !draft.name.trim() ? 'Project name is required.' : undefined}
                  >
                    <input
                      id={`edit-name-${project.id}`}
                      className="input"
                      maxLength={100}
                      value={draft.name}
                      onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                      aria-invalid={editAttempted && !draft.name.trim() ? true : undefined}
                    />
                  </Field>
                  <Field
                    id={`edit-seed-${project.id}`}
                    label="Scenario seed"
                    error={editAttempted && !draft.seed.trim() ? 'Scenario seed is required.' : undefined}
                  >
                    <input
                      id={`edit-seed-${project.id}`}
                      className="input font-mono"
                      maxLength={120}
                      value={draft.seed}
                      onChange={(event) => setDraft((current) => ({ ...current, seed: event.target.value }))}
                      aria-invalid={editAttempted && !draft.seed.trim() ? true : undefined}
                    />
                  </Field>
                  <Field id={`edit-notes-${project.id}`} label="Design notes" className="md:col-span-2">
                    <textarea
                      id={`edit-notes-${project.id}`}
                      className="textarea min-h-20"
                      maxLength={2000}
                      value={draft.notes}
                      onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
                    />
                  </Field>
                  {update.isError ? (
                    <div className="md:col-span-2">
                      <ErrorNote message={(update.error as Error).message} />
                    </div>
                  ) : null}
                </form>
              ) : project.notes ? (
                <p className="mb-3 text-sm text-ink-muted">{project.notes}</p>
              ) : null}

              {project.runs.length ? (
                <ul className="space-y-2">
                  {project.runs.map((run) => (
                    <li
                      key={run.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-sunken px-3 py-2"
                    >
                      <span className="min-w-0 text-sm text-ink">
                        <span className="block truncate">{run.scenario}</span>
                        <span className="text-xs text-ink-faint">{timeAgo(run.createdAt)}</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        {seedOf(run.result) ? (
                          <Link
                            className="btn btn-ghost px-2 text-xs"
                            to={`/generator?seed=${encodeURIComponent(seedOf(run.result) ?? '')}`}
                            title="Reuse this run's seed in the generator"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            Reuse seed
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-ghost px-2"
                          aria-label={`Export ${run.scenario}`}
                          title="Export run JSON"
                          onClick={() =>
                            downloadJson(`${project.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${run.id}.json`, run.result)
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost px-2 hover:text-danger"
                          aria-label={`Delete ${run.scenario}`}
                          title="Delete this saved run"
                          onClick={() => setPendingDelete({ kind: 'run', project, run })}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-dashed border-line px-3 py-5 text-center text-xs text-ink-faint">
                  No scenario runs saved yet. Choose this project in the simulator after running an intervention.
                </p>
              )}
            </Panel>
          ))}
        </div>
      ) : (
        <Panel>
          <EmptyState
            title="No saved worlds yet"
            description="Create a project to preserve its seed, design brief, and future runs."
          />
        </Panel>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={pendingDelete?.kind === 'project' ? `Delete “${pendingDelete.project.name}”?` : `Delete “${pendingDelete?.run.scenario}”?`}
        description={
          pendingDelete?.kind === 'project'
            ? `This removes the project and its ${pendingDelete.project.runs.length} saved run${pendingDelete.project.runs.length === 1 ? '' : 's'}. This cannot be undone.`
            : `This removes the saved run from “${pendingDelete?.project.name}”. This cannot be undone.`
        }
        confirmLabel={pendingDelete?.kind === 'project' ? 'Delete project' : 'Delete run'}
        pending={remove.isPending || removeRun.isPending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === 'project') remove.mutate(pendingDelete.project.id);
          else removeRun.mutate({ projectId: pendingDelete.project.id, runId: pendingDelete.run.id });
        }}
      />
    </div>
  );
}
