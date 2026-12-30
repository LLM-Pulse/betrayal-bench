import { Check, ChevronDown, Globe } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { LOCALES, useI18n } from '../i18n';

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const active = LOCALES.find(({ code }) => code === locale) ?? LOCALES[0];

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    // Tab carries on from the button, so the menu never strands keyboard focus.
    if (event.key === 'Escape' || event.key === 'Tab') {
      close();
      return;
    }
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const current = items.findIndex((item) => item === document.activeElement);
    const moves: Record<string, number | undefined> = {
      ArrowDown: current + 1,
      ArrowUp: current - 1,
      Home: 0,
      End: items.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined || items.length === 0) return;
    event.preventDefault();
    items[(next + items.length) % items.length].focus();
  };

  return (
    <div className="lang" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        className="lang-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t.nav.language}: ${active.short}, ${active.name}`}
        onClick={() => setOpen(!open)}
      >
        <Globe size={16} aria-hidden="true" />
        {active.short}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <ul ref={menuRef} className="lang-menu" role="menu" aria-label={t.nav.language}>
          {LOCALES.map(({ code, name }) => (
            <li key={code} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={code === locale}
                tabIndex={-1}
                lang={code}
                onClick={() => {
                  setLocale(code);
                  close();
                }}
              >
                {name}
                {code === locale && <Check size={16} aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
