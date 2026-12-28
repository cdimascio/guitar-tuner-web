import { useCallback, useEffect, useRef, useState } from 'react';

export function useTunerMenu() {
  const menuButton = useRef(null);
  const closeMenuTimer = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPinned, setMenuPinned] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 621px)').matches);
  const [menuResizing, setMenuResizing] = useState(false);
  const pinnedOnDesktop = isDesktop && menuPinned;

  const closeMenu = useCallback(() => {
    if (!menuOpen && !menuClosing) return;
    clearTimeout(closeMenuTimer.current);
    setMenuOpen(false);
    setMenuPinned(false);
    setMenuClosing(true);
    closeMenuTimer.current = setTimeout(() => setMenuClosing(false), 180);
  }, [menuOpen, menuClosing]);

  const openMenu = useCallback(() => {
    clearTimeout(closeMenuTimer.current);
    setMenuClosing(false);
    setMenuOpen(true);
  }, []);

  const toggleMenu = useCallback(() => {
    if (menuOpen) closeMenu();
    else openMenu();
  }, [menuOpen, closeMenu, openMenu]);

  useEffect(() => () => clearTimeout(closeMenuTimer.current), []);

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    if (!isDesktop || !pinnedOnDesktop) document.body.style.overflow = 'hidden';
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        closeMenu();
        menuButton.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, isDesktop, pinnedOnDesktop, closeMenu]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 621px)');
    const handleChange = event => {
      setIsDesktop(event.matches);
      if (!event.matches) setMenuPinned(false);
    };
    setIsDesktop(desktop.matches);
    desktop.addEventListener('change', handleChange);
    return () => desktop.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    let resizeTimer;
    const handleResize = () => {
      setMenuResizing(true);
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => setMenuResizing(false), 120);
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(resizeTimer);
    };
  }, []);

  return {
    menuButton,
    menuOpen,
    menuClosing,
    menuPinned,
    pinnedOnDesktop,
    menuResizing,
    setMenuPinned,
    closeMenu,
    toggleMenu,
  };
}
