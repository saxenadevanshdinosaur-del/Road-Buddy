import React from 'react';
import { ActiveTab, UserProfile } from '../types';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  user: UserProfile | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'map', label: 'Map & Zones' },
  { id: 'road_limits', label: 'Road Limits' },
  { id: 'logs', label: 'Speed Logs' },
  { id: 'emergency', label: 'Emergency' },
  { id: 'admin', label: 'Admin' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  user,
  authLoading,
  onSignIn,
  onSignOut,
}) => {
  return (
    <header className="sticky top-0 z-40 h-14 bg-[#070B12]/95 backdrop-blur border-b border-[#1E293B] px-4 lg:px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Single wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('cockpit')}
        className="font-display text-lg font-bold tracking-tight text-slate-50 hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        Road Buddy
      </button>

      {/* Zone 2: Concise single-line nav links */}
      <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-cyan-400" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        {authLoading ? (
          <span className="text-xs text-slate-500 whitespace-nowrap">Loading...</span>
        ) : user ? (
          <button
            type="button"
            onClick={onSignOut}
            title={`Signed in as ${user.email}`}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-200 bg-[#0F1725] border border-[#1E293B] hover:border-slate-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user.role === 'admin' ? 'Sign Out (Admin)' : 'Sign Out'}
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-1.5 text-xs font-semibold text-[#070B12] bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign In
          </button>
        )}
      </div>
    </header>
  );
};

export const MobileNavBar: React.FC<{
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
}> = ({ activeTab, onSelectTab }) => (
  <nav
    aria-label="Mobile navigation"
    className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#070B12]/95 backdrop-blur border-t border-[#1E293B] flex items-center justify-around px-1"
  >
    {NAV_ITEMS.map((item) => {
      const isActive = activeTab === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelectTab(item.id)}
          className={`px-2.5 py-2 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            isActive ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {item.label}
        </button>
      );
    })}
  </nav>
);
