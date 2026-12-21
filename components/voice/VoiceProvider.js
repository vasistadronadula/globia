import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const VoiceCtx = createContext(null);

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const NOOP_VOICE = {
  live: false,
  micOn: false,
  speakerOn: true,
  channel: 'all',
  teamCapable: false,
  voiceError: null,
  selfSpeaking: false,
  speakingMap: {},
  peerStates: {},
  mutedPeers: new Set(),
  peersList: [],
  toggleMic: async () => {},
  toggleSpeaker: () => {},
  setChannel: () => {},
  toggleMutePeer: () => {},
};

function playVoiceCue(freqA, freqB, audioCtxRef) {
  if (typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new Ctx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqA, now);
    osc.frequency.exponentialRampToValueAtTime(freqB, now + 0.08);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  } catch (e) {}
}

export function VoiceProvider({
  ws,
  subscribeMessages,
  multiplayerState,
  myId,
  myTeam,
  live,
  teamCapable,
  defaultTeamChannel,
  roomCode,
  children,
}) {
  const [micOn, setMicOn] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [channel, setChannelState] = useState('all');
  const [voiceError, setVoiceError] = useState(null);
  const [speakingMap, setSpeakingMap] = useState({});
  const [peerStates, setPeerStates] = useState({});
  const [mutedPeers, setMutedPeers] = useState(() => new Set());

  const localStreamRef = useRef(null);
  const pcsRef = useRef(new Map()); // peerId -> RTCPeerConnection
  const audioElsRef = useRef(new Map()); // peerId -> HTMLAudioElement
  const metersRef = useRef(new Map()); // id -> { raf, ctx?, src? }
  const audioCtxRef = useRef(null);
  const makingOfferRef = useRef(new Map()); // peerId -> boolean

  const micOnRef = useRef(micOn);
  micOnRef.current = micOn;
  const speakerOnRef = useRef(speakerOn);
  speakerOnRef.current = speakerOn;
  const channelRef = useRef(channel);
  channelRef.current = channel;
  const mutedPeersRef = useRef(mutedPeers);
  mutedPeersRef.current = mutedPeers;
  const myIdRef = useRef(myId);
  myIdRef.current = myId;
  const myTeamRef = useRef(myTeam);
  myTeamRef.current = myTeam;
  const teamCapableRef = useRef(teamCapable);
  teamCapableRef.current = teamCapable;
  const wsRef = useRef(ws);
  wsRef.current = ws;

  useEffect(() => {
    setChannelState(teamCapable && defaultTeamChannel ? 'team' : 'all');
  }, [teamCapable, defaultTeamChannel]);

  const sendVoiceSignal = useCallback((to, signal) => {
    const w = wsRef.current;
    if (!w || w.readyState !== 1) return;
    try {
      w.send(JSON.stringify({ type: 'voiceSignal', to, signal }));
    } catch (e) {}
  }, []);

  const broadcastVoiceState = useCallback((overrides = {}) => {
    const w = wsRef.current;
    if (!w || w.readyState !== 1) return;
    try {
      w.send(JSON.stringify({
        type: 'voiceState',
        micOn: overrides.micOn ?? micOnRef.current,
        speakerOn: overrides.speakerOn ?? speakerOnRef.current,
        speaking: overrides.speaking ?? false,
        channel: overrides.channel ?? channelRef.current,
      }));
    } catch (e) {}
  }, []);

  const stopMeter = useCallback((id) => {
    const entry = metersRef.current.get(id);
    if (!entry) return;
    if (entry.raf) cancelAnimationFrame(entry.raf);
    try { entry.src?.disconnect(); } catch (e) {}
    metersRef.current.delete(id);
    setSpeakingMap((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const startMeter = useCallback((id, stream, isSelf = false) => {
    stopMeter(id);
    if (typeof window === 'undefined' || !stream) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new Ctx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      let active = false;
      let lastTrue = 0;

      const tick = () => {
        if (!metersRef.current.has(id)) return;
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 2) {
          const d = (buf[i] - 128) / 128;
          sum += d * d;
        }
        const rms = Math.sqrt(sum / (buf.length / 2));
        const now = Date.now();
        if (rms > 0.025) lastTrue = now;
        const speaking = rms > 0.025 || (now - lastTrue) < 260;
        if (speaking !== active) {
          active = speaking;
          setSpeakingMap((prev) => (!!prev[id] === speaking ? prev : { ...prev, [id]: speaking }));
          if (isSelf) broadcastVoiceState({ speaking });
        }
        const m = metersRef.current.get(id);
        if (m) m.raf = requestAnimationFrame(tick);
      };
      const entry = { src, raf: requestAnimationFrame(tick) };
      metersRef.current.set(id, entry);
    } catch (e) {}
  }, [stopMeter, broadcastVoiceState]);

  const closePeer = useCallback((peerId) => {
    stopMeter(peerId);
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      try { pc.onicecandidate = null; pc.ontrack = null; pc.close(); } catch (e) {}
      pcsRef.current.delete(peerId);
    }
    const audio = audioElsRef.current.get(peerId);
    if (audio) {
      try { audio.pause(); audio.srcObject = null; audio.remove(); } catch (e) {}
      audioElsRef.current.delete(peerId);
    }
    makingOfferRef.current.delete(peerId);
  }, [stopMeter]);

  const cleanupAllVoice = useCallback(() => {
    for (const id of [...pcsRef.current.keys()]) closePeer(id);
    if (myIdRef.current) stopMeter(myIdRef.current);
    stopMeter('self');
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch (e) {}
      });
      localStreamRef.current = null;
    }
    setMicOn(false);
    setSpeakingMap({});
    setPeerStates({});
    setVoiceError(null);
  }, [closePeer, stopMeter]);

  // Room exit cleanup.
  const prevRoomRef = useRef(null);
  useEffect(() => {
    if (!live) {
      cleanupAllVoice();
      prevRoomRef.current = null;
      return;
    }
    if (roomCode && prevRoomRef.current && prevRoomRef.current !== roomCode) {
      for (const id of [...pcsRef.current.keys()]) closePeer(id);
      setPeerStates({});
    }
    if (roomCode) prevRoomRef.current = roomCode;
  }, [live, roomCode, cleanupAllVoice, closePeer]);

  useEffect(() => () => cleanupAllVoice(), [cleanupAllVoice]);

  const syncAudioElementMute = useCallback((peerId, peerTeam) => {
    const audio = audioElsRef.current.get(peerId);
    if (!audio) return;
    const wrongTeam = teamCapableRef.current && channelRef.current === 'team'
      && myTeamRef.current && peerTeam && peerTeam !== myTeamRef.current;
    audio.muted = !speakerOnRef.current || mutedPeersRef.current.has(peerId) || !!wrongTeam;
  }, []);

  // Re-apply mute/team filtering when speakerOn, mutedPeers, channel, or myTeam change.
  const rawPlayers = useMemo(
    () => (multiplayerState?.gameData?.players || []).filter((p) => p && p.id && p.id !== myId),
    [multiplayerState?.gameData?.players, myId],
  );

  useEffect(() => {
    for (const p of rawPlayers) syncAudioElementMute(p.id, p.team);
  }, [speakerOn, mutedPeers, channel, myTeam, rawPlayers, syncAudioElementMute]);

  const ensurePeerConnection = useCallback((peerId, peerTeam) => {
    if (pcsRef.current.has(peerId)) return pcsRef.current.get(peerId);
    if (typeof window === 'undefined' || typeof window.RTCPeerConnection === 'undefined') return null;

    const pc = new window.RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcsRef.current.set(peerId, pc);

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        pc.addTrack(track, localStreamRef.current);
      }
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) sendVoiceSignal(peerId, { candidate: e.candidate });
    };

    pc.ontrack = (e) => {
      const stream = e.streams?.[0] || new MediaStream([e.track]);
      let audio = audioElsRef.current.get(peerId);
      if (!audio && typeof document !== 'undefined') {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.playsInline = true;
        audio.style.display = 'none';
        document.body.appendChild(audio);
        audioElsRef.current.set(peerId, audio);
      }
      if (audio) {
        audio.srcObject = stream;
        syncAudioElementMute(peerId, peerTeam);
        audio.play().catch(() => {});
      }
      startMeter(peerId, stream, false);
    };

    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) {
        closePeer(peerId);
      }
    };

    return pc;
  }, [sendVoiceSignal, syncAudioElementMute, startMeter, closePeer]);

  const negotiateWithPeer = useCallback(async (peerId, peerTeam) => {
    const pc = ensurePeerConnection(peerId, peerTeam);
    if (!pc || !myIdRef.current) return;
    const isInitiator = String(myIdRef.current) < String(peerId);
    if (!isInitiator) return;
    if (makingOfferRef.current.get(peerId)) return;
    try {
      makingOfferRef.current.set(peerId, true);
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      if (pc.signalingState !== 'stable') return;
      await pc.setLocalDescription(offer);
      sendVoiceSignal(peerId, { description: pc.localDescription });
    } catch (e) {} finally {
      makingOfferRef.current.set(peerId, false);
    }
  }, [ensurePeerConnection, sendVoiceSignal]);

  // Synchronize WebRTC mesh peers against room roster.
  useEffect(() => {
    if (!live || !myId) return;
    const activeIds = new Set(rawPlayers.map((p) => p.id));
    for (const existingId of [...pcsRef.current.keys()]) {
      if (!activeIds.has(existingId)) closePeer(existingId);
    }
    const anyPeerActive = rawPlayers.some((p) => peerStates[p.id]?.micOn);
    if (!micOn && !anyPeerActive) return;

    for (const p of rawPlayers) {
      if (teamCapable && channel === 'team' && myTeam && p.team && p.team !== myTeam) continue;
      negotiateWithPeer(p.id, p.team);
    }
  }, [live, myId, rawPlayers, micOn, peerStates, teamCapable, channel, myTeam, closePeer, negotiateWithPeer]);

  // Handle incoming WebSocket signaling + peer mic state broadcasts.
  useEffect(() => {
    if (!live || !subscribeMessages) return;
    const unsubscribe = subscribeMessages(async (data) => {
      if (data.type === 'voicePeerState' && data.id) {
        setPeerStates((prev) => ({
          ...prev,
          [data.id]: {
            micOn: !!data.micOn,
            speakerOn: data.speakerOn !== false,
            speaking: !!data.speaking,
            channel: data.channel || 'all',
          },
        }));
        if (data.id !== myIdRef.current && data.micOn) {
          negotiateWithPeer(data.id, null);
        }
      } else if (data.type === 'voiceSignal' && data.from && data.signal) {
        const pc = ensurePeerConnection(data.from, data.team);
        if (!pc) return;
        const { description, candidate } = data.signal;
        try {
          if (description) {
            const polite = String(myIdRef.current || '') > String(data.from);
            const offerCollision = description.type === 'offer'
              && (makingOfferRef.current.get(data.from) || pc.signalingState !== 'stable');
            if (offerCollision && !polite) return;
            await pc.setRemoteDescription(description);
            if (description.type === 'offer') {
              if (localStreamRef.current) {
                const senders = pc.getSenders();
                for (const track of localStreamRef.current.getAudioTracks()) {
                  if (!senders.some((s) => s.track === track)) pc.addTrack(track, localStreamRef.current);
                }
              }
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              sendVoiceSignal(data.from, { description: pc.localDescription });
            }
          } else if (candidate) {
            await pc.addIceCandidate(candidate).catch(() => {});
          }
        } catch (e) {}
      }
    });
    return unsubscribe;
  }, [live, subscribeMessages, ensurePeerConnection, negotiateWithPeer, sendVoiceSignal]);

  const toggleMic = useCallback(async () => {
    setVoiceError(null);
    if (!live) return;
    if (micOnRef.current) {
      if (localStreamRef.current) {
        for (const t of localStreamRef.current.getAudioTracks()) {
          t.enabled = false;
        }
      }
      if (myIdRef.current) stopMeter(myIdRef.current);
      setMicOn(false);
      broadcastVoiceState({ micOn: false, speaking: false });
      playVoiceCue(520, 340, audioCtxRef);
      return;
    }

    try {
      if (!localStreamRef.current) {
        if (!navigator?.mediaDevices?.getUserMedia) {
          setVoiceError('Microphone not supported in this browser.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        localStreamRef.current = stream;
      } else {
        for (const t of localStreamRef.current.getAudioTracks()) {
          t.enabled = true;
        }
      }

      const tracks = localStreamRef.current.getAudioTracks();
      for (const p of rawPlayers) {
        const pc = ensurePeerConnection(p.id, p.team);
        if (!pc) continue;
        const existingSenders = pc.getSenders();
        let addedNew = false;
        for (const track of tracks) {
          if (!existingSenders.some((s) => s.track && s.track.kind === 'audio')) {
            pc.addTrack(track, localStreamRef.current);
            addedNew = true;
          } else {
            const audioSender = existingSenders.find((s) => s.track && s.track.kind === 'audio');
            if (audioSender && audioSender.track !== track) {
              await audioSender.replaceTrack(track).catch(() => {});
            }
          }
        }
        if (addedNew || String(myIdRef.current) < String(p.id)) {
          await negotiateWithPeer(p.id, p.team);
        }
      }

      if (myIdRef.current) startMeter(myIdRef.current, localStreamRef.current, true);
      setMicOn(true);
      broadcastVoiceState({ micOn: true, speaking: false });
      playVoiceCue(440, 680, audioCtxRef);
    } catch (e) {
      setVoiceError('Mic access denied or unavailable.');
    }
  }, [live, rawPlayers, ensurePeerConnection, negotiateWithPeer, startMeter, stopMeter, broadcastVoiceState]);

  const toggleSpeaker = useCallback(() => {
    setSpeakerOn((prev) => {
      const next = !prev;
      speakerOnRef.current = next;
      broadcastVoiceState({ speakerOn: next });
      playVoiceCue(next ? 500 : 380, next ? 700 : 260, audioCtxRef);
      return next;
    });
  }, [broadcastVoiceState]);

  const setChannel = useCallback((nextChan) => {
    const valid = teamCapableRef.current && nextChan === 'team' ? 'team' : 'all';
    setChannelState(valid);
    channelRef.current = valid;
    broadcastVoiceState({ channel: valid });
  }, [broadcastVoiceState]);

  const toggleMutePeer = useCallback((peerId) => {
    setMutedPeers((prev) => {
      const next = new Set(prev);
      if (next.has(peerId)) next.delete(peerId);
      else next.add(peerId);
      return next;
    });
  }, []);

  const value = useMemo(() => ({
    live: !!live,
    micOn,
    speakerOn,
    channel,
    teamCapable: !!teamCapable,
    voiceError,
    selfSpeaking: !!(myId && speakingMap[myId]),
    speakingMap,
    peerStates,
    mutedPeers,
    peersList: rawPlayers,
    toggleMic,
    toggleSpeaker,
    setChannel,
    toggleMutePeer,
  }), [live, micOn, speakerOn, channel, teamCapable, voiceError, myId, speakingMap, peerStates, mutedPeers, rawPlayers, toggleMic, toggleSpeaker, setChannel, toggleMutePeer]);

  return <VoiceCtx.Provider value={value}>{children}</VoiceCtx.Provider>;
}

export function useVoice() {
  return useContext(VoiceCtx) || NOOP_VOICE;
}
