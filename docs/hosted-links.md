# Links with a password: how the parts fit together

The free addon needs none of this. It is for people who can't open the team's Storybook, such as a client.

1. In the Share panel, somebody presses **Sign in**. A normal browser tab opens `/connect`, where they sign in and confirm the code the panel shows.
2. They choose a password. The addon makes a **frozen copy** of each screen in the journey: its HTML and styles, with no scripts. That leaves out the project's code. It uploads the copies as one file.
3. The client opens `/s/<id>`, types the password, and gets the same canvas and Play as in Storybook, view only.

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
  journey: Journey;                       // comments included only if the person ticks them; approvals included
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
| `GET /me` | token or user | | `{ user: { name }, team: { id, name, paid, until } }` |
| `POST /signout` | token | | `{ ok: true }` |
| `POST /disconnect` | user | | `{ ok: true }`. Signs out every Storybook of this person |
| `GET /shares` | token or user | | `{ shares: [{ id, url, project, name, slug, screens, bytes, views, createdAt, updatedAt }] }` |
| `POST /shares` | token | `{ project, name, slug, password, screens, bytes }` | `{ id, url, upload: { url } }`, 402 `not_paid`, 409 `too_many_projects` |
| `POST /shares/:id/update` | token | `{ name, screens, bytes }` | `{ upload: { url } }`. The old copy stays up until `done`. 402 `not_paid` |
| `POST /shares/:id/done` | token | | `{ id, url }`. Checks that the file is there and small enough |
| `POST /shares/:id/password` | token or user | `{ password }` | `{ ok: true }`. Everybody who had the page open must type the new one. 429 `too_many` after 30 in an hour |
| `DELETE /shares/:id` | token or user | | `{ ok: true }`. Removes the file too |
| `POST /view/:id` | anyone | `{ password }` or `{ pass }` | `{ name, file, pass }`. `file` is an address that works for 60 seconds, `pass` replaces the password for 12 hours. 401 `wrong_password`, 404 `gone`, 429 `too_many` |

The upload is a `PUT` of the packed file to `upload.url` with `Content-Type: application/gzip`.

## Rules

- The password is at least 8 characters, and is kept only as a salted scrypt hash. Tokens, device codes and connect codes are kept only as SHA-256 hashes.
- Wrong passwords are counted before the check, in one database step: 10 in 15 minutes for one address on one link, 100 in an hour for one link.
- `GET`s and errors never give away a link's name. An unfinished link and one that isn't there answer the same.
- Every table has row level security with no policies, and no rights for `anon` or `authenticated`. Only the function reaches them.
- One payment keeps a team's links online for a year, for 10 projects. `teams.paid_at` is when they paid, and only the server sets it. Checkout will do that later. `paid` is true during that year, and `until` is when it ends, or null for a team that never paid.
- After the year, `/view` answers `gone` for all of the team's links. Nothing is deleted for another 30 days, so paying again brings them back.
- A project is one Storybook. Its id is random, made when its first link is made, and kept in `.storybook/journeys/settings.json` so that teammates share it. It opens nothing. A project counts while it has a link.
- The addon keeps its token in the browser's storage, never in a file in the project. It stops working after 90 days without use.
