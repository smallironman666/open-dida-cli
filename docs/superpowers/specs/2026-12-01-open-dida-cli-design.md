# open-dida-cli 设计说明

日期：2026-12-01
状态：待用户确认设计后进入实施

## 意图

建立一个可公开维护的 TypeScript 滴答清单 CLI，并配套一个 Claude Code skill。CLI 重新实现官方 npm 包公开呈现的命令与官方 OpenAPI 行为，同时补入官方 OpenAPI/MCP 尚未覆盖、且有明确实证的私有 Web API 能力。

## 用户目标

- 与官方 DIDA CLI 对齐核心命令族：`task`、`project`、`tag`、`habit`、`focus`、`calendar`、`countdown`、`preference`、`auth`。
- 官方 OpenAPI 与私有 Web API 用两个独立 HTTP 客户端，按 path 前缀强制隔离凭据。
- 补充官方通道确实缺少的能力：智能清单、回收站、放弃任务的关闭历史、统计、设置读取、评论更新、标签合并、清单 inAll 开关。
- 配套 skill 描述常见工作流、命令选择、干跑、写操作确认、读回验证及异常处理。

## 非目标

- 不复制官方 npm 包的编译产物或反编译代码。发行包是 MIT，但只含编译 JS 与无 `sourcesContent` 的 source map，没有源码仓库指针；本项目按公开命令、API 契约和可观察行为独立实现。
- 不实现 MCP server；官方 MCP 已可由 host 直接连接。
- 不默认批量更改、删除或迁移用户任务。
- 不把私有 API 描述成官方稳定契约。

## 方法

用户确认的 A 路线：TypeScript clean-room CLI + skill + 私有 API 扩展。

| 路线 | 内容 | 取舍 |
|---|---|---|
| A：TypeScript clean-room CLI + 私有扩展 + skill（已选） | 官方命令族重实现；OpenAPI 与 Web API 分通道；附 skill | 工作量大，换独立可维护的公开实现 |
| B：包装官方闭源发行包 | 依赖 `@suibiji/dida-cli`，只补 Web API | 快，但依赖闭源分发，扩展层不独立 |
| C：Go 单文件 CLI | 从零用 Go 实现 | 分发省事，与技术栈不一致 |

## 架构

1. **CLI 命令层**：TypeScript + Node.js，命令形态对齐官方 DIDA CLI，支持人类可读与稳定 JSON 输出。
2. **官方 API 客户端**：`https://api.dida365.com/open/v1`，只允许 `Authorization: Bearer`。覆盖任务、清单、文件夹、看板列、标签、评论（列/加/删）、批量完成、已完成历史、习惯、专注、日历、倒数日、偏好。
3. **私有 Web API 客户端**：`https://api.dida365.com/api/v2`，只允许 cookie 三件套（`t`、`_csrf_token`）+ `X-Csrftoken` + `x-device` + 浏览器 UA。两个客户端独立实例、独立模块，禁止复用或回退。
4. **Inbox 处理**：`GET /project` 不含 Inbox；全局查询与「今天/全部」流程显式合并 Inbox。
5. **Skill**：判断走哪条通道，指导命令、参数、干跑、授权、读回与错误边界。
6. **测试**：mock/fixture 测命令解析、请求形状、JSON 输出、scope、dry-run；只用合成数据与假凭据。

## 通道隔离（硬约束）

官方 OpenAPI 与私有 Web API 同主机 `api.dida365.com`，按域名限制凭据不可执行。在 HTTP 客户端层按 path 前缀硬编码：

| path 前缀 | 唯一允许的凭据 | 禁止出现 |
|---|---|---|
| `/open/v1/*` | `Authorization: Bearer` | Cookie、`X-Csrftoken`、`x-device` |
| `/api/v2/*` | Cookie `t` + `_csrf_token`、`X-Csrftoken`、`x-device`、UA | `Authorization` |

两条客户端分别构造请求；日志、异常、`--json`、`--debug` 对两类凭据一律脱敏。缺凭据时报明确错误，不回退到另一通道。

