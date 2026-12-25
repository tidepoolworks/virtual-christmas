# Presents Under the Tree

A phone-first virtual Christmas morning. Everyone gets a personal link and lands on a
decorated tree with their wrapped presents underneath. They pick one up (its tag pops up,
and they can put it back) and **rip the paper off with their finger**. Inside is whatever
you uploaded: photos shown big, PDFs and tickets with a big Download button, video, audio,
anything.

<p align="center">
  <img src="docs/rip.gif" width="300" alt="Picking up a present, reading its tag, ripping the paper off with a finger, and the confetti reveal of what was inside">
</p>

Built for families who can't be in the same room on Christmas morning, and for gifts that
are really a file: e-gift cards, tickets, memberships, a drawing, a photo of the thing in
the mail.

- **Finger-rip unwrapping** on a canvas, with flying paper strips, haptics on Android and
  confetti. Users with `prefers-reduced-motion` get a plain "Tap to unwrap" button.
- **Host HQ** (`#/host`): add people, wrap presents (8 papers, 3 sizes), upload files, see
  who opened what, set an unlock time.
- **"Just a picture" or "The real thing"**: mark a file as the actual ticket or
  certificate, and the reveal leads with a Download button.
- **Family trees**: one link can show a whole household's presents, each tagged with who
  it's for, so a family opens together on one phone.
- **Several Christmases** in one deployment, each with its own host PIN.
- **Surprises**: an optional cookie avalanche when a present opens, plus a "pops out"
  image or GIF.
- **Private by design**: no public table reads, files in a private bucket, and a guest
  only ever gets signed URLs for presents addressed to them that they've opened.

## Stack

Vite + React on the front end. Supabase does the rest: Postgres functions, a private
Storage bucket, and one Edge Function. It runs on the free tiers of Supabase and any
static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages).

## Set it up

You need Node 18+, a free [Supabase](https://supabase.com) account, and somewhere to
host a static site.

### 1. Supabase project

1. Create a project.
2. In **SQL Editor**, run [`supabase/migrations/001_schema.sql`](supabase/migrations/001_schema.sql).
   It creates the tables, functions and the private `gifts` bucket, and grants nothing
   to the public.
3. Still in the SQL editor, create your Christmas with **your own** PIN (8+ characters;
   a short passphrase is best):

   ```sql
   select public.xm_create_christmas('Our Family Christmas', 'your-secret-passphrase');
   ```

   Run it again with a different title and PIN for a second Christmas. The PIN decides
   which one Host HQ opens, so no two Christmases can share one.

### 2. Edge function

Deploy [`supabase/functions/gift-file`](supabase/functions/gift-file/index.ts) with
**JWT verification turned off**. The browser calls it with the publishable key, which
isn't a JWT; it checks the invite code or host PIN in the request body instead.

- **CLI:** `supabase functions deploy gift-file --no-verify-jwt`
- **Dashboard:** Edge Functions → Deploy a new function → name it `gift-file`, paste the
  file in, then switch off "Verify JWT" in its settings.

It reads the service role key from Supabase's own environment. **Never** put that key
in this repo or the front end.

### 3. Front end

```bash
cp .env.example .env.local   # then fill in Project URL + publishable key (Settings → API)
npm install
npm run dev                  # http://localhost:5190
```

`#/demo` is a playground for the rip with fake presents and no server (dev only).

### 4. Deploy

```bash
npm run build                # static files in dist/
```

Host `dist/` anywhere, and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as
build-time environment variables on your host. On Vercel: `npx vercel`, add the two
variables under Project Settings → Environment Variables, then `npx vercel --prod`.

### 5. Run your Christmas

1. Open `https://your-site/#/host` and sign in with your PIN.
2. **Your Christmas**: set the title, a message, the public link (so copied links point
   at your site) and, optionally, an **unwrap after** time.
3. **People**: add everyone. To make one link cover a household, set the other members
   to open on that person's tree.
4. **Presents**: pick who it's to and from, choose wrapping and size, write a tag note,
   attach files and mark each as a picture or the real thing.
5. Copy each person's link and send it however you like. **New link** kills an old one
   instantly if one goes astray.

The unwrap time is entered in **Pacific time** (`src/lib/time.js`); change `TZ` there for
another zone.

## How it's protected

- **No table is readable** by `anon` or `authenticated`: RLS is on and every grant is
  revoked. Everything loads through one `SECURITY DEFINER` function, `xm_load(key)`,
  given an invite code or a host PIN. A guest gets only the presents addressed to their
  household: never file paths, private labels or anyone's invite code. The note, surprise
  and file list come back only once a present is open.
- **Every write** is a `SECURITY DEFINER` function that checks the invite code or the
  bcrypt host PIN, scoped to that PIN's Christmas. Internal helpers aren't callable from
  the browser.
- **Files live in the private bucket `gifts`**, with no storage policies. Only the
  `gift-file` edge function (service role) touches it:
  - `urls`: signed URLs (1 hour) for one present, **only** if the code's owner is a
    recipient *and has opened it*, or for the host.
  - `upload`: a signed upload URL, host only.
  - `delete`: removes stored files, then rows, host only.
- **Unlock times are enforced server-side**, not just by the countdown.
- Invite codes are 64 random bits. Host PINs are bcrypt-hashed (cost 10) and must be 8+
  characters. Moving someone off a family tree gives them a fresh link.
- Uploaded files can only be recorded at the exact path the edge function issued. Files
  that could run script if opened in a tab (HTML, SVG and the like) are always served as
  downloads.

**Things to know.** The host PIN is kept in the host's browser (localStorage) so Host HQ
stays signed in; sign in only on your own device. There is no rate limit on PIN guesses
beyond bcrypt's cost and Supabase's API limits, so use a passphrase rather than a short
number. Anyone holding a guest's link can open that guest's presents, so treat links like
the gifts themselves.

## Project layout

```
src/
  pages/        Guest.jsx (the tree), Host.jsx (Host HQ), Demo.jsx
  components/   RipPresent.jsx (the rip), GiftOverlay, Reveal, Surprise, Tree
  lib/          api.js (Supabase calls), wraps.js (paper patterns), time.js, store.jsx
supabase/
  migrations/001_schema.sql    tables, functions, grants, private bucket
  functions/gift-file/         signed URLs, uploads, deletes
```

## The rip

The paper is an offscreen canvas. Every 7 px of finger travel cuts a jagged quad: its
pixels are copied onto the strip being torn, then erased from the paper, and a separate
layer gives the paper left behind a white torn edge. The held strip is drawn lifted with
a shadow. On release, when pulled past the edge, or once it gets long, it flies off with
the finger's velocity, flipping to show its white back. At about 46% torn, the rest
bursts into chunks with confetti.

## License

[MIT](LICENSE)
