import { memo } from 'react';
import { ArrowUpRight, Volume2 } from 'lucide-react';
import { bySlug } from './pages.js';
import { guides } from './guides.js';
import { INSTRUMENTS } from './tuning.js';

function Diagram({ name, shape }) {
  const frets = [...shape].map(Number);
  const start = Math.max(...frets.filter(Boolean)) > 4 ? Math.min(...frets.filter(Boolean)) : 1;
  return <figure>
    <figcaption>{name}</figcaption>
    <svg viewBox="0 0 112 102" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) =>
        <line key={i} x1="21" x2="101" y1={21+i*18} y2={21+i*18} strokeWidth={!i && start === 1 ? 3 : 1}/>)}
      {start > 1 && <text x="9" y="34">{start}</text>}
      {frets.map((f, i) => <g key={i} transform={`translate(${21+i*16},0)`}>
        <line y1="21" y2="93"/>
        {f ? <circle cy={30+(f-start)*18} r="5.6"/> : <text y="13">{f === 0 ? '○' : '×'}</text>}
      </g>)}
    </svg>
    <span>{[...shape].join(' ')}</span>
  </figure>;
}

function Targets({ strings, a4, instrument, playingString, chooseString }) {
  const guitar = instrument === 'guitar';
  const standard = INSTRUMENTS[instrument].tunings[0].strings;
  const changes = guitar && strings.some((s,i) => s.midi !== standard[i].midi);
  const label = instrument === 'mandolin' ? 'Course' : 'String';
  return <table>
    <caption>{changes ? 'From standard guitar tuning' : 'Tune by ear'} <small>A4 = {a4} Hz</small></caption>
    <thead><tr><th>{label}</th><th>Target</th><th>Hz</th>{changes && <th>Semitones</th>}<th>Play</th></tr></thead>
    <tbody>{strings.map((s,i) => {
      const delta = s.midi - standard[i].midi;
      return <tr key={s.label}>
        <th scope="row">{s.label}{changes && <small>{standard[i].note}{standard[i].octave}</small>}</th>
        <td>{s.note}{s.octave}</td><td>{s.frequency.toFixed(2)}</td>
        {changes && <td>{delta > 0 ? '+' + delta : delta || 'Keep'}</td>}
        <td><button aria-pressed={playingString === s.label} onClick={() => chooseString(s)} aria-label={`Play ${s.note}${s.octave} for ${label.toLowerCase()} ${s.label}`}><Volume2 size={16}/></button></td>
      </tr>;
    })}</tbody>
  </table>;
}

function EarCheck({ strings, instrument }) {
  if (!strings.length) return <section>
    <h2>Test a bend in two passes</h2>
    <p>In standard guitar tuning, play the B string at fret 10 (A4), then at fret 12 (B4). Listen to the second note until you can sing it back. Return to fret 10 and bend up to that B without watching the display.</p>
    <p>Now check the meter. A centered A♯ is still a semitone short. Once B appears, use cents to fine-tune the bend. Release it and check whether the original A returns to pitch.</p>
  </section>;
  const unit = instrument === 'mandolin' ? 'course' : 'string';
  return <section>
    <h2>Check adjacent {unit}s by ear</h2>
    <p>First tune each open {unit} to the reference above. Then play each pair below together. Listen for a pulsing sound that slows as the two pitches converge.</p>
    <table className="ear-check">
      <thead><tr><th>Fret this {unit}</th><th>Fret</th><th>Match open {unit}</th></tr></thead>
      <tbody>{strings.slice(1).map((next, i) => {
        const previous = strings[i];
        // Re-entrant ukulele tuning starts with a higher fourth string.
        const [low, high] = previous.midi < next.midi ? [previous, next] : [next, previous];
        return <tr key={i}><th scope="row">{low.label} · {low.note}{low.octave}</th>
          <td>{high.midi - low.midi}</td><td>{high.label} · {high.note}{high.octave}</td></tr>;
      })}</tbody>
    </table>
    <p>{instrument === 'ukulele' ? 'The first two checks both start on string 3. The high G on string 4 sits above C, so it is the open note to match.' :
      instrument === 'mandolin' ? 'Mute one string in each pair for this check. If the pulse returns when both strings ring, check the two strings within that course separately.' :
      'If only the fretted note sounds sharp, repeat with a lighter touch just behind the fret. Check the open notes again before adjusting a tuning peg.'}</p>
  </section>;
}

export const Guide = memo(function Guide({ page, strings, a4, chooseString, playingString, follow }) {
  const { title, intro, sections, chords, related } = guides[page.slug];
  return <article className="tuner-guide" aria-labelledby="tuner-guide-title">
    <h1 id="tuner-guide-title">{title}</h1>
    <p>{intro}</p>
    {!page.slug && <section className="featured">
      <h2>Start with standard guitar tuning</h2>
      <p>Play the thickest and thinnest strings together. Both should sound an E, two octaves apart. Then work across the guitar in pairs, listening for the spot where the usual fifth-fret check changes.</p>
      <a href={bySlug.standard.path} onClick={event => follow(event, bySlug.standard)}>Open the standard tuning guide <ArrowUpRight size={15}/></a>
    </section>}
    {page.slug && strings.length > 0 && <Targets {...{strings,a4,chooseString,playingString}} instrument={page.instrument}/>}
    {sections.map(([heading, ...paragraphs], index) =>
      <section key={heading}>
        <h2>{heading}</h2>
        {paragraphs.map(text => <p key={text}>{text}</p>)}
        {index === 0 && chords?.length > 0 && <>
          <h2>Chord shapes</h2>
          <p>Read from string 6 to 1. Numbers are frets, 0 means open and x means mute.</p>
          <div className="chords">{chords.map(([name, shape]) =>
            <Diagram key={shape} name={name} shape={shape}/>)}</div>
        </>}
      </section>)}
    {page.slug && <EarCheck strings={strings} instrument={page.instrument}/>}
    <nav aria-label="Explore tunings">
      <h2>{page.slug ? 'Try another tuning' : 'Tuning library'}</h2>
      {page.slug && <a href={bySlug[""].path} onClick={event => follow(event, bySlug[""])}>All tuning guides</a>}
      <div className="guide-links">{related.map(slug => {
        const next = bySlug[slug];
        return <a key={slug} href={next.path} onClick={e => follow(e, next)}>
          {next.label}<ArrowUpRight size={15} aria-hidden="true"/>
        </a>;
      })}</div>
    </nav>
  </article>;
});
