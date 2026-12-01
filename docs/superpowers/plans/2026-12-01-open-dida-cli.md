# open-dida-cli Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付一个可公开发布的 TypeScript 滴答清单 CLI（`odida`）与配套 Claude Code skill，官方 OpenAPI 与私有 Web API 双通道严格隔离。

**Architecture:** 领域模块只构造请求（纯函数，可离线测试），两个 HTTP 客户端分别绑定官方 OpenAPI 与私有 Web API，命令层负责参数解析、dry-run、确认与读回。所有网络调用可被注入的 Transport 替换，测试不触网。

**Tech Stack:** TypeScript 5, Node.js >= 20, commander 13, vitest 3, 原生 fetch。

**Spec:** `docs/superpowers/specs/2026-12-01-open-dida-cli-design.md`

## Global Constraints

- 包名 `open-dida-cli`，bin 同时提供 `odida` 与 `open-dida`；Node `>=20`；MIT。
- 配置文件目录 `~/.config/open-dida-cli/`，`openapi.json` 与 `web.json` 都必须 `chmod 0600`。
- 环境变量：`DIDA365_TOKEN`（官方）、`DIDA_WEB_COOKIE_T`、`DIDA_WEB_CSRF_TOKEN`、`DIDA_WEB_DEVICE`（私有）。优先级：环境变量 > 文件。
- 通道约束：`/open/v1/*` 只允许 `Authorization: Bearer`；`/api/v2/*` 只允许 Cookie `t` + `_csrf_token`、`X-Csrftoken`、`x-device`、浏览器 UA。跨通道复用必须抛错。
- 所有写命令支持 `--dry-run`（只打印请求，不发网络）；`--yes` 是删除/批量/标签删除的必要条件。
- JSON 输出统一信封：`{ ok, command, data?, meta?, error? }`；错误含 `code`：`USAGE|AUTH|API|NETWORK|CONFIRMATION`。
- 退出码：0 成功，1 USAGE，2 AUTH，3 API，4 NETWORK，5 CONFIRMATION。
- 凭据永不出现在 stdout、stderr、debug 日志或异常里；`auth status` 只输出登录状态与来源。
- 测试只用合成 fixture 与假凭据；禁止真实账号、真实 token、真实网络。
- 日期输入统一 `YYYY-MM-DDTHH:mm:ssZ` 或 `YYYY-MM-DD`；全部任务日期按北京时区输出 `+0000` 格式。

## Review Focus

- **无效或跨账号 projectId**：服务端可能把任务静默建到 Inbox。创建前校验、创建后回读 `projectId`，不一致报错。
- **标签名**：服务端把 `name` 强制小写，含空格、`#`、`/`、`|` 等字符会被拒。所有标签命令统一校验并保留 `label` 大小写。
- **重复任务**：`POST /task/{id}` 更新会覆盖未传的 `repeatFlag`、`startDate`、`dueDate`。更新重复任务必须先读后写。
- **全天的日期边界**：全天任务按北京日期前一天 16:00 UTC 存储。日期解析或时区错误会让任务落到前一天。
- **凭据泄漏**：401/500 响应体、异常堆栈与 `--debug` 输出可能回显请求头。所有输出必须经过脱敏函数。
- **429 与非幂等重试**：只对幂等读与明确安全的写重试；非幂等动作不自动重放。

---

### Task 1: 项目脚手架与 CLI 骨架

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`
- Create: `src/index.ts`, `src/cli/errors.ts`, `src/cli/output.ts`
- Create: `tests/cli/output.test.ts`, `tests/cli/skeleton.test.ts`

**Interfaces:**
- Produces: `ErrorCode`, `EXIT`, `printOk(command, data, meta?)`, `printErr(command, error)`, `runCli(argv: string[]): Promise<number>`

- [ ] **Step 1: 写失败测试** `tests/cli/output.test.ts`

```ts
import { describe, it, expect } from 'vitest';
import { renderJson } from '../../src/cli/output';

