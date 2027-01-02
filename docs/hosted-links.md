# Links with a password: how the parts fit together

The free addon needs none of this. It is for people who can't open the team's Storybook, such as a client.

1. In the Share panel, somebody presses **Sign in**. A normal browser tab opens `/connect`, where they sign in and confirm the code the panel shows.
2. They choose a password. The addon makes a **frozen copy** of each screen in the journey: its HTML and styles, with no scripts. That leaves out the project's code. It uploads the copies as one file.
3. The client opens `/s/<id>`, types the password, and gets the same canvas and Play as in Storybook. They can comment on a screen and approve the journey, but change nothing else.
4. The comments come back into the team's own Storybook, where people and their AI agents work through them (Team plan).

## Where things live

| Part | Folder |
| --- | --- |
| Database, file storage and the server (Supabase) | `supabase/` |
| Frozen copies, and the client for the server | `src/share/` |
| Share panel | `src/page/Share.tsx` |
| Source of the shared page, built into `site/s/` | `share-src/` |
| Sign-in page and account page | `site/connect/`, `site/account/` |

The site passes `/api/*` on to the Supabase function `api` (see `vercel.json`), so everything has one address: `https://journeycanvas.hellosaiful.com`.

## The bundle

One gzipped JSON file per link, at most 20 MB packed and 80 MB unpacked, at most 100 different screens. Types are in `src/share/bundle.ts`.

```ts
interface Bundle {
  v: 1;
  slug: string;
  journey: Journey;                       // comments included only if the person ticks them, and never those that came from a link; approvals included
  prints: Prints;                         // only for the stories in this journey
  stories: Record<string, { id: string; title: string; name: string }>;  // no importPath: it shows the project's folders
  screens: Record<string, string>;        // story id to a full HTML document, pictures and fonts written as jc-asset:<hash>
  assets: Record<string, string>;         // hash to data: URL
}
```

Copies have no script, inline handler, iframe, form target, meta refresh or outside address. A copy holds what is in the page, so also text that is hidden at that moment, and the names of people who approved. `data-` attributes stay only when a style uses them. The shared page cleans copies again before showing them, because anybody with an account can upload a file made by hand.

## The server

JSON in and out. An error is `{ "error": "<code>", "message": "<a sentence for the person>" }`. "Token" is the addon's `Authorization: Bearer jc_...`, "user" is a Supabase sign-in token. CORS is open (`*`), never with cookies.

| Call | Who | Body | Answer |
| --- | --- | --- | --- |
| `POST /connect/start` | anyone | | `{ device, code: "ABCD-EFGH", url, expiresIn: 600, every: 3 }` |
| `POST /connect/info` | user | `{ code }` | `{ code, startedAt }` or 404 `code_gone` |
| `POST /connect/approve` | user | `{ code }` | `{ ok: true }` |
| `POST /connect/poll` | anyone | `{ device }` | `{ status: "waiting" }`, or once `{ status: "done", token, user: { name }, team: { name, paid, until } }`, or 404 `code_gone` |
| `GET /me` | token or user | | `{ user: { name }, team: { id, name, role, paid, until, buy, offer, plan } }`. `role` is `owner` or `member`, `buy` is true when the Team plan is for sale to this team, `offer` is when the launch price ends, or null. `plan` is the subscription that runs, or null: `{ next, renews, late, manage? }`, where `next` is when the paid month ends, `late` says that the last payment failed, and `manage` is the owner's way to Polar |
| `POST /checkout` | user | | `{ url }`, the checkout at Polar. 503 `not_open`, 403 `not_owner`, 409 `has_plan` |
| `POST /polar` | Polar | an event, signed | `{ ok: true }`. 403 `not_polar` |
| `POST /signout` | token | | `{ ok: true }` |
| `POST /disconnect` | user | | `{ ok: true }`. Signs out every Storybook of this person |
| `GET /shares` | token or user | | `{ shares: [{ id, url, project, name, slug, screens, bytes, views, createdAt, updatedAt, password, online, until, version, comments, approvals: [{ name, team, version, at }] }] }`. `password` says whether it has one, `comments` counts the open ones, `until` is when it goes offline, `version` is the one online |
| `POST /shares` | token | `{ project, name, slug, password, screens, bytes }` | `{ id, url, upload: { url } }`, 402 `not_paid`, 409 `too_many_projects`. Without the Team plan, leave `password` out: the link is open to whoever has it, for 30 days, one at a time (409 `one_free`) |
| `POST /shares/:id/update` | token | `{ name, screens, bytes }` | `{ upload: { url } }`. The old copy stays up until `done`. 402 `not_paid` |
| `POST /shares/:id/done` | token | | `{ id, url }`. Checks that the file is there and small enough |
| `POST /shares/:id/password` | token or user | `{ password }` | `{ ok: true }`. Everybody who had the page open must type the new one. 429 `too_many` after 30 in an hour, 402 `not_paid` |
| `POST /shares/:id/enter` | user | | `{ guest }`. A teammate's key to this link, for 12 hours. It stands in for the password. 429 `too_many` after 120 in an hour |
| `POST /shares/:id/sync` | token | `{ comments: [{ id, replies, done? }] }` | Feedback. What the Storybook knows of comments that came from this link, and back comes everything. Answers are added once. `done` counts when it is newer than the last turn, and once: the same one doesn't undo a reopen. 402 `not_paid` |
| `POST /shares/:id/turn` | token | `{ comment, done }` | Feedback. Resolves a comment, or opens it again. 402 `not_paid` |
| `DELETE /shares/:id` | token or user | | `{ ok: true }`. Removes the file too |
| `GET /teams` | user | | `{ teams: [{ id, name, role, paid, here }] }` |
| `POST /teams/pick` | user | `{ team }` | `{ ok: true }`. From now on this person, and every Storybook they connected, works in that team |
| `GET /team` | user | | `{ members: [{ id, name, role, you }], invites: [{ id, createdAt, until }] }`. Invitations only for the owner |
| `POST /team/name` | owner | `{ name }` | `{ ok: true }` |
| `POST /team/invite` | owner | | `{ url }`: `/account#join=<secret>`, shown once. For one person, for 7 days. 402 `not_paid`, 409 `too_many_people` (50), 403 `not_owner` |
| `POST /team/uninvite` | owner | `{ id }` | `{ ok: true }` |
| `POST /team/remove` | owner, or oneself | `{ id }` | `{ ok: true }`. Signs out their Storybooks too. The owner can't go |
| `POST /invite/info` | user | `{ invite }` | `{ team, by, member }` (names, and whether this person is in it already) or 404 `invite_gone` |
| `POST /invite/join` | user | `{ invite }` | `{ team: { id, name, role } }`. Also picks that team, so this person's Storybooks work there from now on |
| `POST /view/:id` | anyone | `{ password }`, `{ pass }`, `{ guest }`, or nothing for a link without a password | `{ name, file, pass, version, feedback, me, history }`. `file` is an address that works for 60 seconds, `pass` replaces the password for 12 hours, `me` is `{ name, team }` or null, `history` says whether the versions can be seen. 401 `wrong_password`, 404 `gone`, 429 `too_many` |

