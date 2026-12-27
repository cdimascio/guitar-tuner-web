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
    <nav aria-label="Explore tunings">
      <h2>{page.slug ? 'Try another tuning' : 'Tuning library'}</h2>
      <div className="guide-links">{related.map(slug => {
        const next = bySlug[slug];
        return <a key={slug} href={next.path} onClick={e => follow(e, next)}>
          {next.label}<ArrowUpRight size={15} aria-hidden="true"/>
        </a>;
      })}</div>
    </nav>
  </article>;
});
