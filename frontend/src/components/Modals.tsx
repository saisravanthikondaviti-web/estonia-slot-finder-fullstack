import React, { useState } from 'react';
import { CheckCircle2, ClipboardCheck, ShieldCheck, X } from 'lucide-react';

interface GateModalProps {
  open: boolean;
  onClose: () => void;
}

export const PhaseZeroGateModal: React.FC<GateModalProps> = ({ open, onClose }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl bg-[#141418] border border-white/15 p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2 text-sky-400">
            <ShieldCheck className="w-5 h-5" />
            <h2 className="text-base font-semibold text-white">
              Phase 0 Discovery & Compliance Gate Architecture
            </h2>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
          <p>
            Per <strong className="text-white">Section 4 & Section 19</strong> of the Estonia Slot
            Finder specification, automated portal scraping is isolated inside a single{' '}
            <code className="text-sky-300 bg-white/5 px-1.5 py-0.5 rounded">PortalAdapter</code>{' '}
            module and remains disabled until an authorized access method is confirmed.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
              <div className="font-semibold text-emerald-300 mb-1">In Scope (Permitted)</div>
              <ul className="space-y-1 text-zinc-300 list-disc list-inside">
                <li>Conservative cadence + ±20% jitter</li>
                <li>HTTP 429 exponential backoff</li>
                <li>SHA-256 event deduplication</li>
                <li>Telegram & email notifications</li>
                <li>Human-confirmed portal handoff</li>
              </ul>
            </div>
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25">
              <div className="font-semibold text-rose-300 mb-1">Strictly Out of Scope</div>
              <ul className="space-y-1 text-zinc-300 list-disc list-inside">
                <li>CAPTCHA or OTP bypass</li>
                <li>Anti-bot / WAF circumvention</li>
                <li>Aggressive high-frequency polling</li>
                <li>Automated booking races</li>
                <li>Storing passport scans or OTPs</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#0072CE] hover:bg-[#0060b0] text-xs font-medium text-white"
          >
            Acknowledge Compliance Policy
          </button>
        </div>
      </div>
    </div>
  );
};

interface ManualCheckModalProps {
  open: boolean;
  representation: string;
  serviceType: string;
  onClose: () => void;
  onSubmitObservation: (outcome: 'EMPTY' | 'SLOT_AVAILABLE', slotDate?: string) => void;
}

export const ManualObservationModal: React.FC<ManualCheckModalProps> = ({
  open,
  representation,
  serviceType,
  onClose,
  onSubmitObservation,
}) => {
  const [outcome, setOutcome] = useState<'EMPTY' | 'SLOT_AVAILABLE'>('SLOT_AVAILABLE');
  const [slotDate, setSlotDate] = useState('2026-12-22 11:00 EET');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#141418] border border-white/15 p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2 text-emerald-400">
            <ClipboardCheck className="w-5 h-5" />
            <h2 className="text-base font-semibold text-white">
              Guided User-Assisted Manual Observation (Step 21)
            </h2>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-xs text-zinc-300 space-y-2">
          <p>
            1. Open{' '}
            <a
              href="https://broneering.mfa.ee/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-400 underline"
            >
              broneering.mfa.ee
            </a>{' '}
            in your browser and complete any official CAPTCHA/verification directly.
          </p>
          <p>
            2. Log what you observed for <strong className="text-white">{representation}</strong> ({serviceType}):
          </p>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setOutcome('EMPTY')}
              className={`p-3 rounded-xl border text-left text-xs transition ${
                outcome === 'EMPTY'
                  ? 'bg-zinc-800 border-white/30 text-white'
                  : 'bg-[#1c1c22] border-white/10 text-zinc-400'
              }`}
            >
              <div className="font-semibold">No Slots Available</div>
              <div className="text-[11px] text-zinc-400 mt-0.5">Record clean empty baseline</div>
            </button>

            <button
              type="button"
              onClick={() => setOutcome('SLOT_AVAILABLE')}
              className={`p-3 rounded-xl border text-left text-xs transition ${
                outcome === 'SLOT_AVAILABLE'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-[#1c1c22] border-white/10 text-zinc-400'
              }`}
            >
              <div className="font-semibold">Slot Observed</div>
              <div className="text-[11px] text-emerald-300/80 mt-0.5">
                Hash & trigger deduplicated alert
              </div>
            </button>
          </div>

          {outcome === 'SLOT_AVAILABLE' && (
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Observed Appointment Date & Time
              </label>
              <input
                type="text"
                value={slotDate}
                onChange={(e) => setSlotDate(e.target.value)}
                className="w-full rounded-lg bg-[#1c1c22] border border-white/15 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#0072CE]"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSubmitObservation(outcome, outcome === 'SLOT_AVAILABLE' ? slotDate : undefined);
              onClose();
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Record Observation</span>
          </button>
        </div>
      </div>
    </div>
  );
};