Every call below is a `POST` by somebody who is looking at a link, with `{ pass }` and, where it says so, `{ guest }` in the body. Without a good pass it is 401 `wrong_password`, without a name 403 `no_name`. A teammate's `guest` needs no `pass`.

| Call | Body | Answer |
| --- | --- | --- |
| `/view/:id/name` | `name` | `{ guest, me }`. The browser keeps `guest`, which says who wrote what. By itself it opens nothing |
| `/view/:id/feedback` | `guest?` | Feedback |
| `/view/:id/comment` | `guest, version, screen, x, y, scroll?, text` | Feedback, and `comment`, its id |
| `/view/:id/reply` | `guest, comment, text` | Feedback |
| `/view/:id/turn` | `guest, comment, done` | Feedback. Only for a teammate, or for whoever wrote it |
| `/view/:id/remove` | `guest, comment` | Feedback. Only for whoever wrote it |
| `/view/:id/approve` | `guest, version` | Feedback. 409 `changed` when a newer version is online |
| `/view/:id/unapprove` | `guest` | Feedback |
| `/view/:id/versions` | `guest` of a teammate | `{ versions: [{ n, name, screens, by, at, kept, approvals: [{ name, team, at, takenBackAt? }] }] }`, newest first. 403 `team_only`, 402 `not_paid` |
| `/view/:id/version` | `guest` of a teammate, `n` | `{ file }`, its bundle. 404 when it isn't kept any more |

```ts
interface Feedback {
  version: number; updatedAt: string;      // of the copy that is online
  comments: { id; version; screen; x; y; scroll?; text; by; team: boolean; mine: boolean; at; done?: { by; at; agent }; replies: { text; by; team; agent; mine; at }[] }[];
  removed: string[];                       // ids of comments that their writer removed
  approvals: { name; team: boolean; version; at; mine: boolean }[];
}
```

The upload is a `PUT` of the packed file to `upload.url` with `Content-Type: application/gzip`.

## Rules

