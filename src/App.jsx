import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AudioLines, Check, ChevronDown, CircleHelp, Guitar, Headphones, Moon, Music2, Sun, Volume2, Waves } from 'lucide-react';

import { INSTRUMENTS, detectPitch, identifyNote, nearestMidi } from './tuning.js';

const INSTRUMENT_TABS = [
  { id: 'guitar', label: 'Guitar', Icon: Guitar },
  { id: 'bass', label: 'Bass', Icon: AudioLines },
  { id: 'ukulele', label: 'Ukulele', Icon: Music2 },
  { id: 'mandolin', label: 'Mandolin', Icon: Waves },
];
function TunerAd() {
  const adRef = useRef(null);
  useEffect(() => {
    if (window.location.hostname !== 'ravello.rocks' || !adRef.current || adRef.current.dataset.requested) return;
    adRef.current.dataset.requested = 'true';
    if (!document.querySelector('script[data-stringline-adsense]')) {
      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3550462089051925';
      script.crossOrigin = 'anonymous';
      script.dataset.stringlineAdsense = 'true';
      document.head.appendChild(script);
    }
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (error) { console.warn('AdSense could not initialize', error); }
  }, []);
  return <aside className="tuner-ad" aria-label="Advertisement"><span className="tuner-ad-label">Advertisement</span><ins ref={adRef} className="adsbygoogle" style={{ display: 'block' }} data-ad-client="ca-pub-3550462089051925" data-ad-slot="2043412541" data-ad-format="auto" data-full-width-responsive="true" /></aside>;
}

function Meter({ cents = 0, active, inTune, held }) {
  const angle = Math.max(-50, Math.min(50, cents * 1.25));
  const ticks = Array.from({ length: 21 }, (_, i) => {
    const a = -50 + i * 5, major = i % 5 === 0;
    const rad = (a - 90) * Math.PI / 180;
    const x1 = 160 + 111 * Math.cos(rad), y1 = 157 + 111 * Math.sin(rad);
    const x2 = 160 + (major ? 97 : 103) * Math.cos(rad), y2 = 157 + (major ? 97 : 103) * Math.sin(rad);
    return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className={major ? 'meter-tick major' : 'meter-tick'} />;
  });
  return <div className={`meter-wrap ${active ? 'meter-active' : ''} ${inTune ? 'in-tune' : ''}`}>
    <svg viewBox="0 0 320 185" className="meter" role="img" aria-label={active ? `Pitch ${cents === 0 ? 'in tune' : `${Math.abs(cents)} cents ${cents < 0 ? 'flat' : 'sharp'}`}` : 'Pitch meter'}>
      <path d="M 39 157 A 121 121 0 0 1 281 157" className="meter-track" />
      <path d="M 53 157 A 107 107 0 0 1 267 157" className="meter-progress" />
      {ticks}
      <text x="43" y="177" className="meter-label">−50</text><text x="277" y="177" className="meter-label">+50</text>
      <text x="160" y="34" className="meter-center-label">CENT</text>
      <line x1="160" y1="157" x2="160" y2="62" className="meter-needle" style={{ transform: `rotate(${angle}deg)` }} />
      <circle cx="160" cy="157" r="8" className="meter-hub" />
    </svg>
    <div className="meter-state"><span className={`state-dot ${inTune ? 'green' : ''}`} />{held ? 'LAST NOTE HELD' : !active ? 'READY TO LISTEN' : inTune ? 'IN TUNE' : cents < 0 ? 'TUNE UP' : 'TUNE DOWN'}</div>
  </div>;
}

const PREFERENCES_KEY = 'stringline.preferences';

function loadPreferences() {
  let saved;
  try {
    saved = JSON.parse(window.localStorage.getItem(PREFERENCES_KEY));
  } catch {
    // Storage may be blocked or contain invalid JSON.
  }
  const tunings = {};
  for (const [id, config] of Object.entries(INSTRUMENTS)) {
    const name = saved?.tunings?.[id];
    if (config.tunings.some(tuning => tuning.name === name)) tunings[id] = name;
  }
  return {
    instrument: INSTRUMENT_TABS.find(tab => tab.id === saved?.instrument)?.id ?? 'guitar',
    isDark: saved?.isDark !== false,
    tunings,
  };
}

