import { useEffect, useState } from "react";
import AccountView from "./accountView";
import { clearProgressionCache } from "./utils/progressionCache";
import EloView from "./eloView";
import { useTranslation } from '@/components/useTranslations';
import CountryFlag from './utils/countryFlag';
import { nameGlowProps, GlowName } from './utils/usernameWithFlag';
import { resolveLeague } from './utils/leagues';
import { formatPlayTime, formatWinRate, joinedAgo } from '../shared/profile/series';
import { FaUser, FaTrophy, FaGlobe, FaGamepad, FaBolt, FaClock } from "react-icons/fa6";

export default function PublicProfile({ profileData, eloData }) {
    const { t: text, lang } = useTranslation("common");
    const [activePage, setActivePage] = useState("profile");

    // The next visit refetches the graphs, so games played since are on them.
    useEffect(() => clearProgressionCache, []);

    const navigationItems = [
        { key: "profile", label: text("profile"), Icon: FaUser },
        { key: "elo", label: text("ELO"), Icon: FaTrophy },
    ];

    const renderContent = () => {
        switch (activePage) {
            case "profile":
                return (
                    <div className="profile-content">
                        <AccountView
                            accountData={profileData}
                            eloData={eloData}
                            session={null}
                            isPublic={true}
                            username={profileData?.username}
                            viewingPublicProfile={true}
                        />
                    </div>
                );
            case "elo":
                return (
                    <div className="elo-content">
                        <EloView
                            eloData={eloData}
                            session={null}
                            isPublic={true}
                            username={profileData?.username}
                            viewingPublicProfile={true}
                        />
                    </div>
                );
            default:
                return null;
        }
    };

    const headerGlow = nameGlowProps(profileData?.cosmetics?.equipped?.nameGlow);
    const initial = String(profileData?.username || 'G').trim().charAt(0).toUpperCase() || 'G';
    const currentLeague = eloData ? resolveLeague(eloData.elo, eloData.league) : null;
    const xpVal = Number(profileData?.totalXp || 0).toLocaleString(lang);
    const eloVal = typeof eloData?.elo === 'number' ? Math.round(eloData.elo).toLocaleString(lang) : '—';
    const gamesCount = (profileData?.gamesLen || profileData?.gamesPlayed || 0).toLocaleString(lang);
    const wins = eloData?.duels_wins || 0;
    const losses = eloData?.duels_losses || 0;
    const winRateVal = (wins + losses) > 0 ? formatWinRate(wins, losses) : '—';
    const timeVal = eloData?.playTimeSeconds ? formatPlayTime(eloData.playTimeSeconds, text) : joinedAgo(profileData?.createdAt, text);

    return (
        <div className="public-profile-container">
            <div className="public-profile-content">
                {/* Dark Blue & White Executive Explorer Dossier Banner */}
                <section className="gb-profile-dossier" aria-label="Player summary">
                    <div className="gb-profile-cover" aria-hidden="true" />
                    <div className="public-profile-header">
                        <div className="public-profile-identity">
                            <div className="public-profile-avatar" aria-hidden="true">
                                <span>{initial}</span>
                            </div>
                            <div className="public-profile-title-wrap">
                                <h1>
                                    <GlowName glow={headerGlow}>{profileData?.username}</GlowName>
                                    {profileData?.countryCode && (
                                        <span className="public-profile-flag-pill">
                                            <CountryFlag countryCode={profileData.countryCode} style={{ fontSize: '0.88em' }} />
                                        </span>
                                    )}
                                </h1>
                                <div className="public-profile-badges">
                                    <span className="gb-profile-role-pill">
                                        <FaGlobe aria-hidden="true" /> Globia Explorer
                                    </span>
                                    {currentLeague && (
                                        <span className="gb-profile-league-pill">
                                            <span>{currentLeague.emoji}</span>
                                            <span>{currentLeague.name}</span>
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <nav className="public-profile-nav" aria-label="Profile views">
                            {navigationItems.map(({ key, label, Icon }) => (
                                <button
                                    key={key}
                                    type="button"
                                    aria-label={label}
                                    aria-pressed={activePage === key}
                                    className={`public-profile-nav-item ${activePage === key ? 'active' : ''}`}
                                    onClick={() => setActivePage(key)}
                                >
                                    <span className="nav-icon"><Icon aria-hidden="true" /></span>
                                    <span className="nav-label">{label}</span>
                                </button>
                            ))}
                        </nav>
                    </div>

                    {/* Executive 4-Card KPI Summary Strip */}
                    <div className="gb-profile-kpis">
                        <div className="gb-kpi-card">
                            <div className="gb-kpi-label"><FaBolt aria-hidden="true" /> Total XP</div>
                            <div className="gb-kpi-value">{xpVal}</div>
                        </div>
                        <div className="gb-kpi-card">
                            <div className="gb-kpi-label"><FaTrophy aria-hidden="true" /> Ranked ELO</div>
                            <div className="gb-kpi-value">{eloVal}</div>
                        </div>
                        <div className="gb-kpi-card">
                            <div className="gb-kpi-label"><FaGamepad aria-hidden="true" /> {text("profileGames")}</div>
                            <div className="gb-kpi-value">{gamesCount}</div>
                        </div>
                        <div className="gb-kpi-card">
                            <div className="gb-kpi-label"><FaClock aria-hidden="true" /> {(wins + losses) > 0 ? text("win_rate") : text("profileJoined")}</div>
                            <div className="gb-kpi-value">{(wins + losses) > 0 ? winRateVal : timeVal}</div>
                        </div>
                    </div>
                </section>

                {/* Detailed Dashboard Body */}
                <div className="public-profile-body">
                    {renderContent()}
                </div>
            </div>

            <style jsx>{`
                .public-profile-container {
                    width: 100%;
                    padding: 0;
                    box-sizing: border-box;
                    font-family: "Exo 2", "Chakra Petch", -apple-system, BlinkMacSystemFont, sans-serif;
                }

                .public-profile-content {
                    max-width: 1180px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: clamp(14px, 2vw, 22px);
                }

                .gb-profile-dossier {
                    position: relative;
                    overflow: hidden;
                    border-radius: 26px;
                    background: linear-gradient(152deg, rgba(16, 42, 92, 0.84) 0%, rgba(7, 21, 47, 0.94) 60%, rgba(2, 8, 23, 0.96) 100%);
                    border: 1px solid rgba(255, 255, 255, 0.24);
                    border-top-color: rgba(255, 255, 255, 0.52);
                    box-shadow: 0 26px 68px rgba(2, 8, 23, 0.68), inset 0 1px 0 rgba(255, 255, 255, 0.36);
                }

                .gb-profile-cover {
                    height: 68px;
                    width: 100%;
                    background:
                        radial-gradient(ellipse 65% 140% at 85% 20%, rgba(59, 130, 246, 0.42), transparent 65%),
                        radial-gradient(ellipse 45% 120% at 15% 40%, rgba(255, 255, 255, 0.14), transparent 70%),
                        repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.04) 0 1px, transparent 1px 44px),
                        linear-gradient(90deg, #07152F 0%, #102D66 55%, #07152F 100%);
                    border-bottom: 1px solid rgba(255, 255, 255, 0.14);
                }

                .public-profile-header {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 16px 24px;
                    padding: 0 clamp(18px, 2.8vw, 30px) 18px;
                    margin-top: -26px;
                }

                .public-profile-identity {
                    display: flex;
                    align-items: flex-end;
                    gap: clamp(12px, 1.8vw, 18px);
                    flex: 1 1 auto;
                    min-width: 0;
                }

                .public-profile-avatar {
                    width: clamp(64px, 6.2vw, 78px);
                    height: clamp(64px, 6.2vw, 78px);
                    border-radius: 22px;
                    flex-shrink: 0;
                    display: grid;
                    place-items: center;
                    background: linear-gradient(145deg, #ffffff 0%, #dbeafe 100%);
                    border: 3px solid #07152F;
                    box-shadow: 0 12px 30px rgba(2, 8, 23, 0.56), 0 0 0 1px rgba(255, 255, 255, 0.72);
                    font-family: "Chakra Petch", "Exo 2", sans-serif;
                    font-size: clamp(24px, 2.8vw, 32px);
                    font-weight: 700;
                    color: #041029;
                }

                .public-profile-title-wrap {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                    padding-top: 28px;
                    min-width: 0;
                }

                .public-profile-header h1 {
                    margin: 0;
                    font-size: clamp(22px, 3vw, 34px);
                    font-weight: 700;
                    line-height: 1.12;
                    color: #ffffff;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    flex-wrap: wrap;
                    min-width: 0;
                    font-family: "Chakra Petch", "Exo 2", sans-serif;
                }

                .public-profile-flag-pill {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    padding: 4px 10px;
                    border-radius: 999px;
                    background: rgba(255, 255, 255, 0.12);
                    border: 1px solid rgba(255, 255, 255, 0.28);
                }

                .public-profile-badges {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 8px;
                }

                .gb-profile-role-pill,
                .gb-profile-league-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 4px 11px;
                    border-radius: 999px;
                    font-size: 12px;
                    font-weight: 600;
                    background: rgba(11, 34, 73, 0.85);
                    border: 1px solid rgba(255, 255, 255, 0.22);
                    color: #DBEAFE;
                }

                .gb-profile-league-pill {
                    background: rgba(255, 255, 255, 0.14);
                    color: #FFFFFF;
                }

                .public-profile-nav {
                    display: inline-flex;
                    flex: none;
                    gap: 4px;
                    padding: 4px;
                    margin-top: 22px;
                    border-radius: 999px;
                    background: rgba(2, 8, 23, 0.62);
                    border: 1px solid rgba(255, 255, 255, 0.22);
                }

                .public-profile-nav-item {
                    display: inline-flex;
                    align-items: center;
                    gap: 7px;
                    padding: 9px 18px;
                    background: transparent;
                    border: 1px solid transparent;
                    border-radius: 999px;
                    color: rgba(219, 234, 254, 0.85);
                    font-size: 13px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 160ms ease;
                    white-space: nowrap;
                    font-family: "Chakra Petch", "Exo 2", sans-serif;
                }

                .public-profile-nav-item:hover {
                    color: #ffffff;
                    background: rgba(255, 255, 255, 0.1);
                }

                .public-profile-nav-item.active {
                    background: linear-gradient(145deg, #ffffff 0%, #dbeafe 100%);
                    border-color: #ffffff;
                    color: #041029;
                    box-shadow: 0 8px 22px rgba(2, 8, 23, 0.44);
                }

                .gb-profile-kpis {
                    display: grid;
                    grid-template-columns: repeat(4, minmax(0, 1fr));
                    gap: 10px;
                    padding: 0 clamp(18px, 2.8vw, 30px) clamp(16px, 2.2vw, 24px);
                }

                .gb-kpi-card {
                    padding: 12px 14px;
                    border-radius: 16px;
                    background: rgba(2, 8, 23, 0.56);
                    border: 1px solid rgba(255, 255, 255, 0.18);
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                }

                .gb-kpi-label {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 11px;
                    font-weight: 600;
                    letter-spacing: 0.06em;
                    text-transform: uppercase;
                    color: #93C5FD;
                }

                .gb-kpi-value {
                    font-family: "Chakra Petch", "Exo 2", sans-serif;
                    font-size: clamp(18px, 2.2vw, 24px);
                    font-weight: 700;
                    color: #FFFFFF;
                    font-variant-numeric: tabular-nums;
                }

                .nav-icon {
                    font-size: 13px;
                    display: inline-flex;
                    align-items: center;
                }

                .public-profile-body {
                    padding-bottom: 24px;
                    font-family: "Exo 2", "Chakra Petch", sans-serif;
                }

                .profile-content, .elo-content {
                    animation: fadeIn 220ms cubic-bezier(0.22, 1, 0.36, 1);
                }

                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(8px); }
                    to { opacity: 1; transform: translateY(0); }
                }

                @media (max-width: 780px) {
                    .gb-profile-kpis {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }
                }

                @media (max-width: 679px) {
                    .gb-profile-cover {
                        height: 52px;
                    }
                    .public-profile-header {
                        padding: 0 14px 14px;
                        gap: 12px;
                    }
                    .public-profile-avatar {
                        width: 56px;
                        height: 56px;
                        border-radius: 16px;
                        font-size: 22px;
                    }
                    .public-profile-header h1 {
                        font-size: clamp(18px, 5vw, 24px);
                        overflow-wrap: anywhere;
                    }
                    .public-profile-nav {
                        width: 100%;
                        margin-top: 4px;
                    }
                    .public-profile-nav-item {
                        flex: 1;
                        justify-content: center;
                        padding: 8px 10px;
                    }
                    .gb-profile-kpis {
                        padding: 0 14px 14px;
                        gap: 8px;
                    }
                }
            `}</style>
        </div>
    );
}
