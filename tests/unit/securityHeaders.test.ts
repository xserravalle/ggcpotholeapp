import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';

describe('Cloudflare Pages Security Headers (public/_headers)', () => {
  const headersPath = path.resolve(import.meta.dirname, '../../public/_headers');
  const content = fs.readFileSync(headersPath, 'utf-8');

  it('defines strict OWASP security headers for all routes', () => {
    expect(content).toContain('/*');
    expect(content).toContain('Content-Security-Policy:');
    expect(content).toContain("default-src 'self'");
    expect(content).toContain("object-src 'none'");
    expect(content).toContain("frame-ancestors 'none'");
    expect(content).toContain('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    expect(content).toContain('X-Frame-Options: DENY');
    expect(content).toContain('X-Content-Type-Options: nosniff');
    expect(content).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(content).toContain('Permissions-Policy:');
    expect(content).toContain('Cross-Origin-Opener-Policy: same-origin');
    expect(content).toContain('! Access-Control-Allow-Origin');
  });

  it('permits required map tiles, geocoding, and font origins in CSP', () => {
    expect(content).toContain('https://tile.openstreetmap.org');
    expect(content).toContain('https://nominatim.openstreetmap.org');
    expect(content).toContain('https://fonts.googleapis.com');
    expect(content).toContain('https://fonts.gstatic.com');
    expect(content).toContain('https://unpkg.com');
  });

  it('overrides Cache-Control with immutable long-lived caching for /assets/*', () => {
    expect(content).toContain('/assets/*');
    expect(content).toContain('! Cache-Control');
    expect(content).toContain('Cache-Control: public, max-age=31536000, immutable');
  });
});
