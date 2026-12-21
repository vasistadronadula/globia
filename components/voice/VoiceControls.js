import { useState } from 'react';
import {
  FaHeadphones,
  FaMicrophone,
  FaMicrophoneSlash,
  FaUsers,
  FaVolumeHigh,
  FaVolumeXmark,
} from 'react-icons/fa6';
import { useVoice } from './VoiceProvider';

/**
 * Compact Dark Blue & White Voice Comms UI used inside both:
 *  - variant="lobby" (embedded right inside PartyLobby)
 *  - variant="ingame" (floating pill + collapsible Peer Mixer during live matches)
 */
export default function VoiceControls({ variant = 'ingame', stackCount = 0 }) {
  const {
    live,
    micOn,
    speakerOn,
    channel,
    teamCapable,
    voiceError,
    selfSpeaking,
    speakingMap,
    peerStates,
    mutedPeers,
    peersList,
    toggleMic,
    toggleSpeaker,
    setChannel,
    toggleMutePeer,
  } = useVoice();

  const [mixerOpen, setMixerOpen] = useState(false);

  if (!live) return null;

  const activeMicCount = (micOn ? 1 : 0) + peersList.filter((p) => peerStates[p.id]?.micOn).length;

  if (variant === 'lobby') {
    return (
      <div className="gb-voice-strip" role="region" aria-label="Voice chat controls">
        <div className="gb-voice-strip__left">
          <button
            type="button"
            className={`gb-voice-btn ${micOn ? 'gb-voice-btn--live' : ''} ${micOn && selfSpeaking ? 'gb-voice-btn--speaking' : ''}`}
            onClick={toggleMic}
            title={micOn ? 'Mute Mic' : 'Turn Mic On'}
          >
            {micOn ? <FaMicrophone aria-hidden="true" /> : <FaMicrophoneSlash aria-hidden="true" />}
            <span>{micOn ? 'Mic On' : 'Mic Off'}</span>
          </button>

          <button
            type="button"
            className={`gb-voice-btn ${!speakerOn ? 'gb-voice-btn--muted' : ''}`}
            onClick={toggleSpeaker}
            title={speakerOn ? 'Mute Voice Sound' : 'Unmute Voice Sound'}
          >
            {speakerOn ? <FaVolumeHigh aria-hidden="true" /> : <FaVolumeXmark aria-hidden="true" />}
            <span>{speakerOn ? 'Voice Sound' : 'Deafened'}</span>
          </button>
        </div>

        <div className="gb-voice-strip__right">
          {teamCapable && (
            <div className="gb-voice-chan" role="group" aria-label="Voice channel">
              <button
                type="button"
                className={channel === 'team' ? 'active' : ''}
                onClick={() => setChannel('team')}
              >Team</button>
              <button
                type="button"
                className={channel === 'all' ? 'active' : ''}
                onClick={() => setChannel('all')}
              >All</button>
            </div>
          )}
          <span className="gb-voice-count">
            <FaHeadphones aria-hidden="true" />
            <span>{activeMicCount} live</span>
          </span>
        </div>

        {voiceError && <div className="gb-voice-err">{voiceError}</div>}
      </div>
    );
  }

  return (
    <div
      className={`gb-voice-hud ${stackCount === 1 ? 'gb-voice-hud--stack1' : stackCount >= 2 ? 'gb-voice-hud--stack2' : ''}`}
      role="region"
      aria-label="In-game voice controls"
    >
      {mixerOpen && (
        <div className="gb-voice-mixer">
          <div className="gb-voice-mixer__head">
            <span>Voice Channel</span>
            {teamCapable && (
              <div className="gb-voice-chan" role="group">
                <button
                  type="button"
                  className={channel === 'team' ? 'active' : ''}
                  onClick={() => setChannel('team')}
                >Team</button>
                <button
                  type="button"
                  className={channel === 'all' ? 'active' : ''}
                  onClick={() => setChannel('all')}
                >All</button>
              </div>
            )}
          </div>
          {voiceError && <div className="gb-voice-err">{voiceError}</div>}
          <div className="gb-voice-mixer__list">
            {peersList.length === 0 ? (
              <div className="gb-voice-mixer__empty">No other players connected.</div>
            ) : (
              peersList.map((p) => {
                const isMuted = mutedPeers.has(p.id);
                const isPeerSpeaking = !!speakingMap[p.id];
                const isPeerMic = !!peerStates[p.id]?.micOn;
                return (
                  <div key={p.id} className="gb-voice-peer">
                    <span className={`gb-voice-peerDot ${isPeerSpeaking ? 'gb-voice-peerDot--speak' : isPeerMic ? 'gb-voice-peerDot--on' : ''}`} />
                    <span className="gb-voice-peerName">{p.username}</span>
                    <button
                      type="button"
                      className={`gb-voice-peerMute ${isMuted ? 'is-muted' : ''}`}
                      onClick={() => toggleMutePeer(p.id)}
                      aria-label={isMuted ? `Unmute ${p.username}` : `Mute ${p.username}`}
                      title={isMuted ? 'Unmute player' : 'Mute player'}
                    >
                      {isMuted ? <FaVolumeXmark aria-hidden="true" /> : <FaVolumeHigh aria-hidden="true" />}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      <div className="gb-voice-pill">
        <button
          type="button"
          className={`gb-voice-icoBtn ${micOn ? 'gb-voice-icoBtn--live' : ''} ${micOn && selfSpeaking ? 'gb-voice-btn--speaking' : ''}`}
          onClick={toggleMic}
          aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
          title={micOn ? 'Mic On (click to mute)' : 'Mic Off (click to speak)'}
        >
          {micOn ? <FaMicrophone aria-hidden="true" /> : <FaMicrophoneSlash aria-hidden="true" />}
        </button>

        <button
          type="button"
          className={`gb-voice-icoBtn ${!speakerOn ? 'gb-voice-icoBtn--off' : ''}`}
          onClick={toggleSpeaker}
          aria-label={speakerOn ? 'Mute voice audio' : 'Unmute voice audio'}
          title={speakerOn ? 'Voice Sound On' : 'Deafened'}
        >
          {speakerOn ? <FaVolumeHigh aria-hidden="true" /> : <FaVolumeXmark aria-hidden="true" />}
        </button>

        <button
          type="button"
          className={`gb-voice-mixerBtn ${mixerOpen ? 'is-open' : ''}`}
          onClick={() => setMixerOpen((v) => !v)}
          aria-label="Voice mixer"
          title="Voice Mixer & Channel"
        >
          <FaUsers aria-hidden="true" />
          {activeMicCount > 0 && <span className="gb-voice-badge">{activeMicCount}</span>}
        </button>
      </div>
    </div>
  );
}