export default function App() {
  const [preferences, setPreferences] = useState(loadPreferences);
  const { instrument, isDark, tunings } = preferences;
  useEffect(() => {
    try {
      window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {
      // Keep preferences in memory when storage is unavailable.
    }
  }, [preferences]);
  const [listening, setListening] = useState(false);
  const [permissionError, setPermissionError] = useState('');
  const [pitch, setPitch] = useState(null);
  const [inputName, setInputName] = useState('Built-in microphone');
  const [showInputs, setShowInputs] = useState(false);
  const [inputs, setInputs] = useState([]);
  const [selectedInput, setSelectedInput] = useState('');
  const [manualString, setManualString] = useState(null);
  const [playingString, setPlayingString] = useState(null);
  const playingTimerRef = useRef(null);
  const audioRef = useRef({ stream: null, context: null, source: null, processor: null, raf: null, lastFrequency: null, lastDetectedAt: 0, lastPitch: null, pitchHistory: [], pendingNoteMidi: null, pendingNoteFrames: 0 });
  const referenceAudioRef = useRef({ context: null, oscillators: [], token: 0, ownsContext: false });
  const referencePlayingRef = useRef(false);
  const config = INSTRUMENTS[instrument];
  const tuning = config.tunings.find(item => item.name === tunings[instrument]) ?? config.tunings[0];
  const selectTuning = name => setPreferences({ ...preferences, tunings: { ...tunings, [instrument]: name } });
  const strings = tuning.strings;
  const range = tuning.range ?? config.range;
  const rangeRef = useRef(range);
  const noteInfo = pitch?.frequency ? identifyNote(pitch.frequency, strings) : null;
  const selectedTarget = noteInfo ? noteInfo.string : strings.find(string => string.label === manualString);
  const activeCents = noteInfo?.cents ?? 0;
  const centsLabel = noteInfo ? `${activeCents > 0 ? '+' : ''}${activeCents.toFixed(1)}` : '0.0';
  const inTune = !!noteInfo && Math.abs(noteInfo.cents) <= 2;

  const stopListening = useCallback(() => {
    const audio = audioRef.current;
    if (audio.raf) cancelAnimationFrame(audio.raf);
    if (audio.processor) { audio.processor.disconnect(); audio.processor.onaudioprocess = null; }
    if (audio.source) audio.source.disconnect();
    if (audio.stream) audio.stream.getTracks().forEach(track => track.stop());
    if (audio.context && audio.context.state !== 'closed') audio.context.close().catch(() => {});
    audioRef.current = { stream: null, context: null, source: null, processor: null, raf: null, lastFrequency: null, lastDetectedAt: 0, lastPitch: null, pitchHistory: [], pendingNoteMidi: null, pendingNoteFrames: 0 };
    setListening(false); setPitch(null);
  }, []);

  const startListening = useCallback(async (deviceId = selectedInput) => {
    setPermissionError('');
    if (!navigator.mediaDevices?.getUserMedia) { setPermissionError('Microphone access needs a secure connection (HTTPS).'); return; }
    try {
      stopListening();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
      const Context = window.AudioContext || window.webkitAudioContext;
      const context = new Context();
      await context.resume();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(config.sampleSize, 1, 1);
      const analyser = context.createAnalyser(); analyser.fftSize = config.sampleSize;
      source.connect(analyser); analyser.connect(processor); processor.connect(context.destination);
      processor.onaudioprocess = () => {
        if (referencePlayingRef.current) return;
        const samples = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(samples);
        const result = detectPitch(samples, context.sampleRate, rangeRef.current);
        const audio = audioRef.current;
        const now = performance.now();
        let weakSwitchPending = false;
        if (result.frequency && audio.lastPitch) {
          const centsFromLast = Math.abs(1200 * Math.log2(result.frequency / audio.lastPitch.frequency));
          // A fading note can produce plausible but false neighboring
          // pitches. Confirm a note change across several frames when the
          // signal is weak; a fresh, strong pluck still switches promptly.
          if (centsFromLast > 90 && result.rms < 0.0045) {
            const candidateMidi = nearestMidi(result.frequency);
            if (audio.pendingNoteMidi === candidateMidi) audio.pendingNoteFrames += 1;
            else { audio.pendingNoteMidi = candidateMidi; audio.pendingNoteFrames = 1; }
            weakSwitchPending = audio.pendingNoteFrames < 3 || result.confidence < 0.84;
            if (weakSwitchPending) result.frequency = null;
          } else {
            audio.pendingNoteMidi = null;
            audio.pendingNoteFrames = 0;
          }
        }
        if (result.frequency) {
          // A three-frame median rejects isolated octave slips and smooths
          // string attack/vibrato jitter without heavily lagging tuning changes.
          audio.pitchHistory = [...(audio.pitchHistory || []), result.frequency].slice(-3);
          const stableFrequency = audio.pitchHistory.slice().sort((a, b) => a - b)[Math.floor(audio.pitchHistory.length / 2)];
          audio.lastFrequency = stableFrequency;
          audio.lastDetectedAt = now;
          audio.lastPitch = { ...result, frequency: stableFrequency, held: false };
          setPitch(audio.lastPitch);
        } else if (weakSwitchPending) {
          // Keep the last reliable note while a weak candidate is being
          // confirmed. Do not let that candidate move the string selector.
          if (audio.lastPitch) setPitch(current => current?.held ? current : { ...audio.lastPitch, held: false });
        } else if (audio.lastFrequency && now - audio.lastDetectedAt < 300) {
          // Bridge a short weak frame without making the tuner flicker to blank.
          setPitch(audio.lastPitch ? { ...audio.lastPitch, held: false } : { ...result, frequency: audio.lastFrequency });
        } else if (audio.lastPitch) {
          audio.lastFrequency = null;
          audio.pitchHistory = [];
          audio.pendingNoteMidi = null;
          audio.pendingNoteFrames = 0;
          setPitch(current => current?.held ? current : { ...audio.lastPitch, held: true });
        } else {
          audio.lastFrequency = null;
          audio.pitchHistory = [];
          audio.pendingNoteMidi = null;
          audio.pendingNoteFrames = 0;
          setPitch(result);
        }
      };
      audioRef.current = { stream, context, source, processor, raf: null, lastFrequency: null, lastDetectedAt: 0, lastPitch: null, pitchHistory: [], pendingNoteMidi: null, pendingNoteFrames: 0 };
      setSelectedInput(stream.getAudioTracks()[0]?.getSettings()?.deviceId || deviceId || '');
      setListening(true);
      const found = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = found.filter(device => device.kind === 'audioinput');
      setInputs(audioInputs);
      const activeId = stream.getAudioTracks()[0]?.getSettings()?.deviceId;
      setInputName(audioInputs.find(device => device.deviceId === activeId)?.label || 'Built-in microphone');
    } catch (error) {
      setPermissionError(error.name === 'NotAllowedError' ? 'Microphone access is blocked. Allow it in your browser settings to start tuning.' : error.name === 'NotFoundError' ? 'No microphone was found. Connect one and try again.' : 'Could not start the microphone. Please try again.');
      stopListening();
    }
  }, [config, selectedInput, stopListening]);

  const stopReference = useCallback(() => {
    if (playingTimerRef.current) clearTimeout(playingTimerRef.current);
    const reference = referenceAudioRef.current;
    reference.token += 1;
    reference.oscillators.forEach(oscillator => { try { oscillator.stop(); } catch {} });
    if (reference.ownsContext && reference.context?.state !== 'closed') reference.context?.close().catch(() => {});
    reference.oscillators = [];
    reference.context = null;
    reference.ownsContext = false;
    referencePlayingRef.current = false;
    setPlayingString(null);
  }, []);

  useEffect(() => () => { stopReference(); stopListening(); }, [stopListening, stopReference]);
  useEffect(() => { if (listening) startListening(selectedInput); }, [instrument]);
  useLayoutEffect(() => {
    // Update the running detector without reopening the microphone.
    rangeRef.current = range;
    stopReference();
    setManualString(null);
    setPitch(null);
    Object.assign(audioRef.current, { lastFrequency: null, lastDetectedAt: 0, lastPitch: null, pitchHistory: [], pendingNoteMidi: null, pendingNoteFrames: 0 });
  }, [instrument, tuning, range, stopReference]);

  const playReference = useCallback(async (string) => {
    stopReference();
    const reference = referenceAudioRef.current;
    const token = reference.token;
    const liveContext = audioRef.current.context;
    const Context = window.AudioContext || window.webkitAudioContext;
    const context = liveContext || new Context();
    reference.context = context;
    reference.ownsContext = !liveContext;
    reference.oscillators = [];
    referencePlayingRef.current = true;
    setPlayingString(string.label);
    if (playingTimerRef.current) clearTimeout(playingTimerRef.current);
    const duration = string.octave <= 2 ? 1.7 : 1.35;
    playingTimerRef.current = setTimeout(() => setPlayingString(null), duration * 1000);
    if (context.state === 'suspended') await context.resume();
    if (reference.token !== token) return;
    const now = context.currentTime;
    const base = string.frequency;
    // A short Karplus–Strong delay-line pluck sounds more like a string than a
    // steady electronic beep, and generates every reference pitch locally.
    const sampleCount = Math.floor(context.sampleRate * duration);
    const period = Math.max(2, Math.round(context.sampleRate / base));
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
    const samples = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      const index = i % period;
      const current = ring[index];
      const next = ring[(index + 1) % period];
      ring[index] = (current + next) * 0.5 * 0.99996;
      samples[i] = current;
    }
    const buffer = context.createBuffer(1, sampleCount, context.sampleRate);
    buffer.copyToChannel(samples, 0);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(0.24, now + 0.018);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    envelope.connect(context.destination);
    const pluck = context.createBufferSource();
    pluck.buffer = buffer;
    pluck.connect(envelope);
    const oscillators = [pluck];
    reference.oscillators = oscillators;
    const finish = () => {
      if (reference.token === token) {
        referencePlayingRef.current = false;
        reference.oscillators = [];
        setPlayingString(null);
        if (playingTimerRef.current) clearTimeout(playingTimerRef.current);
        if (reference.ownsContext && context.state !== 'closed') context.close().catch(() => {});
        reference.context = null; reference.ownsContext = false;
      }
    };
    pluck.onended = finish;
    pluck.start(now);
    pluck.stop(now + duration);
  }, [stopReference]);
  const chooseString = (string) => { setManualString(string.label); playReference(string); };
  const toggleListening = () => listening ? stopListening() : startListening();
  const note = noteInfo?.note ?? '—';
  const frequencyText = pitch?.frequency ? `${pitch.frequency.toFixed(1)} Hz` : strings.length ? 'Play a string to begin' : 'Play a note to begin';

  return <main className={`app ${isDark ? 'theme-dark' : 'theme-light'}`}>
    <div className="ambient ambient-one"/><div className="ambient ambient-two"/>
    <header className="topbar">
      <a className="brand" href="#" aria-label="Stringline home"><span className="brand-mark"><Waves size={19}/></span><span className="brand-copy"><span className="brand-word">stringline<span className="brand-period">.</span></span><span className="brand-caption">THE POCKET-SIZED TUNER</span></span></a>
      <div className="nav-tagline">Find your <em>sound.</em></div>
      <div className="header-right"><button className="theme-toggle" onClick={() => setPreferences({ ...preferences, isDark: !isDark })} aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}>{isDark ? <Sun size={17}/> : <Moon size={17}/>}</button></div>
    </header>

    <section className="tuner-card" aria-label="Instrument tuner">
      <div className="card-topline"><div className="instrument-tabs" role="tablist" aria-label="Choose instrument">
        {INSTRUMENT_TABS.map(({ id, label, Icon }) => <button key={id} className={`instrument-tab ${instrument === id ? 'selected' : ''}`} role="tab" aria-selected={instrument === id} onClick={() => setPreferences({ ...preferences, instrument: id })}><Icon size={16}/> {label}</button>)}
      </div>
        <label className="tuning-picker">
          <span>Tuning</span>
          <select value={tuning.name} aria-describedby="tuning-hint" onChange={event => selectTuning(event.target.value)}>
            {config.tunings.map(({ name }) => <option key={name}>{name}</option>)}
          </select>
          <ChevronDown size={14} aria-hidden="true"/>
        </label>
      </div>

      <p id="tuning-hint" className="tuning-hint">
        {strings.length ? <>Tuning missing from the list? <button onClick={() => selectTuning('Chromatic')}>Use Chromatic</button> to tune any note.</> : 'Play one note at a time to see the nearest note and how far off you are.'}
      </p>

      <div className="tuning-display">
        <div className="note-column"><span className="current-note-label">{selectedTarget ? 'STRING TARGET' : 'CURRENT NOTE'}</span><div className={`note-display ${noteInfo ? 'detected' : ''}`}>{note}<span className="note-octave">{noteInfo?.octave ?? ''}</span></div><div className="frequency"><span className="frequency-marker"/>{frequencyText}</div></div>
        <Meter cents={activeCents} active={!!noteInfo} inTune={inTune} held={!!pitch?.held}/>
        <div className="cents-readout"><span className="cents-number">{centsLabel}</span><span className="cents-caption">CENTS</span></div>
      </div>

      {strings.length > 0 && <>
        <div className="strings-heading"><span>YOUR STRINGS</span><span className="standard-chip"><Check size={11}/> {strings.map(string => string.note).join(' ')}</span><span className="heading-rule"/><button className="help-button" title="Play a single string and follow the meter. Green means you're in tune."><CircleHelp size={15}/></button></div>
        <div className={`strings-grid strings-${strings.length}`}>
          {strings.map((string) => {
            const selected = selectedTarget?.label === string.label;
            const okay = selected && noteInfo && Math.abs(noteInfo.cents) <= 2;
            return <button key={string.label} className={`string-card ${selected ? 'string-selected' : ''} ${okay ? 'string-good' : ''} ${playingString === string.label ? 'string-playing' : ''}`} onClick={() => chooseString(string)} aria-label={`Select string ${string.label}, ${string.note}${string.octave}, and play its reference tone`}>
              <span className="string-number">{string.label}</span><span className="string-sound"><Volume2 size={11}/></span><span className="string-note">{string.note}<sub>{string.octave}</sub></span><span className="string-hz">{string.frequency.toFixed(1)} Hz</span><span className="string-indicator">{okay ? <Check size={11}/> : '·'}</span>
            </button>;
          })}
        </div>
      </>}

      <div className="card-bottom"><div className="mic-select-wrap"><button className="mic-select" onClick={() => setShowInputs(!showInputs)}><span className="mic-icon"><Headphones size={15}/></span><span className="mic-name">{inputName}</span><ChevronDown size={14} className={showInputs ? 'chevron-up' : ''}/></button>{showInputs && <div className="input-menu">{inputs.length ? inputs.map((input, index) => <button key={input.deviceId || index} onClick={() => { setSelectedInput(input.deviceId); setInputName(input.label || `Microphone ${index + 1}`); setShowInputs(false); if (listening) startListening(input.deviceId); }}><span>{input.label || `Microphone ${index + 1}`}</span>{selectedInput === input.deviceId && <Check size={14}/>}</button>) : <div className="input-empty">Start the tuner to detect microphones.</div>}</div>}</div>
        {listening ? <div className="status-caption"><span className="status-led status-on"/>MICROPHONE ACTIVE</div> : <span className="start-pointer" aria-hidden="true"><span>CLICK TO START</span><svg viewBox="0 0 76 36" focusable="false"><path d="M3 23 Q27 5 52 15 L48 5 L73 19 L49 32 L53 23 Q28 15 3 30 Z"/></svg></span>}
        <button className={`listen-button ${listening ? 'listening' : ''}`} onClick={toggleListening}><span className="listen-icon">{listening ? <Waves size={17}/> : <Music2 size={17}/>}</span>{listening ? 'Stop listening' : 'Start tuning'}<span className="button-arrow">{listening ? 'Ⅱ' : '↗'}</span></button>
      </div>
      {permissionError && <div className="permission-error" role="alert">{permissionError}</div>}
    </section>

    <TunerAd />
    <section className="tuner-guide" aria-labelledby="tuner-guide-title">
      <h1 id="tuner-guide-title">Free online guitar and bass tuner</h1>
      <p>Stringline tunes guitar, bass, ukulele, and mandolin in your browser. Use your microphone to find the pitch or select a string to hear its reference tone.</p>
      <details>
        <summary>How to tune a guitar</summary>
        <ol>
          <li>Choose Guitar, pick a tuning, then select Start tuning. Allow microphone access when prompted.</li>
          <li>Pluck one string at a time. The cards show the tuning from lowest to highest. For any other tuning, choose Chromatic to see the nearest note without string targets.</li>
          <li>Turn the tuning peg until the meter centers and the string is in tune.</li>
        </ol>
      </details>
    </section>

    <footer className="footer"><span>MADE FOR THE LOVE OF THE NOTE</span><span className="footer-center"><span>♪</span> TUNE IN · PLAY ON <span>♪</span></span><a href="/tuner/privacy.html">Privacy</a></footer>
  </main>;
}
