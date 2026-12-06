import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckSquare,
  Clock,
  Download,
  Eye,
  FlaskConical,
  Pause,
  Play,
  RefreshCw,
  Send,
  Shield,
  Sliders,
  Square,
  Trash2,
} from 'lucide-react';
import { HeaderBar } from './components/HeaderBar';
import { ManualObservationModal, PhaseZeroGateModal } from './components/Modals';
import { slotFinderApi } from './services/api';
import {
  AlertRecord,
  ChecklistItem,
  MonitoringProfile,
  ObservationRecord,
} from './types/slotFinder';
import {
  exportObservationsCsv,
  exportObservationsJson,
  sha256Hex,
} from './utils/cryptoAndExport';

const DEFAULT_REPRESENTATIONS = [
  'Estonian Embassy in New Delhi, India',
  'Estonian Embassy in London, United Kingdom',
  'Estonian Embassy in Washington, D.C., USA',
  'Estonian Embassy in Ankara, Turkey',
  'Estonian Embassy in Abu Dhabi, UAE',
];

const DEFAULT_SERVICES = [
  'Long-stay D-visa application',
  'Schengen C-visa (Consular representation)',
  'Digital Nomad Visa (D-visa)',
  'Estonian e-Residency digital ID card pickup',
  'Passport / ID-card renewal (Estonian citizens)',
];

const INITIAL_CHECKLIST: ChecklistItem[] = [
  {
    id: 'chk-1',
    label: 'Confirm exact diplomatic representation & visa category',
    hint: 'Verify whether your jurisdiction routes via broneering.mfa.ee or an external VFS center.',
    checked: true,
  },
  {
    id: 'chk-2',
    label: 'Keep passport bio-page & D-visa application number ready offline',
    hint: 'Never paste passport numbers, passwords, or OTPs into this monitoring dashboard (FR-13).',
    checked: false,
  },
  {
    id: 'chk-3',
    label: 'Verify email & mobile SMS access for official MFA OTP code',
    hint: 'Official portal requires live human OTP + CAPTCHA verification before slot lock.',
    checked: false,
  },
  {
    id: 'chk-4',
    label: 'Prepare supporting documents & fee payment method',
    hint: 'Ensure travel insurance and host/employer registration details match your application.',
    checked: false,
  },
];

const FALLBACK_PROFILE: MonitoringProfile = {
  id: '11111111-1111-1111-1111-111111111111',
  userId: 'demo-applicant-01',
  representation: 'Estonian Embassy in New Delhi, India',
  serviceType: 'Long-stay D-visa application',
  dateFrom: '2026-12-10',
  dateTo: '2027-01-31',
  minLeadTimeHours: 48,
  baseCadenceSeconds: 300,
  jitterEnabled: true,
  circuitBreakerThreshold: 3,
  consecutive429Count: 0,
  backoffSeconds: 0,
  status: 'STOPPED',
  telegramEnabled: true,
  telegramChatId: '@estonia_applicant_bot',
  emailEnabled: false,
  alertEmail: 'applicant@example.com',
  browserEnabled: true,
  lastCheckedAt: null,
  nextCheckAt: null,
  updatedAt: new Date().toISOString(),
};