- The password is at least 8 characters, and is kept only as a salted scrypt hash. Tokens, device codes and connect codes are kept only as SHA-256 hashes.
- Wrong passwords are counted before the check, in one database step: 10 in 15 minutes for one address on one link, 100 in an hour for one link.
- `GET`s and errors never give away a link's name. An unfinished link and one that isn't there answer the same.
- Every table has row level security with no policies, and no rights for `anon` or `authenticated`. Only the function reaches them.
- The Team plan keeps a team's links online, for 10 projects. `teams.paid_at` is until when they have it (the name is from before it was monthly), and only the server sets it. `paid` is true until then, and `until` is that moment, or null for a team that never paid.
- Without the Team plan, a team has one link at a time. It has no password, and goes offline after 30 days. New copies don't make that longer. One whose first upload ends after the team paid belongs to the plan. Clients can comment and approve there too, but the comments don't come back into Storybook, and there is no version history.
- Every upload that is done is a new version. In the Team plan, older copies are kept: the newest 20 of a link, and 500 MB for a team. After that only the record stays: when, by whom, and who approved it. The copies that are online count in those 500 MB, and always stay. An approval belongs to the version that was on screen, and each person has one line for each version: approving again after taking it back replaces that line. A free link keeps no older copies.
- A client is whoever typed a name on the link. Nobody checks that name, so the pages never show it as if somebody did. What they write is text, and is never read as anything else. For the team's AI agents it is a request from outside, not an instruction.
- At most 1000 comments, 2000 answers and 500 names for a link, and 100 answers for a comment (409 `full`). One person can write 60 times in 10 minutes, and all clients of a link together 600 times in an hour. The team is counted by itself, so a flood from outside can't keep it from answering.
- A team has one owner, who pays, invites and removes people. Everybody in it can make and remove links. Somebody can be in several teams, and works in one at a time. When the owner deletes their account, whoever is in the team longest becomes the owner.
- After the plan ends, `/view` answers `gone` for all of the team's links. Nothing is deleted for another 30 days, so getting the plan again brings them back.
- A project is one Storybook. Its id is random, made when its first link is made, and kept in `.storybook/journeys/settings.json` so that teammates share it. It opens nothing. A project counts while it has a link.
- The addon keeps its token in the browser's storage, never in a file in the project. It stops working after 90 days without use.

## Paying

$15 a month for a team, and $12 until the launch offer ends, which is one day for everybody. Polar takes the payments, and is the seller on paper: it handles tax and receipts. The account page asks for a checkout, the person pays at Polar, and Polar tells `POST /polar`. Only that signed message gives a team the plan, never the browser. Cancelling, changing the card and receipts are in Polar's customer portal, where people sign in with the email they paid with.

| What happens | What the team gets |
| --- | --- |
| A payment | The plan until the end of the month it pays for, and 7 days more, because Polar takes the next payment a little later |
| A payment fails | The links stay online for those 7 days. Polar tries the card again for 21 days, and the links come back when it works |
| They cancel | The plan until the month they paid for ends |
| The plan ends | The links go offline, and are deleted 30 days later. Getting the plan again before that brings them back |
| All of the last payment back | The links go offline at once, and are deleted 30 days later |
| A part of the money back, or an older payment back | No change |
| A card dispute | No change while it is open or when it is won. Lost counts as all of the money back |

Buyers get their money back within 14 days of getting the plan, no questions asked. Refunds are made by hand in Polar, under Sales. **A refund doesn't end the subscription there**, so also end it at once ("revoke"), or Polar charges the card again next month. Also do that before deleting the account of an owner. Polar can also refund somebody by itself, to prevent a dispute.

`subscriptions` keeps how each one stands, `payments` keeps each order with the end of its month, and `count_time` works out the rest from both. Messages can come twice, late and in any order.

### The launch offer

Polar's discounts last a number of months, but the offer ends on one day. So there are three discounts of $3, for 1, 2 and 3 months, and the checkout takes the one that fits the payments before that day. Who starts after it pays $15. To move the end, change `POLAR_OFFER_UNTIL`; that only changes it for new buyers. An offer of more than three months needs more discounts, or the last payments before its end would be $15. The prices on the page are in `site/account/plan.js`.

### Switching it on

Nobody can buy until the function `api` has these secrets, set in Supabase and never in this repo:

| Secret | What it is |
| --- | --- |
| `POLAR_TOKEN` | An organization access token with only `checkouts:write` |
| `POLAR_PRODUCT` | The id of the monthly product Journey Canvas Team, $15. Not the one-time product for $9.99 from before |
| `POLAR_OFFER_UNTIL` | The first day without the launch price, such as `2027-04-10` (from midnight UTC). Without it there is no offer |
| `POLAR_DISCOUNTS` | The ids of the discounts for 1, 2 and 3 months, in that order, with commas |
| `POLAR_WEBHOOK_SECRET` | From the webhook in Polar |
| `POLAR_API` | Only for a trial: `https://sandbox-api.polar.sh`. Polar's sandbox has its own account, product, token and webhook |
| `POLAR_ONLY_TEAM` | Only for a trial: the id of the one team that can buy. Always set it with the sandbox, because its test cards are free for everybody |

The webhook goes to `https://wobuklmwuoxwewnruevo.supabase.co/functions/v1/api/polar`, with the events `order.paid`, `order.refunded`, `subscription.updated`, `subscription.revoked`, `dispute.created` and `dispute.updated`, and the newest API version.
