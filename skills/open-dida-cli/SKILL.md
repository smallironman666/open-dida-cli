---
name: open-dida-cli
description: Drive Dida365 (TickTick) from the terminal through the opendida CLI. Use when the user asks about 滴答、dida、TickTick、任务、清单、项目、收件箱、Inbox、标签、评论、智能清单、回收站、习惯、专注、倒数日、统计或批量任务, or when an agent needs to read or change Dida365 data.
---

# open-dida-cli

`opendida` is an agent-friendly Dida365 CLI. It keeps the official OpenAPI and the
private web API on separate channels and never mixes their credentials.

## Channels

| Data | Channel | Credential |
|---|---|---|
| 任务、清单、看板列、分组、标签、评论、习惯、专注、日历、倒数日、偏好 | Official `/open/v1` | `Authorization: Bearer` (`opendida auth token`) |
| 智能清单、回收站、关闭历史、统计、设置、标签合并、评论更新、`project in-all` | Private `/api/v2` | Cookie trio + CSRF + device (`opendida auth web`) |

Never send an OpenAPI token to a private command or web cookies to an official
command. If a command fails with `AUTH`, check which channel it needs.

## Global flags

Every call writes a single JSON envelope `{ ok, command, data?, meta?, error? }`;
`--json` is accepted for explicitness. `--debug` adds one redacted request
line per call to stderr. Writes accept `--dry-run`, which prints
the exact request and makes no network call. Destructive commands require
`--yes`; without it they exit with code 5 (`CONFIRMATION`).

Exit codes: `0` OK, `1` USAGE, `2` AUTH, `3` API, `4` NETWORK, `5` CONFIRMATION.

## Authentication

```bash
printf '%s' "$TOKEN" | opendida auth token --token-stdin
printf '%s' '{"t":"...","csrfToken":"...","device":"..."}' | opendida auth web --token-stdin
opendida auth status --json
opendida auth logout all
```

Credentials come from `DIDA365_TOKEN` or `DIDA_WEB_COOKIE_T` /
`DIDA_WEB_CSRF_TOKEN` / `DIDA_WEB_DEVICE`, falling back to the config directory.
Never put credentials in a command line.

## Inbox

`GET /project` omits Inbox. Use `opendida project list --json`; its `meta.inboxId`
is always present and the data array includes the Inbox entry. To read the
Inbox directly:

```bash
opendida inbox tasks --json
```

`task create` validates the target project before sending. An invalid project
is rejected instead of silently landing in Inbox.

## Common reads

```bash
opendida task list --json
opendida task list --project <projectId> --json
opendida task get <projectId> <taskId> --json
opendida task search "invoice" --projects <projectId> --json
opendida task filter --status 0 --priority 5 --json
opendida task completed --start-date 2026-01-01 --end-date 2026-01-31 --json
opendida project data <projectId> --json
opendida project members <projectId> --json
```

Dates are `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm:ssZ`. Invalid dates return USAGE
and do not echo the rejected value.

## Writes

```bash
opendida task create --title "Pay invoice" --project <projectId> --due-date 2026-01-31 --dry-run
opendida task update <taskId> --project <projectId> --title "New title"
opendida task complete <projectId> <taskId>
opendida task complete-batch --project <projectId> --tasks <id1>,<id2>
opendida task abandon <projectId> <taskId>
opendida task move --from <projectId> --to <anotherProjectId> --task <taskId>
```

After create, the CLI reads the task back and reports `API` if `projectId`
differs. Updating a repeating task first reads it and preserves `repeatFlag`,
`startDate` and `dueDate` unless explicitly replaced.

## Delete semantics

- `task abandon` sets `status=-1` and is the recommended way to hide a task.
- `task delete` calls the official DELETE and then reads the task back. When it
  is still readable, the result is `{ "removed": false, "note": "... abandon ..." }`.
  It requires `--yes`.
- `trash list` reads the private trash page and is read-only.
- `closed list` reads one project's completed history in a date range. The web
  endpoint takes Beijing wall-clock time and answers with `status=2` tasks; it
  ignores a `status` filter, so the command does not send one.

## Tags

```bash
opendida tag list --json
opendida tag create --name work --label Work
opendida tag rename --name work --new-name office
opendida tag merge --from old --to new
opendida tag delete --name work --scope 0 --yes
```

Tag names are lowercased; whitespace, `#`, `/` and `|` are rejected. `label`
keeps its case but must match `name` after lowercasing. Delete scope matters:

- `scope=0`: deletes from the tag library and removes it from all accessible tasks.
- `scope=1`: keeps the tag record and clears links from non-shared tasks only.

`tag merge` and `comment update` use the private web channel. `tag merge`
requires `--yes`: the source tag disappears from every task that carried it.

## Comments

```bash
opendida task comment list <projectId> <taskId> --json
opendida task comment add <projectId> <taskId> --content "Looks good"
opendida task comment update <projectId> <taskId> <commentId> --content "Fixed"
opendida task comment delete <projectId> <taskId> <commentId> --yes
```

## Project structure and private extensions

```bash
opendida project group list --json
opendida project column list <projectId> --json
opendida project in-all <projectId> --value false --yes
opendida smart-list list --json
opendida smart-list create --id <id> --name "Today" --rule '{"type":"today"}'
opendida smart-list update --id <id> --name "Today" --rule '{"type":"today"}'
opendida smart-list delete --id <id> --yes
opendida stats general --json
opendida settings get --json
```

`project in-all` reads the full project profile from the web snapshot and sends
it back with only `inAll` changed. Its `--dry-run` prints the request with the
project id only, because the dry run must not read the snapshot.

`smart-list delete` requires `--yes`. The rule argument must be a JSON string.

## Habits, focus, calendars, countdowns, preferences

```bash
opendida habit list --json
opendida habit checkin <habitId> --stamp 20260407
opendida focus list --from 2026-01-01T00:00:00Z --to 2026-01-02T00:00:00Z --type pomodoro
opendida focus delete <focusId> --type timing --yes
opendida calendar account list --json
opendida calendar event query --begin 2026-01-01 --end 2026-02-01 --json
opendida countdown list --json
opendida preference get --json
```

Habit stamps are `YYYYMMDD`. Focus ranges must not exceed 30 days.

## Batch

`batch create` runs one official create request per item, serially by default,
stops at 50 items, and never aborts the run because one item failed:

```bash
opendida batch create --file tasks.json --yes --dry-run
opendida batch create --file tasks.json --yes --concurrency 1 --json
```

Each result carries its input `index` and `ok`; failures include `error`.
`batch create` requires `--yes`, keeps at most 50 items, and runs them one at a
time by default.

## Error handling

- `AUTH`: missing or wrong credential for the channel. Run `opendida auth status`.
- `USAGE`: invalid argument, date, tag name, project, or batch size.
- `API`: server rejected the request or a readback did not match.
- `NETWORK`: transport failure; only idempotent reads are retried.
- `CONFIRMATION`: destructive command without `--yes`.

Never retry a non-idempotent write automatically. Read the object back after a
successful write and compare the fields that matter.
