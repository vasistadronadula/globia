import { useEffect, useMemo, useRef } from 'react';
import {
  IoCalendarOutline,
  IoCheckmark,
  IoChevronUp,
  IoClose,
  IoCompassOutline,
  IoFlagOutline,
  IoFlashOutline,
  IoLogInOutline,
  IoMedalOutline,
  IoPeopleOutline,
  IoPersonAddOutline,
  IoPlay,
} from 'react-icons/io5';
import DailyMenuItem from '@/components/daily/DailyMenuItem';

/**
 * Builds the canonical list of lobby modes using existing game handlers and gating.
 */
export function useLobbyModes({
  text,
  session,
  hideAccountUi,
  maintenance,
  showQuizzesBadge,
  show2v2Badge,
  actions,
}) {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  return useMemo(() => {
    const unrankedLabel = hideAccountUi
      ? text('multiplayerMatch')
      : session?.token?.secret
        ? text('unrankedDuel')
        : text('findDuel');

    const modes = [
      {
        id: 'singleplayer',
        group: 'solo',
        tag: 'SOLO ARENA',
        label: text('singleplayer'),
        desc: 'Explore classic Street View locations worldwide',
        icon: <IoCompassOutline />,
        accent: 'solo',
        onLaunch: () => actionsRef.current.singleplayer?.(),
      },
      {
        id: 'daily',
        group: 'solo',
        tag: 'DAILY EVENT',
        label: text('dailyChallenge'),
        desc: '5 global daily rounds · Keep your streak alive',
        icon: <IoCalendarOutline />,
        accent: 'daily',
        isDaily: true,
        onLaunch: () => actionsRef.current.daily?.(),
      },
      {
        id: 'quizzes',
        group: 'solo',
        tag: 'QUIZ ARENA',
        label: text('quizModes'),
        desc: 'Flags, capitals, borders & continents speed quizzes',
        icon: <IoFlagOutline />,
        accent: 'quiz',
        badge: showQuizzesBadge ? text('newBest') : null,
        onLaunch: () => actionsRef.current.quizzes?.(),
      },
    ];

    if (!hideAccountUi) {
      modes.push({
        id: 'ranked',
        group: 'pvp',
        tag: '1V1 RANKED',
        label: text('rankedDuel'),
        desc: 'Competitive 1v1 ELO rating battleground',
        icon: <IoMedalOutline />,
        accent: 'ranked',
        onLaunch: () => actionsRef.current.ranked?.(),
      });
      modes.push({
        id: '2v2',
        group: 'pvp',
        tag: '2V2 SQUAD',
        label: text('twovtwo'),
        desc: 'Team up in 2v2 competitive squad duels',
        icon: <IoPeopleOutline />,
        accent: 'squad',
        badge: show2v2Badge ? text('newBest') : null,
        onLaunch: () => actionsRef.current.twoVTwo?.(),
      });
    }

    modes.push({
      id: 'unranked',
      group: 'pvp',
      tag: 'CASUAL 1V1',
      label: unrankedLabel,
      desc: 'Fast casual Street View duel with live opponents',
      icon: <IoFlashOutline />,
      accent: 'casual',
      onLaunch: () => actionsRef.current.unranked?.(),
    });

    modes.push({
      id: 'create',
      group: 'custom',
      tag: 'HOST ROOM',
      label: text('createGame'),
      desc: 'Create a custom lobby and invite your squad',
      icon: <IoPersonAddOutline />,
      accent: 'custom',
      disabled: !!maintenance,
      onLaunch: () => actionsRef.current.create?.(),
    });

    modes.push({
      id: 'join',
      group: 'custom',
      tag: 'ROOM CODE',
      label: text('joinGame'),
      desc: 'Join a private friend room using a code',
      icon: <IoLogInOutline />,
      accent: 'custom',
      disabled: !!maintenance,
      onLaunch: () => actionsRef.current.join?.(),
    });

    return modes;
  }, [text, session?.token?.secret, hideAccountUi, maintenance, showQuizzesBadge, show2v2Badge]);
}

/**
 * Free Fire–inspired Bottom Perimeter Launch Bar (Quick Events Left + Mode Card & START Right).
 */
