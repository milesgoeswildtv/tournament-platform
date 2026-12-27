import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { IconButton } from './controls';
import { Link, useLocation } from '../lib/router';
import { useToasts, dismiss } from '../lib/toast';
import { useSession } from '../lib/api';
import { network } from '../lib/network';
import s from './shell.module.css';

const navigation: { to: string; label: string; icon: IconName; match: RegExp }[] = [
  { to: '/play', label: 'Play', icon: 'play', match: /^\/$|^\/(play|games)(\/|$)/ },
  { to: '/callouts', label: 'CALLØUTS', icon: 'chat', match: /^\/callouts$/ },
  { to: '/tournaments', label: 'Tournaments', icon: 'trophy', match: /^\/(tournaments|join|j|t)(\/|$)/ },
  { to: '/ranks', label: 'Rankings', icon: 'ranks', match: /^\/ranks$/ },
  { to: '/me', label: 'Profile', icon: 'profile', match: /^\/(me|p|settings)(\/|$)/ },
];

export function Wordmark({ link = true }: { link?: boolean }) {
  const word = <span className={s.wordmark}>SAB<span>Ø</span>TAGE</span>;
  return link ? <Link to="/" className={s.brand} aria-label="SABØTAGE Play">{word}</Link> : word;
}

function NetworkMenu({ type }: { type: 'radio' | 'wallet' }) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const { path } = useLocation();
  const radio = type === 'radio';

  useEffect(() => {
    const panel = disclosure.current;
    if (panel) panel.open = false;
    const close = (event: PointerEvent) => {
      if (panel?.open && !panel.contains(event.target as Node)) panel.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (panel?.open && event.key === 'Escape' && panel.contains(document.activeElement)) {
        panel.open = false;
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [path]);

  return (
    <details className={s.utility} ref={disclosure}>
      <summary className={s.utilityButton} ref={trigger}>
        <Icon name={radio ? 'wifi' : 'wallet'} size={16} />
        {radio ? 'Radio' : 'Wallet / Shop'}
      </summary>
      <div className={s.utilityPanel}>
        <h2>{radio ? 'CrashØut FM' : 'Network wallet & shop'}</h2>
        <p>{radio ? 'Open the Network player to check the station and listen.' : 'Manage your balance and cosmetics on the Network.'}</p>
        {radio ? <a href={network.radio}>Open CrashØut FM <Icon name="next" size={16} /></a> : <>
          <a href={network.wallet}>Open wallet <Icon name="next" size={16} /></a>
          <a href={network.shop}>Open the Exchange <Icon name="next" size={16} /></a>
        </>}
      </div>
    </details>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { path } = useLocation();
  const session = useSession();
  const routeFocus = useRef<HTMLDivElement>(null);
  const previousPath = useRef(path);
  useEffect(() => {
    if (previousPath.current !== path) routeFocus.current?.focus({ preventScroll: true });
    previousPath.current = path;
  }, [path]);
  const identity = session?.user.name ?? 'Sign in';
  return (
    <div className={s.shell}>
      <a href="#screen" className={s.skip}>Skip to content</a>
      <aside className={s.rail}>
        <div className={s.railBrand}><Wordmark /><span>CrashØut NetwØrk</span></div>
        <nav className={s.nav} aria-label="Main">
          {navigation.map(tab => (
            <Link key={tab.to} to={tab.to} className={s.navLink} aria-current={tab.match.test(path) ? 'page' : undefined}>
              <Icon name={tab.icon} size={18} />
              <span>{tab.label}</span>
            </Link>
          ))}
        </nav>
      </aside>
      <header className={s.top}>
        <div className={s.mobileBrand}><Wordmark /></div>
        <div className={s.networkLabel}><span /> CrashØut NetwØrk</div>
        <div className={s.topActions}>
          <NetworkMenu type="radio" />
          <NetworkMenu type="wallet" />
          {session && <a className={s.utilityButton} href={network.notifications} aria-label="Network notifications"><Icon name="bell" size={16} /></a>}
          <Link className={s.identity} to={session ? '/me' : `/auth?next=${encodeURIComponent(path)}`} title={identity}>
            <Icon name="profile" size={16} /><span>{identity}</span>
          </Link>
        </div>
      </header>
      <div className={s.main} id="screen" tabIndex={-1} ref={routeFocus}>{children}</div>
    </div>
  );
}

export function Sheet({ open, title, onClose, children, tall }: { open: boolean; title: string; onClose: () => void; children: ReactNode; tall?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current;
    if (!panel || !open) return;
    panel.showModal();
    return () => panel.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className={`${s.sheet} ${tall ? s.sheetTall : ''}`}
      aria-label={title}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientY < rect.top || event.clientY > rect.bottom || event.clientX < rect.left || event.clientX > rect.right) onClose();
      }}
    >
      {open && <>
        <div className={s.sheetGrip} />
        <div className={s.sheetHead}>
          <h2 className={s.sheetTitle}>{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>
        <div className={s.sheetBody}>{children}</div>
      </>}
    </dialog>
  );
}

export function Toasts() {
  const items = useToasts();
  return (
    <div className={s.toasts} aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`${s.toast} ${s[`toast_${t.tone}`] ?? ''}`} role={t.tone === 'error' ? 'alert' : 'status'} onClick={() => dismiss(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function OfflineBanner() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  if (online) return null;
  return <div className={s.offline}>You’re offline. Reconnect to keep playing.</div>;
}
