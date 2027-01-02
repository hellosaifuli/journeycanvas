import { describe, expect, it } from 'vitest';
import {
  EVERY, SIZES, applyPatch, approvalStatus, arrange, cardOf, emptyJourney, exitsOf, findGaps, freeSpot, gapText, isEmptyPatch, isSlug, makeApproval, newId, orList,
  parseJourney, printJourney, readJourney, replay, screenName, sizeOfStory, slugify, startOf, stateOf, stepOf, undoPatch, unreadable,
} from '../src/journey';
import type { Comment, Gap, Journey, Link, Patch, Screen, Size, Stories, Story } from '../src/journey';

const screen = (id: string, more: Partial<Screen> = {}): Screen => ({ id, x: 0, y: 0, story: `${id}--default`, ...more });
const link = (from: string, to: string, label?: string): Link => ({ id: `${from}-${to}`, from, to, ...(label ? { label } : {}) });
const comment = (id: string, on: string, more: Partial<Comment> = {}): Comment => ({ id, screen: on, x: 0.5, y: 0.25, text: 'Hi', by: 'Sam', at: '2026-01-01T00:00:00.000Z', ...more });
const journey = (more: Partial<Journey> = {}): Journey => ({ ...emptyJourney('Order a snack', 'phone'), ...more });
const story = (id: string, title: string, name = 'Default') => ({ id, title, name, importPath: `./src/${title}.stories.tsx` });
const stories = (...list: ReturnType<typeof story>[]): Stories => Object.fromEntries(list.map((s) => [s.id, s]));

const full = journey({
  screens: [screen('home'), screen('cart', { x: 350, note: 'Keep it short', size: 'tablet', skip: ['error'] }), { id: 'sold', x: 700, y: -20, missing: 'Sold out', note: 'Offer another snack' }],
  links: [link('home', 'cart', 'Add "to" cart'), link('cart', 'sold')],
  comments: [
    comment('c1', 'cart', { agent: true, done: { by: 'Kim', at: '2026-01-02T00:00:00.000Z', agent: true }, replies: [{ text: 'Done\n\u2028', by: 'Kim', at: '2026-01-02T00:00:00.000Z' }] }),
    comment('c2', 'home', { taken: { by: 'Claude', at: '2026-01-02T00:00:00.000Z' } }),
  ],
  approvals: [{ by: 'Kim', at: '2026-01-03T00:00:00.000Z', screens: { home: 'home--default#abc' }, links: ['home>cart>'] }],
});

describe('names', () => {
  it('makes slugs that are safe as file names', () => {
    expect(slugify('Order a snack!')).toBe('order-a-snack');
    expect(slugify('  Café \u2014 Über/uns ')).toBe('cafe-uber-uns');
    expect(slugify('注文')).toBe('journey');
    expect(slugify('Constructor')).toBe('constructor-journey');
    expect(slugify('../../etc/passwd')).toBe('etc-passwd');
    for (const name of ['x'.repeat(200), `${'a'.repeat(59)} b`, '', '--', 'Order a snack']) expect(isSlug(slugify(name))).toBe(true);
  });
  it('refuses everything else as a slug', () => {
    for (const bad of ['', '..', '../a', 'a/b', 'a\\b', '/etc', 'C:', 'A', 'a--b', '-a', 'a-', 'a.b', 'a b', 'a\n', 'a'.repeat(81), undefined, null, 4, ['a']]) expect(isSlug(bad)).toBe(false);
  });
  it('makes ids of six characters', () => { for (let i = 0; i < 200; i++) expect(newId()).toMatch(/^[a-z0-9]{6}$/); });
  it('names a screen after its story', () => {
    const all = stories(story('a', 'Screens/Cart'), story('b', 'Screens/Cart', 'Empty'), story('c', 'Cart', 'cart'));
    expect(screenName(screen('1', { story: 'a' }), all)).toBe('Cart');
    expect(screenName(screen('1', { story: 'b' }), all)).toBe('Cart, empty');
    expect(screenName(screen('1', { story: 'c' }), all)).toBe('Cart');
    expect(screenName(screen('1', { story: 'zz' }), all)).toBe('zz');
    expect(screenName({ id: '1', x: 0, y: 0, missing: 'Sold out' }, all)).toBe('Sold out');
  });
  it('writes lists the way people do', () => {
    expect([[], ['a'], ['a', 'b'], ['a', 'b', 'c']].map(orList)).toEqual(['', 'a', 'a or b', 'a, b or c']);
  });
});