describe('json envelope', () => {
  it('wraps success data', () => {
    expect(JSON.parse(renderJson({ ok: true, command: 'task list', data: [{ id: '1' }], meta: { count: 1 } })))
      .toEqual({ ok: true, command: 'task list', data: [{ id: '1' }], meta: { count: 1 } });
  });
  it('wraps errors with code and hint', () => {
    expect(JSON.parse(renderJson({ ok: false, command: 'tag delete', error: { code: 'CONFIRMATION', message: 'missing --yes', hint: 'add --yes' } })))
      .toEqual({ ok: false, command: 'tag delete', error: { code: 'CONFIRMATION', message: 'missing --yes', hint: 'add --yes' } });
  });
});
```

- [ ] **Step 2: 运行确认失败** — `npx vitest run tests/cli/output.test.ts`，期望 `Cannot find module '../../src/cli/output'`。

- [ ] **Step 3: 实现** `src/cli/errors.ts` 导出 `ErrorCode` 与 `EXIT`（0/1/2/3/4/5）；`src/cli/output.ts` 导出 `renderJson(value): string` 与 `printOk` / `printErr`；`src/index.ts` 用 commander 注册 `--version`、`--json`、`--dry-run`、`--yes`、`--debug`，未知命令返回 1。

- [ ] **Step 4: 运行确认通过** — `npx vitest run tests/cli` 全绿；`node dist/index.js --version` 输出 `0.1.0`（先 `npm run build`）。

- [ ] **Step 5: 提交**

```bash
git add package.json tsconfig.json vitest.config.ts .gitignore src tests
git commit -m "feat: scaffold CLI skeleton with JSON envelope and exit codes"
```

---

### Task 2: 凭据存储与脱敏

**Files:**
- Create: `src/config/paths.ts`, `src/config/store.ts`, `src/cli/redact.ts`
- Create: `tests/config/store.test.ts`, `tests/cli/redact.test.ts`

**Interfaces:**
- Produces: `configDir(): string`、`loadOpenapiToken(): string | undefined`、`saveOpenapiToken(token: string): void`、`clearOpenapiToken(): void`、`loadWebCredentials(): WebCredentials | undefined`、`saveWebCredentials(c: WebCredentials): void`、`clearWebCredentials(): void`、`credentialSource(kind: 'openapi' | 'web'): 'env' | 'file' | 'none'`、`redact(value: unknown): unknown`

- [ ] **Step 1: 写失败测试** — 临时 `HOME` 指向 `mkdtemp`；保存 token 后断言文件模式 `0o600`；设置 `DIDA365_TOKEN` 后 `loadOpenapiToken()` 返回环境值且 `credentialSource('openapi') === 'env'`；`redact({ Authorization: 'Bearer x', Cookie: 't=y', nested: { csrf: 'z' } })` 三者都变成 `'[REDACTED]'`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — `paths.ts` 用 `os.homedir()` + `path.join`；`store.ts` 写文件用 `fs.writeFile(..., { mode: 0o600 })` 并在已存在时 `chmod 0o600`；`redact.ts` 递归遍历，命中 `authorization`、`cookie`、`x-csrftoken`、`t`、`_csrf_token`、`csrfToken`、`device` 的键替换为 `'[REDACTED]'`。

- [ ] **Step 4: 运行确认通过** — `npx vitest run tests/config tests/cli/redact.test.ts`。

- [ ] **Step 5: 提交** — `git add src/config src/cli/redact.ts tests && git commit -m "feat: credential store with 0600 perms and redaction"`

---

### Task 3: 双通道 HTTP 客户端

**Files:**
- Create: `src/http/types.ts`, `src/http/fetch-transport.ts`, `src/http/openapi-client.ts`, `src/http/web-client.ts`
- Create: `tests/http/channel-guard.test.ts`

**Interfaces:**
- Produces: `RequestSpec { method; path; query?; body? }`、`Transport { send(spec): Promise<{ status: number; data: unknown }> }`、`OpenApiClient(token, transport?)`、`WebClient(creds, transport?)`，两者都有 `request<T>(spec: RequestSpec): Promise<T>`

- [ ] **Step 1: 写失败测试** — 用 spy transport 记录 headers：
  - `OpenApiClient('tok').request({method:'GET', path:'/project'})` 只出现 `Authorization: Bearer tok`，不出现 `Cookie`。
  - `WebClient({t:'a',csrfToken:'b',device:'c'}).request({method:'GET', path:'/batch/check/0'})` 出现 `Cookie: t=a; _csrf_token=b`、`X-Csrftoken: b`、`x-device: c`，不出现 `Authorization`。
  - `OpenApiClient('tok').request({method:'GET', path:'/api/v2/tag'})` 抛 `ErrorCode AUTH`。
  - `WebClient(creds).request({method:'GET', path:'/open/v1/project'})` 抛 `ErrorCode AUTH`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — 两个类各自硬编码 baseURL（`https://api.dida365.com/open/v1`、`https://api.dida365.com/api/v2`），构造后不可变；`fetch-transport.ts` 用原生 fetch，超时 30s；非 2xx 抛 `API` 错误并脱敏响应体；429 最多重试 3 次、指数退避 1s/2s/4s，仅 GET 自动重试。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git add src/http tests/http && git commit -m "feat: isolated openapi and web clients with channel guard"`

