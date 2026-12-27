import { useState, useMemo } from 'react';
import { Link2, Volume2 } from 'lucide-react';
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

export function Tools({ a4, calibrate, slug }) {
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
    {a4 !== A4 && <button onClick={() => calibrate(A4)}>Reset</button>}
    <button className="share" onClick={share} aria-live="polite"><Link2 size={15}/>{status === 'Copied!' ? status : 'Share tuning'}</button>
    {status === 'manual' && <input aria-label="Copy tuning link" readOnly value={url} onFocus={e => e.target.select()}/>}
  </div>;
}