describe('reading and writing a file', () => {
  it('gives back exactly what was written', () => {
    expect(parseJourney(printJourney(full))).toEqual(full);
    const saved = printJourney(parseJourney(printJourney(full)));
    expect(printJourney(parseJourney(saved))).toBe(saved);
    expect(parseJourney(printJourney(emptyJourney('Empty')))).toEqual(emptyJourney('Empty'));
  });
  it('writes one line for each screen, link, comment and approval', () => {
    const lines = printJourney(full).split('\n');
    expect(lines.filter((l) => l.startsWith('    {'))).toHaveLength(3 + 2 + 2 + 1);
    expect(printJourney(full).endsWith('}\n')).toBe(true);
    JSON.parse(printJourney(full));
  });
  it.each([
    ['{', /isn't valid JSON/],
    ['[]', /does not hold a journey/],
    ['null', /does not hold a journey/],
    ['{"version":2}', /newer version of Journey Canvas \(2\)/],
    ['{"screens":{}}', /"screens" should be a list/],
    ['{"links":"x"}', /"links" should be a list/],
    ['{"screens":[{"story":"a"}]}', /Every screen needs an "id"/],
    ['{"screens":[{"id":"a"}]}', /Screen "a" needs a "story"/],
    ['{"screens":[{"id":"a","story":"x"},{"id":"a","story":"y"}]}', /Two screens share the id "a"/],
    ['{"links":[{"from":"a"}]}', /Every link needs/],
    ['{"comments":[{"id":"c","screen":"a"}]}', /needs a "text"/],
    ['{"comments":[{"text":"c"}]}', /needs an "id" and a "screen"/],
    ['{"approvals":[{}]}', /Every approval needs a "by"/],
  ])('explains what is wrong with %s', (source, why) => expect(() => parseJourney(source)).toThrow(why));

  it('fills in what a hand-written file leaves out', () => {
    expect(readJourney({})).toEqual(emptyJourney('Untitled journey'));
    const j = readJourney({ name: ' Pay ', size: 'huge', screens: [{ id: 'a', story: 's', missing: 'no', x: 1.6, y: 'low', skip: ['error', 'nope'], size: 'toString' }], links: [{ from: 'a', to: 'b' }], comments: [{ id: 'c', screen: 'a', text: 'Hi', x: 7, y: -1 }] });
    expect(j).toMatchObject({ name: 'Pay', size: 'desktop', links: [] });
    expect(j.screens).toEqual([{ id: 'a', x: 2, y: 0, story: 's', skip: ['error'] }]);
    expect(j.comments[0]).toMatchObject({ x: 1, y: 0, by: 'Someone' });
  });
  it('keeps how far the page was scrolled under a comment, and leaves it out at the top', () => {
    const at = (scroll?: unknown) => { const j = readJourney({ screens: [screen('a')], links: [], comments: [{ ...comment('c', 'a'), scroll } as any] }); return readJourney(JSON.parse(printJourney(j))).comments[0]; };
    expect(at(620.4).scroll).toBe(620);
    for (const none of [undefined, 0, -5, 'far', null]) expect(at(none)).not.toHaveProperty('scroll');
  });
  it('drops links and comments without a screen, and links from a screen to itself', () => {
    const j = readJourney({ screens: [screen('a'), screen('b')], links: [link('a', 'b'), link('a', 'x'), link('a', 'a')], comments: [comment('1', 'a'), comment('2', 'x')] });
    expect(j.links.map((l) => l.id)).toEqual(['a-b']);
    expect(j.comments.map((c) => c.id)).toEqual(['1']);
  });
});

describe('a comment from a client link', () => {
  it('keeps its marks in the file, and a file without them stays the same', () => {
    const c = { id: 'a1', screen: 's', x: 0, y: 0, text: 'Hi', by: 'Ana', client: true, at: '2027-01-01T00:00:00.000Z', link: true, replies: [{ text: 'Yes', by: 'Ana', client: true, at: '2027-01-01T00:00:00.000Z' }, { text: 'No', by: 'Sam', at: '2027-01-01T00:00:00.000Z' }] };
    const j = readJourney({ screens: [{ id: 's', missing: 'S' }], comments: [c] });
    expect(j.comments).toEqual([c]);
    expect(parseJourney(printJourney(j))).toEqual(j);
    const plain = readJourney({ screens: [{ id: 's', missing: 'S' }], comments: [{ ...c, client: 'yes', link: 1, replies: [] }] });
    expect(printJourney(plain)).not.toMatch(/client|link":/);
  });
});

describe('patches', () => {
  it('adds, replaces in place, and removes by id', () => {
    const j = applyPatch(full, { name: ' New ', size: 'tablet', screens: { home: screen('ignored', { x: 9 }), pay: screen('pay'), sold: null }, links: { 'home-cart': null } });
    expect(j.name).toBe('New');
    expect(j.size).toBe('tablet');
    expect(j.screens.map((s) => [s.id, s.x])).toEqual([['home', 9], ['cart', 350], ['pay', 0]]);
    expect(j.links).toEqual([]);
    expect(full.screens).toHaveLength(3);
  });
  it('keeps the name and size when the new ones make no sense', () => expect(applyPatch(full, { name: '  ', size: 'huge' as 'phone' })).toEqual(full));
  it('never touches approvals', () => {
    expect(applyPatch(full, { approvals: [], version: 9 } as Patch)).toEqual(full);
  });
  it('refuses a screen without a story', () => expect(() => applyPatch(full, { screens: { x: { id: 'x', x: 0, y: 0 } } })).toThrow(/needs a "story"/));
  it('merges changes that two people make to different things', () => {
    const a: Patch = { screens: { home: screen('home', { x: 5 }) } }, b: Patch = { screens: { cart: screen('cart', { x: 6 }) }, comments: { c2: null } };
    expect(applyPatch(applyPatch(full, a), b)).toEqual(applyPatch(applyPatch(full, b), a));
  });
  it('knows an empty patch', () => {
    expect([{}, { screens: {} }, { name: undefined }].map(isEmptyPatch)).toEqual([true, true, true]);
    expect([{ name: 'a' }, { screens: { a: null } }].map(isEmptyPatch)).toEqual([false, false]);
  });

  const inOrder = (j: Journey) => ({ ...j, screens: byId(j.screens), links: byId(j.links), comments: byId(j.comments) });
  const byId = <T extends { id: string }>(items: T[]) => items.toSorted((a, b) => a.id.localeCompare(b.id));
  it.each<[string, Patch]>([
    ['a new name and size', { name: 'Other', size: 'desktop' }],
    ['a new screen with a link and a comment', { screens: { pay: screen('pay') }, links: { p: { ...link('cart', 'pay'), id: 'p' } }, comments: { c9: comment('c9', 'pay') } }],
    ['a moved screen', { screens: { cart: screen('cart', { x: 1, y: 2 }) } }],
    ['a removed last screen', { screens: { sold: null } }],
    ['a removed screen, with its links and comments', { screens: { cart: null } }],
    ['every screen removed', { screens: { home: null, cart: null, sold: null } }],
    ['a removed link and comment', { links: { 'home-cart': null }, comments: { c1: null } }],
    ['a resolved comment', { comments: { c2: comment('c2', 'home', { done: { by: 'Sam', at: '2026-01-05T00:00:00.000Z' } }) } }],
    ['nothing', {}],
    ['the removal of things that are not there', { screens: { nope: null }, links: { nope: null } }],
  ])('undoes %s', (_, patch) => {
    const undo = undoPatch(full, patch), after = applyPatch(full, patch);
    expect(inOrder(applyPatch(after, undo))).toEqual(inOrder(full));
    // And back again: undoing the undo is a redo.
    expect(inOrder(applyPatch(applyPatch(after, undo), undoPatch(after, undo)))).toEqual(inOrder(after));
  });
  it('undoes only its own change', () => {
    const undo = undoPatch(full, { screens: { cart: null } });
    const later = applyPatch(applyPatch(full, { screens: { cart: null } }), { name: 'Later', screens: { home: screen('home', { x: 77 }) } });
    const back = applyPatch(later, undo);
    expect(back.name).toBe('Later');
    expect(back.screens.find((s) => s.id === 'home')!.x).toBe(77);
    expect(back.links).toHaveLength(2);
    expect(back.comments).toHaveLength(2);
  });
  it('brings a removed screen back to its own place in the list', () => {
    const patch: Patch = { screens: { home: null } };
    expect(applyPatch(applyPatch(full, patch), undoPatch(full, patch)).screens.map((s) => s.id)).toEqual(['home', 'cart', 'sold']);
  });
  it('makes an empty undo for a patch that changes nothing', () => expect(isEmptyPatch(undoPatch(full, { name: full.name, screens: { nope: null } }))).toBe(true));
});

describe('undo with other people around', () => {
  const at = (j: Journey, id: string) => j.screens.find((s) => s.id === id);
  /** An edit, then what somebody else did, then undo. */
  const undone = (patch: Patch, theirs: Patch, start = full) => {
    const step = stepOf(start, patch), now = applyPatch(applyPatch(start, patch), theirs), { patch: back, ...said } = replay(now, step.is, step.was), after = applyPatch(now, back);
    return { ...said, now, after, patch: back, step };
  };

  it.each<[string, Patch]>([
    ['a new name and size', { name: 'Other', size: 'desktop' }],
    ['a new screen with a link', { screens: { pay: screen('pay') }, links: { p: { ...link('cart', 'pay'), id: 'p' } } }],
    ['a moved screen', { screens: { cart: { ...full.screens[1], x: 1, y: 2 } } }],
    ['a removed screen, with its links and comments', { screens: { home: null, cart: null } }],
    ['a story in place of a missing screen', { screens: { sold: screen('sold', { x: 700, y: -20 }) } }],
  ])('takes back and does again %s', (_, patch) => {
    const { after, now, step } = undone(patch, {});
    expect(after).toEqual({ ...full, links: expect.arrayContaining(full.links), comments: expect.arrayContaining(full.comments) });
    expect(after.links).toHaveLength(2);
    expect(applyPatch(after, replay(after, step.was, step.is).patch).screens).toEqual(now.screens);
  });
  it('takes back only the field that the edit changed', () => {
    const moved = { screens: { sold: { ...full.screens[2], x: 900 } } };
    const { after, lost } = undone(moved, { screens: { sold: { ...full.screens[2], x: 900, note: 'Theirs', size: 'desktop' } }, name: 'Theirs' });
    expect(at(after, 'sold')).toMatchObject({ x: 700, note: 'Theirs', size: 'desktop' });
    expect(after.name).toBe('Theirs');
    expect(lost).toBe(0);
  });
  it('leaves a field that somebody else changed again', () => {
    const { patch, lost } = undone({ name: 'Mine', screens: { cart: { ...full.screens[1], x: 1 } } }, { name: 'Theirs', screens: { cart: { ...full.screens[1], x: 1, y: 5 } } });
    expect(isEmptyPatch(patch)).toBe(true);
    expect(lost).toBe(2);
  });
  it('doesn\'t bring back what somebody else removed', () => {
    const { patch, lost } = undone({ screens: { cart: { ...full.screens[1], x: 1 } } }, { screens: { cart: null } });
    expect([isEmptyPatch(patch), lost]).toEqual([true, 1]);
  });
  const added: Patch = { screens: { n: { id: 'n', x: 9, y: 9, missing: 'New' } }, links: { l: { id: 'l', from: 'cart', to: 'n' } } };
  it.each<[string, Patch]>([
    ['a comment', { comments: { theirs: comment('theirs', 'n') } }],
    ['a note', { screens: { n: { id: 'n', x: 9, y: 9, missing: 'New', note: 'Theirs' } } }],
    ['another line', { links: { theirs: { id: 'theirs', from: 'n', to: 'home' } } }],
    ['a name for its line', { links: { l: { id: 'l', from: 'cart', to: 'n', label: 'Buy' } } }],
  ])('keeps a new screen that somebody gave %s, with its line', (_, theirs) => {
    const { kept, after, now } = undone(added, theirs);
    expect(kept).toEqual(['n']);
    expect(after).toEqual(now);
  });
  it('removes a new screen that was only moved', () => {
    const { kept, after } = undone(added, { screens: { n: { id: 'n', x: 1, y: 1, size: 'tablet', missing: 'New' } } });
    expect([kept, after]).toEqual([[], full]);
  });
  it('removes the other new screens when one stays', () => {
    const { kept, after } = undone({ screens: { m: screen('m'), n: screen('n') } }, { comments: { theirs: comment('theirs', 'n') } });
    expect([kept, after.screens.map((s) => s.id)]).toEqual([['n'], ['home', 'cart', 'sold', 'n']]);
  });
  it('keeps new comments when a removal is done again', () => {
    const { after, step } = undone({ screens: { cart: null } }, {}), now = applyPatch(after, { comments: { c9: comment('c9', 'cart') } });
    expect(replay(now, step.was, step.is).kept).toEqual(['cart']);
    expect(replay(after, step.was, step.is).kept).toEqual([]);
  });

  it('saves a late edit over what others did, but only its own fields', () => {
    const late = (patch: Patch, theirs: Patch) => { const step = stepOf(full, patch), now = applyPatch(full, theirs); return applyPatch(now, replay(now, step.was, step.is, true).patch); };
    expect(at(late({ screens: { cart: { ...full.screens[1], x: 1 } } }, { screens: { cart: { ...full.screens[1], x: 8, y: 8, note: 'Theirs' } } }), 'cart')).toMatchObject({ x: 1, y: 8, note: 'Theirs' });
    const reply = (text: string) => ({ text, by: 'Sam', at: '2026-01-04T00:00:00.000Z' }), said = (c: Comment, text: string) => ({ comments: { [c.id]: { ...c, replies: [...(c.replies ?? []), reply(text)] } } });
    expect(late(said(full.comments[0], 'mine'), said(full.comments[0], 'theirs')).comments[0].replies!.map((r) => r.text)).toEqual(['Done\n\u2028', 'theirs', 'mine']);
  });
  it('drops the late edits that no longer fit, and keeps the rest', () => {
    const step = stepOf(full, { screens: { cart: { ...full.screens[1], x: 1 }, home: screen('home', { x: 5 }) }, comments: { n: comment('n', 'cart'), m: comment('m', 'home') }, links: { k: { id: 'k', from: 'home', to: 'cart', label: 'Again' } } });
    const now = applyPatch(full, { screens: { cart: null } }), { patch, lost } = replay(now, step.was, step.is, true);
    expect(patch).toEqual({ screens: { home: screen('home', { x: 5 }) }, comments: { m: comment('m', 'home') } });
    expect(lost).toBe(3);
  });
  it('changes nothing for an edit that was saved after all', () => {
    for (const patch of [added, { screens: { cart: null } }, { name: 'New', comments: { n: comment('n', 'cart') } }] as Patch[]) {
      const step = stepOf(full, patch), now = applyPatch(full, patch);
      expect(replay(now, step.was, step.is, true)).toEqual({ patch: {}, kept: [], lost: 0 });
    }
  });
});

describe('gaps', () => {
  const kinds = (gaps: Gap[]) => gaps.map((g) => g.kind);
  const complete = [story('cart', 'Cart'), story('cart-l', 'Cart', 'Loading'), story('cart-e', 'Cart', 'No items'), story('cart-x', 'Cart', 'Payment_failed')];

  it('reads the state from the name of a story', () => {
    expect(['Default', 'Loading', 'NoResults', 'No results', 'Zero-orders', 'Card declined', 'Terror', 'Emptying'].map((n) => stateOf(story('a', 'A', n)))).toEqual([undefined, 'loading', undefined, 'empty', 'empty', 'error', undefined, undefined]);
  });
  it.each<[string | undefined, string[]]>([
    ['error', ['Wrong password', 'Card locked', 'Voucher expired', 'Not found', 'Card declined', 'Something went wrong', 'Timed out', 'No internet', 'Loading failed', 'No data, error', 'Logging in - wrong code']],
    ['empty', ['No orders yet', 'No saved cards yet', 'No messages', 'No coupons found', 'No orders in this week', 'Nothing here', 'Fresh', 'Fresh start', 'First time', 'First-time user', 'Empty cart']],
    ['loading', ['Logging in', 'Signing you in', 'Sending', 'Sending the code', 'Sending…', 'Checking your card', 'Creating an account', 'Creating your order', 'Placing order', 'Processing payment', 'Saving', 'Please wait']],
    [undefined, ['Shipping', 'Settings', 'Billing', 'Tracking', 'Booking', 'Pricing', 'Greeting', 'Onboarding', 'Landing', 'Checking account', 'Checking out', 'Saving accounts', 'Savings', 'Connecting flights', 'Refreshing drinks', 'Processing fee', 'Waiting list',
      'Fresh fruit', 'Baked fresh', 'First time offer', 'Empty form', 'No errors', 'No access', 'No thanks', 'No longer available for this area', 'Unlocked', 'Founder', 'Night']],
  ])('knows %s from other names', (state, names) => { for (const name of names) expect([name, stateOf({ name })]).toEqual([name, state]); });
  it.each<[Size | undefined, Partial<Story>[]]>([
    ['phone', [{ name: 'Mobile' }, { name: 'Error — Mobile' }, { name: 'Mobile error' }, { name: 'Small phone' }, { name: 'iPhone 15' }, { name: 'Empty_mobile' }, { title: 'Mobile/Cart' }, { title: 'Screens/MobileCart' }, { title: 'Cart/Mobile' }, { tags: ['dev', 'phone'] }, { tags: ['size:mobile'] }, { name: 'Mobile', title: 'Desktop/Cart' }]],
    ['tablet', [{ name: 'Tablet' }, { name: 'On an iPad' }, { tags: ['tablet-only'] }]],
    ['desktop', [{ name: 'Error, desktop' }, { title: 'Desktop/Cart' }, { name: 'Laptop' }]],
    [undefined, [{}, { name: 'Phone number missing' }, { name: 'Wrong phone' }, { name: 'Verify phone' }, { name: 'Phone verification' }, { name: 'Mobile payment' }, { title: 'Fields/Phone' }, { title: 'Forms/PhoneNumber' }, { name: 'Mobile and desktop' }, { name: 'Automobile' }, { name: 'Desktop notifications' }, { name: 'Microphone' }]],
  ])('sees that a story is for %s', (size, all) => { for (const s of all) expect([s, sizeOfStory({ name: 'Default', title: 'Screens/Cart', ...s })]).toEqual([s, size]); });
  it('offers the story that is for the size of the screen, and none that is for another', () => {
    const twins = stories(story('cart', 'Cart', 'Full'), story('x-d', 'Cart', 'Error, desktop'), story('x-m', 'Cart', 'Error, mobile'), story('e', 'Cart', 'Empty'), story('l-d', 'Cart', 'Loading, desktop'));
    const found = (size: Size, own?: Size) => findGaps(journey({ size, screens: [screen('a', { story: 'cart', size: own })] }), twins).map((g) => [g.kind, g.kind === 'unused' ? g.story : g.kind === 'states' && g.states.join()]);
    expect(found('phone')).toEqual([['unused', 'e'], ['unused', 'x-m'], ['states', 'loading']]);
    expect(found('desktop')).toEqual([['unused', 'l-d'], ['unused', 'e'], ['unused', 'x-d']]);
    expect(found('desktop', 'phone')).toEqual(found('phone'));
    expect(found('tablet')).toEqual([['unused', 'e'], ['states', 'loading,error']]);
  });
  it('offers the story that is most like the screen', () => {
    const all = stories(story('p', 'Sign in', 'With password'), story('code', 'Sign in', 'Wrong code'), story('pass', 'Sign in', 'Wrong password'));
    expect(findGaps(journey({ screens: [screen('a', { story: 'p' })] }), all)[0]).toMatchObject({ kind: 'unused', state: 'error', story: 'pass' });
  });
  it('counts the states that the journey has already, planned or on a screen of its own', () => {
    const all = stories(...complete, story('declined', 'Payment declined')), at = (missing: string, id = 'm'): Screen => ({ id, x: 0, y: 0, missing });
    const states = (j: Partial<Journey>) => findGaps(journey({ ...j, screens: [screen('a', { story: 'cart' }), ...(j.screens ?? [])] }), all).flatMap((g) => (g.kind === 'unused' ? [g.state] : g.kind === 'states' ? g.states : []));
    expect(states({})).toEqual(['loading', 'empty', 'error']);
    expect(states({ screens: [at('Cart, error')] })).toEqual(['loading', 'empty']);
    expect(states({ screens: [at('Payment failed')], links: [link('a', 'm')] })).toEqual(['loading', 'empty']);
    expect(states({ screens: [at('Payment failed')] })).toEqual(['loading', 'empty', 'error']);
    const plain = stories(story('cart', 'Cart'), story('declined', 'Payment declined'));
    const j = journey({ screens: [screen('a', { story: 'cart' }), screen('d', { story: 'declined' })], links: [link('a', 'd')] });
    expect(findGaps(j, plain).find((g) => g.screen === 'a')).toMatchObject({ kind: 'states', states: ['loading', 'empty'] });
  });
  it('finds a screen that nobody built, first', () => {
    const gaps = findGaps(journey({ screens: [screen('a', { story: 'cart' }), { id: 'b', x: 0, y: 0, missing: 'Sold out' }], links: [link('a', 'b')] }), stories(story('cart', 'Cart')));
    expect(gaps[0]).toEqual({ kind: 'missing', screen: 'b', name: 'Sold out' });
    expect(gapText(gaps[0])).toBe('Sold out isn\'t built yet.');
  });
  it('finds a story that is gone', () => {
    const [gap] = findGaps(journey({ screens: [screen('a', { story: 'old' })] }), {});
    expect(gap).toEqual({ kind: 'gone', screen: 'a', name: 'old', story: 'old' });
    expect(gapText(gap)).toBe('The story "old" no longer exists.');
  });
  it('finds states that exist but are not on the canvas', () => {
    const gaps = findGaps(journey({ screens: [screen('a', { story: 'cart' })] }), stories(...complete));
    expect(gaps).toEqual((['loading', 'empty', 'error'] as const).map((state, i) => ({ kind: 'unused', screen: 'a', name: 'Cart', state, story: complete[i + 1].id })));
    expect(gaps.map(gapText)).toEqual(['Cart has a loading state that isn\'t in this journey.', 'Cart has an empty state that isn\'t in this journey.', 'Cart has an error state that isn\'t in this journey.']);
  });
  it('finds states that have no story, once for each component', () => {
    const all = stories(story('cart', 'Cart'), story('cart-big', 'Cart', 'Big'));
    const gaps = findGaps(journey({ screens: [screen('a', { story: 'cart' }), screen('b', { story: 'cart-big' })], links: [link('a', 'b')] }), all);
    expect(gaps).toEqual([{ kind: 'states', screen: 'a', name: 'Cart', states: ['loading', 'empty', 'error'] }]);
    expect(gapText(gaps[0])).toBe('Cart has no loading, empty or error state.');
  });
  it('leaves out states that were skipped, on any card of the component', () => {
    const all = stories(story('cart', 'Cart'), story('cart-big', 'Cart', 'Big'));
    const j = journey({ screens: [screen('a', { story: 'cart' }), screen('b', { story: 'cart-big', skip: ['loading', 'error'] })], links: [link('a', 'b')] });
    expect(findGaps(j, all)).toMatchObject([{ kind: 'states', states: ['empty'] }]);
  });
  it('finds a screen that is not connected, but not when it is the only one', () => {
    const all = stories(...complete, story('home', 'Home', 'Loading'));
    expect(kinds(findGaps(journey({ screens: [screen('h', { story: 'home' })] }), all))).toEqual([]);
    const gaps = findGaps(journey({ screens: [screen('h', { story: 'home' }), screen('i', { story: 'home' }), screen('j', { story: 'home' })], links: [link('h', 'i')] }), all);
    expect(gaps).toEqual([{ kind: 'alone', screen: 'j', name: 'Home, loading' }]);
    expect(gapText(gaps[0])).toBe('Home, loading isn\'t connected to anything.');
  });
  it('is quiet about a complete journey', () => {
    const j = journey({ screens: complete.map((s) => screen(s.id, { story: s.id })), links: complete.slice(1).map((s) => link('cart', s.id)) });
    expect(findGaps(j, stories(...complete))).toEqual([]);
  });
  it('puts the most urgent kind first', () => {
    const j = journey({ screens: [screen('a', { story: 'cart' }), { id: 'm', x: 0, y: 0, missing: 'M' }, screen('g', { story: 'gone' })] });
    expect(kinds(findGaps(j, stories(story('cart', 'Cart'), story('cart-l', 'Cart', 'Loading'))))).toEqual(['gone', 'missing', 'unused', 'alone', 'states']);
  });
});

describe('approval', () => {
  const j = journey({ screens: [screen('a'), screen('b'), { id: 'm', x: 0, y: 0, missing: 'Sold out' }], links: [link('a', 'b', 'Buy'), link('b', 'm')] });
  const prints = { 'a--default': '111', 'b--default': '222' };
  const approved = { ...j, approvals: [makeApproval(j, prints, 'Kim', '2026-01-01T00:00:00.000Z')] };
  const status = (next: Journey, now: Record<string, string> = prints) => approvalStatus(next, now)[0];

  it('holds until something changes, also after saving and loading', () => {
    expect(status(parseJourney(printJourney(approved)))).toEqual({ by: 'Kim', at: '2026-01-01T00:00:00.000Z', current: true, unsure: false, changed: [], added: [], removed: 0, linksChanged: false, sizeChanged: false, stylesChanged: false });
  });
  it('is not affected by moving cards, comments or the order of things', () => {
    expect(status({ ...applyPatch(approved, { screens: { a: screen('a', { x: 500 }) }, comments: { c: comment('c', 'a') } }), links: approved.links.toReversed() }).current).toBe(true);
  });
  it.each<[string, Patch, object]>([
    ['a screen was added', { screens: { c: screen('c') } }, { added: ['c'] }],
    ['a screen was removed', { screens: { m: null } }, { removed: 1, linksChanged: true }],
    ['a screen shows another story', { screens: { b: screen('b', { story: 'other' }) } }, { changed: ['b'] }],
    ['a missing screen was built', { screens: { m: screen('m') } }, { changed: ['m'] }],
    ['a link was added', { links: { x: { ...link('b', 'a'), id: 'x' } } }, { linksChanged: true }],
    ['a link has another label', { links: { 'a-b': link('a', 'b', 'Pay') } }, { linksChanged: true }],
  ])('is out of date when %s', (_, patch, why) => expect(status(applyPatch(approved, patch))).toMatchObject({ current: false, changed: [], added: [], ...why }));
  it('is out of date when the code behind a screen changed', () => expect(status(approved, { ...prints, 'b--default': '333' })).toMatchObject({ current: false, changed: ['b'], added: [] }));
  it('counts the size of the journey once, and of a screen by its name', () => {
    expect(status(applyPatch(approved, { size: 'desktop' }))).toMatchObject({ current: false, sizeChanged: true, changed: [] });
    expect(status(applyPatch(approved, { screens: { b: screen('b', { size: 'tablet' }) } }))).toMatchObject({ current: false, sizeChanged: false, changed: ['b'] });
    expect(status(applyPatch(approved, { screens: { b: screen('b', { size: 'phone' }) } })).current).toBe(true);
    const own = { ...applyPatch(j, { screens: { b: screen('b', { size: 'tablet' }) } }), approvals: [] }, again = { ...own, approvals: [makeApproval(own, prints, 'Kim')] };
    expect(status(parseJourney(printJourney(again))).current).toBe(true);
    expect(status(applyPatch(again, { screens: { b: screen('b') } }))).toMatchObject({ sizeChanged: false, changed: ['b'] });
    expect(status(applyPatch(again, { size: 'desktop' }))).toMatchObject({ sizeChanged: true, changed: [] });
  });
  it('keeps the styles for all screens apart from the screens', () => {
    const styled = { ...j, approvals: [makeApproval(j, { ...prints, [EVERY]: 'aaa' }, 'Kim')] };
    expect(status(parseJourney(printJourney(styled)), { ...prints, [EVERY]: 'aaa' })).toMatchObject({ current: true });
    expect(status(styled, { ...prints, [EVERY]: 'bbb' })).toMatchObject({ current: false, stylesChanged: true, changed: [] });
    expect(status(styled)).toMatchObject({ current: true, stylesChanged: false });
  });
  it('holds an approval from an older version, which says nothing about sizes and styles', () => {
    const { by, at, screens, links } = approved.approvals[0], before = parseJourney(JSON.stringify({ ...approved, size: 'desktop', approvals: [{ by, at, screens, links }] }));
    expect(before.approvals).toEqual([{ by, at, screens, links }]);
    expect(status(before, { ...prints, [EVERY]: 'bbb' })).toMatchObject({ current: true });
  });
  it('says nothing for sure while Storybook can\'t read its stories, but still names what did change', () => {
    const now = (next: Journey, prints: Record<string, string>) => approvalStatus(next, prints, false)[0];
    expect(now(approved, prints)).toMatchObject({ current: false, unsure: true, changed: [] });
    expect(now(approved, {})).toMatchObject({ current: false, unsure: true, changed: [] });
    expect(now(approved, { 'b--default': '333' })).toMatchObject({ current: false, unsure: false, changed: ['b'] });
    expect(now(applyPatch(approved, { screens: { a: screen('a', { story: 'other' }) } }), {})).toMatchObject({ unsure: false, changed: ['a'] });
  });
});

it('finds the files that Storybook can\'t read in what it says about them', () => {
  expect(unreadable('Unable to index ./src/Cart.stories.tsx:\n  SyntaxError: Unexpected token (15:0)\n    at parse (file:///x.js:1:2)')).toEqual(['src/Cart.stories.tsx']);
  expect(unreadable('Unable to index files:\n- ./src/Cart.stories.tsx: Unexpected token\n- ./src/Home.stories.tsx,../ui/Home.stories.tsx: Duplicate stories with id: home--default')).toEqual(['src/Cart.stories.tsx', 'src/Home.stories.tsx', '../ui/Home.stories.tsx']);
  expect(unreadable('Failed to fetch')).toEqual([]);
});

describe('layout', () => {
  const overlaps = (j: Journey) => j.screens.some((a, i) => j.screens.some((b, k) => {
    const ca = cardOf(j, a), cb = cardOf(j, b);
    return i < k && a.x < b.x + cb.width && b.x < a.x + ca.width && a.y < b.y + cb.height && b.y < a.y + ca.height;
  }));
  const arranged = (j: Journey) => applyPatch(j, arrange(j));

  it('starts at the screen that nothing leads to', () => {
    expect(startOf(journey({ screens: [screen('b'), screen('x'), screen('a')], links: [link('a', 'b')] }))!.id).toBe('a');
    expect(startOf(journey({ screens: [screen('x'), screen('a'), screen('b')], links: [link('a', 'b'), link('b', 'a')] }))!.id).toBe('a');
    expect(startOf(journey({ screens: [screen('x')] }))!.id).toBe('x');
    expect(startOf(journey())).toBeUndefined();
    expect(exitsOf(full, 'home').map((l) => l.to)).toEqual(['cart']);
  });
  it('puts each step in its own column', () => {
    const j = arranged(journey({ screens: ['d', 'c', 'b', 'a'].map((id) => screen(id)), links: [link('a', 'b'), link('a', 'c'), link('b', 'd')] }));
    const at = Object.fromEntries(j.screens.map((s) => [s.id, s]));
    expect(at.a.x).toBe(0);
    expect(at.b.x).toBe(at.c.x);
    expect(at.b.x).toBeGreaterThan(at.a.x + SIZES.phone.card.width);
    expect(at.d.x).toBeGreaterThan(at.b.x);
    expect(overlaps(j)).toBe(false);
  });
  it('copes with cycles, islands, loose screens and mixed sizes', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const j = arranged(journey({ screens: ids.map((id, i) => screen(id, i % 2 ? { size: 'desktop' } : {})), links: [link('a', 'b'), link('b', 'c'), link('c', 'a'), link('d', 'e'), link('e', 'd')] }));
    expect(overlaps(j)).toBe(false);
    expect(arranged(j)).toEqual(j);
    const loose = j.screens.filter((s) => s.id === 'f' || s.id === 'g');
    expect(Math.min(...loose.map((s) => s.y))).toBeGreaterThan(Math.max(...j.screens.filter((s) => !loose.includes(s)).map((s) => s.y)));
    expect(arrange(journey())).toEqual({});
  });
  it('can be undone', () => expect(applyPatch(arranged(full), undoPatch(full, arrange(full)))).toEqual(full));
  it('finds a free spot for a new card', () => {
    expect(freeSpot(journey())).toEqual({ x: 0, y: 0 });
    let j = journey({ screens: [screen('a')] });
    for (let i = 0; i < 12; i++) j = applyPatch(j, { screens: { [`n${i}`]: screen(`n${i}`, freeSpot(j, 'phone', i % 2 ? j.screens[0] : undefined)) } });
    expect(overlaps(j)).toBe(false);
  });
});