---

### Task 4: auth 命令

**Files:**
- Create: `src/commands/auth.ts`, `tests/commands/auth.test.ts`

**Interfaces:**
- Consumes: Task 2 的 store 与 `credentialSource`
- Produces: `registerAuth(program, deps)`；`deps.stdin: () => Promise<string>`

- [ ] **Step 1: 写失败测试** — `odida auth token --token-stdin` 从注入的 stdin 读取并保存；`odida auth status --json` 输出 `{ok:true,data:{openapi:'file',web:'none'}}` 且不含 token；`odida auth logout` 后 source 变 `none`；`auth web --token-stdin` 接收 JSON `{"t":"a","csrfToken":"b","device":"c"}`，缺字段时报 `USAGE`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — `auth token`、`auth web`、`auth status`、`auth logout`；所有读取 stdin 的命令拒绝 TTY 交互以外的空输入；输出永不含凭据片段。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: auth commands for api token and web cookie trio"`

---

### Task 5: Inbox 发现与清单读取

**Files:**
- Create: `src/domains/inbox.ts`, `src/domains/project.ts`, `src/commands/project.ts`
- Create: `tests/domains/inbox.test.ts`, `tests/commands/project.test.ts`

**Interfaces:**
- Produces: `resolveInboxId(client): Promise<string>`（依次尝试 `GET /project/inbox/data`、`GET /project/inbox0/data`、env `DIDA_INBOX_ID`）、`listProjectsWithInbox(client): Promise<Project[]>`、`buildProjectGet(id) / buildProjectData(id)`

- [ ] **Step 1: 写失败测试** — mock transport 返回 404、404、成功三种情况；`listProjectsWithInbox` 在 `GET /project` 结果中追加 inbox 条目；`odida project list --json` 的 meta 含 `inboxId`；`odida inbox tasks --json` 调用 inbox data 端点。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — `resolveInboxId` 结果缓存到进程内；`project list/get/data` 命令；`inbox tasks` 命令；所有全局查询复用 `listProjectsWithInbox`。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: inbox discovery and project reads"`

---

### Task 6: 任务读取命令

**Files:**
- Create: `src/domains/task.ts`, `src/commands/task.ts`
- Create: `tests/domains/task-read.test.ts`, `tests/commands/task-read.test.ts`

**Interfaces:**
- Produces: `buildTaskGet(projectId, taskId)`、`buildTaskSearch({keywords, projectIds, startDate, endDate})`、`buildTaskFilter(filter)`、`buildTaskCompleted({from, to, projectIds})`、`buildProjectTasks(projectId)`；`listAllTasks(client): Promise<Task[]>`（遍历项目 + inbox）

- [ ] **Step 1: 写失败测试** — 断言每个 builder 的 method/path/body；`task get` 输出字段裁剪含 `id/title/projectId/status/dueDate/tags`；`listAllTasks` 合并 inbox 且去重；日期参数非法时报 `USAGE`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — 读取命令；`--json` 与人类表格两种输出；分页参数透传。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: task read commands"`

---

### Task 7: 任务写入与读回验证

**Files:**
- Modify: `src/domains/task.ts`, `src/commands/task.ts`
- Create: `src/http/verify.ts`
- Create: `tests/domains/task-write.test.ts`, `tests/commands/task-write.test.ts`

**Interfaces:**
- Produces: `buildTaskCreate(input)`、`buildTaskUpdate(input)`、`buildTaskComplete(projectId, taskId)`、`buildTaskAbandon(taskId)`、`buildTaskMove(input)`、`buildTaskAssign/unassign(input)`、`verifyTaskFields(client, projectId, taskId, expected): Promise<void>`、`assertProjectExists(client, projectId): Promise<void>`

- [ ] **Step 1: 写失败测试** — `buildTaskCreate` 输出 `POST /task` 且 body 含 `title/projectId`；`task create --dry-run` 不调用 transport；缺 `--yes` 的 `task complete` 不是破坏性操作可执行；`task abandon` body `{id, projectId, status:-1}`；更新重复任务时先 `GET` 再合并 `repeatFlag`；无效 projectId 在发送前报 `USAGE`；创建后回读 `projectId` 不一致时报 `API`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — 写命令统一走 `executeOrDryRun(spec, opts)`；`assertProjectExists` 使用 Task 5 的项目集合；读回失败信息包含期望值与实际值（脱敏后）。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: task write commands with dry-run and readback"`

