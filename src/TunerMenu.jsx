import { useState, useSyncExternalStore } from 'react';
import { accents } from './useNavigation.js';
import { Check, ChevronDown, Download, Pin, PinOff, Waves, X } from 'lucide-react';
import { bySlug, pages } from './pages.js';
import { createInstaller, installSteps } from './install.js';

const installer = typeof window !== 'undefined' && createInstaller(window);

function InstallApp() {
  const mode = useSyncExternalStore(installer.subscribe, installer.snapshot, () => 'hidden');
  const [expanded, setExpanded] = useState(false);
  if (mode === 'hidden') return null;

  async function install() {
    if (expanded) return setExpanded(false);
    if (mode === 'prompt' && await installer.prompt()) return;
    setExpanded(true);
  }

  return <>
    <button type="button" className="install-app" onClick={install}
      aria-expanded={mode === 'instructions' || expanded ? expanded : undefined}
      aria-controls={expanded ? 'install-steps' : undefined}>
      <Download aria-hidden="true" size={16}/> Install Web App
      {(mode === 'instructions' || expanded) && <ChevronDown aria-hidden="true" size={14}/>}
    </button>
    {expanded && <div id="install-steps">
      <ol>{installSteps(navigator).map(step => <li key={step}>{step}</li>)}</ol>
      <p>Open the app once online. Check this menu for “Ready offline” before disconnecting.</p>
    </div>}
  </>;
}

export default function TunerMenu({ accent, chooseAccent, page, offlineStatus, menuOpen, menuClosing, pinnedOnDesktop, setMenuPinned, closeMenu, follow }) {
  const guitarPages = pages.filter(item => item.instrument === 'guitar');
  const instrumentPages = pages.filter(item => item.instrument && item.instrument !== 'guitar');

  return (menuOpen || menuClosing) && <div className={`menu-overlay ${pinnedOnDesktop ? 'pinned' : ''} ${menuClosing ? 'closing' : ''}`}>
    {!pinnedOnDesktop && <button className="menu-backdrop" aria-label="Close tuner menu" onClick={closeMenu}/>}
    <aside id="tuner-menu" className="menu-panel" role="dialog" aria-modal="true" aria-label="Tuner menu">
      <div className="menu-panel-header">
        <span><Waves size={18}/> Tuner links</span>
        <div className="menu-header-actions">
          <button className="menu-pin" aria-label={pinnedOnDesktop ? 'Unpin and close tuner menu' : 'Pin tuner menu'} aria-pressed={pinnedOnDesktop} onClick={() => {
            if (pinnedOnDesktop) closeMenu();
            else setMenuPinned(true);
          }}>{pinnedOnDesktop ? <PinOff size={18}/> : <Pin size={18}/>}</button>
          <button className="menu-close" aria-label="Close tuner menu" onClick={closeMenu}><X size={20}/></button>
        </div>
      </div>
      <nav className="menu-links" aria-label="Tuner links">
        <a className={!page.slug ? 'active' : ''} href="/tuner/" onClick={event => { if (!pinnedOnDesktop) closeMenu(); follow(event, bySlug['']); }}>Stringline tuner</a>
        {offlineStatus && <p className="offline-ready" role="status">{offlineStatus}</p>}
        <InstallApp/>
        <h2 id="accent-heading">Accent color</h2>
        <div className="accent-options" role="group" aria-labelledby="accent-heading">
          {accents.map(name => <button key={name} type="button" data-accent={name}
            aria-pressed={name === accent} onClick={() => chooseAccent(name)}>
            <span>{name === accent && <Check size={14} strokeWidth={3} aria-hidden="true"/>}</span>
            {name}
          </button>)}
        </div>
        <h2>Guitar tunings</h2>
        {guitarPages.map(item => <a key={item.slug} className={page.slug === item.slug ? 'active' : ''} href={item.path} onClick={event => { if (!pinnedOnDesktop) closeMenu(); follow(event, item); }}>{item.label}</a>)}
        <h2>Instruments</h2>
        {instrumentPages.map(item => <a key={item.slug} className={page.slug === item.slug ? 'active' : ''} href={item.path} onClick={event => { if (!pinnedOnDesktop) closeMenu(); follow(event, item); }}>{item.label}</a>)}
      </nav>
    </aside>
  </div>;
}
