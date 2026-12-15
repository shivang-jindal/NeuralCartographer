import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CornerDownLeft, Globe2, Search, Sparkles } from 'lucide-react';

import { NAV_ITEMS } from '@neuralcartographer/shared';

import { apiGet, buildQuery } from '../lib/api';
import { cx } from '../lib/format';
import type { CatalogResponse } from '../lib/types';

interface Row {
  id: string;
  kind: 'page' | 'world';
  label: string;
  hint: string;
  path: string;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const navigate = useNavigate();

  const catalog = useQuery({
    queryKey: ['catalog', 'palette'],
    queryFn: () => apiGet<CatalogResponse>(`/catalog${buildQuery({ pageSize: 100, sort: 'name' })}`),
    enabled: open,
    staleTime: 60_000
  });

  const rows = useMemo<Row[]>(() => {
    const needle = query.trim().toLowerCase();
    const pages: Row[] = NAV_ITEMS.map((item) => ({
      id: `page-${item.to}`,
      kind: 'page' as const,
      label: item.label,
      hint: 'Navigate',
      path: item.to
    })).filter((row) => !needle || row.label.toLowerCase().includes(needle));

    const worlds: Row[] = (catalog.data?.items ?? [])
      .filter((entity) => {
        if (!needle) return true;
        return `${entity.name} ${entity.category} ${entity.region} ${entity.tags.join(' ')}`
          .toLowerCase()
          .includes(needle);
      })
      .slice(0, 7)
      .map((entity) => ({
        id: `world-${entity.id}`,
        kind: 'world',
        label: entity.name,
        hint: `${entity.category} · ${entity.region}`,
        path: `/catalog?entity=${encodeURIComponent(entity.id)}`
      }));

    return [...pages, ...worlds];
  }, [catalog.data, query]);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setQuery('');
    setActive(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive((index) => (rows.length ? (index + 1) % rows.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive((index) => (rows.length ? (index - 1 + rows.length) % rows.length : 0));
      } else if (event.key === 'Enter') {
        const row = rows[active];
        if (row) {
          event.preventDefault();
          navigate(row.path);
          onClose();
        }
      } else if (event.key === 'Tab' && cardRef.current) {
        const focusable = cardRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled)');
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, rows, active, navigate, onClose]);

  if (!open) return null;

  const activeId = rows[active] ? `palette-row-${rows[active].id}` : undefined;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default bg-scrim"
        aria-label="Close command palette"
        tabIndex={-1}
        onClick={onClose}
      />
      <div ref={cardRef} className="card relative w-full max-w-xl overflow-hidden shadow-[var(--shadow-pop)]">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 text-brand-300" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search worlds, regions, or pages…"
            aria-label="Search worlds and pages"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={activeId}
            className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-faint"
          />
          <kbd className="kbd">ESC</kbd>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2" id="palette-results">
          {rows.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-ink-muted">No matches. Try a category or region.</p>
          ) : (
            <ul role="listbox" aria-label="Command results" className="space-y-0.5">
              {rows.map((row, index) => (
                <li key={row.id} role="presentation">
                  <button
                    type="button"
                    id={`palette-row-${row.id}`}
                    role="option"
                    aria-selected={index === active}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => {
                      navigate(row.path);
                      onClose();
                    }}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors',
                      index === active ? 'bg-brand-500/10 text-ink' : 'text-ink-muted hover:bg-white/5'
                    )}
                  >
                    <span
                      className={cx(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border',
                        row.kind === 'world'
                          ? 'border-brand-400/30 bg-brand-400/10 text-brand-300'
                          : 'border-line bg-surface-raised text-ink-muted'
                      )}
                    >
                      {row.kind === 'world' ? (
                        <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{row.label}</span>
                      <span className="block truncate text-2xs text-ink-faint">{row.hint}</span>
                    </span>
                    {index === active ? (
                      <CornerDownLeft className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5 opacity-0" aria-hidden="true" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line px-4 py-2 text-2xs text-ink-faint">
          <span>↑ ↓ to move · Enter to open</span>
          <span>{catalog.data ? `${catalog.data.total} worlds indexed` : catalog.isPending ? 'Indexing…' : 'Index unavailable'}</span>
        </div>
      </div>
    </div>
  );
}