---

### Task 8: 删除语义与回收站

**Files:**
- Modify: `src/domains/task.ts`, `src/commands/task.ts`
- Create: `src/domains/trash.ts`, `src/commands/trash.ts`
- Create: `tests/commands/task-delete.test.ts`, `tests/domains/trash.test.ts`

**Interfaces:**
- Produces: `buildTaskDelete(projectId, taskId)`、`buildTrashList(cursor?)`、`TaskDeleteResult { removed: boolean; note: string }`

- [ ] **Step 1: 写失败测试** — `task delete` 在无 `--yes` 时抛 `CONFIRMATION`；`--yes` 后调用 DELETE 并回读，任务仍存在时输出 `removed:false` 与「服务端未真正移除」提示；`trash list` 构造 `GET /project/all/trash/page`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — 删除后读回同 ID；结果写入 JSON `data.removed`；文档与 `--help` 明确 `abandon` 是推荐路径。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: task delete semantics and trash listing"`

---

### Task 9: 标签命令

**Files:**
- Create: `src/domains/tag.ts`, `src/commands/tag.ts`
- Create: `tests/domains/tag.test.ts`, `tests/commands/tag.test.ts`

**Interfaces:**
- Produces: `validateTagName(name): void`、`buildTagList()`、`buildTagCreate({name,label,color?})`、`buildTagUpdate(input)`、`buildTagRename(oldName,newName,scope)`、`buildTagDelete(name,scope)`、`buildTagMerge(from,to)`、`tagDeleteWarning(name,scope): string`

- [ ] **Step 1: 写失败测试** — 名称含空格/`#`/`/` 抛 `USAGE`；`name` 小写、`label` 保留大小写且校验一致；`scope=0` 的警告含「标签库删除」与「全部可访问任务」，`scope=1` 含「保留标签记录」与「非共享」；`tag delete` 无 `--yes` 抛 `CONFIRMATION`；merge 走 `PUT /tag/merge`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — 五个官方命令 + `tag merge` 私有命令；merge 后读回标签列表确认源标签状态。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: tag commands with scope-aware confirmation"`

---

### Task 10: 评论命令

**Files:**
- Create: `src/domains/comment.ts`, `src/commands/comment.ts`
- Create: `tests/domains/comment.test.ts`

**Interfaces:**
- Produces: `buildCommentList(projectId,taskId)`、`buildCommentAdd(projectId,taskId,content)`、`buildCommentDelete(projectId,taskId,commentId)`、`buildCommentUpdate(projectId,taskId,commentId,content)`

- [ ] **Step 1: 写失败测试** — 三个官方端点路径与私有 `PUT` 路径；`comment add` 空内容抛 `USAGE`；`comment delete` 无 `--yes` 抛 `CONFIRMATION`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — 官方命令走 OpenApiClient，`comment update` 走 WebClient；更新前先读原评论合并。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: comment commands including private update"`

---

### Task 11: 清单分组、看板列与 inAll

**Files:**
- Modify: `src/domains/project.ts`, `src/commands/project.ts`
- Create: `tests/domains/project-structure.test.ts`

**Interfaces:**
- Produces: `buildProjectGroupList/Create/Update/Delete`、`buildColumnList/Create/Update`、`buildProjectInAll(projectId, inAll, fullProfile)`

- [ ] **Step 1: 写失败测试** — 每个 builder 的 method/path/body；`project in-all` 必须传完整原对象（mock 返回 profile，断言 body 含原有字段且 `inAll:false`）；缺 `--yes` 抛 `CONFIRMATION`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — group/column 走官方；`in-all` 走 Web API，先 `GET /api/v2/batch/check/0` 取 `projectProfiles` 再覆盖。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: project groups, columns and inAll toggle"`

---

### Task 12: 习惯、专注、日历、倒数日、偏好

**Files:**
- Create: `src/domains/habit.ts`, `src/domains/focus.ts`, `src/domains/calendar.ts`, `src/domains/countdown.ts`, `src/domains/preference.ts`
- Create: `src/commands/habit.ts`, `focus.ts`, `calendar.ts`, `countdown.ts`, `preference.ts`
- Create: `tests/domains/ancillary.test.ts`