export function HomeLobbyBar({
  modes,
  selectedModeId,
  modePickerOpen,
  onOpenModePicker,
  session,
  maintenance,
  showQuizzesBadge,
  text,
  actions,
}) {
  const activeMode = modes.find((m) => m.id === selectedModeId && !m.disabled)
    || modes[0];

  return (
    <div className="gb-ff-dock" role="region" aria-label="Game mode launcher">
      {/* Bottom-Left Compact Quick-Event & Room Pills */}
      <div className="gb-ff-quickRail">
        <DailyMenuItem
          session={session}
          onClick={actions.daily}
          render={({ streakBadge, onClick }) => (
            <button
              type="button"
              className="gb-ff-quickPill gb-ff-quickPill--daily"
              onClick={onClick}
              title={text('dailyChallenge')}
            >
              <span className="gb-ff-quickIco" aria-hidden="true"><IoCalendarOutline /></span>
              <span className="gb-ff-quickLbl">Daily</span>
              {streakBadge}
            </button>
          )}
        />

        <button
          type="button"
          className="gb-ff-quickPill"
          onClick={actions.quizzes}
          title={text('quizModes')}
        >
          <span className="gb-ff-quickIco" aria-hidden="true"><IoFlagOutline /></span>
          <span className="gb-ff-quickLbl">Quizzes</span>
          {showQuizzesBadge && <span className="gb-ff-microBadge">{text('newBest')}</span>}
        </button>

        <div className="gb-ff-roomGroup" role="group" aria-label="Custom squad room">
          <button
            type="button"
            className="gb-ff-roomBtn"
            disabled={maintenance}
            onClick={actions.create}
            title={text('createGame')}
          >
            <IoPersonAddOutline aria-hidden="true" />
            <span>Create</span>
          </button>
          <span className="gb-ff-roomSep" aria-hidden="true" />
          <button
            type="button"
            className="gb-ff-roomBtn"
            disabled={maintenance}
            onClick={actions.join}
            title={text('joinGame')}
          >
            <IoLogInOutline aria-hidden="true" />
            <span>Join</span>
          </button>
        </div>
      </div>

      {/* Bottom-Right Free Fire Signature Mode Card + Giant START CTA */}
      <div className="gb-ff-launchBay">
        <button
          type="button"
          className={`gb-ff-modeTrigger ${modePickerOpen ? 'is-open' : ''}`}
          onClick={onOpenModePicker}
          aria-haspopup="dialog"
          aria-expanded={modePickerOpen}
          title="Select game mode"
        >
          <span className={`gb-ff-modeTrigger__ico gb-ff-accent--${activeMode.accent}`} aria-hidden="true">
            {activeMode.icon}
          </span>
          <span className="gb-ff-modeTrigger__meta">
            <span className="gb-ff-modeTrigger__tag">
              {activeMode.tag}
              {activeMode.badge && <span className="gb-ff-microBadge">{activeMode.badge}</span>}
            </span>
            <span className="gb-ff-modeTrigger__name">{activeMode.label}</span>
          </span>
          <span className="gb-ff-modeTrigger__switch" aria-hidden="true">
            <IoChevronUp />
          </span>
        </button>

        <button
          type="button"
          className="gb-ff-startBtn"
          disabled={activeMode.disabled}
          onClick={() => activeMode.onLaunch?.()}
        >
          <IoPlay className="gb-ff-startBtn__ico" aria-hidden="true" />
          <span className="gb-ff-startBtn__txt">START</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Full-Screen Frosted Game Mode Selector Drawer triggered from the Lobby Mode Card.
 */
export function HomeModeSelectorModal({
  open,
  modes,
  selectedModeId,
  onSelectMode,
  onClose,
  session,
}) {
  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const sections = [
    { key: 'solo', title: 'Solo & Discovery', items: modes.filter((m) => m.group === 'solo') },
    { key: 'pvp', title: 'Multiplayer Arena', items: modes.filter((m) => m.group === 'pvp') },
    { key: 'custom', title: 'Custom Squad Room', items: modes.filter((m) => m.group === 'custom') },
  ].filter((sec) => sec.items.length > 0);

  return (
    <div
      className="gb-ff-sheetBackdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Select game mode"
      onClick={onClose}
    >
      <div className="gb-ff-sheet" onClick={(e) => e.stopPropagation()}>
        <header className="gb-ff-sheet__head">
          <div className="gb-ff-sheet__titles">
            <span className="gb-ff-sheet__kicker">GLOBIA TACTICAL LOBBY</span>
            <h2 className="gb-ff-sheet__title">Select Game Mode</h2>
          </div>
          <button
            type="button"
            className="gb-ff-sheet__close"
            onClick={onClose}
            aria-label="Close mode selector"
          >
            <IoClose aria-hidden="true" />
          </button>
        </header>

        <div className="gb-ff-sheet__body">
          {sections.map((section) => (
            <section key={section.key} className="gb-ff-section">
              <h3 className="gb-ff-section__title">{section.title}</h3>
              <div className="gb-ff-cardGrid">
                {section.items.map((mode) => {
                  const isActive = mode.id === selectedModeId;
                  return (
                    <div
                      key={mode.id}
                      className={`gb-ff-card gb-ff-accent--${mode.accent} ${isActive ? 'is-active' : ''} ${mode.disabled ? 'is-disabled' : ''}`}
                    >
                      <button
                        type="button"
                        className="gb-ff-card__main"
                        disabled={mode.disabled}
                        onClick={() => {
                          onSelectMode(mode.id);
                          onClose();
                        }}
                      >
                        <div className="gb-ff-card__top">
                          <span className="gb-ff-card__ico" aria-hidden="true">{mode.icon}</span>
                          <span className="gb-ff-card__tag">{mode.tag}</span>
                          {mode.badge && <span className="gb-ff-microBadge">{mode.badge}</span>}
                          {mode.isDaily && (
                            <DailyMenuItem
                              session={session}
                              onClick={() => {}}
                              render={({ streakBadge }) => streakBadge}
                            />
                          )}
                          {isActive && (
                            <span className="gb-ff-card__selected" title="Active mode">
                              <IoCheckmark aria-hidden="true" />
                            </span>
                          )}
                        </div>

                        <div className="gb-ff-card__name">{mode.label}</div>
                        <p className="gb-ff-card__desc">{mode.desc}</p>
                      </button>

                      <div className="gb-ff-card__foot">
                        <span className="gb-ff-card__hint">
                          {isActive ? 'Selected for START' : 'Tap card to select'}
                        </span>
                        <button
                          type="button"
                          className="gb-ff-card__launch"
                          disabled={mode.disabled}
                          onClick={() => {
                            onSelectMode(mode.id);
                            onClose();
                            mode.onLaunch?.();
                          }}
                        >
                          <IoPlay aria-hidden="true" />
                          <span>Play</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
