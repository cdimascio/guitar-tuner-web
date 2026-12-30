import { meterZone } from './meter.js';
import { useEffect, useMemo, useState, useRef } from 'react';
import { AudioLines, Check, ChevronDown, CircleHelp, Guitar, Headphones, Menu, Moon, Music2, Sun, Volume2, Waves } from 'lucide-react';
import { INSTRUMENTS, calibrated, identifyNote } from './tuning.js';
import { bySlug, base } from './pages.js';
import { track, useNavigation } from './useNavigation.js';
import { useAudio } from './useAudio.js';
import { ChromaticReference, Tools } from './Tools.jsx';
import { Guide } from './Guide.jsx';
import TunerMenu from './TunerMenu.jsx';
import { useOfflineStatus } from './useOfflineStatus.js';
import { useTunerMenu } from './useTunerMenu.js';

const INSTRUMENT_TABS = [
  { id: 'guitar', label: 'Guitar', Icon: Guitar },
  { id: 'bass', label: 'Bass', Icon: AudioLines },
  { id: 'ukulele', label: 'Ukulele', Icon: Music2 },
  { id: 'mandolin', label: 'Mandolin', Icon: Waves },
];
function Meter({ cents = 0, active, inTune, held, unmatched }) {
  const previous = useRef(null);
  const zone = unmatched && !held ? 'off' : meterZone(active ? cents : null, held, inTune, previous.current);
  useEffect(() => { previous.current = zone; }, [zone]);
  const angle = Math.max(-50, Math.min(50, cents));
  const ticks = Array.from({ length: 21 }, (_, i) => {
    const a = -50 + i * 5, major = i % 5 === 0;
    const rad = (a - 90) * Math.PI / 180;
    const x1 = 160 + 111 * Math.cos(rad), y1 = 157 + 111 * Math.sin(rad);
    const x2 = 160 + (major ? 97 : 103) * Math.cos(rad), y2 = 157 + (major ? 97 : 103) * Math.sin(rad);
    return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className={major ? 'meter-tick major' : 'meter-tick'} />;
  });
  return <div className="meter-wrap" data-zone={zone}>
    <svg viewBox="0 0 320 185" className="meter" role="img" aria-label={unmatched ? 'Outside tuning targets' : active ? `Pitch ${cents === 0 ? 'in tune' : `${Math.abs(cents)} cents ${cents < 0 ? 'flat' : 'sharp'}`}` : 'Pitch meter'}>
      <path d="M 39 157 A 121 121 0 0 1 281 157" className="meter-track" />
      <path d="M 53 157 A 107 107 0 0 1 267 157" className="meter-progress" />
      {ticks}
      <text x="43" y="177" className="meter-label">−50</text><text x="277" y="177" className="meter-label">+50</text>
      <text x="160" y="34" className="meter-center-label">CENT</text>
      <line x1="160" y1="157" x2="160" y2="62" className="meter-needle" style={{ transform: `rotate(${angle}deg)` }} />
      <circle cx="160" cy="157" r="8" className="meter-hub" />
    </svg>
    <div className="meter-state"><span className={`state-dot ${zone === 'accent' ? 'green' : ''}`} />{unmatched ? 'CHECK STRING' : held ? 'LAST NOTE HELD' : !active ? 'READY TO LISTEN' : inTune ? 'IN TUNE' : cents < 0 ? 'TUNE UP' : 'TUNE DOWN'}</div>
  </div>;
}