**Interfaces:**
- Produces: 每个资源一个 `buildXxx()` 集合与命令注册函数；`habit checkin` 校验 `stamp` 为 `YYYYMMDD`；`focus list` 范围不超过 30 天。

- [ ] **Step 1: 写失败测试** — 每个端点路径；日期范围校验；`focus delete` 无 `--yes` 抛 `CONFIRMATION`。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — 按官方 CLI 命令面对齐。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: habit, focus, calendar, countdown, preference commands"`

---

### Task 13: 私有扩展命令

**Files:**
- Create: `src/domains/smart-list.ts`, `closed.ts`, `stats.ts`, `settings.ts`
- Create: `src/commands/smart-list.ts`, `closed.ts`, `stats.ts`, `settings.ts`
- Create: `tests/domains/private-ext.test.ts`

**Interfaces:**
- Produces: `buildSmartListSync()`（`GET /batch/check/0`）、`buildSmartListWrite(op)`（`POST /batch/filter`）、`buildClosedList(projectIds,from,to,status)`、`buildStatsGeneral()`、`buildSettingsGet()`

- [ ] **Step 1: 写失败测试** — 智能清单读写路径；`rule` 必须是字符串且可 JSON 解析；`closed` 的 `from/to` 必须是完整日期时间（仅日期抛 `USAGE`）；`settings get` 只读。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — 全部走 WebClient；写操作 `--dry-run` 与 `--yes`。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: private smart list, closed, stats and settings"`

---

### Task 14: 批量编排

**Files:**
- Create: `src/domains/batch.ts`, `src/commands/batch.ts`
- Create: `tests/domains/batch.test.ts`

**Interfaces:**
- Produces: `runBatch(items, fn, {limit, concurrency}): Promise<BatchResult[]>`；`BatchResult { index; ok; data?; error? }`

- [ ] **Step 1: 写失败测试** — 超过 `limit` 抛 `USAGE`；单条失败不中断后续；结果按输入顺序返回；`--dry-run` 只打印每条请求。

- [ ] **Step 2: 运行确认失败**。

- [ ] **Step 3: 实现** — 串行执行（默认并发 1，间隔 300ms），逐条读回；只调用官方单条端点，不改走 `/api/v2/batch/*`。

- [ ] **Step 4: 运行确认通过**。

- [ ] **Step 5: 提交** — `git commit -m "feat: batch orchestration over official endpoints"`

---

### Task 15: Skill、README 与发布准备

**Files:**
- Create: `skills/open-dida-cli/SKILL.md`
- Create: `README.md`, `LICENSE`, `.github/workflows/ci.yml`
- Modify: `package.json`（`files`、`bin`、`engines`）

**Interfaces:**
- Produces: skill 文档；发布包

- [ ] **Step 1: 写 skill** — frontmatter `name: open-dida-cli`；触发词：滴答、dida、任务、清单、标签、智能清单、回收站；内容含：通道选择表、`--dry-run`/`--yes` 规则、标签删除 scope 说明、Inbox 注意、删除语义（abandon vs delete）、错误处理（429、AUTH、CONFIRMATION）。

- [ ] **Step 2: 交叉验证** — 逐条对照 `odida --help` 与各子命令 `--help`，确保 skill 里出现的命令与参数全部存在；删掉无法验证的示例。

- [ ] **Step 3: README** — 安装、认证、命令总览、官方 API 与私有 API 的稳定性差异、安全说明、贡献指南。

- [ ] **Step 4: CI** — Node 20/22 上 `npm ci && npm run build && npm test`。

- [ ] **Step 5: 提交** — `git commit -m "docs: skill, README and release packaging"`

---

## Self-Review

- **Spec coverage:** 意图/目标 → Task 1-15；通道隔离 → Task 3；认证 → Task 2/4；Inbox → Task 5；删除语义 → Task 8；标签 scope → Task 9；私有扩展 → Task 13；批量编排 → Task 14；skill → Task 15；发布边界 → Task 15；验收项 1-9 分别落在 Task 15（1,8）、Task 3（4）、Task 5（5）、Task 8（6）、Task 9（7）。
- **未覆盖的 spec 项:** 「实施前需实测的未知项」中的 trash 恢复、comment update 请求体、closed status 取值，分别落在 Task 8、Task 10、Task 13 的测试与实现步骤里；OAuth 不实现，无任务。
- **类型一致性:** `RequestSpec`、`Transport`、`ErrorCode`、`Task`、`Project`、`WebCredentials` 在各任务引用一致。
- **比例:** 计划长度与 spec 相当；代码块仅保留测试断言与签名。
