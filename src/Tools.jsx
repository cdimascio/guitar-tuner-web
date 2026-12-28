import { useState, useMemo, useEffect, useRef } from 'react';
import { CircleCheck, Link2, RotateCcw, Volume2 } from 'lucide-react';
import { A4, NOTE_NAMES, referenceNote } from './tuning.js';
import { bySlug, origin } from './pages.js';
import { track } from './useNavigation.js';

export function ChromaticReference({ chooseString, playingString, a4 }) {
  const [midi, setMidi] = useState(69);
  const reference = useMemo(() => referenceNote(midi, a4), [midi, a4]);
  return <div className="reference">
    <select aria-label="Reference note" value={midi % 12} onChange={e => setMidi(midi - midi % 12 + Number(e.target.value))}>
      {NOTE_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}
    </select>
    <select aria-label="Reference octave" value={reference.octave} onChange={e => setMidi((Number(e.target.value) + 1) * 12 + midi % 12)}>
      {[1,2,3,4,5].map(o => <option key={o}>{o}</option>)}
    </select>
    <button aria-pressed={playingString === reference.label} onClick={() => chooseString(reference)}>
      <Volume2 size={15}/> {playingString === reference.label ? 'Playing' : 'Play'} {reference.frequency.toFixed(1)} Hz
    </button>
  </div>;
}

function OfflineStatus({ label }) {
  const [open, setOpen] = useState(false);
  const container = useRef(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!container.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  return <div className="offline-status" ref={container}
    onBlur={() => setOpen(false)}
    onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
    <button type="button" aria-expanded={open} aria-controls="offline-help"
      onClick={() => setOpen(value => !value)}>
      <CircleCheck size={14} aria-hidden="true"/>{label}
    </button>
    <p id="offline-help" hidden={!open}>
      Stringline is saved on this device. You can tune and play reference tones without an internet connection.
    </p>
  </div>;
}

export function Tools({ a4, calibrate, slug, offlineStatus }) {
  const [status, setStatus] = useState('');

  const url = (typeof window === 'undefined' ? origin : location.origin) + bySlug[slug].path;
  async function share() {
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setStatus('Copied!');
      }
      track('tuning_shared', { tuning: slug });
    } catch (e) {
      if (e.name !== 'AbortError') setStatus('manual');
    }
  }
  return <div className="utilities">
    <label> A4 =
      <select aria-label="Concert pitch A4 in hertz" value={a4} onChange={e => calibrate(Number(e.target.value))}>
        {Array.from({ length: 52 }, (_, i) => <option value={415+i} key={i}>{415+i} Hz</option>)}
      </select>
    </label>
    {a4 !== A4 && <button className="pitch-reset" aria-label="Reset concert pitch to 440 Hz" onClick={() => calibrate(A4)}>
      <RotateCcw size={14} aria-hidden="true"/><span>Reset</span>
    </button>}
    {offlineStatus && <OfflineStatus label={offlineStatus}/>}
    <button className="share" onClick={share} aria-live="polite"><Link2 size={15} aria-hidden="true"/>{status === 'Copied!' ? status : <span>Share<span className="share-detail"> tuning</span></span>}</button>
    {status === 'manual' && <input aria-label="Copy tuning link" readOnly value={url} onFocus={e => e.target.select()}/>}
  </div>;
}
