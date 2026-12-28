import { useEffect, useState } from 'react';
import { Pin, PinOff, Waves, X } from 'lucide-react';
import { bySlug, pages } from './pages.js';

export default function TunerMenu({ page, menuOpen, menuClosing, pinnedOnDesktop, setMenuPinned, closeMenu, follow }) {
  const [offlineReady, setOfflineReady] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready.then(registration => {
      if (registration.scope === location.origin + '/tuner/') setOfflineReady(true);
    });
  }, []);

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
        {offlineReady && <p className="offline-ready" role="status">Ready offline</p>}
        <h2>Guitar tunings</h2>
        {guitarPages.map(item => <a key={item.slug} className={page.slug === item.slug ? 'active' : ''} href={item.path} onClick={event => { if (!pinnedOnDesktop) closeMenu(); follow(event, item); }}>{item.label}</a>)}
        <h2>Instruments</h2>
        {instrumentPages.map(item => <a key={item.slug} className={page.slug === item.slug ? 'active' : ''} href={item.path} onClick={event => { if (!pinnedOnDesktop) closeMenu(); follow(event, item); }}>{item.label}</a>)}
      </nav>
    </aside>
  </div>;
}
