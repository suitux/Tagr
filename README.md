<p align="center">
  <img src="docs/tagr-logo.webp" alt="Tagr Logo" width="120" />
</p>

<h1 align="center">Tagr</h1>

<p align="center"><strong>A self-hosted music metadata editor with a modern, intuitive web UI.</strong></p>

<p align="center">
  <a href="https://github.com/suitux/Tagr/actions/workflows/check.yml"><img src="https://github.com/suitux/Tagr/actions/workflows/check.yml/badge.svg" alt="Check" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue" alt="License: AGPL-3.0-only" /></a>
</p>

<p align="center">
  <a href="https://buymeacoffee.com/suitux"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black" alt="Buy Me a Coffee" /></a>
</p>

<p align="center">
  <a href="https://tagr-demo.fly.dev/"><strong>Live Demo</strong></a> — login with <code>demo</code> / <code>demo</code><br>
  <sub>Hosted on Fly.io with auto-stop to save costs. First load may take ~30s while the machine wakes up.<br>Demo is read-only: you can browse, filter, scan, view song edit history, and play songs, but metadata editing is disabled.</sub>
</p>

<p align="center">
  <sub>DJ with the library you tag here: <a href="https://github.com/suitux/Backspn"><strong>Backspn</strong></a>, free and open source DJ software by me.</sub>
</p>

Tagr lets you browse, edit, and manage audio file tags from any browser — desktop or mobile. Just point it at your music folders, and get a clean three-panel interface for organizing your library — no desktop apps, no CLI wizardry.

![Tagr Main Screen](docs/main-screen.png)

---

## Features

### Metadata Editing

- Edit **40+ metadata fields** inline — title, artist, album, year, genre, composer, BPM, lyrics, and more
- **Custom metadata** — add, edit, and remove your own custom tags beyond the standard fields
- **Album art** management — view, replace, and upload cover images directly
- **Star ratings** (1–5) with a visual widget
- Support for track/disc numbering, sort fields, catalog numbers, barcodes, and extended tags
- Read-only display of audio properties (codec, bitrate, sample rate, channels, bits per sample)

![Search and metadata editing](docs/basic-search.png)

### Change History

- **Full audit trail** of every metadata change with old and new values
- **Revert** individual changes or bulk-select and undo multiple edits at once
- Searchable history with shift+click and ctrl+click multi-selection
- Per-song and per-folder history views

![Song change history](docs/song-history.png)

### Music Player

- **Built-in audio player** with interactive waveform visualization (WaveSurfer.js)
- Play/pause, previous/next track navigation
- Click-to-seek on the waveform
- Auto-advance to next song, which is **preloaded** while the current one plays
- Collapsible sidebar player with album art, title, and artist display
- **Listen history** — every play is recorded once you have heard half the track (or four minutes), and the
  *Recently played* view in the sidebar lists it back. Play counts and last played dates are kept per song.