## 认证设计

### 官方通道

初版只支持 **API token**（网页版「设置 → 账户与安全 → API 口令」），通过 `odida auth token --token-stdin` 或环境变量 `DIDA365_TOKEN` 提供。

不采用 OAuth，原因：
- 官方 CLI 硬编码其 `client_id` 与 `localhost:8766` 回调；复用属于冒用官方 OAuth 应用。
- 自建 OAuth 需要先注册我们自己的应用，当前没有。
- 官方 OAuth 的 scope 固定为 `tasks:write tasks:read`，无法降权为只读；用读命令冒充只读权限是错误假设。

将来若做 OAuth，必须自注册 client、PKCE + state、回调绑定 `127.0.0.1`、token 文件 0600。初版**不提供**复用官方 OAuth 应用的 opt-in 模式（用户 2026-12-01 决定）。

### 私有通道

`odida auth web --token-stdin` 接收 `t`、`_csrf_token`、`x-device` 三件套，写 `~/.config/open-dida-cli/web.json`，权限 0600。缺失 csrf/device 时报配置错误，不当作 cookie 过期。

### 凭据存储与展示

- OpenAPI token 与 web cookie 分开存放，各自 0600。
- `auth status` 只输出「已登录 / 未登录」和来源（env / config），不打印 token 或 cookie 的任何片段。
- 禁止命令行明文传入凭据；帮助与错误信息不回显输入值。

## 命令范围

### 第一阶段：官方 OpenAPI 兼容（Bearer token）

- `auth`: token/status/logout（不含 OAuth）。
- `inbox`: 发现 Inbox projectId（`inbox{userId}`）并提供 `inbox tasks`。
- `task`: get/create/update/complete/complete-batch/delete/abandon/move/assign/unassign/completed/filter/search/comment(list/add/delete)。
- `project`: list/get/data/members/create/update/delete；子命令 `group`、`column`。
- `tag`: list/create/update/rename/delete（`scope` 0/1）。
- `habit`、`focus`、`calendar`、`countdown`、`preference`：按官方命令面提供兼容子命令。
- `batch`: 只做 CLI 层循环编排（限制条数、逐条校验、逐条读回），不默认改走 `/api/v2/batch/*`。

### 第二阶段：私有 Web API 扩展（cookie 三件套）

只收官方端点上确实没有的能力：

| 命令 | 端点 | 备注 |
|---|---|---|
| `smart-list list/create/update/delete` | 读 `GET /api/v2/batch/check/0` 的 `filters`；写 `POST /api/v2/batch/filter` | 顶层命令叫 `smart-list`，避免与 `task filter` 混淆；`rule` 是 JSON 字符串 |
| `trash list` | `GET /api/v2/project/all/trash/page?from=` | 只读；恢复能力先核实再决定 |
| `closed list` | `GET /api/v2/project/{ids}/closed?from=&to=&status=` | 只覆盖已放弃任务的关闭历史；已完成任务走官方 `/task/completed` |
| `stats general` | `GET /api/v2/statistics/general` | 只读 |
| `settings get` | `GET /api/v2/user/preferences/settings?includeWeb=true` | 只读；写设置不纳入初版 |
| `tag merge` | `PUT /api/v2/tag/merge` | 官方 CLI 无合并；合并后回读确认源标签是否仍存在 |
| `comment update` | `PUT /api/v2/project/{pid}/task/{tid}/comment/{cid}` | 官方 CLI 只有列/加/删 |
| `project in-all` | `POST /api/v2/batch/project`，传完整原对象改 `inAll` | 控制清单是否进入「今天/全部」聚合视图 |

每条私有命令实施前必须固定 method / path / body / 必需 header；拿不到端点的能力移出范围。

## 删除与状态语义（硬约束）

现有证据表明官方 `DELETE /open/v1/project/{pid}/task/{tid}` 返回 200 但任务仍可查到（假删），官方 MCP 的 `delete_task` 描述为移入垃圾箱。三者分开：

