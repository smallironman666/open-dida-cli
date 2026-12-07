# open-dida-cli

[English](README.md) | [简体中文](README.zh-CN.md)

<p align="center">
  <a href="https://www.npmjs.com/package/open-dida-cli"><img alt="npm" src="https://img.shields.io/npm/v/open-dida-cli?style=for-the-badge&label=npm&color=CB3837" /></a>
  &nbsp;
  <a href="https://www.npmjs.com/package/open-dida-cli?activeTab=versions"><img alt="Install" src="https://img.shields.io/badge/install-global-111827?style=for-the-badge" /></a>
  &nbsp;
  <a href="#authentication"><img alt="Channels" src="https://img.shields.io/badge/channels-2-0EA5E9?style=for-the-badge" /></a>
  &nbsp;
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-6B7280?style=for-the-badge" /></a>
  &nbsp;
  <a href="https://nodejs.org"><img alt="Node" src="https://img.shields.io/badge/node-20%2B-339933?style=for-the-badge" /></a>
  &nbsp;
  <a href="https://github.com/smallironman666/open-dida-cli"><img alt="Stars" src="https://img.shields.io/github/stars/smallironman666/open-dida-cli?style=for-the-badge&label=stars&color=6B7280" /></a>
</p>

An agent-friendly command line interface for Dida365 (TickTick), with strict
separation between the official OpenAPI and the private web API.

## Requirements

- Node.js 20 or newer
- A Dida365 account and either an OpenAPI token or a web session

## Install

```bash
npm install -g open-dida-cli
```

Both `opendida` and `open-dida` point at the same binary.

Package page and version history: [npmjs.com/package/open-dida-cli](https://www.npmjs.com/package/open-dida-cli?activeTab=versions)

## Authentication

Official channel (tasks, projects, tags, comments, habits, focus, calendars,
countdowns, preferences):

```bash
printf '%s' "$DIDA365_TOKEN" | opendida auth token --token-stdin
```

Private web channel (smart lists, trash, closed history, statistics, settings,
tag merge, comment update, `project in-all`):

```bash
printf '%s' '{"t":"...","csrfToken":"...","device":"..."}' | opendida auth web --token-stdin
```

`auth status` reports whether each channel is configured, without printing any
credential. Environment variables win over files: `DIDA365_TOKEN`,
`DIDA_WEB_COOKIE_T`, `DIDA_WEB_CSRF_TOKEN`, `DIDA_WEB_DEVICE`.

## Command overview

```text
opendida auth        token | web | status | logout
opendida inbox       tasks
opendida project     list | get | data | members | create | update | delete | in-all
                  group list|create|update|delete
                  column list|create|update
opendida task        get | list | search | filter | completed | create | update |
                  complete | complete-batch | abandon | delete | move | assign | unassign
                  comment list|add|delete|update
opendida tag         list | create | update | rename | delete | merge
opendida trash       list
opendida closed      list
opendida stats       general
opendida settings    get
opendida smart-list  list | create | update | delete
opendida habit       get | list | section list | create | update | checkin | checkins
opendida focus       get | list | create | update | delete
opendida calendar    account list | event query
opendida countdown   list
opendida preference  get
opendida batch       create
```

Run `opendida <command> --help` for the exact options. Every call writes one
stable JSON envelope; `--json` is accepted for explicitness. Writes accept
`--dry-run`; destructive and batch commands require `--yes`. `--debug` writes one
redacted request line per call to stderr.

## Command coverage

The command-by-command comparison with the official CLI is in
[`docs/compatibility.md`](docs/compatibility.md).

## Inbox and project validation

`GET /project` does not include Inbox. `project list` appends it and exposes its
id as `meta.inboxId`. Task creation validates the target project first, so an
invalid id cannot silently fall back to Inbox.

## Deletion

`task abandon` sets `status=-1` and is the recommended way to hide a task.
`task delete` performs the official delete and then reads the task back; when
the task is still readable it returns `removed: false` and points at `abandon`.
`trash list` is read-only.

## Official vs private API

The official `/open/v1` channel is stable and documented. The private `/api/v2`
channel is unversioned and may change without notice; commands that depend on
it are marked as private in their help and in the skill. They are isolated in a
separate client and never reuse OpenAPI credentials.

## Security

- Credentials are read from dedicated environment variables or stdin, never
  from command-line arguments.
- Stored credential files are created with mode `0600`.
- Credential values are redacted from errors, debug output and JSON envelopes.
- The official channel never sends cookies; the private channel never sends an
  `Authorization` header.

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
```

Tests use synthetic fixtures and an injected transport; they never touch the
network.

## License

MIT
