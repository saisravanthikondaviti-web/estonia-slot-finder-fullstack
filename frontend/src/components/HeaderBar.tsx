import React from 'react';
import {
  Activity,
  ExternalLink,
  PauseCircle,
  Server,
  ShieldAlert,
  ShieldCheck,
  StopCircle,
} from 'lucide-react';
import { MonitoringStatus } from '../types/slotFinder';

interface HeaderBarProps {
  status: MonitoringStatus;
  backendConnected: boolean;
  postgresConnected: boolean;
  onOpenGateModal: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  status,
  backendConnected,
  postgresConnected,
  onOpenGateModal,
}) => {
  const statusBadge = {
    ACTIVE: {
      label: 'ACTIVE MONITORING',
      classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      icon: <Activity className="w-3.5 h-3.5 animate-pulse" />,
    },
    PAUSED: {
      label: 'PAUSED',
      classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      icon: <PauseCircle className="w-3.5 h-3.5" />,
    },
    BACKOFF: {
      label: 'SAFEGUARD BACKOFF',
      classes: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      icon: <ShieldAlert className="w-3.5 h-3.5" />,
    },
    STOPPED: {
      label: 'STOPPED',
      classes: 'bg-zinc-800 text-zinc-400 border-zinc-700',
      icon: <StopCircle className="w-3.5 h-3.5" />,
    },
  }[status];

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0a0a0c]/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {/* Estonian Flag Minimal Emblem */}
          <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/15 shadow-lg flex flex-col">
            <div className="h-1/3 bg-[#0072CE]" />
            <div className="h-1/3 bg-[#111114]" />
            <div className="h-1/3 bg-white" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg font-semibold tracking-tight text-white">
                Estonia Slot Finder
              </h1>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/5 text-zinc-400 border border-white/10">
                v1.0 MVP
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Compliant Consular Availability Monitor & Human-Confirmed Booking Assistant
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* API & DB Connection Telemetry */}
          <div
            title={
              backendConnected
                ? postgresConnected
                  ? 'Connected to Express API + PostgreSQL'
                  : 'Connected to Express API (In-Memory Fallback Mode)'
                : 'Standalone Browser Fallback Mode'
            }
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/10 text-xs text-zinc-300"
          >
            <Server className="w-3.5 h-3.5 text-[#0072CE]" />
            <span>{backendConnected ? (postgresConnected ? 'API + PG' : 'API + Mem') : 'Local Mode'}</span>
          </div>

          {/* Phase 0 Discovery Gate Pill */}
          <button
            onClick={onOpenGateModal}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0072CE]/15 hover:bg-[#0072CE]/25 border border-[#0072CE]/35 text-xs font-medium text-sky-300 transition"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Phase 0 Gate: Compliant</span>
          </button>

          {/* Live Worker Status Pill */}
          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono font-medium ${statusBadge.classes}`}
          >
            {statusBadge.icon}
            <span>{statusBadge.label}</span>
          </div>

          {/* Direct Official Portal Handoff */}
          <a
            href="https://broneering.mfa.ee/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0072CE] hover:bg-[#0060b0] text-white text-xs font-medium shadow-md shadow-[#0072CE]/25 transition"
          >
            <span>Open MFA Portal</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </header>
  );
};