- **ListenBrainz scrobbling** — optionally forward those listens to your ListenBrainz profile, including
  "playing now" while a track is running. See [Scrobbling](#scrobbling).

<p>
  <img src="docs/player-big.png" alt="Player expanded" height="400" />
  &nbsp;&nbsp;
  <img src="docs/player-mini.png" alt="Player mini" />
</p>

### Lighter streaming on mobile data

- **Per-device streaming quality** (**Settings → Streaming**): *Original* (the default), *Automatic* (lighter on
  mobile data, original on Wi-Fi) or *Always lighter*. It is saved in the browser, so your phone and your desktop
  can each have their own
- The lighter version is **Opus at 128 kbps**, made on the server with ffmpeg. Only lossless files and lossy ones
  above 256 kbps are converted: a 40 MB FLAC becomes about 5 MB, an ordinary MP3 is sent as it is
- Transcodes are **kept in a cache** next to the database (2 GB by default), so a song is
  only converted once. The first time a song is played it may still be sent as it is, while its lighter version is
  prepared for the next time
- **The next song is preloaded** while the current one plays, so moving on to it does not wait for the network
- Admins see how much the cache holds, set **how many GB it may take** and can empty it from the same settings page.
  Nothing else ever deletes it, apart from the least recently played songs making room when the limit is reached
- Downloads and shared links always get the original file

> Transcoding needs `ffmpeg` with libopus on the server; the Docker image ships with it. *Automatic* relies on the
> browser telling mobile data from Wi-Fi, which today only Chrome on Android does. Elsewhere, choose
> *Always lighter*.

### Library Browsing

- **Three-panel layout** — folder tree, song list, and detail editor side by side
- **Folder tree** with hierarchical navigation and real-time search
- **Sorting** on any column — title, artist, album, year, duration, bitrate, date added, and dozens more
- **Advanced filtering** — text, numeric ranges, date ranges, and boolean filters across all fields
- **Customizable columns** — show/hide any of 40+ columns to match your workflow
- Virtual scrolling and infinite pagination for large libraries

<p>
  <img src="docs/rescan-history-context-menu.png" alt="Folder tree with context menu" height="350" />
  &nbsp;&nbsp;
  <img src="docs/columns.png" alt="Customizable columns" height="350" />
</p>

### Uploading songs

- **Drag audio files from your computer** onto any folder in the folder tree, or onto the song list of the folder you
  have open. Hovering a closed folder for a moment opens it, so you can reach a subfolder
- **Upload songs** button in the header of every folder, for when dragging is not an option (phones, tablets)
- One file or many at once. Each file is **scanned as soon as it arrives**, so it shows up tagged and playable without
  a library scan
- A single toast follows the whole batch and lets you **cancel** it. Uploads keep going while you move around the app
- **Never overwrites**: a file whose name is already taken in that folder is skipped and reported, as is anything that
  is not audio Tagr can read
- Files only: folders dropped along with them are ignored, and Tagr never creates folders
- Every uploaded song remembers **when it was uploaded and by whom**: two optional columns you can sort and filter
  by, also available in smart playlists ("uploaded in the last 7 days")
- Files up to 500 MB each by default (`UPLOAD_MAX_FILE_SIZE_MB`). Uploading needs the **Tagger** role

> Uploading needs write access to your music folders, like editing tags and the trash. While files are on their way
> they sit in a `__tagr_uploads__` folder at the root of the music folder, which is removed when the upload ends.

### Downloading songs

- **Download** any song from its right-click menu or from the toolbar of its detail panel: you get the audio file
  itself, tags and cover included
- **Select several songs** (or a whole folder, smart playlist or your recently played) and the download button of the
  selection bar gives you a single **.zip**. It keeps the folders the songs are in, starting at the one they have in
  common, so an artist comes out as `Album/track` and nothing collides
- The zip is **built as it downloads**: nothing is prepared or stored on the server first, so even a selection of many
  gigabytes starts at once and shows its real size and time left in the browser. Audio is not compressed again
- Open to every role, **Listener** included. Songs in the trash cannot be downloaded

### Trash

- **Delete songs** from the row menu or the bulk action bar. Nothing is removed right away: the file moves to a
  `__tagr_trash__` folder at the root of its music folder, keeping its relative path, and a toast offers **Undo**
- **Trash view** (below *Recently played*) — search, filter and sort deleted songs like any other list, see where each
  came from and how many days it has left, then **restore** it or delete it for good
- **Emptied automatically** — songs are deleted permanently after 30 days; an admin can shorten that to 1, 5, 10 or
  15 days in **Settings → Trash**. Expired songs are removed once a day
- Restoring puts the file back exactly where it was (recreating the folder if needed) and never overwrites: if another
  file has taken its place, the song stays in the trash and you are told
- Songs in the trash keep their play counts and history, but cannot be played, edited or shared until restored
- Only whole songs can be deleted, not folders. Moving to the trash and restoring need the **Tagger** role; deleting
  permanently and emptying the trash are **admin only**

> The trash needs write access to your music folders. If they are mounted read-only (`:ro` in Docker), deleting fails
> with a "read-only" error and nothing is changed.

### Users and Roles

- **Multiple users** — the admin account comes from `AUTH_USER` / `AUTH_PASSWORD`; every other user is created from
  the app itself, in **Settings → Users**
- **Roles** — a **Tagger** can browse, play, edit metadata, upload songs, rescan the library and move songs to the
  trash; a
  **Listener** can only browse, play and [download](#downloading-songs). The UI hides what a role cannot do, and the API enforces it on every request
- Create, rename, change the role of, or delete users at any time. Passwords are stored bcrypt-hashed
- **Single sign-on** — behind Authelia, Authentik, oauth2-proxy or Cloudflare Access, Tagr can take the user from the
  header your reverse proxy sends and skip its own login. See [Single sign-on](#single-sign-on-trusted-header)
- **OpenID Connect** — or add a "Sign in with…" button for Authentik, Authelia, Keycloak, Pocket ID or any other OIDC
  provider, no proxy needed. See [OpenID Connect](#single-sign-on-openid-connect)
- **Per-user data** — listen history, play counts and the ListenBrainz connection all belong to the user who made them

![User management](docs/user-management.png)

### File Support

| Format | Supported |
|--------|-----------|
| MP3    | Yes       |
| FLAC   | Yes       |
| WAV    | Yes       |
| AAC    | Yes       |
| OGG    | Yes       |
| M4A    | Yes       |
| M4B    | Yes       |
| WMA    | Yes       |
| AIFF   | Yes       |
| Opus   | Yes       |

Lossless formats are automatically detected and displayed with a badge.

### Mobile Support

Tagr is fully responsive and works on phones and tablets. The mobile UI adapts to smaller screens with:

- **Full-screen panels** with swipe gestures to navigate between folders, song list, and detail editor
- **Expanded music player** with album art, waveform, and playback controls
- **Touch-friendly editing** — all edit actions are always visible (no hover required)

<p>
  <img src="docs/mobile-list.png" alt="Mobile song list" height="400" />
  &nbsp;&nbsp;
  <img src="docs/mobile-list-song.png" alt="Mobile player expanded" height="400" />
  &nbsp;&nbsp;
  <img src="docs/mobile-song.png" alt="Mobile song detail" height="400" />
  &nbsp;&nbsp;
  <img src="docs/mobile-musicbrainz-metadata-pick.png" alt="Mobile MusicBrainz metadata comparison" height="400" />
</p>

### Additional

- **Multi-user authentication** — password-protected access with roles (admin, tagger, listener)
- **Resizable panels** — drag to resize the three-panel layout to your liking
- **Dark theme** by default
- **English, Spanish, Catalan, French, German, Ukrainian, Russian and Belarusian UI** — each user picks the language under Settings → Language; on "Automatic" it follows
  the browser's `Accept-Language` setting and falls back to English. Translations live in
  `messages/<locale>.json`; a new language needs its file plus an entry (and its display name) in
  `src/i18n/locale.ts`
- **Toast notifications** for operation feedback
- **URL-based state** — bookmarkable views with folder, song, sort, and filter state preserved in the URL

![Rescan warning dialog](docs/scan%20warning.png)

---

## Quick Start with Docker

### 1. Clone the repository

```bash
wget https://raw.githubusercontent.com/suitux/Tagr/main/docker-compose.yml
```

### 2. Generate a secret key

```bash
openssl rand -hex 32
```

Copy the output — you'll use it as `AUTH_SECRET` in the next step.

### 3. Configure `docker-compose.yml`

```yaml
services:
  tagr:
    image: ghcr.io/suitux/tagr:latest
    container_name: tagr
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - PUID=1000
      - PGID=1000
      - NODE_ENV=production
      - DATABASE_URL=file:/data/tagr.db
      - AUTH_SECRET=paste-your-generated-secret-here
      - AUTH_USER=admin
      - AUTH_PASSWORD=your-password-here
      - AUTH_URL=https://your-domain.com
    volumes:
      - sqlite_data:/data
      # Mount your music folder into the container:
      - /path/to/your/music:/music

volumes:
  sqlite_data:
```

> **Multiple folders:** If your music is spread across different host paths, mount them as subdirectories under `/music`. Tagr scans `/music` recursively, so all subdirectories are included automatically:
>
> ```yaml
> volumes:
>   - /home/user/Music:/music/library
>   - /mnt/nas/Music:/music/nas
> ```
>
> Set `MUSIC_FOLDERS` only if you want to **restrict** scanning to specific subdirectories (e.g., scan `/music/library` but skip `/music/podcasts`).

### 4. Build and run

```bash
docker compose up -d
```

Published images on GHCR are multi-arch and include `linux/amd64` and `linux/arm64`.

### 5. Open your browser

Navigate to [http://localhost:3000](http://localhost:3000), log in with your credentials, and hit the **scan** button to index your library.

---

## Manual Installation

Requirements: **Node.js 22+**.

```bash
git clone https://github.com/suitux/Tagr.git
cd tagr
pnpm install
```

Create a `.env` file in the project root:

```env
DATABASE_URL=file:./data/tagr.db
AUTH_SECRET="c5398a60cfd61607192d74ae8db237aaeaa07a98cd8ecdb8776c86eb87376ba3"

AUTH_USER="admin"
AUTH_PASSWORD="admin"

# Music folders (comma-separated paths)
# Example: /Users/youruser/Music,/Volumes/External/Music
MUSIC_FOLDERS="/Users/youruser/Music,/Volumes/External/Music"
```

Then start:

```bash
pnpm build && pnpm start # Production
# or
pnpm dev                 # Development mode
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | SQLite database path. Use `file:/data/tagr.db` in Docker or `file:./data/tagr.db` locally. |
| `AUTH_SECRET` | Yes | Secret for signing JWT sessions. Generate with `openssl rand -hex 32`. |
| `AUTH_USER` | Yes | Username of the admin account. Additional users are created from **Settings → Users**. |
| `AUTH_PASSWORD` | Yes | Password of the admin account (plain text). |
| `AUTH_PROXY_HEADER` | No | Header in which your reverse proxy sends the signed-in user, e.g. `Remote-User`. See [Single sign-on](#single-sign-on-trusted-header). |
| `AUTH_PROXY_ALLOWED_IPS` | No | Comma-separated IPs / CIDR ranges the proxy connects from. Required with `AUTH_PROXY_HEADER`. |
| `AUTH_OIDC_ISSUER` | No | Issuer URL of your OpenID Connect provider. Adds a single sign-on button to the login page. See [OpenID Connect](#single-sign-on-openid-connect). |
| `AUTH_OIDC_ID` | No | Client ID. Required with `AUTH_OIDC_ISSUER`. |
| `AUTH_OIDC_SECRET` | No | Client secret. Required with `AUTH_OIDC_ISSUER`. |
| `AUTH_OIDC_NAME` | No | Name on the login button. Defaults to `SSO`. |
| `AUTH_OIDC_ADMIN_GROUP` | No | Group whose members sign in as the admin. Without it nobody becomes admin through the provider. |
| `AUTH_OIDC_AUTO_CREATE` | No | `true` creates a listener account the first time someone signs in. Defaults to `false`. |
| `AUTH_OIDC_SCOPE` | No | Scopes to request. Defaults to `openid profile email`. |
| `AUTH_OIDC_USERNAME_CLAIM` | No | Claim with the Tagr username. Defaults to `preferred_username`. With `email`, the provider also has to send `email_verified` as true. |
| `MUSIC_FOLDERS` | No | Comma-separated list of paths to music directories. Defaults to `/music` if not set. |
| `EXCLUDE_FOLDERS` | No | Comma-separated folder names, globs or regex patterns to skip, on top of the built-in ones. See [Excluding folders](#excluding-folders). |
| `UPLOAD_MAX_FILE_SIZE_MB` | No | Largest audio file, in megabytes, that can be [uploaded](#uploading-songs) from the browser. Defaults to `500`. |
| `TRANSCODE_CACHE_MAX_MB` | No | Disk space, in megabytes, for [transcoded songs](#lighter-streaming-on-mobile-data). Defaults to `2048`. A limit set by an admin in **Settings → Streaming** takes precedence. `0` turns transcoding off, whatever the settings say. |
| `PUID` | No | User ID for the container process. Defaults to `1000`. (Docker only) |
| `PGID` | No | Group ID for the container process. Defaults to `1000`. (Docker only) |
| `TAGR_INSIGHTS` | No | Set to `false` to stop sending [Insights](#insights). |

### Excluding folders

Some folders are never shown in the folder tree nor scanned, at any depth:

- Every hidden folder (name starting with `.`: `.Trash`, `.AppleDouble`, `.@__thumb`, …)
- Tagr's own trash folder, `__tagr_trash__` (see [Trash](#trash)), and `__tagr_uploads__`, where uploads are written
  until they are complete (see [Uploading songs](#uploading-songs))
- NAS and OS system folders: `@eaDir` (Synology thumbnails), `#recycle` (Synology), `@Recycle` (QNAP), `#snapshot`, `@Recently-Snapshot`, `$RECYCLE.BIN`, `System Volume Information`, `lost+found`

Add your own with `EXCLUDE_FOLDERS`, a comma-separated list. Each entry is a plain folder name, a glob or a regular expression, and is matched case-insensitively against the **whole folder name** (not the full path):

```env
# Skip "Podcasts", anything containing "test", "Temp1"…"Temp9", and anything ending in "_backup"
EXCLUDE_FOLDERS="Podcasts,*test*,Temp?,.*_backup"
```

An entry is read as a **regex** when it uses regex-only syntax — `\ ^ $ + ( ) [ ] { } |`, or `.*` / `.+` / `.?`. Anything else is a **glob**: `*` matches any run of characters, `?` exactly one, and every other character (dots included) is literal.

| Entry | Type | Matches | Doesn't match |
|-------|------|---------|---------------|
| `Podcasts` | name | `Podcasts`, `podcasts` | `My Podcasts` |
| `Vol. 1` | name | `Vol. 1` | `Vol_ 1` |
| `*test*` | glob | `test`, `My Tests` | `tes` |
| `Temp?` | glob | `Temp1`, `TempA` | `Temp`, `Temp12` |
| `.*_backup` | regex | `Album_backup`, `_backup` | `backup_old` |
| `Temp\d+` | regex | `Temp1`, `temp42` | `Temp`, `Temporary` |
| `(Demos\|Live)` | regex | `Demos`, `Live` | `Live 2020` |

Notes:

- Entries are split on commas, so a pattern can't contain one (write `a{2,3}` as `aa|aaa`).
- An invalid regex is ignored and logged as a server warning.
- Songs already indexed from a newly excluded folder are removed on the next scan.

---

## Scrobbling

Tagr can send what you play to [ListenBrainz](https://listenbrainz.org). No environment variable is involved —
each user connects their own account:

1. Copy your user token from <https://listenbrainz.org/settings/>.
2. Open the menu next to the Tagr logo, choose **Settings → Third party integrations**, paste the token and hit
   **Verify and save**. Tagr checks the token against the service before storing it.
3. Leave *API root* empty unless you run your own ListenBrainz-compatible server.

![ListenBrainz settings](docs/settings-listenbrainz.png)

What gets sent:

- A `playing_now` update when a track starts.
- A listen once you have actually played half the track or four minutes, whichever comes first — the rule
  ListenBrainz itself defines. Tracks shorter than 30 seconds and tracks you skip early are never submitted.
- Title, artist, album, track number, duration and any MusicBrainz IDs stored in the file's tags.

Tokens are encrypted with a key derived from `AUTH_SECRET` before they touch the database and are never sent
back to the browser. Changing `AUTH_SECRET` invalidates stored tokens, so they have to be entered again.

If ListenBrainz is unreachable, listens are kept in a queue in the database and retried with an increasing
delay the next time you play something. The Settings dialog shows how many are still waiting. Listen history
and play counts inside Tagr are recorded regardless of whether scrobbling is configured.

---

## Single sign-on (trusted header)

If your reverse proxy already signs people in — [Authelia](https://www.authelia.com/),
[Authentik](https://goauthentik.io/), [oauth2-proxy](https://oauth2-proxy.github.io/oauth2-proxy/), Cloudflare Access
or anything else that does *forward auth* — Tagr can take the user from the header the proxy adds and skip its own
login page. It is off by default.

Tagr only believes that header when the connection comes from an address you list in `AUTH_PROXY_ALLOWED_IPS`. It
checks the real address of the connection, not `X-Forwarded-For`, which any client can send.

### Set it up

1. **Make Tagr reachable only through the proxy.** Do not publish port 3000 on the host. Anyone who can reach Tagr
   from an allowed address can sign in as any user.
2. **Create the users** in **Settings → Users**, with exactly the name the proxy sends (case-sensitive). The name in
   `AUTH_USER` is the admin and needs no account. Tagr never creates accounts on its own: an unknown name gets the
   login page.
3. **Set the two variables** and recreate the container:

```yaml
environment:
  - AUTH_PROXY_HEADER=Remote-User
  # The address (or subnet) your proxy connects from. Find it with:
  #   docker network inspect <network> | grep Subnet
  - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16
```

   Both are required. With `AUTH_PROXY_HEADER` alone, or with an entry that is not an IP or a CIDR range, the feature
   stays off and the log says why.
4. Open Tagr through the proxy: you land in the app without seeing the login page.

### Recipes

| Service | `AUTH_PROXY_HEADER` | Value |
|---------|---------------------|-------|
| Authelia | `Remote-User` | username |
| Authentik | `X-authentik-username` | username |
| oauth2-proxy | `X-Forwarded-Preferred-Username` (or `X-Forwarded-Email`) | username (or email) |
| Cloudflare Access | `Cf-Access-Authenticated-User-Email` | email |

**Authelia with Traefik**

```yaml
services:
  tagr:
    image: ghcr.io/suitux/tagr:latest
    # No "ports:" here. Only Traefik may reach Tagr.
    environment:
      - AUTH_PROXY_HEADER=Remote-User
      - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16
    labels:
      - traefik.enable=true
      - traefik.http.routers.tagr.rule=Host(`tagr.example.com`)
      - traefik.http.routers.tagr.middlewares=authelia@docker
      - traefik.http.services.tagr.loadbalancer.server.port=3000

  authelia:
    labels:
      - traefik.http.middlewares.authelia.forwardAuth.address=http://authelia:9091/api/authz/forward-auth
      - traefik.http.middlewares.authelia.forwardAuth.trustForwardHeader=true
      - traefik.http.middlewares.authelia.forwardAuth.authResponseHeaders=Remote-User,Remote-Groups,Remote-Email,Remote-Name
```

With nginx, Authelia's `auth_request` snippet already sets `Remote-User` on the proxied request.

**Authentik with Traefik**

```yaml
services:
  tagr:
    environment:
      - AUTH_PROXY_HEADER=X-authentik-username
      - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16
    labels:
      - traefik.enable=true
      - traefik.http.routers.tagr.rule=Host(`tagr.example.com`)
      - traefik.http.routers.tagr.middlewares=authentik@docker
      - traefik.http.services.tagr.loadbalancer.server.port=3000

  authentik-proxy:
    labels:
      - traefik.enable=true
      # The outpost needs its own path on the Tagr host for the sign-in callback
      - traefik.http.routers.authentik-outpost.rule=Host(`tagr.example.com`) && PathPrefix(`/outpost.goauthentik.io/`)
      - traefik.http.services.authentik-outpost.loadbalancer.server.port=9000
      - traefik.http.middlewares.authentik.forwardauth.address=http://authentik-proxy:9000/outpost.goauthentik.io/auth/traefik
      - traefik.http.middlewares.authentik.forwardauth.trustForwardHeader=true
      - traefik.http.middlewares.authentik.forwardauth.authResponseHeaders=X-authentik-username,X-authentik-groups,X-authentik-email,X-authentik-name,X-authentik-uid
```

Works the same with the embedded outpost. If the outpost proxies the traffic itself instead of Traefik, its address
is the one to allow.

**oauth2-proxy**

```yaml
services:
  oauth2-proxy:
    image: quay.io/oauth2-proxy/oauth2-proxy:latest
    command:
      - --upstream=http://tagr:3000
      - --pass-user-headers=true
      # ...plus your provider, client id, client secret and cookie secret

  tagr:
    environment:
      - AUTH_PROXY_HEADER=X-Forwarded-Preferred-Username
      # The address of the oauth2-proxy container
      - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16
```

`X-Forwarded-User` is usually an opaque ID, so do not use it. `X-Forwarded-Preferred-Username` is only sent when your
identity provider issues a `preferred_username` claim; if Tagr keeps showing its login page, switch to
`X-Forwarded-Email` and use the email as the Tagr username (and as `AUTH_USER` for the admin). In nginx `auth_request` mode, turn on `--set-xauthrequest` and copy
`X-Auth-Request-Preferred-Username` onto the request.

**Cloudflare Access with a tunnel**

```yaml
services:
  cloudflared:
    image: cloudflare/cloudflared:latest
    command: tunnel run
    environment:
      - TUNNEL_TOKEN=your-tunnel-token
    # Public hostname of the tunnel -> http://tagr:3000

  tagr:
    # No "ports:" here. Only the tunnel may reach Tagr.
    environment:
      - AUTH_PROXY_HEADER=Cf-Access-Authenticated-User-Email
      # The address of the cloudflared container. Never a public range.
      - AUTH_PROXY_ALLOWED_IPS=172.18.0.0/16
```

The value is an email, so the Tagr username has to be that email. Tagr does not validate the Access JWT: it trusts
whatever the `cloudflared` container forwards, so keep Tagr off every other network.

**Caddy, or any other proxy**

```caddyfile
tagr.example.com {
  forward_auth authelia:9091 {
    uri /api/authz/forward-auth
    copy_headers Remote-User Remote-Groups Remote-Email Remote-Name
  }
  reverse_proxy tagr:3000
}
```

Any proxy works as long as it sets the header itself and drops the one a client may send.

### Good to know

- **Still seeing the login page?** Check the container log. Tagr prints the address it refused, once per address:
  `Ignoring the sign-in header from 172.18.0.5: that address is not in AUTH_PROXY_ALLOWED_IPS`. Add it, or its subnet.
- **"Your single sign-on user has no Tagr account"** — the proxy is trusted but the name is unknown. Create the
  user, or check the exact spelling of what the proxy sends.
- **Sign out at your proxy, not in Tagr.** Tagr's own sign-out brings you straight back in while the proxy session
  is alive.
- The password form is still there for anyone the proxy lets through without a Tagr account.
- Switch user at the proxy and Tagr switches with it.
- Groups are not mapped to roles: the role is the one the user has in Tagr.

---

## Single sign-on (OpenID Connect)

Tagr can sign people in through [Authentik](https://goauthentik.io/), [Authelia](https://www.authelia.com/),
[Keycloak](https://www.keycloak.org/), [Pocket ID](https://pocket-id.org/) or any other OpenID Connect provider. The login
page gets a "Sign in with…" button next to the password form. No forward-auth proxy is needed. It is off by default.

### Set it up

1. **Register Tagr in your provider** as a confidential client, with this redirect URI:
   `https://tagr.example.com/api/auth/callback/oidc`
2. **Set the variables** and recreate the container. `AUTH_URL` has to be the address people open Tagr at:

```yaml
environment:
  - AUTH_URL=https://tagr.example.com
  - AUTH_OIDC_ISSUER=https://auth.example.com/application/o/tagr/
  - AUTH_OIDC_ID=your-client-id
  - AUTH_OIDC_SECRET=your-client-secret
  - AUTH_OIDC_NAME=Authentik
  # Optional: members of this group are the admin
  - AUTH_OIDC_ADMIN_GROUP=tagr-admins
  # Optional: create an account the first time someone signs in
  - AUTH_OIDC_AUTO_CREATE=true
```

   `AUTH_OIDC_ISSUER`, `AUTH_OIDC_ID` and `AUTH_OIDC_SECRET` are all required. If one is missing the feature stays off
   and the log says why.

### Who gets in, and as what

- **Existing users** are matched by username the first time (`preferred_username`, case-sensitive) and linked. From then
  on Tagr recognises them by the provider's permanent ID, so renaming someone there does not matter. They keep the role
  they have in Tagr.
- **Unknown users** are sent back to the login page, unless `AUTH_OIDC_AUTO_CREATE=true`: then they get a listener
  account. You can also create the account beforehand in **Settings → Users** and leave the password blank.
- **Admin** is whoever belongs to `AUTH_OIDC_ADMIN_GROUP`. Being called like `AUTH_USER` is not enough: that sign-in is
  refused. All of them share the one admin account, with its playlists and listen history.

### Recipes

| Provider | `AUTH_OIDC_ISSUER` | Groups, for `AUTH_OIDC_ADMIN_GROUP` |
|----------|--------------------|-------------------------------------|
| Authentik | `https://auth.example.com/application/o/<slug>/`, **with** the final slash | Sent by default |
| Authelia | `https://auth.example.com` | `AUTH_OIDC_SCOPE=openid profile email groups`, and allow `groups` in the client's `scopes` |
| Keycloak | `https://auth.example.com/realms/<realm>` | Add a *Group Membership* mapper to the client, with `groups` as the claim name and *Full group path* off |
| Pocket ID | `https://id.example.com` | `AUTH_OIDC_SCOPE=openid profile email groups` |

Authentik is tested end to end (2026.11). The others follow their documentation: if something does not match, please
[open an issue](https://github.com/suitux/Tagr/issues).

### Good to know

- **"Single sign-on could not be completed"** — the container log has the reason. Usually the issuer is not exactly the
  one the provider announces (check the final slash), Tagr's container cannot reach it, or the secret is wrong.
- **"Your single sign-on user has no Tagr account"** — the log says which name was refused and why.
- **Changed provider or its issuer URL, or recreated a user there?** The account is still linked to the old identity, so
  the sign-in is refused. Edit it in **Settings → Users** and unlink it: the next sign-in with that name links it again.
- Because the first link is made by name, do not let people pick their own username in the provider.
- The password form stays, so the admin can still get in when the provider is down.
- Signing out of Tagr does not sign you out of the provider. Removing someone from the provider or from the admin group
  does not close a Tagr session that is already open: it counts the next time they sign in.

---

## Insights

Insights are Tagr's anonymous usage statistics. Once a day, Tagr sends a small anonymous report to `https://tagr-insights.xavirincon.com/collect` so we can tell
how many instances exist and which features are worth working on. The aggregated results are public at
<https://tagr.xavirincon.com/insights/>.

The report contains only counts and flags:

- A random instance ID generated on first run (not derived from anything about you or your machine)
- Tagr version, OS, CPU architecture, Node version and whether it runs in a container
- Number of songs, music folders and songs per file format
- Number of users, and how many played something in the last 7 days
- Tag edits, edited songs, plays, songs moved to the trash and songs uploaded in the last 7 days
- How many smart playlists, saved filters, active share links and scrobbling accounts exist
- Whether any device streamed a transcoded song in the last 7 days

It never includes file names, paths, tags, user names, tokens or your IP address (the server does not store it).

**Nothing is sent until an admin has seen the notice.** After installing or upgrading, admins get a popup
explaining what is sent, with **Keep enabled** and **Disable** buttons. Until one of them is clicked (or
the setting is changed in **Settings → Insights**, which also shows the exact JSON), no report leaves the
server. After that, a report goes out 30 minutes after start-up and then every 24 hours. The container log also
says at start-up whether statistics are on.

To opt out, untick it in **Settings → Insights**, or set `TAGR_INSIGHTS=false` to
turn it off for good. The collector is open source: [suitux/tagr-insights](https://github.com/suitux/tagr-insights).

---

## Docker Volumes

| Container Path | Purpose |
|----------------|---------|
| `/data` | SQLite database, plus the cache of [transcoded songs](#lighter-streaming-on-mobile-data) in `/data/transcodes`. Persist with a named volume to avoid data loss. |
| `/music/*` | Mount points for your music libraries. Must be writable to edit tags, [upload songs](#uploading-songs) or use the [trash](#trash). |

---

## Architecture

```
Browser (React Query) --> Next.js API Routes --> Prisma --> SQLite
                                                   |
                                              audiotagr --> audio files on disk
```

| Layer | Technology |
|-------|------------|
| Frontend | React 19, TanStack Query, Shadcn UI, Tailwind CSS 4 |
| Backend | Next.js 16 App Router (route handlers) |
| Database | SQLite via Prisma 7 + LibSQL |
| Auth | NextAuth 5 (credentials provider, JWT sessions) |
| Tag read/write + library scanning | [audiotagr](https://github.com/suitux/audiotagr) |
| Audio Player | WaveSurfer.js |

### audiotagr

Every tag Tagr reads from or writes to your files goes through **[audiotagr](https://github.com/suitux/audiotagr)** ([npm](https://www.npmjs.com/package/audiotagr)) — a standalone library extracted from this project and maintained in its own repo.

It is what actually talks to the audio files: scanning your folders, reading tags and audio properties, and writing your edits back to disk. It handles the per-format differences behind a single API — ID3v2 frames in MP3, Vorbis comments in FLAC and Ogg, iTunes atoms in M4A, ASF descriptors in WMA, APEv2 items — including the quirks that quietly corrupt tags otherwise, such as Style being folded into Genre or BPM landing in a field no reader looks at.

It is published under LGPL-3.0-only, so you can use it in your own projects whatever their license.

---

## Related projects

- **[Backspn](https://github.com/suitux/Backspn)** — a free, open source DJ app for macOS, Windows and Linux,
  written in Rust: sync, keylock, on-device stem separation and 74 effects, with any controller. Tag your library
  with Tagr, then mix it with Backspn — it reads the same tags Tagr writes (title, artist, album, genre, label,
  BPM, key, rating), so your edits show up in its library as they are.
- **[audiotagr](https://github.com/suitux/audiotagr)** — the tag read/write and scanning library behind Tagr,
  published separately under LGPL-3.0-only so it can be used in any project.

---

## License

[AGPL-3.0-only](LICENSE)
