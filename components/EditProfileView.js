import { useEffect, useState } from "react";
import { useTranslation } from '@/components/useTranslations';
import CountrySelectorModal from "./countrySelectorModal";
import CountryFlag from "./utils/countryFlag";
import { nameGlowProps, GlowName } from "./utils/usernameWithFlag";
import { fetchWithFallback } from "./utils/retryFetch";
import { signOut } from "@/components/auth/auth";
import PendingNameChangeModal from "./pendingNameChangeModal";
import { createPortal } from "react-dom";
import { FaPen, FaGlobe, FaPalette, FaRightFromBracket, FaCheck, FaTriangleExclamation } from "react-icons/fa6";

export default function EditProfileView({
  accountData,
  setAccountData,
  eloData,
  session,
  setSession,
  ws,
  onOpenShop,
  onDone,
}) {
  const { t: text } = useTranslation("common");
  const secret = session?.token?.secret;
  const isForcedNameChange = !!session?.token?.pendingNameChange;

  const [usernameInput, setUsernameInput] = useState(accountData?.username || session?.token?.username || "");
  const [savingName, setSavingName] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [showCountrySelector, setShowCountrySelector] = useState(false);
  const [showForcedNameChangeModal, setShowForcedNameChangeModal] = useState(false);
  const [currentCountry, setCurrentCountry] = useState(accountData?.countryCode || session?.token?.countryCode || null);

  useEffect(() => {
    if (accountData?.username) setUsernameInput(accountData.username);
    if (accountData?.countryCode !== undefined) setCurrentCountry(accountData.countryCode || null);
  }, [accountData?.username, accountData?.countryCode]);

  const glow = nameGlowProps(session?.token?.cosmetics?.equipped?.nameGlow);
  const displayName = accountData?.username || session?.token?.username || "Explorer";
  const initial = String(displayName).trim().charAt(0).toUpperCase() || "G";
  const cooldownDays = Number(accountData?.daysUntilNameChange || 0);
  const canEditUsername = isForcedNameChange || (!!accountData?.canChangeUsername && cooldownDays <= 0);

  const handleSaveUsername = async (e) => {
    e.preventDefault();
    if (isForcedNameChange) {
      setShowForcedNameChangeModal(true);
      return;
    }
    const nextName = usernameInput.trim();
    if (!nextName || nextName.length < 3) {
      setStatusMsg({ type: "error", text: "Username must be at least 3 characters." });
      return;
    }
    if (nextName === displayName) {
      setStatusMsg({ type: "info", text: "That is already your active username." });
      return;
    }
    if (!secret) {
      setStatusMsg({ type: "error", text: "Please sign out and sign back in to update your profile." });
      return;
    }

    setSavingName(true);
    setStatusMsg(null);
    try {
      const checkRes = await fetch(window.cConfig.apiUrl + "/api/checkIfNameChangeProgress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: secret }),
      });
      const checkData = await checkRes.json().catch(() => ({}));
      if (checkData?.name) {
        setStatusMsg({ type: "error", text: text("nameChangeInProgress", { name: checkData.name }) });
        setSavingName(false);
        return;
      }

      const res = await fetchWithFallback(
        (window.cConfig.authUrl || window.cConfig.apiUrl) + "/api/setName",
        window.cConfig.apiUrl + "/api/setName",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: nextName, token: secret }),
        },
        "setName",
      );

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (setAccountData) {
          setAccountData((prev) => ({
            ...prev,
            username: nextName,
            canChangeUsername: false,
            recentChange: true,
          }));
        }
        if (setSession) {
          setSession((prev) => (prev ? { ...prev, token: { ...prev.token, username: nextName } } : prev));
        }
        setStatusMsg({ type: "success", text: text("nameChanged") || "Username updated!" });
      } else {
        setStatusMsg({ type: "error", text: data?.message || "Could not update username." });
      }
    } catch (err) {
      setStatusMsg({ type: "error", text: "Network error while saving profile." });
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="gb-edit-profile">
      {/* Live Identity Preview */}
      <div className="gb-edit-preview">
        <div className="gb-edit-preview__id">
          <div className="gb-edit-avatar" aria-hidden="true">{initial}</div>
          <div>
            <div className="gb-edit-preview__name">
              <GlowName glow={glow}>{displayName}</GlowName>
              {currentCountry && <CountryFlag countryCode={currentCountry} size={1.1} />}
            </div>
            <div className="gb-edit-preview__meta">
              <span>{Number(accountData?.totalXp || 0).toLocaleString()} XP</span>
              {typeof eloData?.elo === "number" && (
                <span>• {Math.round(eloData.elo).toLocaleString()} ELO</span>
              )}
            </div>
          </div>
        </div>
        {onDone && (
          <button type="button" className="gb-edit-btn-secondary" onClick={onDone}>
            Back to Profile
          </button>
        )}
      </div>

      {/* Main 2-Column Edit Grid */}
      <div className="gb-edit-grid">
        {/* Card 1: Username */}
        <section className="gb-edit-card">
          <h3 className="gb-edit-card__title">
            <FaPen aria-hidden="true" /> Display Username
          </h3>
          <p className="gb-edit-card__desc">
            Shown on leaderboards, player cards, and public explorer dossiers.
          </p>

          <form onSubmit={handleSaveUsername} className="gb-edit-form">
            <input
              type="text"
              className="gb-edit-input"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              maxLength={24}
              placeholder="Enter new username"
              disabled={!canEditUsername || savingName}
            />
            <button
              type="submit"
              className="gb-edit-btn-primary"
              disabled={!canEditUsername || savingName}
            >
              <FaCheck aria-hidden="true" />
              {savingName ? "Saving..." : isForcedNameChange ? (text("changeName") || "Set Name") : "Save Name"}
            </button>
          </form>

          {!isForcedNameChange && cooldownDays > 0 && (
            <div className="gb-edit-notice">
              <FaTriangleExclamation aria-hidden="true" />
              {text("nameChangeCooldown", { days: cooldownDays })}
            </div>
          )}
          {!isForcedNameChange && accountData?.recentChange && cooldownDays <= 0 && (
            <div className="gb-edit-notice">
              <FaTriangleExclamation aria-hidden="true" />
              {text("recentChange")}
            </div>
          )}
          {statusMsg && (
            <div className={`gb-edit-status gb-edit-status--${statusMsg.type}`} role="status">
              {statusMsg.text}
            </div>
          )}
        </section>

        {/* Card 2: Country Flag & Visual Identity */}
        <section className="gb-edit-card">
          <h3 className="gb-edit-card__title">
            <FaGlobe aria-hidden="true" /> Country Flag & Look
          </h3>
          <p className="gb-edit-card__desc">
            Choose the country flag and free cosmetic effects displayed next to your name.
          </p>

          <div className="gb-edit-actions-col">
            <button
              type="button"
              className="gb-edit-btn-secondary"
              onClick={() => setShowCountrySelector(true)}
            >
              {currentCountry ? (
                <>
                  <CountryFlag countryCode={currentCountry} size={1.15} />
                  <span>{text("changeFlag") || "Change Country Flag"}</span>
                </>
              ) : (
                <>
                  <FaGlobe aria-hidden="true" />
                  <span>{text("setFlag") || "Select Country Flag"}</span>
                </>
              )}
            </button>

            {onOpenShop && (
              <button
                type="button"
                className="gb-edit-btn-primary"
                onClick={onOpenShop}
              >
                <FaPalette aria-hidden="true" />
                <span>Customize Glows, Pins & Backgrounds (Free)</span>
              </button>
            )}

            <button
              type="button"
              className="gb-edit-btn-danger"
              onClick={() => signOut()}
            >
              <FaRightFromBracket aria-hidden="true" />
              <span>{text("logOut") || "Sign Out"}</span>
            </button>
          </div>
        </section>
      </div>

      {showForcedNameChangeModal && typeof document !== "undefined" && createPortal(
        <PendingNameChangeModal
          session={session}
          isOpen={showForcedNameChangeModal}
          onClose={() => setShowForcedNameChangeModal(false)}
        />,
        document.body
      )}

      {showCountrySelector && (
        <CountrySelectorModal
          shown={showCountrySelector}
          onClose={() => setShowCountrySelector(false)}
          currentCountry={currentCountry}
          onSelect={(newCountry) => {
            setCurrentCountry(newCountry);
            if (setAccountData) {
              setAccountData((prev) => ({ ...prev, countryCode: newCountry }));
            }
            if (setSession) {
              setSession((prev) => (prev ? { ...prev, token: { ...prev.token, countryCode: newCountry } } : prev));
            }
          }}
          session={session}
          ws={ws}
        />
      )}
    </div>
  );
}
