import { useEffect, useState, useCallback, useMemo } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Navbar from '@/components/ui/navbar';
import PublicProfile from '@/components/publicProfile';
import GlobeLoader from '@/components/ui/GlobeLoader';
import config from '@/clientConfig';
import { STARTING_ELO } from '@/components/utils/ratingFlags';
import { backgroundUrlForSku, accentForSku, accentStyleVars } from '@/lib/siteBackground';
import { useTranslation } from '@/components/useTranslations';

export default function UserProfilePage() {
  const router = useRouter();
  const { t: text } = useTranslation('common');
  const [username, setUsername] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [eloData, setEloData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Extract fetch function to be reusable
  const fetchPublicProfile = useCallback(async (lookup) => {
    setLoading(true);
    setError(null);

    const { apiUrl } = config();
    // id is the stable key (usernames change); username kept for old links
    const lookupQuery = lookup.id
      ? `id=${encodeURIComponent(lookup.id)}`
      : `username=${encodeURIComponent(lookup.username)}`;

    try {
      // Create fetch requests with timeout
      const fetchWithTimeout = (url, timeout = 10000) => {
        return Promise.race([
          fetch(url),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Request timeout')), timeout)
          )
        ]);
      };

      // Fetch profile and ELO data in parallel
      let profileResponse, eloResponse;
      try {
        [profileResponse, eloResponse] = await Promise.all([
          fetchWithTimeout(`${apiUrl}/api/publicProfile?${lookupQuery}`),
          fetchWithTimeout(`${apiUrl}/api/eloRank?${lookupQuery}`)
        ]);
      } catch (fetchError) {
        // Handle network errors, timeouts, or fetch failures
        if (fetchError.message === 'Request timeout') {
          setError('Request timed out. Please check your connection and try again.');
        } else if (fetchError.name === 'TypeError' && fetchError.message.includes('fetch')) {
          setError('Network error. Please check your internet connection.');
        } else {
          setError('Failed to connect to server. Please try again later.');
        }
        setLoading(false);
        return;
      }

      // Handle profile response
      if (!profileResponse.ok) {
        let errorMessage = 'Failed to load profile';
        
        try {
          if (profileResponse.status === 404) {
            errorMessage = 'User not found';
          } else if (profileResponse.status === 429) {
            const retryAfter = profileResponse.headers.get('Retry-After');
            errorMessage = retryAfter 
              ? `Too many requests. Please try again in ${retryAfter} seconds.`
              : 'Too many requests. Please try again later.';
          } else if (profileResponse.status === 400) {
            const data = await profileResponse.json().catch(() => ({}));
            errorMessage = data.message || 'Invalid username format';
          } else if (profileResponse.status === 500) {
            errorMessage = 'Server error. Please try again later.';
          } else if (profileResponse.status >= 500) {
            errorMessage = 'Server error. Please try again later.';
          } else {
            errorMessage = `Failed to load profile (${profileResponse.status})`;
          }
        } catch (parseError) {
          console.error('Error parsing error response:', parseError);
          errorMessage = `Failed to load profile (${profileResponse.status})`;
        }
        
        setError(errorMessage);
        setLoading(false);
        return;
      }

      // Parse profile JSON with error handling
      let profile;
      try {
        profile = await profileResponse.json();
      } catch (parseError) {
        console.error('Error parsing profile response:', parseError);
        setError('Invalid response from server. Please try again.');
        setLoading(false);
        return;
      }

      // Validate profile data structure
      if (!profile || typeof profile !== 'object') {
        setError('Invalid profile data received. Please try again.');
        setLoading(false);
        return;
      }

      // id-based visits don't know the username until the profile arrives
      if (lookup.id && profile.username) {
        setUsername(profile.username);
      }

      // Handle ELO response
      let eloDataToSet;
      if (!eloResponse.ok) {
        // ELO data is optional, continue without it
        console.warn('Failed to fetch ELO data:', eloResponse.status);
        eloDataToSet = {
          elo: profile.elo || STARTING_ELO,
          rank: profile.rank || 0,
          duels_wins: profile.duelStats?.wins || 0,
          duels_losses: profile.duelStats?.losses || 0,
          duels_tied: profile.duelStats?.ties || 0,
          win_rate: profile.duelStats?.winRate || 0
        };
      } else {
        try {
          const elo = await eloResponse.json();
          eloDataToSet = elo;
        } catch (parseError) {
          console.warn('Error parsing ELO response, using fallback:', parseError);
          eloDataToSet = {
            elo: profile.elo || STARTING_ELO,
            rank: profile.rank || 0,
            duels_wins: profile.duelStats?.wins || 0,
            duels_losses: profile.duelStats?.losses || 0,
            duels_tied: profile.duelStats?.ties || 0,
            win_rate: profile.duelStats?.winRate || 0
          };
        }
      }

      // ── Season 0 / OG normalisation.
      //
      // `seasonPeakElo`, `seasonPeakLeague` and `ogAccount` live on the User doc,
      // but this page assembles its view from TWO endpoints (publicProfile and
      // eloRank) and they have historically disagreed about who owns which
      // field. Pinning the badges to one endpoint means the day the other one
      // starts carrying them the badges silently stay dark. So: take the first
      // payload that actually has each field, once, here at the fetch boundary,
      // and hand components/publicProfile.js one settled shape.
      //
      // NOTHING IS INVENTED. A missing peak stays undefined and the badge does
      // not render — it is never back-filled from the current rating, which is
      // on a different scale entirely and would print a fictional career high.
      const firstNumber = (...vals) => {
        for (const v of vals) {
          const n = Number(v);
          if (Number.isFinite(n) && n > 0) return n;
        }
        return undefined;
      };
      const firstString = (...vals) => {
        for (const v of vals) {
          if (typeof v === 'string' && v.trim() !== '') return v;
        }
        return undefined;
      };

      setProfileData({
        ...profile,
        seasonPeakElo: firstNumber(profile.seasonPeakElo, profile.season0?.peakElo, eloDataToSet?.seasonPeakElo),
        seasonPeakLeague: firstString(profile.seasonPeakLeague, profile.season0?.peakLeague, eloDataToSet?.seasonPeakLeague),
        // `=== true` on every source: the badge is permanent, so nothing but a
        // real boolean true may grant it. WHO QUALIFIES is not decided here —
        // api/publicProfile.js resolves it (shared/season0/rank.js `hasSeason0`,
        // every account that was here for Season 0) and publishes one boolean.
        // This only picks whichever payload carried it.
        ogAccount: profile.ogAccount === true || eloDataToSet?.ogAccount === true,
      });
      setEloData(eloDataToSet);
      setLoading(false);
    } catch (err) {
      console.error('Unexpected error fetching public profile:', err);
      // Provide more specific error messages based on error type
      if (err.name === 'TypeError') {
        setError('Network error. Please check your connection.');
      } else if (err.message && err.message.includes('timeout')) {
        setError('Request timed out. Please try again.');
      } else {
        setError('An unexpected error occurred. Please try again later.');
      }
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Extract the lookup key from the URL
    // Supports /user?id=<account id> (stable) and /user?u=username (legacy)
    const { apiUrl } = config();

    // Get lookup from query parameters
    let extractedUsername = router.query.u;
    let extractedId = router.query.id;

    // Also check URL search params directly (for client-side navigation)
    if (!extractedUsername && !extractedId && typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      extractedUsername = urlParams.get('u');
      extractedId = urlParams.get('id');
    }

    if (!extractedUsername && !extractedId) {
      setLoading(false);
      setError('No username provided. Use format: /user?u=username');
      return;
    }

    if (extractedUsername) {
      setUsername(extractedUsername);
    }
    fetchPublicProfile({ username: extractedUsername, id: extractedId });
  }, [router.query.u, router.query.id, fetchPublicProfile]);

  // THE BACKGROUND OF THIS PAGE BELONGS TO ITS SUBJECT, NOT ITS READER.
  //
  // `--site-bg` is a per-VISITOR value: pages/_app.js writes it from the signed
  // in user's own equipped sku, so a page about somebody else was painted in
  // whatever city the reader happened to have bought. On the one screen that
  // exists to show off a player, that is backwards.
  //
  // Scoped to this page's shell and nowhere else — one custom property on the
  // element, which its ::before inherits — so it cannot leak into the menus or
  // survive a route change the way writing `--site-bg` on <html> would. The
  // reader's own background stays exactly as it was everywhere else on the site.
  //
  // Null (unknown sku, nothing equipped, still loading, portal build) leaves the
  // property unset and the CSS falls through to `var(--site-bg)`, which is the
  // behaviour this page has always had.
  const profileBackground = useMemo(
    () => backgroundUrlForSku(profileData?.cosmetics?.equipped?.background),
    [profileData]
  );

  // AND SO DO ITS COLOURS. The photograph moved to the subject above and the
  // chrome on top of it did not, which left a purple New York profile wearing
  // WorldGuessr green buttons — the exact mismatch the accent system was built
  // to end, just pointed at the wrong person.
  //
  // SAME SCOPING RULE, SAME REASON. These go inline on the shell beside
  // --profile-bg, NOT through applySiteAccent: that writes <html>, which is the
  // READER's slot, so a stranger's colours would repaint the reader's own menus
  // and outlive the route change. .user-profile-page is in the accent scope in
  // styles/globals.scss, so declaring them here is all it takes, and nothing
  // outside this element can see them.
  //
  // Null (nothing equipped, unknown sku, still loading, portal build) leaves all
  // seven unset and the scope's own fallbacks — the green literals — stand.
  const profileAccent = useMemo(
    () => accentStyleVars(accentForSku(profileData?.cosmetics?.equipped?.background)),
    [profileData]
  );

  // One object or none: React re-runs the whole inline style on identity change,
  // and `undefined` is what this page has always passed when it has nothing.
  const shellStyle = useMemo(() => {
    if (!profileBackground && !profileAccent) return undefined;
    return {
      ...(profileBackground ? { '--profile-bg': `url("${profileBackground}")` } : null),
      ...profileAccent,
    };
  }, [profileBackground, profileAccent]);

  return (
    <>
      <Head>
        <title>{username ? `${username}'s Profile - Globia` : 'User Profile - Globia'}</title>
        <meta name="description" content={username ? `View ${username}'s Globia profile stats, ELO rating, and achievements.` : 'View user profile on Globia'} />
      </Head>

      <Navbar />

      <div
        className="user-profile-page"
        style={shellStyle}
      >
        {loading && (
          <div className="loading-container">
            <GlobeLoader />
          </div>
        )}

        {error && (
          <div className="error-container">
            <div className="error-card">
              <h2>⚠️ {error}</h2>
              <p>The user profile could not be loaded.</p>
              <div className="error-actions">
                <button 
                  className="retry-button"
                  onClick={() => {
                    const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
                    const extractedUsername = router.query.u || urlParams?.get('u');
                    const extractedId = router.query.id || urlParams?.get('id');
                    if (extractedUsername || extractedId) {
                      fetchPublicProfile({ username: extractedUsername, id: extractedId });
                    } else {
                      setError('No username provided');
                    }
                  }}
                >
                  Retry
                </button>
                <button 
                  className="home-button"
                  onClick={() => router.push('/')}
                >
                  Go Home
                </button>
              </div>
            </div>
          </div>
        )}

        {!loading && !error && profileData && eloData && (
          <PublicProfile
            profileData={profileData}
            eloData={eloData}
          />
        )}
      </div>

      <style jsx>{`
        /* Page shell.
           Was \`background-attachment: fixed\` on this element, which is also the
           scroll container. Firefox cannot composite a fixed-attachment
           background, so it re-rasterised the full-viewport site background
           image plus the gradient on every scroll frame. The artwork now lives in a
           \`position: fixed\` ::before layer: identical visual, rasterised once.
           Same fix as Leaderboard.module.css and accountModal.css. */
        .user-profile-page {
          height: 100vh;
          height: 100dvh;
          width: 100%;
          max-width: 100vw;
          background-color: #020817;
          color: #ffffff;
          display: flex;
          flex-direction: column;
          position: relative;
          z-index: 0;
          overflow-x: hidden;
          overflow-y: auto !important;
          padding: clamp(16px, 2.6vh, 32px) clamp(14px, 3vw, 40px);
          box-sizing: border-box;
          font-family: "Exo 2", "Chakra Petch", -apple-system, BlinkMacSystemFont, sans-serif;
        }

        .user-profile-page::before {
          content: '';
          position: fixed;
          inset: 0;
          background:
            radial-gradient(circle at 22% 18%, rgba(37, 99, 235, 0.2), transparent 48%),
            radial-gradient(circle at 82% 76%, rgba(147, 197, 253, 0.14), transparent 50%),
            linear-gradient(160deg, rgba(2, 8, 23, 0.78) 0%, rgba(7, 21, 47, 0.64) 50%, rgba(2, 8, 23, 0.84) 100%),
            var(--profile-bg, var(--site-bg));
          background-size: cover;
          background-position: center;
          filter: blur(10px);
          pointer-events: none;
          z-index: -1;
        }

        .loading-container {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-height: calc(100vh - 120px);
          padding: 20px;
        }

        .error-container {
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: calc(100vh - 120px);
          padding: 20px;
        }

        .error-card {
          background: linear-gradient(148deg, rgba(16, 42, 92, 0.78) 0%, rgba(7, 21, 47, 0.92) 100%);
          backdrop-filter: blur(30px) saturate(190%);
          -webkit-backdrop-filter: blur(30px) saturate(190%);
          border: 1px solid rgba(255, 255, 255, 0.24);
          border-top-color: rgba(255, 255, 255, 0.56);
          border-radius: 26px;
          padding: 40px;
          max-width: 480px;
          text-align: center;
          color: #ffffff;
          box-shadow: 0 30px 90px rgba(2, 8, 23, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.42);
          width: 100%;
        }

        .error-card h2 {
          margin: 0 0 12px 0;
          font-size: clamp(22px, 4.5vw, 28px);
          color: #FFFFFF;
          font-family: "Chakra Petch", "Exo 2", -apple-system, BlinkMacSystemFont, sans-serif;
        }

        .error-card p {
          margin: 0 0 26px 0;
          font-size: 15px;
          color: rgba(219, 234, 254, 0.86);
          font-family: "Exo 2", "Chakra Petch", -apple-system, BlinkMacSystemFont, sans-serif;
        }

        .error-actions {
          display: flex;
          gap: 12px;
          justify-content: center;
          flex-wrap: wrap;
        }

        .error-card button {
          padding: 11px 24px;
          border: 1px solid rgba(255, 255, 255, 0.34);
          border-radius: 999px;
          background: rgba(11, 34, 73, 0.8);
          color: #ffffff;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.18s ease;
          font-family: "Chakra Petch", "Exo 2", -apple-system, BlinkMacSystemFont, sans-serif;
        }

        .error-card button.retry-button {
          background: linear-gradient(145deg, #ffffff 0%, #dbeafe 100%);
          border-color: #ffffff;
          color: #041029;
          box-shadow: 0 12px 28px rgba(2, 8, 23, 0.44), inset 0 1px 0 #ffffff;
        }

        .error-card button.retry-button:hover {
          filter: brightness(1.04);
          transform: translateY(-2px);
          box-shadow: 0 16px 36px rgba(59, 130, 246, 0.4), inset 0 1px 0 #ffffff;
        }

        .error-card button.home-button {
          background: rgba(11, 34, 73, 0.72);
          border-color: rgba(255, 255, 255, 0.32);
          color: #ffffff;
        }

        .error-card button.home-button:hover {
          background: rgba(29, 78, 216, 0.65);
          border-color: #FFFFFF;
          transform: translateY(-2px);
        }

        .error-card button:active {
          transform: translateY(0);
        }

        @media (max-width: 768px) {
          .user-profile-page {
            padding: 2.5vw;
          }

          .back-button-container {
            padding: 0;
            margin-bottom: 15px;
          }

          .back-to-wg-button {
            width: 100%;
            padding: 10px 20px;
            font-size: 14px;
          }

          .error-card {
            padding: 30px 20px;
          }

          .error-card button {
            padding: 10px 20px;
            font-size: 14px;
          }

          .loading-card {
            padding: 40px 30px;
          }
        }
      `}</style>
    </>
  );
}
