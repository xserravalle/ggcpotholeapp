
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from 'vitest';

import { DriveWakeLock } from '../../src/services/driveWakeLock';

import {
  evaluateSensorQuality,
  type SensorQualityInput,
} from '../../src/services/sensorQualityMonitor';

import {
  validatePotholeReport,
} from '../../src/services/reportValidator';

import {
  calculateRepairPriority,
} from '../../src/services/repairPriorityCalculator';

import type {
  PotholeReport,
} from '../../src/types/pothole';

// ======================================================
// 1. SCREEN WAKE LOCK
// ======================================================

describe('DriveWakeLock', () => {
  function createMockLock() {
    const listeners: Array<() => void> = [];

    const lock = {
      released: false,

      release: vi.fn(async () => {
        lock.released = true;
        listeners.forEach(listener => listener());
      }),

      addEventListener: vi.fn(
        (_type: 'release', listener: () => void) => {
          listeners.push(listener);
        }
      ),
    };

    return lock;
  }

  beforeEach(() => {
    vi.spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('visible');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('acquires a screen wake lock successfully', async () => {
    const lock = createMockLock();

    const provider = {
      request: vi.fn().mockResolvedValue(lock),
    };

    const service = new DriveWakeLock(provider);

    expect(await service.start()).toBe(true);

    expect(provider.request)
      .toHaveBeenCalledWith('screen');

    await service.stop();
  });

  it('does not request a second active lock', async () => {
    const lock = createMockLock();

    const provider = {
      request: vi.fn().mockResolvedValue(lock),
    };

    const service = new DriveWakeLock(provider);

    await service.start();
    await service.start();

    expect(provider.request).toHaveBeenCalledTimes(1);

    await service.stop();
  });

  it('releases the lock when monitoring stops', async () => {
    const lock = createMockLock();

    const service = new DriveWakeLock({
      request: vi.fn().mockResolvedValue(lock),
    });

    await service.start();
    await service.stop();

    expect(lock.release).toHaveBeenCalledTimes(1);
    expect(lock.released).toBe(true);
  });

  it('handles a rejected wake lock request', async () => {
    const service = new DriveWakeLock({
      request: vi.fn().mockRejectedValue(
        new Error('Permission denied')
      ),
    });

    expect(await service.start()).toBe(false);
  });

  it('does not acquire a lock when the page is hidden', async () => {
    vi.spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden');

    const provider = {
      request: vi.fn(),
    };

    const service = new DriveWakeLock(provider);

    expect(await service.start()).toBe(false);
    expect(provider.request).not.toHaveBeenCalled();
  });

  it('reacquires a previously released lock', async () => {
    const firstLock = createMockLock();
    const secondLock = createMockLock();

    const provider = {
      request: vi.fn()
        .mockResolvedValueOnce(firstLock)
        .mockResolvedValueOnce(secondLock),
    };

    const service = new DriveWakeLock(provider);

    await service.start();
    await firstLock.release();

    expect(await service.onVisible()).toBe(true);
    expect(provider.request).toHaveBeenCalledTimes(2);

    await service.stop();
  });

  it('does not acquire a lock before monitoring starts', async () => {
    const provider = {
      request: vi.fn(),
    };

    const service = new DriveWakeLock(provider);

    expect(await service.onVisible()).toBe(false);
    expect(provider.request).not.toHaveBeenCalled();
  });

  it('handles stopping without an active lock', async () => {
    const service = new DriveWakeLock({
      request: vi.fn(),
    });

    await expect(service.stop()).resolves.toBeUndefined();
  });
});

// ======================================================
// 2. SENSOR QUALITY MONITOR
// ======================================================

describe('SensorQualityMonitor', () => {
  const healthyInput: SensorQualityInput = {
    nowMs: 20000,
    lastMotionMs: 19500,
    lastGpsMs: 19000,
    gpsAccuracyMeters: 10,
    speedMetersPerSecond: 12,
  };

  it('returns no warnings for healthy sensors', () => {
    expect(
      evaluateSensorQuality(healthyInput)
    ).toEqual([]);
  });

  it('detects unavailable motion readings', () => {
    const warnings = evaluateSensorQuality({
      ...healthyInput,
      lastMotionMs: null,
    });

    expect(warnings).toContain('motion-unavailable');
  });

  it('detects stale motion readings', () => {
    const warnings = evaluateSensorQuality({
      ...healthyInput,
      lastMotionMs: 16999,
    });

    expect(warnings).toContain('motion-stale');
  });

  it('accepts motion readings exactly 3000 ms old', () => {
    const warnings = evaluateSensorQuality({
      ...healthyInput,
      lastMotionMs: 17000,
    });

    expect(warnings).not.toContain('motion-stale');
  });

  it('detects unavailable GPS readings', () => {
    const warnings = evaluateSensorQuality({
      ...healthyInput,
      lastGpsMs: null,
    });

    expect(warnings).toContain('gps-unavailable');
  });

  it('detects stale GPS readings', () => {
    const warnings = evaluateSensorQuality({
      ...healthyInput,
      lastGpsMs: 9999,
    });

    expect(warnings).toContain('gps-stale');
  });

  it('accepts GPS readings exactly 10000 ms old', () => {
    const warnings = evaluateSensorQuality({
      ...healthyInput,
      lastGpsMs: 10000,
    });

    expect(warnings).not.toContain('gps-stale');
  });

  it('detects inaccurate GPS measurements', () => {
    const warnings = evaluateSensorQuality({
      ...healthyInput,
      gpsAccuracyMeters: 31,
    });

    expect(warnings).toContain('gps-inaccurate');
  });

  it('accepts GPS accuracy at the 30-meter boundary', () => {
    const warnings = evaluateSensorQuality({
      ...healthyInput,
      gpsAccuracyMeters: 30,
    });

    expect(warnings).not.toContain('gps-inaccurate');
  });

  it('detects unavailable speed measurements', () => {
    const warnings = evaluateSensorQuality({
      ...healthyInput,
      speedMetersPerSecond: null,
    });

    expect(warnings).toContain('speed-unavailable');
  });

  it('rejects an invalid current timestamp', () => {
    expect(
      evaluateSensorQuality({
        ...healthyInput,
        nowMs: NaN,
      })
    ).toEqual([
      'motion-unavailable',
      'gps-unavailable',
    ]);
  });
});

// ======================================================
// 3. POTHOLE REPORT VALIDATOR
// ======================================================

describe('ReportValidator', () => {
  const validReport: Partial<PotholeReport> = {
    id: 'test-report-001',
    title: 'Pothole near campus',
    latitude: 33.9803,
    longitude: -84.0025,
    severity: 'moderate',
    status: 'reported',
    estimatedDepthInches: 3,
    estimatedWidthInches: 12,
    verificationsCount: 2,
  };

  it('accepts a valid pothole report', () => {
    expect(
      validatePotholeReport(validReport)
    ).toEqual({
      valid: true,
      errors: [],
    });
  });

  it('rejects a missing report ID', () => {
    const result = validatePotholeReport({
      ...validReport,
      id: '',
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing report ID');
  });

  it('rejects a whitespace-only title', () => {
    const result = validatePotholeReport({
      ...validReport,
      title: '   ',
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Missing title');
  });

  it('rejects an invalid latitude', () => {
    const result = validatePotholeReport({
      ...validReport,
      latitude: 100,
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Invalid latitude');
  });

  it('rejects an invalid longitude', () => {
    const result = validatePotholeReport({
      ...validReport,
      longitude: -200,
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Invalid longitude');
  });

  it('rejects negative pothole depth', () => {
    const result = validatePotholeReport({
      ...validReport,
      estimatedDepthInches: -5,
    });

    expect(result.valid).toBe(false);

    expect(result.errors)
      .toContain('Invalid estimatedDepthInches');
  });

  it('rejects non-finite pothole width', () => {
    const result = validatePotholeReport({
      ...validReport,
      estimatedWidthInches: Infinity,
    });

    expect(result.valid).toBe(false);

    expect(result.errors)
      .toContain('Invalid estimatedWidthInches');
  });

  it('rejects a negative verification count', () => {
    const result = validatePotholeReport({
      ...validReport,
      verificationsCount: -1,
    });

    expect(result.valid).toBe(false);

    expect(result.errors)
      .toContain('Invalid verification count');
  });

  it('collects multiple validation errors', () => {
    const result = validatePotholeReport({
      ...validReport,
      id: '',
      title: '',
      latitude: 95,
      longitude: 190,
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(4);
  });
});

// ======================================================
// 4. REPAIR PRIORITY CALCULATOR
// ======================================================

describe('RepairPriorityCalculator', () => {
  const now = new Date('2026-11-30T00:00:00Z');

  const baseReport: Pick<
    PotholeReport,
    'severity' |
    'status' |
    'verificationsCount' |
    'reportedAt'
  > = {
    severity: 'minor',
    status: 'reported',
    verificationsCount: 0,
    reportedAt: '2026-11-30T00:00:00Z',
  };

  it('assigns low priority to a new minor pothole', () => {
    const result = calculateRepairPriority(
      baseReport,
      now
    );

    expect(result.score).toBe(10);
    expect(result.level).toBe('low');
  });

  it('assigns medium priority to a new severe pothole', () => {
    const result = calculateRepairPriority({
      ...baseReport,
      severity: 'severe',
    }, now);

    expect(result.score).toBe(45);
    expect(result.level).toBe('medium');
  });

  it('assigns high priority to a new critical pothole', () => {
    const result = calculateRepairPriority({
      ...baseReport,
      severity: 'critical',
    }, now);

    expect(result.score).toBe(60);
    expect(result.level).toBe('high');
  });

  it('assigns zero priority to repaired potholes', () => {
    const result = calculateRepairPriority({
      ...baseReport,
      severity: 'critical',
      status: 'repaired',
      verificationsCount: 10,
    }, now);

    expect(result).toEqual({
      score: 0,
      level: 'low',
      reasons: ['Already repaired'],
    });
  });

  it('increases priority for older unresolved potholes', () => {
    const result = calculateRepairPriority({
      ...baseReport,
      reportedAt: '2026-11-02T00:00:00Z',
    }, now);

    expect(result.score).toBe(30);
    expect(result.level).toBe('medium');

    expect(result.reasons)
      .toContain('Open for 28 days');
  });

  it('increases priority for verified reports', () => {
    const result = calculateRepairPriority({
      ...baseReport,
      verificationsCount: 5,
    }, now);

    expect(result.score).toBe(30);

    expect(result.reasons)
      .toContain('5 verifications');
  });

  it('caps maximum priority at 100', () => {
    const result = calculateRepairPriority({
      ...baseReport,
      severity: 'critical',
      verificationsCount: 100,
      reportedAt: '2026-01-01T00:00:00Z',
    }, now);

    expect(result.score).toBe(100);
    expect(result.level).toBe('urgent');
  });
});
