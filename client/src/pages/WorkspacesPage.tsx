import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Download, FolderPlus, Pencil, Save, Sparkles, Trash2, X } from 'lucide-react';

import { apiDelete, apiGet, apiPatch, apiPost } from '../lib/api';
import { downloadJson, timeAgo } from '../lib/format';
import { useToast } from '../components/Toast';
import { ErrorNote, Panel, SectionHeading, Spinner } from '../components/ui';

type SavedRun = { id: string; scenario: string; result: unknown; createdAt: string };
type WorldProject = { id: string; name: string; seed: string; notes: string; createdAt: string; updatedAt: string; runs: SavedRun[] };
type ProjectDraft = { name: string; seed: string; notes: string };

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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProjectDraft>({ name: '', seed: '', notes: '' });
  const { addToast } = useToast();
  const client = useQueryClient();
  const projects = useQuery({ queryKey: ['workspaces'], queryFn: () => apiGet<{ projects: WorldProject[] }>('/workspaces') });

  const create = useMutation({
    mutationFn: () => apiPost<{ project: WorldProject }>('/workspaces', { name, seed, notes }),
    onSuccess: () => { setName(''); setSeed(''); setNotes(''); void client.invalidateQueries({ queryKey: ['workspaces'] }); addToast({ type: 'success', title: 'World project created' }); },
    onError: (error: Error) => addToast({ type: 'error', title: 'Could not create project', message: error.message })
  });

  const update = useMutation({
    mutationFn: (input: { id: string; patch: ProjectDraft }) => apiPatch<{ project: WorldProject }>(`/workspaces/${encodeURIComponent(input.id)}`, input.patch),
    onSuccess: () => { setEditingId(null); void client.invalidateQueries({ queryKey: ['workspaces'] }); addToast({ type: 'success', title: 'World project updated' }); },
    onError: (error: Error) => addToast({ type: 'error', title: 'Could not update project', message: error.message })
  });

  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/workspaces/${encodeURIComponent(id)}`),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['workspaces'] }); addToast({ type: 'success', title: 'Project deleted' }); },
    onError: (error: Error) => addToast({ type: 'error', title: 'Could not delete project', message: error.message })
  });

  const removeRun = useMutation({
    mutationFn: (input: { projectId: string; runId: string }) =>
      apiDelete(`/workspaces/${encodeURIComponent(input.projectId)}/runs/${encodeURIComponent(input.runId)}`),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['workspaces'] }); addToast({ type: 'success', title: 'Scenario run deleted' }); },
    onError: (error: Error) => addToast({ type: 'error', title: 'Could not delete run', message: error.message })
  });

  function startEditing(project: WorldProject) {
    setEditingId(project.id);
    setDraft({ name: project.name, seed: project.seed, notes: project.notes });
  }

  return <div className="space-y-5">
    <SectionHeading eyebrow="Persistent work" title="World projects" description="Keep a named world seed, design notes, and its scenario runs together. Saved projects live on this server installation and can be reopened after a restart." actions={<Link className="btn text-xs" to="/simulator">Open simulator <ArrowRight className="h-3.5 w-3.5" /></Link>} />
    <Panel title="Create a world project" description="The seed is the reproducible identity for the generated world. Notes capture the design goal or constraints.">
      <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); create.mutate(); }}>
        <label className="label">Project name<input className="input mt-1" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Archipelago climate study" /></label>
        <label className="label">Project scenario seed<input className="input mt-1" required maxLength={120} value={seed} onChange={(event) => setSeed(event.target.value)} placeholder="A reproducible seed" /></label>
        <label className="label md:col-span-2">Design notes<textarea className="input mt-1 min-h-20" maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="What are you trying to create or compare?" /></label>
        <div className="md:col-span-2"><button className="btn btn-primary" disabled={create.isPending || !name.trim() || !seed.trim()}><FolderPlus className="h-4 w-4" />{create.isPending ? 'Creating…' : 'Create project'}</button>{create.isError ? <ErrorNote message={(create.error as Error).message} /> : null}</div>
      </form>
    </Panel>
    {projects.isPending ? <Panel><Spinner label="Loading saved worlds…" /></Panel> : projects.isError ? <ErrorNote message={(projects.error as Error).message} onRetry={() => void projects.refetch()} /> : projects.data?.projects.length ? <div className="space-y-3">{projects.data.projects.map((project) => <Panel
      key={project.id}
      title={project.name}
      description={`Seed: ${project.seed} · ${project.runs.length} run${project.runs.length === 1 ? '' : 's'} · updated ${timeAgo(project.updatedAt)}`}
      actions={editingId === project.id ? <div className="flex gap-1.5">
        <button type="button" className="btn btn-primary text-xs" disabled={update.isPending || !draft.name.trim() || !draft.seed.trim()} onClick={() => update.mutate({ id: project.id, patch: draft })}><Save className="h-3.5 w-3.5" />{update.isPending ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn text-xs" onClick={() => setEditingId(null)}><X className="h-3.5 w-3.5" />Cancel</button>
      </div> : <div className="flex gap-1.5">
        <Link className="btn text-xs" to={`/generator?project=${encodeURIComponent(project.id)}`} title="Open this project's seed in the generator"><Sparkles className="h-3.5 w-3.5" />Generate</Link>
        <button type="button" className="btn btn-ghost px-2" aria-label={`Edit ${project.name}`} title="Edit name, seed, or notes" onClick={() => startEditing(project)}><Pencil className="h-4 w-4" /></button>
        <button type="button" className="btn btn-ghost px-2" aria-label={`Delete ${project.name}`} title="Delete project and its runs" onClick={() => { if (window.confirm(`Delete “${project.name}” and all saved runs?`)) remove.mutate(project.id); }}><Trash2 className="h-4 w-4" /></button>
      </div>}
    >
      {editingId === project.id ? <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); update.mutate({ id: project.id, patch: draft }); }}>
        <label className="label">Project name<input className="input mt-1" required maxLength={100} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} /></label>
        <label className="label">Scenario seed<input className="input mt-1 font-mono" required maxLength={120} value={draft.seed} onChange={(event) => setDraft((current) => ({ ...current, seed: event.target.value }))} /></label>
        <label className="label md:col-span-2">Design notes<textarea className="input mt-1 min-h-20" maxLength={2000} value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} /></label>
        {update.isError ? <div className="md:col-span-2"><ErrorNote message={(update.error as Error).message} /></div> : null}
      </form> : project.notes ? <p className="mb-3 text-sm text-ink-muted">{project.notes}</p> : null}
      {project.runs.length ? <ul className="space-y-2">{project.runs.map((run) => <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-sunken/50 px-3 py-2">
        <span className="min-w-0 text-sm text-ink"><span className="block truncate">{run.scenario}</span><span className="text-xs text-ink-faint">{timeAgo(run.createdAt)}</span></span>
        <span className="flex items-center gap-1.5">
          {seedOf(run.result) ? <Link className="btn btn-ghost px-2 text-xs" to={`/generator?seed=${encodeURIComponent(seedOf(run.result) ?? '')}`} title="Reuse this run's seed in the generator"><Sparkles className="h-3.5 w-3.5" />Reuse seed</Link> : null}
          <button type="button" className="btn btn-ghost px-2" aria-label={`Export ${run.scenario}`} onClick={() => downloadJson(`${project.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${run.id}.json`, run.result)}><Download className="h-3.5 w-3.5" /></button>
          <button type="button" className="btn btn-ghost px-2 text-rose-200" aria-label={`Delete ${run.scenario}`} title="Delete this saved run" onClick={() => { if (window.confirm(`Delete “${run.scenario}” from ${project.name}?`)) removeRun.mutate({ projectId: project.id, runId: run.id }); }}><Trash2 className="h-3.5 w-3.5" /></button>
        </span>
      </li>)}</ul> : <p className="text-sm text-ink-faint">No scenario runs saved yet. Choose this project in the simulator after running an intervention.</p>}
    </Panel>)}</div> : <Panel><p className="py-5 text-center text-sm text-ink-muted">No saved worlds yet. Create a project to preserve its seed, design brief, and future runs.</p></Panel>}
  </div>;
}
