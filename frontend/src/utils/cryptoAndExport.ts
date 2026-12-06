import { ObservationRecord } from '../types/slotFinder';

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function exportObservationsJson(observations: ObservationRecord[]): void {
  const blob = new Blob([JSON.stringify(observations, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `estonia-slot-observations-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportObservationsCsv(observations: ObservationRecord[]): void {
  const headers = ['id', 'observedAt', 'sourceMethod', 'resultStatus', 'slotDate', 'fingerprint', 'summary'];
  const rows = observations.map((o) =>
    [
      o.id,
      o.observedAt,
      o.sourceMethod,
      o.resultStatus,
      o.slotDate || '',
      o.fingerprint || '',
      `"${o.normalizedSummary.replace(/"/g, '""')}"`,
    ].join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `estonia-slot-observations-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
