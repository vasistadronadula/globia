import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FaCheck,
  FaChevronDown,
  FaMagnifyingGlass,
  FaPaperPlane,
  FaPlus,
  FaUserGroup,
  FaUserPlus,
  FaXmark,
} from 'react-icons/fa6';
import Link from 'next/link';
import { useTranslation } from '@/components/useTranslations';
import { useMultiplayer } from '@/components/multiplayer/MultiplayerProvider';
import { signIn } from '@/components/auth/auth';
import UsernameWithFlag from '@/components/utils/usernameWithFlag';
import CountryFlag from '@/components/utils/countryFlag';
import { timeAgo } from '@/shared/time/timeAgo';
import { NO_PROFILE_LINKS } from '@/components/utils/externalLinks';

const REQ_MSG_KEYS = {
  1: 'friendReqSent',
  2: 'friendReqNotAccepting',
  3: 'friendReqNotFound',
  4: 'friendReqAlreadySent',
  5: 'friendReqAlreadyReceived',
  6: 'alreadyFriends',
  8: 'inviteSent',
};

const STATUS_LABEL = {
  online: 'Online',
  queue: 'Searching',
  ingame: 'In Match',
};

function PlayerLink({ name, nameGlow }) {
  const inner = <UsernameWithFlag username={name} nameGlow={nameGlow} />;
  if (NO_PROFILE_LINKS || !name) return <span className="wg-name-clip">{inner}</span>;
  return (
    <Link
      href={`/user?u=${encodeURIComponent(name)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="wg-name-clip gb-social-link"
      onClick={(e) => e.stopPropagation()}
    >
      {inner}
    </Link>
  );
}

/**
 * Free Fire-style docked Social Panel containing Friends, Live Online Players,
 * and Friend Requests with 1-click friend requests and squad lobby invites.
 */
export default function SocialPanel({
  variant = 'home', // 'home' | 'lobby'
  session,
  canInvite = false,
  partyCode = null,
  partyPlayers = [],
}) {
  const { t: text } = useTranslation('common');
  const { multiplayerState, sendMessage, subscribeMessages } = useMultiplayer();

  const signedIn = !!session?.token?.secret;
  const wsDisabled = !!multiplayerState?.wsDisabled;
  const connected = !!(multiplayerState?.connected && multiplayerState?.verified);

  // Wide desktop starts expanded; standard laptops/mobile keep it as a compact dock pill.
  const [expanded, setExpanded] = useState(() => {
    if (variant === 'lobby') return true;
    if (typeof window === 'undefined') return false;
    return window.innerWidth >= 1400 && window.innerHeight >= 700;
  });

  useEffect(() => {
    if (variant !== 'home' || typeof window === 'undefined') return undefined;
    const onResize = () => {
      if (window.innerWidth < 1400 || window.innerHeight < 700) {
        setExpanded(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [variant]);

  const [tab, setTab] = useState('friends'); // 'friends' | 'online' | 'requests'
  const [friends, setFriends] = useState([]);
  const [sentRequests, setSentRequests] = useState([]);
  const [receivedRequests, setReceivedRequests] = useState([]);
  const [onlinePlayers, setOnlinePlayers] = useState([]);
  const [totalOnline, setTotalOnline] = useState(0);
  const [query, setQuery] = useState('');
  const [sendingName, setSendingName] = useState('');
  const [reqFeedback, setReqFeedback] = useState(null);
  const [invitedSockets, setInvitedSockets] = useState({});
  const feedbackTimer = useRef(null);

  const isOpen = variant === 'lobby' || expanded;

  useEffect(() => () => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
  }, []);

  const flashFeedback = useCallback((stateCode) => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    const key = REQ_MSG_KEYS[stateCode] || 'friendReqError';
    setReqFeedback({ ok: stateCode === 1 || stateCode === 8, text: text(key) });
    feedbackTimer.current = setTimeout(() => setReqFeedback(null), 4000);
  }, [text]);

  useEffect(() => {
    const unsubscribe = subscribeMessages((data) => {
      if (data.type === 'friends') {
        setFriends(Array.isArray(data.friends) ? data.friends : []);
        setSentRequests(Array.isArray(data.sentRequests) ? data.sentRequests : []);
        setReceivedRequests(Array.isArray(data.receivedRequests) ? data.receivedRequests : []);
      } else if (data.type === 'onlinePlayers') {
        setOnlinePlayers(Array.isArray(data.players) ? data.players : []);
        setTotalOnline(Number(data.totalOnline) || 0);
      } else if (data.type === 'friendReqState') {
        setSendingName('');
        if (data.state === 1) setQuery('');
        flashFeedback(data.state);
      }
    });
    return unsubscribe;
  }, [subscribeMessages, flashFeedback]);

  const refreshAll = useCallback(() => {
    if (!connected) return;
    if (signedIn) sendMessage({ type: 'getFriends' });
    sendMessage({ type: 'getOnlinePlayers', search: tab === 'online' ? query.trim() : '' });
  }, [connected, signedIn, sendMessage, tab, query]);

  useEffect(() => {
    if (!connected || !isOpen) return;
    refreshAll();
    const timer = setInterval(refreshAll, 5000);
    return () => clearInterval(timer);
  }, [connected, isOpen, refreshAll]);

  // Clear expired invite cooldown pills cleanly.
  useEffect(() => {
    const keys = Object.keys(invitedSockets);
    if (!keys.length) return;
    const minUntil = Math.min(...keys.map((k) => invitedSockets[k]));
    const wait = Math.max(200, minUntil - Date.now());
    const id = setTimeout(() => {
      const now = Date.now();
      setInvitedSockets((prev) => {
        const next = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v > now) next[k] = v;
        }
        return next;
      });
    }, wait);
    return () => clearTimeout(id);
  }, [invitedSockets]);

  const friendIds = useMemo(() => new Set(friends.map((f) => f.id)), [friends]);
  const friendById = useMemo(() => {
    const m = new Map();
    for (const f of friends) m.set(f.id, f);
    return m;
  }, [friends]);
  const sentIds = useMemo(() => new Set(sentRequests.map((r) => r.id)), [sentRequests]);
  const receivedIds = useMemo(() => new Set(receivedRequests.map((r) => r.id)), [receivedRequests]);
  const partyAccountIds = useMemo(() => new Set((partyPlayers || []).map((p) => p.accountId).filter(Boolean)), [partyPlayers]);

  const sortedFriends = useMemo(() => {
    const q = query.trim().toLowerCase();
    const arr = q ? friends.filter((f) => (f.name || '').toLowerCase().includes(q)) : [...friends];
    return arr.sort((a, b) => (Number(!!b.online) - Number(!!a.online)) || ((b.lastSeen || 0) - (a.lastSeen || 0)));
  }, [friends, query]);

  const filteredOnline = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? onlinePlayers.filter((p) => (p.username || '').toLowerCase().includes(q)) : onlinePlayers;
  }, [onlinePlayers, query]);

  const onlineFriendCount = useMemo(() => friends.filter((f) => f.online && f.socketId).length, [friends]);
  const reqCount = receivedRequests.length;

  const sendRequestByName = (name) => {
    const trimmed = String(name || '').trim();
    if (!trimmed || !connected || !signedIn) return;
    setSendingName(trimmed);
    sendMessage({
      type: 'sendFriendRequest',
      name: trimmed,
      ...(partyCode ? { partyCode } : {}),
    });
  };

  const sendInviteToSocket = (socketId) => {
    if (!socketId || !connected || !canInvite) return;
    if (sendMessage({ type: 'inviteFriend', friendId: socketId })) {
      setInvitedSockets((prev) => ({ ...prev, [socketId]: Date.now() + 5000 }));
    }
  };

  if (variant === 'home' && !expanded) {
    return (
      <button
        type="button"
        className="gb-social-fab"
        onClick={() => setExpanded(true)}
        aria-label="Open Social Panel"
      >
        <span className="gb-social-fab__dot" aria-hidden="true" />
        <FaUserGroup aria-hidden="true" />
        <span>Social</span>
        <span className="gb-social-fab__count">
          {signedIn ? `${onlineFriendCount} Friends` : 'Online'}
        </span>
        {reqCount > 0 && <span className="gb-social-badge">{reqCount}</span>}
      </button>
    );
  }

  return (
    <aside
      className={`gb-social-box ${variant === 'lobby' ? 'gb-social-box--lobby' : 'gb-social-box--home'}`}
      aria-label="Friends and online players"
    >
      <header className="gb-social-head">
        <div className="gb-social-titleWrap">
          <FaUserGroup aria-hidden="true" />
          <span className="gb-social-title">{variant === 'lobby' ? 'Squad & Friends' : 'Social'}</span>
          <span className="gb-social-livePill">
            <span className="gb-social-liveDot" aria-hidden="true" />
            {totalOnline} Online
          </span>
        </div>
        {variant === 'home' && (
          <button
            type="button"
            className="gb-social-minBtn"
            onClick={() => setExpanded(false)}
            aria-label="Minimize social panel"
            title="Minimize"
          >
            <FaChevronDown aria-hidden="true" />
          </button>
        )}
      </header>

      {/* Tabs: Friends | Online | Requests */}
      <div className="gb-social-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'friends'}
          className={`gb-social-tab ${tab === 'friends' ? 'gb-social-tab--on' : ''}`}
          onClick={() => setTab('friends')}
        >
          <span>Friends</span>
          <span className="gb-social-tabNum">{friends.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'online'}
          className={`gb-social-tab ${tab === 'online' ? 'gb-social-tab--on' : ''}`}
          onClick={() => setTab('online')}
        >
          <span>Online</span>
          <span className="gb-social-tabNum">{onlinePlayers.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'requests'}
          className={`gb-social-tab ${tab === 'requests' ? 'gb-social-tab--on' : ''}`}
          onClick={() => setTab('requests')}
        >
          <span>Requests</span>
          {reqCount > 0 && <span className="gb-social-badge">{reqCount}</span>}
        </button>
      </div>

      {/* Add-friend / filter bar */}
      {signedIn && (
        <form
          className="gb-social-search"
          onSubmit={(e) => {
            e.preventDefault();
            sendRequestByName(query);
          }}
        >
          <span className="gb-social-searchIcon" aria-hidden="true"><FaMagnifyingGlass /></span>
          <input
            type="text"
            className="gb-social-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={30}
            autoComplete="off"
            spellCheck={false}
            placeholder={tab === 'online' ? 'Search or add player...' : 'Search or add username...'}
          />
          <button
            type="submit"
            className="gb-social-addSubmit"
            disabled={!connected || !query.trim() || !!sendingName}
            title="Send Friend Request"
          >
            <FaUserPlus aria-hidden="true" />
          </button>
        </form>
      )}

      {reqFeedback && (
        <div className={`gb-social-feedback ${reqFeedback.ok ? 'gb-social-feedback--ok' : 'gb-social-feedback--err'}`} role="status">
          {reqFeedback.text}
        </div>
      )}

      {/* List Viewport */}
      <div className="gb-social-list">
        {!connected ? (
          <div className="gb-social-empty">
            {wsDisabled
              ? 'Multiplayer server offline — set NEXT_PUBLIC_WS_HOST to connect friends & invites.'
              : 'Connecting to multiplayer...'}
          </div>
        ) : !signedIn && tab !== 'online' ? (
          <div className="gb-social-guest">
            <p>Sign in to add friends, manage requests, and invite squadmates.</p>
            <button type="button" className="gb-social-signInBtn" onClick={() => signIn()}>
              {text('login')}
            </button>
          </div>
        ) : tab === 'friends' ? (
          sortedFriends.length === 0 ? (
            <div className="gb-social-empty">
              {friends.length === 0 ? 'No friends yet — check the Online tab to send requests!' : 'No matching friends.'}
            </div>
          ) : (
            sortedFriends.map((friend) => {
              const online = !!(friend.online && friend.socketId);
              const inParty = online && partyAccountIds.has(friend.id);
              const cooled = !!invitedSockets[friend.socketId];
              const initial = String(friend.name || 'F').trim().charAt(0).toUpperCase() || 'F';
              return (
                <div key={friend.id} className="gb-social-row">
                  <span className={`gb-social-avatar ${online ? 'gb-social-avatar--on' : ''}`} aria-hidden="true">
                    {initial}
                  </span>
                  <div className="gb-social-info">
                    <PlayerLink name={friend.name} nameGlow={friend.nameGlow} />
                    <span className={`gb-social-sub ${online ? 'gb-social-sub--on' : ''}`}>
                      {online
                        ? 'Online'
                        : friend.lastSeen
                          ? `Seen ${timeAgo(text, friend.lastSeen)}`
                          : 'Offline'}
                    </span>
                  </div>
                  <div className="gb-social-rowActs">
                    {canInvite && online && (
                      <button
                        type="button"
                        className={`gb-social-btn ${inParty || cooled ? 'gb-social-btn--done' : 'gb-social-btn--primary'}`}
                        disabled={inParty || cooled}
                        onClick={() => sendInviteToSocket(friend.socketId)}
                      >
                        {inParty ? (
                          <>Joined</>
                        ) : cooled ? (
                          <><FaCheck aria-hidden="true" /> Sent</>
                        ) : (
                          <><FaPaperPlane aria-hidden="true" /> Invite</>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      className="gb-social-iconAct"
                      title={text('removeFriend')}
                      aria-label={text('removeFriend')}
                      onClick={() => sendMessage({ type: 'removeFriend', id: friend.id })}
                    >
                      <FaXmark aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )
        ) : tab === 'online' ? (
          filteredOnline.length === 0 ? (
            <div className="gb-social-empty">No other registered explorers online right now.</div>
          ) : (
            filteredOnline.map((p) => {
              const isFriend = friendIds.has(p.id);
              const friendObj = isFriend ? friendById.get(p.id) : null;
              const isSent = sentIds.has(p.id);
              const isReceived = receivedIds.has(p.id);
              const inParty = partyAccountIds.has(p.id);
              const cooled = !!invitedSockets[p.socketId];
              const initial = String(p.username || 'P').trim().charAt(0).toUpperCase() || 'P';

              return (
                <div key={p.id || p.socketId} className="gb-social-row">
                  <span className="gb-social-avatar gb-social-avatar--on" aria-hidden="true">
                    {initial}
                  </span>
                  <div className="gb-social-info">
                    <div className="gb-social-nameRow">
                      <PlayerLink name={p.username} nameGlow={p.nameGlow} />
                      {p.countryCode && <CountryFlag countryCode={p.countryCode} size={0.82} marginRight="0" />}
                    </div>
                    <span className="gb-social-sub gb-social-sub--on">
                      {STATUS_LABEL[p.status] || 'Online'}
                      {typeof p.elo === 'number' ? ` · ${p.elo} ELO` : ''}
                    </span>
                  </div>
                  <div className="gb-social-rowActs">
                    {!signedIn ? (
                      <button type="button" className="gb-social-btn" onClick={() => signIn()}>
                        Sign In
                      </button>
                    ) : isFriend ? (
                      canInvite && friendObj?.socketId ? (
                        <button
                          type="button"
                          className={`gb-social-btn ${inParty || cooled ? 'gb-social-btn--done' : 'gb-social-btn--primary'}`}
                          disabled={inParty || cooled}
                          onClick={() => sendInviteToSocket(friendObj.socketId)}
                        >
                          {inParty ? 'Joined' : cooled ? 'Sent' : 'Invite'}
                        </button>
                      ) : (
                        <span className="gb-social-pillMuted">Friend</span>
                      )
                    ) : isReceived ? (
                      <button
                        type="button"
                        className="gb-social-btn gb-social-btn--primary"
                        onClick={() => sendMessage({ type: 'acceptFriend', id: p.id })}
                      >
                        <FaCheck aria-hidden="true" /> Accept
                      </button>
                    ) : isSent ? (
                      <button
                        type="button"
                        className="gb-social-btn gb-social-btn--done"
                        onClick={() => sendMessage({ type: 'cancelRequest', id: p.id })}
                        title="Cancel pending request"
                      >
                        Pending
                      </button>
                    ) : p.allowFriendReq ? (
                      <button
                        type="button"
                        className="gb-social-btn gb-social-btn--primary"
                        disabled={sendingName === p.username}
                        onClick={() => sendRequestByName(p.username)}
                      >
                        <FaPlus aria-hidden="true" /> Add
                      </button>
                    ) : (
                      <span className="gb-social-pillMuted">Private</span>
                    )}
                  </div>
                </div>
              );
            })
          )
        ) : (
          receivedRequests.length === 0 && sentRequests.length === 0 ? (
            <div className="gb-social-empty">No pending friend requests.</div>
          ) : (
            <>
              {receivedRequests.length > 0 && (
                <div className="gb-social-groupLbl">Incoming ({receivedRequests.length})</div>
              )}
              {receivedRequests.map((req) => (
                <div key={`in-${req.id}`} className="gb-social-row">
                  <span className="gb-social-avatar" aria-hidden="true">
                    {String(req.name || 'R').trim().charAt(0).toUpperCase() || 'R'}
                  </span>
                  <div className="gb-social-info">
                    <PlayerLink name={req.name} nameGlow={req.nameGlow} />
                    <span className="gb-social-sub">Wants to be friends</span>
                  </div>
                  <div className="gb-social-rowActs">
                    <button
                      type="button"
                      className="gb-social-btn gb-social-btn--primary"
                      aria-label="Accept friend request"
                      onClick={() => sendMessage({ type: 'acceptFriend', id: req.id })}
                    >
                      <FaCheck aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="gb-social-iconAct"
                      aria-label="Decline friend request"
                      onClick={() => sendMessage({ type: 'declineFriend', id: req.id })}
                    >
                      <FaXmark aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}

              {sentRequests.length > 0 && (
                <div className="gb-social-groupLbl">Sent ({sentRequests.length})</div>
              )}
              {sentRequests.map((req) => (
                <div key={`out-${req.id}`} className="gb-social-row">
                  <span className="gb-social-avatar" aria-hidden="true">
                    {String(req.name || 'S').trim().charAt(0).toUpperCase() || 'S'}
                  </span>
                  <div className="gb-social-info">
                    <PlayerLink name={req.name} nameGlow={req.nameGlow} />
                    <span className="gb-social-sub">Request sent</span>
                  </div>
                  <div className="gb-social-rowActs">
                    <button
                      type="button"
                      className="gb-social-iconAct"
                      title="Cancel request"
                      aria-label="Cancel friend request"
                      onClick={() => sendMessage({ type: 'cancelRequest', id: req.id })}
                    >
                      <FaXmark aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </>
          )
        )}
      </div>
    </aside>
  );
}
