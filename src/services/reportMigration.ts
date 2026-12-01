import { PotholeReport } from '../types/pothole';
import { ReportStatus } from '../domain/status';
import { priorityScore, suggestPriority } from '../domain/priority';
import { slaDueAt } from '../domain/sla';
import { AUTHORITIES_DIRECTORY } from '../data/jurisdictionsData';

/**
 * Migrates a raw or legacy report to the 4-layer civic domain schema.
 * - investigating -> verified
 * - scheduled -> assigned
 * - repaired -> resolved
 * - computes priorityScore (0-100) and suggested priority ('low'|'medium'|'high'|'critical')
 * - adds initial starting timeline entry if absent
 * - idempotent: running multiple times is safe and produces identical results
 */
export function migrateReport(raw: any): PotholeReport {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Cannot migrate null or non-object report.');
  }

  // 1. Status migration
  let status: ReportStatus = raw.status;
  if (raw.status === 'investigating') {
    status = 'verified';
  } else if (raw.status === 'scheduled') {
    status = 'assigned';
  } else if (raw.status === 'repaired') {
    status = 'resolved';
  } else if (
    raw.status !== 'reported' &&
    raw.status !== 'verified' &&
    raw.status !== 'assigned' &&
    raw.status !== 'in_progress' &&
    raw.status !== 'resolved' &&
    raw.status !== 'closed' &&
    raw.status !== 'rejected'
  ) {
    status = 'reported';
  }

  // 2. Priority & Score migration
  const score =
    typeof raw.priorityScore === 'number'
      ? raw.priorityScore
      : priorityScore(raw);

  const priority = raw.priority || suggestPriority(score);

  // 3. Timeline migration
  let timeline = Array.isArray(raw.timeline) ? [...raw.timeline] : [];
  if (timeline.length === 0) {
    const isSensor = raw.source === 'sensor' || Boolean(raw.sensorDetected);
    timeline.push({
      id: `tl-init-${raw.id || 'seed'}`,
      status: 'reported',
      action: 'REPORT_CREATED',
      message: isSensor
        ? 'Auto-reported from in-vehicle accelerometer sensor telemetry.'
        : `Hazard reported at ${raw.address || raw.roadName || 'Gwinnett County'}`,
      actorName: isSensor ? 'Vehicle Sensor System' : raw.reporterName || 'Citizen Commuter',
      actorRole: isSensor ? 'system' : 'user',
      timestamp: raw.reportedAt || new Date().toISOString(),
    });

    if (status !== 'reported') {
      timeline.push({
        id: `tl-trans-${raw.id || 'trans'}`,
        status,
        action: `STATUS_${status.toUpperCase()}`,
        message: `Status set to ${status} in civic operations queue`,
        actorName: 'GGC Transportation Staff',
        actorRole: 'admin',
        timestamp: raw.lastVerifiedAt || raw.reportedAt || new Date().toISOString(),
      });
    }
  }

  // 4. SLA Calculation
  const agency = raw.authorityId ? AUTHORITIES_DIRECTORY[raw.authorityId] : undefined;
  const computedSlaDueAt =
    raw.slaDueAt || (raw.reportedAt ? slaDueAt(raw, agency) : undefined);

  return {
    ...raw,
    status,
    priority,
    priorityScore: score,
    timeline,
    reopenCount: raw.reopenCount ?? 0,
    slaDueAt: computedSlaDueAt,
    resolvedAt:
      raw.resolvedAt ||
      (status === 'resolved' || status === 'closed'
        ? raw.lastVerifiedAt || raw.reportedAt
        : undefined),
  };
}
