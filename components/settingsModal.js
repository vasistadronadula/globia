import { useState, useEffect } from "react";
import { EXPLICIT_LANGUAGE_KEY } from "@/components/utils/playgamaStorage";
import gameStorage from "@/components/utils/localStorage";
import { Modal } from "react-responsive-modal";
import { useTranslation } from '@/components/useTranslations';
import { navigate } from '@/lib/basePath';
import { FaCircleInfo, FaGear, FaVolumeHigh, FaSliders, FaUserShield } from "react-icons/fa6";
import { useMultiplayer } from '@/components/multiplayer/MultiplayerProvider';
import ConfirmModal from './ui/Modal';
import { signOut } from '@/components/auth/auth';
import { toast } from 'react-toastify';
import VolumeSliders from './ui/volumeSliders';
import { getStrictFloor } from './utils/leagues';

export default function SettingsModal({ shown, onClose, options, setOptions, inCrazyGames, inGameDistribution, isApp, multiplayerEmotesEnabled, setMultiplayerEmotesEnabled, multiplayerChatEnabled, setMultiplayerChatEnabled, session, setSession, ws, onOpenAbout }) {
    const { t: text } = useTranslation("common");

    const loggedIn = !!session?.token?.secret;
    const [accountSettings, setAccountSettings] = useState(null);

    const { subscribeMessages } = useMultiplayer();
    useEffect(() => {
        if (!shown || !loggedIn || !ws) return;

        const unsubscribe = subscribeMessages((data) => {
            if (data.type === 'friends') {
                setAccountSettings({
                    allowFriendReq: !!data.allowFriendReq,
                    hideLastSeen: !!data.hideLastSeen,
                    strictMatchmaking: !!data.strictMatchmaking,
                });
            }
        });
        ws.send(JSON.stringify({ type: 'getFriends' }));

        return unsubscribe;
    }, [shown, loggedIn, ws, subscribeMessages]);

    const toggleAllowFriendReq = (checked) => {
        setAccountSettings((prev) => ({ ...prev, allowFriendReq: checked }));
        ws?.send(JSON.stringify({ type: 'setAllowFriendReq', allow: checked }));
    };
    const toggleHideLastSeen = (checked) => {
        setAccountSettings((prev) => ({ ...prev, hideLastSeen: checked }));
        ws?.send(JSON.stringify({ type: 'setHideLastSeen', hide: checked }));
    };
    const toggleStrictMatchmaking = (checked) => {
        setAccountSettings((prev) => ({ ...prev, strictMatchmaking: checked }));
        ws?.send(JSON.stringify({ type: 'setStrictMatchmaking', strict: checked }));
    };

    const strictEligible = (session?.token?.elo ?? 0) >= getStrictFloor();
    const [strictInfoShown, setStrictInfoShown] = useState(false);

    const [deleteStep, setDeleteStep] = useState(0);
    const [deleteConfirmText, setDeleteConfirmText] = useState('');
    const [deleting, setDeleting] = useState(false);
    const [restoring, setRestoring] = useState(false);

    const username = session?.token?.username || '';
    const confirmMatches = deleteConfirmText.trim().toLowerCase() === username.toLowerCase() && username.length > 0;
    const handleDeleteAccount = async () => {
        if (deleting || !confirmMatches) return;
        setDeleting(true);
        try {
            const res = await fetch(window.cConfig.apiUrl + '/api/deleteAccount', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ secret: session?.token?.secret }),
            });
            if (res.ok) {
                setDeleteStep(0);
                signOut();
            } else {
                const data = await res.json().catch(() => ({}));
                toast.error(data.error || data.message || text("deleteAccountFailed"));
                setDeleting(false);
            }
        } catch (e) {
            toast.error(text("deleteAccountFailed"));
            setDeleting(false);
        }
    };

    const pendingDeletion = !!session?.token?.pendingDeletion;
    const scheduledDeletionAt = session?.token?.scheduledDeletionAt;
    const handleRestore = async () => {
        if (restoring) return;
        setRestoring(true);
        try {
            const res = await fetch(window.cConfig.apiUrl + '/api/cancelDeletion', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ secret: session?.token?.secret }),
            });
            if (res.ok) {
                setSession?.((prev) => prev ? { token: { ...prev.token, pendingDeletion: false, scheduledDeletionAt: null } } : prev);
                toast.success(text("accountRestoredBody"));
            } else {
                const data = await res.json().catch(() => ({}));
                toast.error(data.error || text("deleteAccountFailed"));
            }
        } catch (e) {
            toast.error(text("deleteAccountFailed"));
        } finally {
            setRestoring(false);
        }
    };

    const handleUnitsChange = (event) => {
        setOptions((prevOptions) => ({ ...prevOptions, units: event.target.value }));
    };

    const handleMapTypeChange = (event) => {
        setOptions((prevOptions) => ({ ...prevOptions, mapType: event.target.value }));
    };

    const handleLanguageChange = (event) => {
        if (process.env.NEXT_PUBLIC_6X === "true") gameStorage.setItem(EXPLICIT_LANGUAGE_KEY, "1");
        setOptions((prevOptions) => ({ ...prevOptions, language: event.target.value }));
    };

    if (!options) return null;

    return (
        <Modal
            id=""
            styles={{
                modal: {
                    zIndex: 100,
                    color: 'white',
                    padding: '0px',
                    borderRadius: '0',
                    margin: '0',
                    maxWidth: 'none',
                    width: '100vw',
                    height: '100vh',
                    background: 'linear-gradient(rgba(2, 8, 23, 0.72), rgba(7, 21, 47, 0.8)), var(--site-bg) center/cover no-repeat, var(--site-bg-lqip) center/cover no-repeat',
                },
            }}
            classNames={{
                modal: 'g2_modal settingsPage gb-settings-page',
                modalContainer: 'settingsPageContainer'
            }}
            open={shown}
            center
            onClose={onClose}
            showCloseIcon={false}
            animationDuration={0}
            blockScroll={false}
            aria-labelledby="settings-page-title"
        >
            <div className="gb-settings-window">
                <header className="gb-settings-head">
                    <div className="gb-settings-titleWrap">
                        <span className="gb-settings-icon" aria-hidden="true"><FaGear /></span>
                        <h1 id="settings-page-title" className="gb-settings-title">{text("settings")}</h1>
                    </div>
                    <button type="button" className="gb-settings-back" onClick={onClose}>
                        {text("back")}
                    </button>
                </header>

                <div className="gb-settings-scroll">
                    {/* Audio Section */}
                    <section className="gb-settings-section">
                        <h2 className="gb-settings-secTitle">
                            <FaVolumeHigh aria-hidden="true" />
                            <span>{text("audioSettings")}</span>
                        </h2>
                        <div className="gb-settings-grid">
                            <VolumeSliders rowClassName="gb-settings-row" />
                        </div>
                    </section>

                    {/* General Gameplay Section */}
                    <section className="gb-settings-section">
                        <h2 className="gb-settings-secTitle">
                            <FaSliders aria-hidden="true" />
                            <span>{text("generalSettings")}</span>
                        </h2>
                        <div className="gb-settings-grid">
                            <div className="gb-settings-row">
                                <label htmlFor="units">{text("units")}</label>
                                <select className="g2_input gb-settings-select" id="units" value={options.units} onChange={handleUnitsChange}>
                                    <option value="metric">{text("metric")}</option>
                                    <option value="imperial">{text("imperial")}</option>
                                </select>
                            </div>

                            <div className="gb-settings-row">
                                <label htmlFor="mapType">{text("mapType")}</label>
                                <select className="g2_input gb-settings-select" id="mapType" value={options.mapType} onChange={handleMapTypeChange}>
                                    <option value="m">{text("normal")}</option>
                                    <option value="s">{text("satellite")}</option>
                                    <option value="p">{text("terrain")}</option>
                                    <option value="y">{text("hybrid")}</option>
                                </select>
                            </div>

                            {!inCrazyGames && !inGameDistribution && (
                                <>
                                    <div className="gb-settings-row">
                                        <label htmlFor="language">{text("language")}</label>
                                        <select className="g2_input gb-settings-select" id="language" value={options.language} onChange={handleLanguageChange}>
                                            <option value="en">English</option>
                                            <option value="es">Español</option>
                                            <option value="fr">Français</option>
                                            <option value="de">Deutsch</option>
                                            <option value="ru">Русский</option>
                                        </select>
                                    </div>

                                    {typeof setMultiplayerEmotesEnabled === 'function' && (
                                        <div className="gb-settings-row">
                                            <label htmlFor="mpEmotes">{text("multiplayerEmoteReactions")}</label>
                                            <input className="gb-settings-check" type="checkbox" id="mpEmotes" checked={!!multiplayerEmotesEnabled} onChange={() => setMultiplayerEmotesEnabled(!multiplayerEmotesEnabled)} />
                                        </div>
                                    )}

                                    {typeof setMultiplayerChatEnabled === 'function' && (
                                        <div className="gb-settings-row">
                                            <label htmlFor="mpChat">{text("multiplayerChat")}</label>
                                            <input className="gb-settings-check" type="checkbox" id="mpChat" checked={!!multiplayerChatEnabled} onChange={() => setMultiplayerChatEnabled(!multiplayerChatEnabled)} />
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </section>

                    {/* Account & Privacy Section */}
                    {loggedIn && (
                        <section className="gb-settings-section">
                            <h2 className="gb-settings-secTitle">
                                <FaUserShield aria-hidden="true" />
                                <span>{text("accountSettings")}</span>
                            </h2>
                            <div className="gb-settings-grid">
                                <div className="gb-settings-row">
                                    <label htmlFor="allowFriendReq">{text("allowFriendRequests")}</label>
                                    <input
                                        className="gb-settings-check"
                                        type="checkbox"
                                        id="allowFriendReq"
                                        checked={!!accountSettings?.allowFriendReq}
                                        disabled={accountSettings === null}
                                        onChange={(e) => toggleAllowFriendReq(e.target.checked)}
                                    />
                                </div>
                                <div className="gb-settings-row">
                                    <label htmlFor="hideLastSeen">{text("hideMyLastSeen")}</label>
                                    <input
                                        className="gb-settings-check"
                                        type="checkbox"
                                        id="hideLastSeen"
                                        checked={!!accountSettings?.hideLastSeen}
                                        disabled={accountSettings === null}
                                        onChange={(e) => toggleHideLastSeen(e.target.checked)}
                                    />
                                </div>
                                {strictEligible && (
                                    <div className="gb-settings-row gb-settings-row--full">
                                        <label htmlFor="strictMatchmaking">
                                            {text("strictMatchmaking")}
                                            <button
                                                type="button"
                                                className="settings-info-btn"
                                                aria-label={text("strictMatchmakingHint")}
                                                onClick={() => setStrictInfoShown((s) => !s)}
                                            ><FaCircleInfo /></button>
                                        </label>
                                        <input
                                            className="gb-settings-check"
                                            type="checkbox"
                                            id="strictMatchmaking"
                                            checked={!!accountSettings?.strictMatchmaking}
                                            disabled={accountSettings === null}
                                            onChange={(e) => toggleStrictMatchmaking(e.target.checked)}
                                        />
                                    </div>
                                )}
                            </div>
                            {strictEligible && strictInfoShown && (
                                <div className="settings-info-card gb-settings-info">{text("strictMatchmakingHint")}</div>
                            )}

                            <div className="gb-settings-actions">
                                <button type="button" className="logout-button logout-button--solid" onClick={() => signOut()}>
                                    {text("logOut")}
                                </button>

                                {!inCrazyGames && (
                                    pendingDeletion ? (
                                        <button type="button" className="gb-settings-restoreBtn" onClick={handleRestore} disabled={restoring}>
                                            {text("restoreAccount")}
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            className="gb-settings-deleteBtn"
                                            onClick={() => { setDeleteConfirmText(''); setDeleteStep(1); }}
                                        >
                                            {text("deleteAccount")}
                                        </button>
                                    )
                                )}
                            </div>
                            {!inCrazyGames && pendingDeletion && (
                                <p className="gb-settings-delNote">
                                    {scheduledDeletionAt
                                        ? text("accountScheduledForDeletion", { date: new Date(scheduledDeletionAt).toLocaleDateString() })
                                        : text("accountScheduledForDeletionShort")}
                                </p>
                            )}
                        </section>
                    )}

                    {inCrazyGames && (
                        <a href={navigate("/privacy-crazygames")} target="_blank" rel="noreferrer" className="gb-settings-privacyLink">
                            Privacy Policy
                        </a>
                    )}
                </div>
            </div>

            {/* Step 1 — warning + consequences */}
            <ConfirmModal
                isOpen={deleteStep === 1}
                onClose={() => setDeleteStep(0)}
                title={text("deleteAccountConfirmTitle")}
                variant="error"
                disableBackdropClose={true}
                actions={
                    <>
                        <button onClick={() => setDeleteStep(0)} style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)' }}>
                            {text("cancel")}
                        </button>
                        <button onClick={() => setDeleteStep(2)} style={{ background: '#dc3545', border: '2px solid #dc3545' }}>
                            {text("continue")}
                        </button>
                    </>
                }
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left' }}>
                    <p style={{ margin: 0, color: 'rgba(255, 255, 255, 0.9)' }}>{text("deleteAccountConfirmBody", { days: 30 })}</p>
                    <p style={{ margin: 0, color: 'rgba(255, 255, 255, 0.8)', fontSize: '14px' }}>{text("deleteAccountLossList")}</p>
                </div>
            </ConfirmModal>

            {/* Step 2 — type-to-confirm */}
            <ConfirmModal
                isOpen={deleteStep === 2}
                onClose={() => { if (!deleting) setDeleteStep(0); }}
                title={text("deleteAccountFinalTitle")}
                variant="error"
                disableBackdropClose={true}
                actions={
                    <>
                        <button onClick={() => setDeleteStep(0)} disabled={deleting} style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)' }}>
                            {text("cancel")}
                        </button>
                        <button
                            onClick={handleDeleteAccount}
                            disabled={deleting || !confirmMatches}
                            style={{ background: '#dc3545', border: '2px solid #dc3545', opacity: (deleting || !confirmMatches) ? 0.5 : 1 }}
                        >
                            {deleting ? text("deleting") : text("deleteAccountPermanently")}
                        </button>
                    </>
                }
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left' }}>
                    <p style={{ margin: 0, color: 'rgba(255, 255, 255, 0.9)' }}>
                        {text("deleteAccountTypeToConfirm", { username })}
                    </p>
                    <input
                        type="text"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder={username}
                        style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.05)', color: 'white', fontSize: '14px', fontFamily: '"Exo 2", "Chakra Petch", sans-serif', boxSizing: 'border-box' }}
                    />
                </div>
            </ConfirmModal>
        </Modal>
    );
}
