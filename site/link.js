/* Plays the server for one client link, in memory, so that the next version of the page behind a link (demo/client/app.js) runs on the homepage. Nothing that is written here is sent anywhere.
   The two versions of the link are real copies of the demo's screens: demo/link-1.bin and link-2.bin, made by demo-src/copies.mjs. The calls are in docs/hosted-links.md. */
window.JCLink = (() => {
const ID = 'sample', SLUG = 'buy-a-ticket', ago = minutes => new Date(Date.now() - minutes * 6e4).toISOString(), real = window.fetch.bind(window), wait = ms => new Promise(r => setTimeout(r, ms));
let link, journey, made = 0;
/* What everybody said on the link, as somebody sees it who opens it */
const feedback = () => ({ version: link.version, updatedAt: ago(0), comments: link.comments, removed: [], approvals: link.approvals });
const find = id => link.comments.find(c => c.id === id), change = (id, part) => { link.comments = link.comments.map(c => c.id === id ? { ...c, ...part } : c); };
const CALLS = {
  '': ({ password, pass }) => !link.password || password || pass ? { name: journey.name, file: `/demo/link-${link.version}.bin`, pass: 'sample', version: link.version, feedback: feedback(), me: link.me, history: !!link.me?.team } : 401,
  '/name': ({ name }) => ({ guest: 'sample', me: link.me = { name, team: false } }),
  '/feedback': feedback,
  '/comment': ({ version, screen, x, y, scroll, text }) => { const id = `sample-comment-${++made}`; link.comments = [...link.comments, { id, version, screen, x, y, scroll, text, by: link.me.name, team: link.me.team, mine: true, at: ago(0), replies: [] }]; return { ...feedback(), comment: id }; },
  '/reply': ({ comment, text }) => { change(comment, { replies: [...find(comment).replies, { text, by: link.me.name, team: link.me.team, agent: false, mine: true, at: ago(0) }] }); return feedback(); },
  '/turn': ({ comment, done }) => { change(comment, { done: done ? { by: link.me.name, at: ago(0), agent: false } : undefined }); return feedback(); },
  '/remove': ({ comment }) => { link.comments = link.comments.filter(c => c.id !== comment); return feedback(); },
  '/approve': ({ version }) => { link.approvals = [...link.approvals.filter(a => !a.mine), { name: link.me.name, team: link.me.team, version, at: ago(0), mine: true }]; return feedback(); },
  '/unapprove': () => { link.approvals = link.approvals.filter(a => !a.mine); return feedback(); },
  '/versions': () => ({ versions: link.versions.map(v => ({ ...v, approvals: [...v.approvals, ...link.approvals.filter(a => a.mine && a.version === v.n)] })) }),
  '/version': ({ n }) => ({ file: `/demo/link-${n}.bin` })
};
window.fetch = async (from, how) => {
  const call = /\/api\/view\/[\w-]+(\/\w+)?$/.exec(String(from)); if (!call) return real(from, how);
  await wait(160); const said = CALLS[call[1] ?? '']?.(JSON.parse(how.body)) ?? 404;
  return typeof said === 'number' ? Response.json({ error: 'sample', message: 'That isn’t part of this sample.' }, { status: said }) : Response.json(said);
};
/* The logo leads to the homepage, and that is around this frame already */
document.addEventListener('click', e => { if (e.target.closest?.('a[href="/"]')) e.preventDefault(); }, true);
/* A screen that is opened would become a step on the way back, for the whole homepage */
history.pushState = history.replaceState;

return {
  ago,
  /* Starts the page behind the link. It reads the link's id from the address, so the address is that of a link for as long as it takes to start */
  async mount({ shared }) {
    link = { version: 2, password: false, me: null, comments: [], approvals: [], versions: [], ...shared };
    const open = await new Response((await real(`demo/link-${link.version}.bin`)).body.pipeThrough(new DecompressionStream('gzip'))).json(); journey = open.journey;
    const here = location.href, app = document.createElement('script'); app.src = '/demo/client/app.js';
    history.replaceState(null, '', `/s/${ID}`);
    try { await new Promise((ok, no) => { app.onload = ok; app.onerror = no; document.body.append(app); }); } finally { history.replaceState(null, '', here); }
  },
  /* What the storyboard asks the homepage's demo for */
  journey: slug => slug === SLUG ? journey : undefined
};
})();