export function App() {
  const [backendConnected, setBackendConnected] = useState(false);
  const [postgresConnected, setPostgresConnected] = useState(false);
  const [representations, setRepresentations] = useState<string[]>(DEFAULT_REPRESENTATIONS);
  const [services, setServices] = useState<string[]>(DEFAULT_SERVICES);
  const [profile, setProfile] = useState<MonitoringProfile>(FALLBACK_PROFILE);
  const [observations, setObservations] = useState<ObservationRecord[]>([]);
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [seenHashes, setSeenHashes] = useState<Set<string>>(new Set());

  const [logFilter, setLogFilter] = useState<'ALL' | 'SLOTS' | 'ERRORS' | 'EMPTY'>('ALL');
  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(INITIAL_CHECKLIST);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [gateModalOpen, setGateModalOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((prev) => (prev === msg ? null : prev)), 4000);
  }, []);

  // Load initial state from Express API (with graceful local fallback)
  const syncFromBackend = useCallback(async () => {
    try {
      const health = await slotFinderApi.checkHealth();
      setBackendConnected(health.ok);
      setPostgresConnected(health.postgresConnected);

      const [providers, profiles, obs, alts] = await Promise.all([
        slotFinderApi.getProviders(),
        slotFinderApi.getProfiles(),
        slotFinderApi.getObservations(),
        slotFinderApi.getAlerts(),
      ]);
      setRepresentations(providers.representations);
      setServices(providers.services);
      if (profiles[0]) setProfile(profiles[0]);
      setObservations(obs);
      setAlerts(alts);
    } catch {
      setBackendConnected(false);
      setPostgresConnected(false);
    }
  }, []);

  useEffect(() => {
    syncFromBackend();
  }, [syncFromBackend]);

  // Live countdown ticker for next scheduled check
  useEffect(() => {
    const timer = setInterval(() => {
      if ((profile.status === 'ACTIVE' || profile.status === 'BACKOFF') && profile.nextCheckAt) {
        const remaining = Math.max(0, Math.ceil((Date.parse(profile.nextCheckAt) - Date.now()) / 1000));
        setCountdownSeconds(remaining);
      } else {
        setCountdownSeconds(null);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [profile.status, profile.nextCheckAt]);

  // Update profile settings (FR-01, FR-02, Step 17-19)
  const handleProfileChange = async (patch: Partial<MonitoringProfile>) => {
    const updated: MonitoringProfile = {
      ...profile,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setProfile(updated);

    if (backendConnected) {
      try {
        const saved = await slotFinderApi.updateProfile(profile.id, patch);
        setProfile(saved);
      } catch {
        showToast('Saved locally (backend sync unreachable).');
      }
    }
  };

  // Start / Pause / Stop lifecycle controls (FR-03, Step 16)
  const handleLifecycle = async (action: 'start' | 'pause' | 'stop') => {
    if (backendConnected) {
      try {
        const updated = await slotFinderApi.controlMonitoring(profile.id, action);
        setProfile(updated);
        showToast(`Monitoring ${updated.status.toLowerCase()}.`);
        return;
      } catch {
        // Fallback to local state transition
      }
    }

    const jitterFactor = profile.jitterEnabled ? 0.8 + Math.random() * 0.4 : 1;
    const delay = Math.max(10, Math.round(profile.baseCadenceSeconds * jitterFactor));

    setProfile((prev) => ({
      ...prev,
      status: action === 'start' ? 'ACTIVE' : action === 'pause' ? 'PAUSED' : 'STOPPED',
      consecutive429Count: action === 'start' || action === 'stop' ? 0 : prev.consecutive429Count,
      backoffSeconds: action === 'start' || action === 'stop' ? 0 : prev.backoffSeconds,
      nextCheckAt: action === 'start' ? new Date(Date.now() + delay * 1000).toISOString() : null,
      updatedAt: new Date().toISOString(),
    }));
    showToast(`Monitoring ${action} executed.`);
  };

  // Record simulated or manual observation (Steps 18, 19, 20, 21)
  const triggerObservation = async (
    outcome: 'EMPTY' | 'SLOT_AVAILABLE' | 'HTTP_429',
    sourceMethod: 'MOCK_SIMULATOR' | 'USER_ASSISTED_MANUAL' = 'MOCK_SIMULATOR',
    customSlotDate?: string
  ) => {
    if (backendConnected) {
      try {
        const res = await slotFinderApi.recordObservation(profile.id, {
          outcome,
          sourceMethod,
          slotDate: customSlotDate,
        });
        setProfile(res.profile);
        await syncFromBackend();
        if (outcome === 'HTTP_429') {
          showToast(
            res.profile.status === 'PAUSED'
              ? 'Circuit breaker tripped! Monitoring auto-paused.'
              : `HTTP 429 received — backoff ${res.profile.backoffSeconds}s.`
          );
        } else if (outcome === 'SLOT_AVAILABLE') {
          showToast(
            res.alertTriggered
              ? 'New qualifying slot! Deduplicated alert dispatched.'
              : 'Duplicate slot fingerprint suppressed.'
          );
        } else {
          showToast('Empty availability check recorded.');
        }
        return;
      } catch {
        // Fallback to browser simulation
      }
    }

    const nowIso = new Date().toISOString();
    if (outcome === 'HTTP_429') {
      const nextCount = profile.consecutive429Count + 1;
      const backoff = Math.min(3600, profile.baseCadenceSeconds * Math.pow(2, Math.min(nextCount, 6)));
      const tripped = nextCount >= profile.circuitBreakerThreshold;

      setProfile((prev) => ({
        ...prev,
        consecutive429Count: nextCount,
        backoffSeconds: backoff,
        status: tripped ? 'PAUSED' : 'BACKOFF',
        lastCheckedAt: nowIso,
        nextCheckAt: tripped ? null : new Date(Date.now() + backoff * 1000).toISOString(),
      }));

      setObservations((prev) => [
        {
          id: crypto.randomUUID(),
          profileId: profile.id,
          observedAt: nowIso,
          sourceMethod,
          resultStatus: 'HTTP_429',
          normalizedSummary: tripped
            ? `HTTP 429 (${nextCount}/${profile.circuitBreakerThreshold}) — Circuit breaker paused monitoring.`
            : `HTTP 429 (${nextCount}/${profile.circuitBreakerThreshold}) — Exponential backoff (${backoff}s).`,
        },
        ...prev,
      ]);
      showToast(tripped ? 'Circuit breaker auto-paused monitoring.' : `HTTP 429 backoff: ${backoff}s`);
      return;
    }

    const slotDate = customSlotDate || `${profile.dateFrom} 10:30 EET`;
    if (outcome === 'SLOT_AVAILABLE') {
      const hash = await sha256Hex(
        `${profile.representation.toLowerCase()}|${profile.serviceType.toLowerCase()}|${slotDate}`
      );
      const isDuplicate = seenHashes.has(hash);
      if (!isDuplicate) {
        setSeenHashes((prev) => new Set(prev).add(hash));
        const msg = [
          `🇪🇪 Estonia Slot Finder — Qualifying Availability`,
          `Mission: ${profile.representation}`,
          `Service: ${profile.serviceType}`,
          `Observed Slot: ${slotDate}`,
          `Fingerprint: ${hash.slice(0, 16)}...`,
          `Verify & Book: https://broneering.mfa.ee/`,
        ].join('\n');

        setAlerts((prev) => [
          {
            id: crypto.randomUUID(),
            profileId: profile.id,
            eventFingerprint: hash,
            slotDate,
            representation: profile.representation,
            serviceType: profile.serviceType,
            channel: 'TELEGRAM',
            deliveryStatus: 'QUEUED_LOCAL',
            sentAt: nowIso,
            messagePreview: msg,
          },
          ...prev,
        ]);
      }

      setObservations((prev) => [
        {
          id: crypto.randomUUID(),
          profileId: profile.id,
          observedAt: nowIso,
          sourceMethod,
          resultStatus: 'SLOT_AVAILABLE',
          slotDate,
          fingerprint: hash,
          deduped: isDuplicate,
          normalizedSummary: isDuplicate
            ? `Slot on ${slotDate} seen again — duplicate alert suppressed (${hash.slice(0, 12)}...).`
            : `NEW slot observed on ${slotDate} — alert dispatched (${hash.slice(0, 12)}...).`,
        },
        ...prev,
      ]);
      showToast(isDuplicate ? 'Duplicate slot alert suppressed.' : 'New slot alert dispatched!');
    } else {
      setObservations((prev) => [
        {
          id: crypto.randomUUID(),
          profileId: profile.id,
          observedAt: nowIso,
          sourceMethod,
          resultStatus: 'EMPTY',
          normalizedSummary: `Checked ${profile.representation} (${profile.serviceType}) — 0 matching slots.`,
        },
        ...prev,
      ]);
      showToast('Normal empty check recorded.');
    }

    setProfile((prev) => ({
      ...prev,
      consecutive429Count: 0,
      backoffSeconds: 0,
      status: prev.status === 'BACKOFF' ? 'ACTIVE' : prev.status,
      lastCheckedAt: nowIso,
    }));
  };

  const filteredObservations = useMemo(() => {
    return observations.filter((o) => {
      if (logFilter === 'SLOTS') return o.resultStatus === 'SLOT_AVAILABLE';
      if (logFilter === 'ERRORS') return o.resultStatus === 'HTTP_429' || o.resultStatus === 'ERROR';
      if (logFilter === 'EMPTY') return o.resultStatus === 'EMPTY';
      return true;
    });
  }, [observations, logFilter]);

  const latestAlert = alerts[0];

  return (
    <div className="min-h-screen bg-[#0a0a0c] text-zinc-100 flex flex-col">
      <HeaderBar
        status={profile.status}
        backendConnected={backendConnected}
        postgresConnected={postgresConnected}
        onOpenGateModal={() => setGateModalOpen(true)}
      />

      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#1c1c22] border border-[#0072CE]/50 text-xs text-white shadow-2xl">
          {toastMessage}
        </div>
      )}

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* Top KPI Telemetry Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-[#141418] border border-white/10 p-4">
            <div className="text-xs text-zinc-400 flex items-center justify-between">
              <span>Next Scheduled Check</span>
              <Clock className="w-4 h-4 text-[#0072CE]" />
            </div>
            <div className="mt-2 text-xl font-mono font-semibold text-white">
              {countdownSeconds !== null ? `${countdownSeconds}s` : 'Standby'}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              Cadence: {profile.baseCadenceSeconds}s {profile.jitterEnabled ? '(±20% jitter)' : '(fixed)'}
            </div>
          </div>

          <div className="rounded-2xl bg-[#141418] border border-white/10 p-4">
            <div className="text-xs text-zinc-400 flex items-center justify-between">
              <span>HTTP 429 Circuit Breaker</span>
              <Shield className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-2 text-xl font-mono font-semibold text-white">
              {profile.consecutive429Count} / {profile.circuitBreakerThreshold}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              {profile.backoffSeconds > 0
                ? `Backoff active: ${profile.backoffSeconds}s`
                : 'Auto-pauses on threshold'}
            </div>
          </div>

          <div className="rounded-2xl bg-[#141418] border border-white/10 p-4">
            <div className="text-xs text-zinc-400 flex items-center justify-between">
              <span>Recorded Observations</span>
              <Eye className="w-4 h-4 text-sky-400" />
            </div>
            <div className="mt-2 text-xl font-mono font-semibold text-white">
              {observations.length}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              Last check: {profile.lastCheckedAt ? new Date(profile.lastCheckedAt).toLocaleTimeString() : 'Never'}
            </div>
          </div>

          <div className="rounded-2xl bg-[#141418] border border-white/10 p-4">
            <div className="text-xs text-zinc-400 flex items-center justify-between">
              <span>Deduplicated Alerts</span>
              <Bell className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-xl font-mono font-semibold text-white">{alerts.length}</div>
            <div className="mt-1 text-[11px] text-zinc-500">SHA-256 fingerprint protected</div>
          </div>
        </section>

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Profile Config, Anti-Throttle Safeguards & Simulator */}
          <div className="lg:col-span-7 space-y-6">
            {/* Monitoring Profile Card */}
            <section className="rounded-2xl bg-[#141418] border border-white/10 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#0072CE]" />
                  <h2 className="text-sm font-semibold text-white">
                    Monitoring Profile & Anti-Throttle Policy (FR-01 – FR-03, FR-11)
                  </h2>
                </div>

                {/* Lifecycle Buttons */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleLifecycle('start')}
                    disabled={profile.status === 'ACTIVE'}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-medium text-white transition"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Start</span>
                  </button>
                  <button
                    onClick={() => handleLifecycle('pause')}
                    disabled={profile.status === 'PAUSED' || profile.status === 'STOPPED'}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-medium text-white transition"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </button>
                  <button
                    onClick={() => handleLifecycle('stop')}
                    disabled={profile.status === 'STOPPED'}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-700 hover:bg-zinc-600 disabled:opacity-40 text-xs font-medium text-white transition"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Stop</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-zinc-400 mb-1">Diplomatic Representation</label>
                  <select
                    value={profile.representation}
                    onChange={(e) => handleProfileChange({ representation: e.target.value })}
                    className="w-full rounded-xl bg-[#1c1c22] border border-white/10 px-3 py-2 text-zinc-100 focus:outline-none focus:border-[#0072CE]"
                  >
                    {representations.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-400 mb-1">Consular Service Category</label>
                  <select
                    value={profile.serviceType}
                    onChange={(e) => handleProfileChange({ serviceType: e.target.value })}
                    className="w-full rounded-xl bg-[#1c1c22] border border-white/10 px-3 py-2 text-zinc-100 focus:outline-none focus:border-[#0072CE]"
                  >
                    {services.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-400 mb-1">Target Window Start</label>
                  <input
                    type="date"
                    value={profile.dateFrom}
                    onChange={(e) => handleProfileChange({ dateFrom: e.target.value })}
                    className="w-full rounded-xl bg-[#1c1c22] border border-white/10 px-3 py-2 text-zinc-100 focus:outline-none focus:border-[#0072CE]"
                  />
                </div>

                <div>
                  <label className="block text-zinc-400 mb-1">Target Window End</label>
                  <input
                    type="date"
                    value={profile.dateTo}
                    onChange={(e) => handleProfileChange({ dateTo: e.target.value })}
                    className="w-full rounded-xl bg-[#1c1c22] border border-white/10 px-3 py-2 text-zinc-100 focus:outline-none focus:border-[#0072CE]"
                  />
                </div>

                <div>
                  <label className="block text-zinc-400 mb-1">Conservative Polling Cadence</label>
                  <select
                    value={profile.baseCadenceSeconds}
                    onChange={(e) =>
                      handleProfileChange({ baseCadenceSeconds: Number(e.target.value) })
                    }
                    className="w-full rounded-xl bg-[#1c1c22] border border-white/10 px-3 py-2 text-zinc-100 focus:outline-none focus:border-[#0072CE]"
                  >
                    <option value={15}>15 seconds (Local Demo Mode)</option>
                    <option value={60}>1 minute</option>
                    <option value={180}>3 minutes</option>
                    <option value={300}>5 minutes (Recommended Safe Default)</option>
                    <option value={600}>10 minutes (Ultra-Conservative)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-400 mb-1">
                    Minimum Lead Time & 429 Threshold
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={profile.minLeadTimeHours}
                      onChange={(e) =>
                        handleProfileChange({ minLeadTimeHours: Number(e.target.value) })
                      }
                      className="rounded-xl bg-[#1c1c22] border border-white/10 px-2.5 py-2 text-zinc-100"
                      title="Minimum hours before appointment"
                    >
                      <option value={24}>24h lead</option>
                      <option value={48}>48h lead</option>
                      <option value={72}>72h lead</option>
                    </select>

                    <select
                      value={profile.circuitBreakerThreshold}
                      onChange={(e) =>
                        handleProfileChange({ circuitBreakerThreshold: Number(e.target.value) })
                      }
                      className="rounded-xl bg-[#1c1c22] border border-white/10 px-2.5 py-2 text-zinc-100"
                      title="Consecutive HTTP 429s before auto-pause"
                    >
                      <option value={3}>3x 429 Pause</option>
                      <option value={5}>5x 429 Pause</option>
                      <option value={8}>8x 429 Pause</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Jitter & Notification Channel Toggles */}
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-zinc-300">
                  <input
                    type="checkbox"
                    checked={profile.jitterEnabled}
                    onChange={(e) => handleProfileChange({ jitterEnabled: e.target.checked })}
                    className="rounded border-white/20 bg-[#1c1c22] text-[#0072CE]"
                  />
                  <span>Enable ±20% human-like interval jitter</span>
                </label>

                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer text-zinc-300">
                    <input
                      type="checkbox"
                      checked={profile.telegramEnabled}
                      onChange={(e) => handleProfileChange({ telegramEnabled: e.target.checked })}
                      className="rounded border-white/20 bg-[#1c1c22] text-[#0072CE]"
                    />
                    <span>Telegram Bot</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer text-zinc-300">
                    <input
                      type="checkbox"
                      checked={profile.emailEnabled}
                      onChange={(e) => handleProfileChange({ emailEnabled: e.target.checked })}
                      className="rounded border-white/20 bg-[#1c1c22] text-[#0072CE]"
                    />
                    <span>SMTP Email</span>
                  </label>
                </div>
              </div>
            </section>

            {/* Phase 4 Simulator & Guided Manual Check */}
            <section className="rounded-2xl bg-[#141418] border border-white/10 p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-sky-400" />
                  <h2 className="text-sm font-semibold text-white">
                    Phase 4 Observation Simulator & User-Assisted Fallback
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-zinc-400">Safe Local Test Bench</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <button
                  onClick={() => triggerObservation('EMPTY', 'MOCK_SIMULATOR')}
                  className="px-3 py-2.5 rounded-xl bg-[#1c1c22] hover:bg-white/10 border border-white/10 text-zinc-200 font-medium transition"
                >
                  Simulate Empty Check
                </button>

                <button
                  onClick={() =>
                    triggerObservation(
                      'SLOT_AVAILABLE',
                      'MOCK_SIMULATOR',
                      `${profile.dateFrom} 10:30 EET`
                    )
                  }
                  className="px-3 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 font-medium transition"
                >
                  Simulate New Slot
                </button>

                <button
                  onClick={() => triggerObservation('HTTP_429', 'MOCK_SIMULATOR')}
                  className="px-3 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 font-medium transition"
                >
                  Simulate HTTP 429
                </button>

                <button
                  onClick={() => setManualModalOpen(true)}
                  className="px-3 py-2.5 rounded-xl bg-[#0072CE]/20 hover:bg-[#0072CE]/30 border border-[#0072CE]/40 text-sky-200 font-medium transition"
                >
                  Guided Manual Check
                </button>
              </div>
            </section>
          </div>

          {/* Right Column: Telegram Alert Preview & Privacy-First Booking Checklist */}
          <div className="lg:col-span-5 space-y-6">
            {/* Telegram Bot Alert Preview */}
            <section className="rounded-2xl bg-[#141418] border border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Send className="w-4 h-4 text-sky-400" />
                  <h2 className="text-sm font-semibold text-white">
                    Telegram Alert Preview & Deduplication
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-zinc-400">{profile.telegramChatId}</span>
              </div>

              <div className="rounded-xl bg-[#0e1621] border border-sky-500/20 p-3.5 font-mono text-xs text-sky-100 whitespace-pre-line leading-relaxed">
                {latestAlert
                  ? latestAlert.messagePreview
                  : [
                      '🇪🇪 Estonia Slot Finder — Stand-by Preview',
                      `Mission: ${profile.representation}`,
                      `Service: ${profile.serviceType}`,
                      `Window: ${profile.dateFrom} → ${profile.dateTo}`,
                      'Status: Waiting for qualifying SHA-256 slot event...',
                    ].join('\n')}
              </div>

              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Repeated identical slots are suppressed automatically.</span>
                <button
                  onClick={async () => {
                    setSeenHashes(new Set());
                    if (backendConnected) await slotFinderApi.resetDedupe();
                    showToast('Deduplication fingerprint cache cleared.');
                  }}
                  className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reset Hash Cache</span>
                </button>
              </div>
            </section>

            {/* Human-Confirmed Booking Readiness Checklist (FR-10, FR-13) */}
            <section className="rounded-2xl bg-[#141418] border border-white/10 p-5 space-y-3.5">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-white">
                    Human-Confirmed Booking Checklist (FR-13)
                  </h2>
                </div>
                <button
                  onClick={() => {
                    setChecklist((prev) => prev.map((item) => ({ ...item, checked: false })));
                    showToast('Local session checklist cleared.');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear Session Data</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {checklist.map((item) => (
                  <label
                    key={item.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#1c1c22]/80 border border-white/5 hover:border-white/15 cursor-pointer transition"
                  >
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={() =>
                        setChecklist((prev) =>
                          prev.map((c) => (c.id === item.id ? { ...c, checked: !c.checked } : c))
                        )
                      }
                      className="mt-0.5 rounded border-white/20 bg-[#141418] text-[#0072CE]"
                    />
                    <div className="text-xs">
                      <div className={item.checked ? 'line-through text-zinc-400' : 'text-zinc-100'}>
                        {item.label}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">{item.hint}</div>
                    </div>
                  </label>
                ))}
              </div>
            </section>
          </div>
        </div>

        {/* Bottom Audit & Observation Log (FR-04, FR-09, FR-12) */}
        <section className="rounded-2xl bg-[#141418] border border-white/10 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#0072CE]" />
              <h2 className="text-sm font-semibold text-white">
                Normalized Observation & Event Audit Log (FR-04, FR-12)
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['ALL', 'SLOTS', 'ERRORS', 'EMPTY'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setLogFilter(tab)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                    logFilter === tab
                      ? 'bg-[#0072CE] text-white'
                      : 'bg-[#1c1c22] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab === 'ALL'
                    ? 'All'
                    : tab === 'SLOTS'
                    ? 'Slots Found'
                    : tab === 'ERRORS'
                    ? 'Errors / 429s'
                    : 'Empty'}
                </button>
              ))}

              <button
                onClick={() => exportObservationsJson(observations)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>

              <button
                onClick={() => exportObservationsCsv(observations)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-zinc-400">
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Source Method</th>
                  <th className="py-2 pr-4 font-medium">Outcome</th>
                  <th className="py-2 pr-4 font-medium">Normalized Summary</th>
                  <th className="py-2 font-medium">SHA-256 Fingerprint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredObservations.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-zinc-500">
                      No observations recorded yet. Start monitoring or use the simulator above.
                    </td>
                  </tr>
                ) : (
                  filteredObservations.map((obs) => (
                    <tr key={obs.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-4 font-mono text-zinc-400 whitespace-nowrap">
                        {new Date(obs.observedAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-zinc-300 whitespace-nowrap">
                        {obs.sourceMethod}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono text-[11px] ${
                            obs.resultStatus === 'SLOT_AVAILABLE'
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : obs.resultStatus === 'HTTP_429'
                              ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {obs.resultStatus}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-zinc-200">{obs.normalizedSummary}</td>
                      <td className="py-2.5 font-mono text-[11px] text-zinc-500">
                        {obs.fingerprint ? `${obs.fingerprint.slice(0, 16)}...` : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <PhaseZeroGateModal open={gateModalOpen} onClose={() => setGateModalOpen(false)} />
      <ManualObservationModal
        open={manualModalOpen}
        representation={profile.representation}
        serviceType={profile.serviceType}
        onClose={() => setManualModalOpen(false)}
        onSubmitObservation={(outcome, slotDate) =>
          triggerObservation(outcome, 'USER_ASSISTED_MANUAL', slotDate)
        }
      />
    </div>
  );
}

export default App;