export default function App({ path = base }) {
  const { page, slug, instrument, tuning, a4, isDark, chooseTab, chooseTuning, follow, calibrate, toggleTheme } = useNavigation(path);
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = isDark ? '#0C1218' : '#F5F7F5';
  }, [isDark]);
  const offlineStatus = useOfflineStatus();
  const inputButton = useRef(null);
  const { menuButton, menuOpen, menuClosing, pinnedOnDesktop, menuResizing, setMenuPinned, closeMenu, toggleMenu } = useTunerMenu();
  const [help, setHelp] = useState(false);
  const config = INSTRUMENTS[instrument];
  const strings = useMemo(() => calibrated(tuning.strings, a4), [tuning, a4]);
  const { listening, starting, permissionError, pitch, inputName, showInputs, setShowInputs,
    inputs, selectedInput, manualString, playingString, chooseString, toggleListening, chooseInput } =
    useAudio({ strings, a4, slug, track });
  const noteInfo = pitch?.frequency ? identifyNote(pitch.frequency, strings, a4) : null;
  const selectedTarget = noteInfo ? noteInfo.string : strings.find(string => string.label === manualString);
  const activeCents = noteInfo?.cents ?? 0;
  const centsLabel = noteInfo ? `${activeCents > 0 ? '+' : ''}${activeCents.toFixed(1)}` : '0.0';
  const unmatched = !!noteInfo && strings.length > 0 && !noteInfo.string;
  const inTune = !!noteInfo && !unmatched && Math.abs(noteInfo.cents) <= 2;

  const displayed = noteInfo ?? selectedTarget;
  const note = displayed?.note ?? '—';
  const direction = unmatched ? 'check string' : pitch?.held ? 'last note held' : inTune ? 'in tune' : activeCents < 0 ? 'tune up' : 'tune down';
  const frequencyText = pitch?.frequency ? `${pitch.frequency.toFixed(1)} Hz` : selectedTarget ? `${selectedTarget.frequency.toFixed(1)} Hz` : strings.length ? 'Play a string to begin' : 'Play a note to begin';

  return <main className={`app ${isDark ? 'theme-dark' : 'theme-light'} ${menuOpen && pinnedOnDesktop ? 'menu-pinned' : ''} ${menuResizing ? 'menu-resizing' : ''}`}>
    <div className="ambient ambient-one"/><div className="ambient ambient-two"/>
    <header className="topbar">
      <div className="header-left">
        <button ref={menuButton} className="menu-button" aria-label={menuOpen ? 'Close tuner menu' : 'Open tuner menu'} aria-expanded={menuOpen} aria-controls="tuner-menu" onClick={toggleMenu}><Menu size={20}/></button>
        <a className="brand" href="/tuner/" onClick={e => follow(e, bySlug[''])} aria-label="Stringline home"><span className="brand-copy"><span className="brand-word">stringline<span className="brand-period">.</span></span><span className="brand-caption">THE POCKET-SIZED TUNER</span></span></a>
      </div>
      <div className="nav-tagline">Find your <em>sound.</em></div>
      <div className="header-right"><button className="theme-toggle" onClick={toggleTheme} aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}>{isDark ? <Sun size={17}/> : <Moon size={17}/>}</button></div>
    </header>

    <TunerMenu {...{page, offlineStatus, menuOpen, menuClosing, pinnedOnDesktop, setMenuPinned, closeMenu, follow}}/>

    <section className="tuner-card" aria-label="Instrument tuner">
      <div className="card-topline"><div className="instrument-tabs" role="group" aria-label="Choose instrument">
        {INSTRUMENT_TABS.map(({ id, label, Icon }) => <button key={id} className={`instrument-tab ${instrument === id ? 'selected' : ''}`} aria-pressed={instrument === id} onClick={() => chooseTab(id)}><Icon size={16}/> {label}</button>)}
      </div>
        <label className="tuning-picker">
          <span>Tuning</span>
          <select value={tuning.name} aria-describedby="tuning-hint" onChange={event => chooseTuning(event.target.value)}>
            {config.tunings.map(({ name }) => <option key={name}>{name}</option>)}
          </select>
          <ChevronDown size={14} aria-hidden="true"/>
        </label>
      </div>

      <p id="tuning-hint" className="tuning-hint">
        {strings.length ? <>Other tuning? <button onClick={() => chooseTuning('Chromatic')}>Use Chromatic</button> for any note.</> : 'Play one note at a time to see the nearest note and how far off you are.'}
      </p>

      <div className="sr-only" role="status">{noteInfo ? `${note}${noteInfo.octave}, ${direction}` : ''}</div>
      <div className="tuning-display">
        <div className="note-column"><span className="current-note-label">{selectedTarget ? 'STRING TARGET' : 'CURRENT NOTE'}</span><div className={`note-display ${displayed ? 'detected' : ''}`}>{note}<span className="note-octave">{displayed?.octave ?? ''}</span></div><div className="frequency"><span className="frequency-marker"/>{frequencyText}</div></div>
        <Meter unmatched={unmatched} cents={activeCents} active={!!noteInfo} inTune={inTune} held={!!pitch?.held}/>
        <div className="cents-readout"><span className="cents-number">{centsLabel}</span><span className="cents-caption">CENTS</span></div>
      </div>

      {!strings.length && <ChromaticReference {...{chooseString,playingString,a4}}/>}
      {strings.length > 0 && <>
        <div className="strings-heading"><span>{instrument === 'mandolin' ? 'YOUR COURSES' : 'YOUR STRINGS'}</span><span className="standard-chip"><Check size={11}/> {strings.map(string => string.note).join(' ')}</span><span className="heading-rule"/><button className="help-button" aria-label="How to tune" aria-expanded={help} onClick={() => setHelp(!help)}><CircleHelp size={15}/></button></div>
        {help && <p className="help">Tap a note to hear it and tap again to stop. To measure pitch, start listening and pluck one string. Let the attack settle, then follow the meter toward zero.</p>}
        <div className={`strings-grid strings-${strings.length}`}>
          {strings.map((string) => {
            const selected = selectedTarget?.label === string.label;
            const okay = selected && inTune && !pitch?.held;
            return <button key={string.label} className={`string-card ${selected ? 'string-selected' : ''} ${okay ? 'string-good' : ''} ${playingString === string.label ? 'string-playing' : ''}`} aria-pressed={playingString === string.label} onClick={() => chooseString(string)} aria-label={`Select string ${string.label}, ${string.note}${string.octave}, and play its reference tone`}>
              <span className="string-number">{string.label}</span><span className="string-sound"><Volume2 size={11}/></span><span className="string-note">{string.note}<sub>{string.octave}</sub></span><span className="string-hz">{string.frequency.toFixed(1)} Hz</span><span className="string-indicator">{okay ? <Check size={11}/> : '·'}</span>
            </button>;
          })}
        </div>
      </>}

      <div className="card-bottom"><div className="mic-select-wrap" onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setShowInputs(false);
        }} onKeyDown={event => {
          if (event.key === 'Escape') { setShowInputs(false); inputButton.current.focus(); }
        }}><button ref={inputButton} className="mic-select" aria-expanded={showInputs} onClick={() => setShowInputs(!showInputs)}><span className="mic-icon"><Headphones size={15}/></span><span className="mic-name">{inputName}</span><ChevronDown size={14} className={showInputs ? 'chevron-up' : ''}/></button>{showInputs && <div className="input-menu">{inputs.length ? inputs.map((input, index) => <button key={input.deviceId || index} onClick={() => { chooseInput(input, index); inputButton.current.focus(); }}><span>{input.label || `Microphone ${index + 1}`}</span>{selectedInput === input.deviceId && <Check size={14}/>}</button>) : <div className="input-empty">Start the tuner to detect microphones.</div>}</div>}</div>
        {listening ? <div className="status-caption"><span className="status-led status-on"/>MICROPHONE ACTIVE</div> : <span className="start-pointer" aria-hidden="true"><span>CLICK TO START</span><svg viewBox="0 0 76 36" focusable="false"><path d="M3 23 Q27 5 52 15 L48 5 L73 19 L49 32 L53 23 Q28 15 3 30 Z"/></svg></span>}
        <button className={`listen-button ${listening ? 'listening' : ''}`} disabled={starting} onClick={toggleListening}><span className="listen-icon">{listening ? <Waves size={17}/> : <Music2 size={17}/>}</span>{starting ? 'Starting…' : listening ? 'Stop listening' : 'Start tuning'}<span className="button-arrow">{listening ? 'Ⅱ' : '↗'}</span></button>
      </div>
      {permissionError && <div className="permission-error" role="alert">{permissionError}</div>}
    </section>

    <Tools key={slug} {...{a4,calibrate,slug,offlineStatus}}/>
    <Guide {...{page,strings,a4,chooseString,playingString,follow}}/>

    <footer className="footer"><span>MADE FOR THE LOVE OF THE NOTE</span><nav aria-label="Footer"><a href="/">Ravello home</a><a href="/tuner/privacy.html">Privacy</a></nav></footer>
  </main>;
}
