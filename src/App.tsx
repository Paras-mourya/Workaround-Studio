import React, { useState } from 'react';
import {
  Blocks,
  Flame,
  KeyRound,
  TerminalSquare,
} from 'lucide-react';
import { ApiLabView } from './components/ApiLabView.tsx';
import { ArchitectureView } from './components/ArchitectureView.tsx';
import { AuthSecurityView } from './components/AuthSecurityView.tsx';
import { FeedView } from './components/FeedView.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';

type WorkspaceTab = 'feed' | 'auth' | 'api-lab' | 'architecture';

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'feed',
    label: 'Live Feed',
    breadcrumb: 'Threadline / Live Feed',
    icon: Flame,
  },
  {
    id: 'auth',
    label: 'Auth & Sessions',
    breadcrumb: 'Threadline / Auth Module & Security',
    icon: KeyRound,
  },
  {
    id: 'api-lab',
    label: 'API & Error Lab',
    breadcrumb: 'Threadline / REST & RFC 7807 Lab',
    icon: TerminalSquare,
  },
  {
    id: 'architecture',
    label: 'DDD Architecture',
    breadcrumb: 'Threadline / Modular Monolith Blueprint',
    icon: Blocks,
  },
];

function WorkbenchShell() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('feed');

  const activeNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Sidebar Navigation (252px desktop) */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white">
        <div className="flex h-14 items-center px-5 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Threadline Core
          </button>
        </div>

        <nav className="flex lg:flex-col gap-1 overflow-x-auto p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block border-t border-slate-100 p-5 text-xs text-slate-500 space-y-2">
          <p className="font-semibold text-slate-700">Backend Stack</p>
          <p className="leading-relaxed">
            NestJS Modular Monolith · Domain-Driven Design · PostgreSQL &amp; Drizzle ORM ·
            RFC 7807 Central Errors
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-6 border-b border-slate-200 bg-white/95 backdrop-blur px-6">
          <span className="text-sm font-medium text-slate-600 truncate">
            {activeNav.breadcrumb}
          </span>

          <div className="flex items-center gap-4 shrink-0">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('auth')}
                  className="hidden sm:inline text-xs font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  u/{user.username} · {user.role}
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('auth')}
                className="rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-6 lg:p-8">
          {activeTab === 'feed' && (
            <FeedView onOpenAuth={() => setActiveTab('auth')} />
          )}
          {activeTab === 'auth' && <AuthSecurityView />}
          {activeTab === 'api-lab' && <ApiLabView />}
          {activeTab === 'architecture' && <ArchitectureView />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkbenchShell />
    </AuthProvider>
  );
}
