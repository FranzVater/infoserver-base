# Infoserver

A community portal framework built with Node.js and PostgreSQL.
Developed by Franz Vater since 2010. Licensed under Apache 2.0.

## Install on a new server

One script turns a freshly installed **Ubuntu 26.04** server (amd64) into a running portal with HTTPS.
Point the DNS entry of your domain at the server (for a test, `<ip-with-dashes>.sslip.io` works), then
run as root on that server:

```sh
curl -fsSLO https://raw.githubusercontent.com/FranzVater/infoserver-instance-template/main/setup_server.sh
bash setup_server.sh --domain portal.example.org --title "My Portal" \
     --email admin@example.org --first Ada --last Admin
```

It installs everything, creates the portal and prints the admin password.
[All options and details](https://github.com/FranzVater/infoserver-instance-template#install-on-a-new-server).
To set up the parts by hand, see [Quick Setup](#quick-setup).

## What is Infoserver?

Infoserver is a server-side rendering framework for community and organisation
portals. Pages are composed from HTML fragments and **processors** — small
async JavaScript modules that query the database and emit HTML. A lightweight
template engine replaces `#[ProcessorName -arg value]#` placeholders as pages
are served.

A running portal consists of these parts, side by side in one directory:

| Part | Repo | Purpose |
|---|---|---|
| Base | `infoserver-base` *(this repo)* | Libraries, processors, routes, administration pages and manuals, database schema |
| Server | [`infoserver-node`](https://github.com/FranzVater/infoserver-node) | HTTP server (`server.js`), npm dependencies; `lib/`, `ct/`, `processors/`, `routes/` are symlinks to this repo |
| Modules | `infoserver-mod-*` | Optional features with their own tables (accounting, events, library, members); `install.sh` links them into this repo |
| Instance | your own directory, created from [`infoserver-instance-template`](https://github.com/FranzVater/infoserver-instance-template) | Content and skin (`works/content/de/`), configuration (`siteadmin/config/`), logs; one server process serves one instance |

## Features

- **Processor system** — about 170 built-in processors for navigation, user/group
  management, documents, minutes, threads, issues, to-dos, calendars, books,
  mailings, file uploads, page shares, and more
- **Access control** — per-document permission bitmasks, session-based privilege
  system, group membership aggregation, share links for pages and folders
- **Template engine** — `#[Processor args]#` syntax, slot redirection
  (`#[Processor>SlotName]#`), URL parameter substitution (`$(param)`, always one value)
- **Books** — ordered collections of HTML pages rendered as printable manuals and PDF
- **Threads, minutes, issues, comlogs** — discussions, structured meeting minutes,
  issue tracking, communication logs
- **Files** — upload, cloud folders, Collabora Online, Nextcloud sync (rclone)
- **Full-text search** — crawler with PostgreSQL full-text index
- **Test framework** — `node:test` unit tests with an ESM mock layer (no test DB needed)

## Tech Stack

| Component | Technology |
|---|---|
| HTTP server | [Fastify](https://fastify.dev/) 5 (Node.js 20+), `127.0.0.1:3001` |
| Database | PostgreSQL 14+ |
| Reverse proxy | Apache 2 (HTTPS → port 3001) |
| Mail | SMTP (nodemailer) |
| PDF | Playwright (Chromium) |

## Quick Setup

This is the **alternative** to [`setup_server.sh`](#install-on-a-new-server), for a server that already
runs other things or another system than Ubuntu 26.04. Skip it if you have run the script.

Clone base, server and the instance template side by side, install the dependencies and create an
instance with the template's script:

```sh
git clone https://github.com/FranzVater/infoserver-base.git
git clone https://github.com/FranzVater/infoserver-node.git
git clone https://github.com/FranzVater/infoserver-instance-template.git
cd infoserver-node && npm install && cd ..

infoserver-instance-template/new_instance.sh --dir "$PWD/my-instance" --title "My Portal" \
   --domain portal.example.org --admin admin --first Ada --last Admin --email admin@example.org
```

`new_instance.sh` copies the instance's own pages and skin, links the docs shared with this repo
(administration pages, manuals, JavaScript libraries), writes `siteadmin/config/instance` (with a new
`PWSalt`) and `server.ini`, creates the PostgreSQL user and database, loads `schema/base.sql`,
`schema/seed.sql` and the template's `instance.sql`, creates the first admin account and example
pages. See the [template README](https://github.com/FranzVater/infoserver-instance-template#readme).

Then start the server:

```sh
cd infoserver-node
echo "INSTANCE_DIR=$(realpath ../my-instance)" > instance.conf
node --preserve-symlinks server.js
```

and open `/coop/public/de/pages/site/index.html` through the reverse proxy. The server reads pages
and skins **only** from the instance; there is no fallback to infoserver-base. On its first start it
creates `siteadmin/config/server_secret` (key for signed image URLs and share links); keep
`instance`, `server.ini` and `server_secret` out of version control. Running as a systemd service,
the Apache configuration and the modules are described in the administrator manual
(`manual.admin.infoserver.book`) and in the
[infoserver-node README](https://github.com/FranzVater/infoserver-node#readme).

## Repository Structure

```
infoserver-base/
  lib/              Shared libraries (db, session, expand, texts, parseArgs, fileAccess, …)
  processors/       Processor modules (one export default async function each)
  routes/           HTTP routes of infoserver-node, one file per area
  ct/               Content types (page rendering)
  works/content/de/ Administration pages, manuals, shared docs (German)
  works/public/     Static files: fonts, images, JavaScript libraries
  schema/           base.sql (core tables), seed.sql (base data), migrations/, migrate.sh,
                    create_admin.sh, dump_base.sh, dump_seed.py
  tools/            Crawler, CalDAV import, maintenance scripts
  test/             node:test unit tests
```

## Writing a Processor

Each processor is a single async function in `processors/`:

```js
/**
 * @desc  One-sentence description.
 * @args  -name <string>  The name to greet.
 * @example  #[Hello -name World]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { esc }       from '../lib/formHelper.js';

export default async function Hello(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   return `<p>Hello, ${esc(opts.name ?? 'World')}!</p>`;
}
```

Place it on any HTML page as `#[Hello -name Franz]#`. After adding a new
processor, restart the server (the processor cache is built at startup).

Processor arguments come from page content, which anyone with write access to the page
can change: escape output with `esc()`, never build SQL from arguments (whitelist
column names, pass values as `$n` parameters), and check a session privilege in the
processor itself before showing data beyond the page.

For a full reference of all available processors, visit
`/coop/works/de/wikipage/portal.admin.procdocs/_wiki.html` on a running instance, or the
page `manual.admin.infoserver/funktionsuebersicht.html`.

## Running Tests

```sh
cd infoserver-base
npm test
```

Tests use `node:test` with an ESM loader that substitutes `lib/db.js` and
`lib/config.js` with mocks — no running database required.
See `works/content/de/manual.admin.infoserver/testing.html` for details on writing new tests.

## Access Control

Documents are registered in `is_docs`; each role column holds a group ID:

| Column | Meaning |
|---|---|
| `audience` | Who can read |
| `contribute` | Who can write |
| `upload` | Who can upload files |
| `publisher` | Who can write and publish (shown in UI) |
| `owner` | Who administers the document |
| `observer` | Read-only observer group |

ID ranges:
- `1000–1999999` — individual users
- `2005000–2999999` — user groups
- `3000000–3999999` — peer groups

## Configuration

Instance configuration lives in `siteadmin/config/instance` and
`siteadmin/config/server.ini` (both excluded from version control). See `lib/config.js`
for all recognised keys and the manual page `manual.admin.infoserver/configuration.html`.

## License

Apache License 2.0 — see [LICENSE](LICENSE).
Copyright 2010 Franz Vater <FranzVater@videt.de>
