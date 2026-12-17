import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Command,
  FlaskConical,
  FolderKanban,
  Github,
  Globe2,
  LayoutDashboard,
  Menu,
  Settings as SettingsIcon,
  Sparkles,
  WandSparkles,
  X
} from 'lucide-react';

import { NAV_ITEMS, PRODUCT } from '@neuralcartographer/shared';

import { apiGet } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx } from '../lib/format';
import type { VersionResponse } from '../lib/types';
import { useAppStore } from '../store/appStore';
import { CommandPalette } from './CommandPalette';

const ICONS = {
  overview: LayoutDashboard,
  catalog: Globe2,
  simulator: FlaskConical,
  generator: WandSparkles,
  projects: FolderKanban,
  assistant: Sparkles,
  settings: SettingsIcon
} as const;

const PATH_TITLES: Record<string, string> = {
  '/': 'Overview',
  '/catalog': 'World catalogue',
  '/generator': 'Procedural world generator',
  '/simulator': 'Simulation lab',
  '/workspaces': 'World projects',
  '/assistant': 'World architect',
  '/settings': 'Workspace settings'
};

/** Signed-out visitors get a sign-in link; signed-in ones see who they are. */
function AccountControl() {
  const { user, loading, signOut } = useAuth();
  if (loading) return null;

  if (!user) {
    return (
      <Link to="/sign-in" className="btn px-2.5 text-xs">
        Sign in
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <span className="hidden max-w-40 truncate text-xs text-ink-muted md:block" title={user.email}>
        {user.displayName}
      </span>
      <button
        type="button"
        className="btn btn-ghost px-2 text-xs"
        onClick={() => void signOut()}
        title={`Sign out ${user.email}`}
      >
        Sign out
      </button>
    </div>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const location = useLocation();
  const density = useAppStore((state) => state.density);
  const setDensity = useAppStore((state) => state.setDensity);
  const reduceMotion = useAppStore((state) => state.reduceMotion);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const version = useQuery({
    queryKey: ['version'],
    queryFn: () => apiGet<VersionResponse>('/version'),
    staleTime: 5 * 60_000,
    retry: 1
  });

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    mobileCloseRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !mobileNavRef.current) return;
      const focusable = mobileNavRef.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)');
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
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
      menuButtonRef.current?.focus();
    };
  }, [mobileOpen]);

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = String(reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (event.key === '/' && !paletteOpen) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [paletteOpen]);

  const online = version.isSuccess;
  const pageTitle = PATH_TITLES[location.pathname] ?? 'NeuralCartographer';

  useEffect(() => {
    document.title = `${pageTitle} · ${PRODUCT.name}`;
  }, [pageTitle]);

  return (
    <div className="min-h-screen text-ink">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>

      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-surface-sunken lg:flex',
          collapsed ? 'w-[76px]' : 'w-64'
        )}
      >
        <div className={cx('flex h-16 items-center gap-2.5 border-b border-line px-4', collapsed && 'justify-center px-2')}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-500">
            <Globe2 className="h-5 w-5 text-on-brand" aria-hidden="true" />
          </div>
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-ink">{PRODUCT.name}</p>
              <p className="truncate font-mono text-2xs uppercase tracking-[0.14em] text-ink-faint">World engine</p>
            </div>
          ) : null}
        </div>

        <nav aria-label="Main navigation" className="flex flex-1 flex-col gap-1 overflow-y-auto p-2.5">
          {NAV_ITEMS.map((item) => {
            const Icon = ICONS[item.icon as keyof typeof ICONS] ?? Globe2;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cx(
                    'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    collapsed && 'justify-center px-2',
                    isActive ? 'bg-brand-500/10 text-brand-200' : 'text-ink-muted hover:bg-white/5 hover:text-ink'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? <span className="absolute left-0 h-5 w-0.5 rounded-full bg-brand-400" aria-hidden="true" /> : null}
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {!collapsed ? <span>{item.label}</span> : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {!collapsed ? (
          <div className="border-t border-line p-3">
            <div className="rounded-lg border border-line bg-surface p-3">
              <div className="flex items-center justify-between">
                <span className="text-2xs font-semibold uppercase tracking-[0.12em] text-ink-faint">Engine</span>
                <span className={cx('inline-flex items-center gap-1 text-2xs font-semibold', online ? 'text-positive' : 'text-caution')}>
                  <span className={cx('h-1.5 w-1.5 rounded-full', online ? 'bg-positive' : 'bg-caution')} aria-hidden="true" />
                  {online ? 'online' : 'offline'}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xs text-ink-muted">
                {version.data ? `${version.data.name} v${version.data.version}` : version.isPending ? 'checking API…' : 'API unreachable'}
              </p>
              <p className="mt-0.5 font-mono text-2xs text-ink-faint">deterministic · saved on this server</p>
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-between border-t border-line p-2">
          <a
            href="https://github.com/shivang-jindal/NeuralCartographer"
            target="_blank"
            rel="noreferrer"
            className={cx('btn btn-ghost px-2', collapsed && 'w-full')}
            aria-label="View source on GitHub"
          >
            <Github className="h-4 w-4" aria-hidden="true" />
            {!collapsed ? <span className="text-xs">Source</span> : null}
          </a>
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            className="btn btn-ghost px-2"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-pressed={collapsed}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      <div className={cx('flex min-h-screen flex-col transition-[padding] duration-200', collapsed ? 'lg:pl-[76px]' : 'lg:pl-64')}>
        <header className="sticky top-0 z-30 border-b border-line bg-surface-sunken">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              className="btn btn-ghost px-2 lg:hidden"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
                {PRODUCT.tagline.split('—')[0]?.trim()}
              </p>
              <p className="truncate text-sm font-semibold text-ink">{pageTitle}</p>
            </div>

            <div className="ml-auto flex items-center gap-2">
              <AccountControl />
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="hidden items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink-muted transition-colors hover:border-brand-400/40 hover:text-ink sm:flex"
                aria-label="Open command palette"
              >
                <Command className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Jump to…</span>
                <kbd className="kbd ml-2">Ctrl K</kbd>
              </button>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="btn btn-ghost px-2 sm:hidden"
                aria-label="Open command palette"
              >
                <Command className="h-4 w-4" />
              </button>

              <div className="hidden items-center gap-1 rounded-lg border border-line bg-surface p-0.5 md:flex" role="group" aria-label="Card density">
                {(['comfortable', 'compact'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDensity(mode)}
                    aria-pressed={density === mode}
                    className={cx(
                      'rounded-md px-2 py-1 text-2xs font-semibold uppercase tracking-wide transition-colors',
                      density === mode ? 'bg-brand-500/15 text-brand-200' : 'text-ink-faint hover:text-ink'
                    )}
                  >
                    {mode === 'comfortable' ? 'Comfortable' : 'Compact'}
                  </button>
                ))}
              </div>

              <span
                className={cx(
                  'hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-2xs font-semibold uppercase tracking-wide sm:inline-flex',
                  online ? 'border-positive/25 bg-positive/5 text-positive' : 'border-caution/25 bg-caution/5 text-caution'
                )}
                title={online ? 'API reachable' : version.isPending ? 'Checking API' : 'API not reachable'}
              >
                <Activity className="h-3 w-3" aria-hidden="true" />
                {online ? 'API online' : version.isPending ? 'checking' : 'API offline'}
              </span>
            </div>
          </div>
        </header>

        <main id="main" className="flex-1">
          <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <Outlet />
          </div>
        </main>

        <footer className="border-t border-line px-4 py-4 text-2xs text-ink-faint sm:px-6">
          <div className="mx-auto flex max-w-[1440px] flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span>
              {PRODUCT.name} · {PRODUCT.tagline}
            </span>
            <span className="font-mono">MIT © 2026 Shivang Jindal</span>
          </div>
        </footer>
      </div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-scrim"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          />
          <nav
            ref={mobileNavRef}
            id="mobile-navigation"
            className="absolute inset-y-0 left-0 w-72 max-w-[88vw] overflow-y-auto border-r border-line bg-surface-sunken p-4 shadow-2xl"
            aria-label="Mobile navigation"
            aria-modal="true"
            role="dialog"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500">
                  <Globe2 className="h-4 w-4 text-on-brand" aria-hidden="true" />
                </div>
                <span className="text-sm font-semibold">{PRODUCT.name}</span>
              </div>
              <button
                ref={mobileCloseRef}
                type="button"
                onClick={() => setMobileOpen(false)}
                className="btn btn-ghost px-2"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = ICONS[item.icon as keyof typeof ICONS] ?? Globe2;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      cx(
                        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium',
                        isActive ? 'bg-brand-500/10 text-brand-200' : 'text-ink-muted hover:bg-white/5 hover:text-ink'
                      )
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                );
              })}
            </div>
            <div className="mt-6 rounded-lg border border-line bg-surface p-3 text-xs text-ink-muted">
              <p className="font-semibold text-ink">{PRODUCT.tagline}</p>
              <p className="mt-1">Same seed, same universe — on every machine.</p>
            </div>
          </nav>
        </div>
      ) : null}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
