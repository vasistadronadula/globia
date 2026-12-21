import { describe, it, expect, vi, afterEach } from 'vitest';
import { verifyOutdoorPanorama, pickVerifiedLocation } from '../lib/verifyStreetView.js';

describe('verifyStreetView helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('returns original location immediately when Google Maps key is unset', async () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_MAPS_API_KEY', '');
    const loc = { lat: 48.8566, long: 2.3522, country: 'FR' };
    const res = await verifyOutdoorPanorama(loc);
    expect(res).toEqual(loc);
  });

  it('rejects ZERO_RESULTS and unofficial non-Google photospheres and resolves verified outdoor spot', async () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_MAPS_API_KEY', 'test-key-123');
    const fetchMock = vi.fn(async (url) => {
      if (url.includes('10.1')) {
        return { ok: true, json: async () => ({ status: 'ZERO_RESULTS' }) };
      }
      if (url.includes('20.2')) {
        return {
          ok: true,
          json: async () => ({
            status: 'OK',
            pano_id: 'CAoSLEFGMVFpcFBhZ123',
            copyright: '© Random Contributor',
            location: { lat: 20.2, lng: 20.2 },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          status: 'OK',
          pano_id: 'OFFICIAL_PANO_99',
          copyright: '© 2026 Google',
          location: { lat: 35.68951, lng: 139.69172 },
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const pool = [
      { lat: 10.1, long: 10.1, country: 'XX' },
      { lat: 20.2, long: 20.2, country: 'YY' },
      { lat: 35.6895, long: 139.6917, country: 'JP' },
    ];

    const { location, remaining } = await pickVerifiedLocation(pool, {
      sequential: true,
      requireOfficial: true,
    });

    expect(location).toMatchObject({
      lat: 35.68951,
      long: 139.69172,
      country: 'JP',
      verifiedPanoId: 'OFFICIAL_PANO_99',
    });
    expect(remaining).toHaveLength(0);
  });
});
