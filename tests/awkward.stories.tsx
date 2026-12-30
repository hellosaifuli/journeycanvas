/** Screens that are hard on the page around them. e2e-screens.mjs puts this file in the sample app while it runs. */
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { userEvent, within } from 'storybook/test';

export default { title: 'Awkward' };

const row: CSSProperties = { display: 'block', width: '100%', height: 80, border: 0, borderBottom: '1px solid #ddd', background: 'none', font: '16px sans-serif', textAlign: 'left', cursor: 'pointer' };
const Page = ({ title, children }: { title: string; children?: ReactNode }) => <div style={{ padding: 16, font: '16px sans-serif' }}><h1>{title}</h1>{children}</div>;
const rows = (n: number, from = 1) => Array.from({ length: n }, (_, i) => <button key={i} type="button" style={row}>Order {i + from}</button>);

export const Plain = () => <Page title="Plain"><button type="button">Go on</button><p>Nothing here moves.</p></Page>;

/** Takes the focus after a while, as a drawer or a search field does when it opens. */
const Grabby = ({ after, every }: { after: number; every?: number }) => {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const grab = () => box.current?.focus();
    if (!after) grab();
    const once = setTimeout(grab, after), again = every ? setInterval(grab, every) : 0;
    return () => { clearTimeout(once); clearInterval(again); };
  }, []);
  return <Page title="Search"><input ref={box} aria-label="Snack" /><button type="button">Go on</button></Page>;
};
export const FocusAtOnce = () => <Grabby after={0} />;
export const FocusSoon = () => <Grabby after={300} />;
export const FocusLate = () => <Grabby after={1200} />;
export const FocusAgain = () => <Grabby after={50} every={120} />;
/** The browser itself focuses what is in a dialog. */
export const FocusDialog = () => {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const t = setTimeout(() => box.current?.showModal(), 600); return () => clearTimeout(t); }, []);
  return <Page title="Search"><dialog ref={box}><input aria-label="Snack" /></dialog></Page>;
};
/** Fills itself in, so its picture needs a story that can type. */
export const TypedIn = {
  render: () => { const [left, setLeft] = useState(false); return <Page title="Pay"><input aria-label="Card" onBlur={() => setLeft(true)} /><input aria-label="Name" /><p>{left ? 'Card left' : ''}</p></Page>; },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const user = userEvent.setup({ delay: 25 }), on = within(canvasElement);
    await user.type(on.getByLabelText('Card'), '4242 4242 4242');
    await user.tab();
    await user.keyboard('Sam Baker');
  },
};

/** The page itself scrolls. */
export const LongPage = () => <Page title="Orders">{rows(40)}</Page>;
/** Only a list in the page scrolls. */
export const LongList = () => (
  <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
    <header style={{ flex: 'none', height: 60, background: '#eee' }}>All orders</header>
    <div style={{ flex: 1, overflow: 'auto' }}>{rows(40)}</div>
  </div>
);

/** What leads on is a row, or a box that only a script makes pressable. */
export const WideTable = () => {
  const [open, setOpen] = useState('');
  return (
    <div style={{ font: '16px sans-serif' }}>
      <header><button type="button">Menu</button><button type="button">Help</button><a href="#account">Account</a></header>
      <nav>{['Home', 'Orders', 'Snacks', 'Offers', 'Settings'].map((t) => <a key={t} href={`#${t}`} style={{ marginRight: 8 }}>{t}</a>)}</nav>
      <main>
        <h1>Orders</h1>
        <table><tbody>{[1043, 1044, 1045].map((n) => <tr key={n} style={{ cursor: 'pointer' }} onClick={() => setOpen(`Order ${n}`)}><td>Order {n}</td><td>Donut</td><td><span>Paid</span></td></tr>)}</tbody></table>
        <div style={{ cursor: 'pointer' }} onClick={() => setOpen('all')}><b>See all orders</b></div>
        <p>{open}</p>
        <button type="button" style={{ display: 'none' }}>Not shown</button>
        <button type="button" disabled>Not now</button>
        <div style={{ display: 'flex', cursor: 'pointer' }}>{Array.from({ length: 200 }, (_, i) => <i key={i} style={{ width: 1, height: 20 }} title={`Bar ${i}`} />)}</div>
      </main>
    </div>
  );
};

/** A drawer over a full page. It hangs in the body, takes the focus, and Escape closes it. */
export const OpenDrawer = () => {
  const [open, setOpen] = useState(true), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);
  return (
    <Page title="Cart">
      {['Menu', 'Search', 'Account', 'Home', 'Snacks', 'Offers', 'Help', 'Settings', 'More', 'Checkout'].map((t) => <button key={t} type="button">{t}</button>)}
      {open && createPortal(
        <div role="dialog" aria-label="Pay" aria-modal="true" tabIndex={-1} ref={box} style={{ position: 'fixed', inset: '40% 0 0', padding: 16, background: '#fff', boxShadow: '0 0 40px #0005', font: '16px sans-serif' }}>
          <button type="button" aria-label="Close" onClick={() => setOpen(false)}>x</button>
          <button type="button">Pay now</button>
        </div>, document.body,
      )}
    </Page>
  );
};

/** One button that can go well or wrong, one that leads nowhere, and a field. */
export const TwoWays = () => <Page title="Welcome back"><input aria-label="Email" /><button type="button">Sign in</button><button type="button">Send</button></Page>;