- `task abandon`：`POST /task/{id}` 带 `status=-1`，进入「已放弃」，默认的不可见化手段。
- `task delete`：调用官方 DELETE，实施时对目标账号实测；若仍是假删，输出明确标注「服务端未真正移除」，文档降级为不推荐。
- `trash list`：只列确实进入垃圾箱的对象；CLI 删除的任务能否出现在这里由实测决定。
- 状态复核：完成看 `completedTime`，不看 `modifiedTime` / `etag`。

## 标签删除的 scope 语义（硬约束）

`tag delete` 必须按 scope 分别提示，不统一说「真实删除」：

- `scope=0`（默认）：删除标签并从全部可访问任务移除 → 提示「标签库删除，影响所有可访问任务」。
- `scope=1`：保留标签记录，仅从非共享任务移除关联 → 提示「标签仍保留，仅清非共享任务关联」。
- `--yes` 的确认文案随 scope 变化；`--dry-run` 输出两种 scope 的差异。

## Inbox 与创建校验（硬约束）

- 所有全局任务查询、搜索、today 流程显式包含 Inbox。
- `task create` 前校验 projectId 存在于 `GET /project` 或 Inbox；不存在直接报错。
- 创建后回读 `projectId`、`parentId`、`tags` 并比对；服务端可能附标签、不回显 parentId，不一致就报错。

## 安全与写入约定

- 凭据只从专用环境变量或 stdin 读；不落 shell history。
- 全部写命令支持 `--dry-run`；删除、批量更新、标签删除需显式 `--yes`；输出受影响对象数量与名称。
- 成功响应不代表写入完成：可回读的对象必须读回比对。
- 429 有上限退避重试；非幂等动作不自动重放；未知 4xx/5xx 不盲重试。

## 公共发布边界

- 仓库公开；只含通用实现、脱敏样例、合成 fixture 和文档。
- 不上传 `.env`、真实 cookie/token、任务导出、个人路径、账户 ID、真实任务内容。
- 命名 `open-dida-cli`，MIT；README 说明官方 API 与非官方 Web API 的稳定性差异。
- npm 包名 `open-dida-cli` 2026-12-01 查询未占用。

## 验收

1. 官方命令覆盖表对照 `dida --help` 与全部子命令帮助，列出兼容/暂缓项；必须包含 inbox、comment、group、column、complete-batch、completed。
2. 私有命令每条有来源端点、请求 fixture、schema 与状态验证。
3. `--dry-run` 不发写请求；`--yes` 缺失时破坏性命令拒绝执行。
4. 泄漏测试：token/cookie/csrf 不出现在 stdout、stderr、debug log、异常；`/open/v1` 请求无 cookie，`/api/v2` 请求无 Authorization。
5. Inbox 覆盖测试：全局查询含 Inbox；无效 projectId 创建被拒或回读纠正。
6. 删除语义测试：abandon 后从默认视图消失；delete 行为按实测记录。
7. 标签 scope 测试：两种 scope 的确认文案与影响面提示不同。
8. Skill 只调用 CLI，示例与参数可通过 `--help` 验证。
9. 在个人 M1 Max 的独立仓库完成实现、测试与发布准备。

## 实施位置与前置

- 当前 `/Users/easonchan/MyProjects/open-dida-cli/.scratch/2026-12-01/` **只是临时评审稿**，实施前删除或迁移；公司 Mac 不存个人项目代码。
- 实施在个人 M1 Max 建仓。可用通路：`lan-devices` 的 `m1max`（局域网，当前 mDNS 解析失败）或 Tailscale `100.110.43.111`（当前数据面超时）。两条都不通时先修设备侧，不改到公司 Mac。
- 公司 Mac 不能直接 push GitHub，公开仓库流程也在 M1 上完成。

## 实施前需实测的未知项

- `task delete` 当前真实行为。
- 垃圾箱恢复能力与端点。
- `comment update` 的请求体。
- `closed` 的 status 取值。
- 官方 OAuth token（tasks scope）能否调用 habit/focus/calendar/countdown（若将来做 OAuth）。
