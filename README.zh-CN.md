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

面向 agent 的滴答清单（Dida365 / TickTick）命令行工具。官方 OpenAPI 与私有 Web API 分成两条独立通道，凭据互不混用。

## 环境要求

- Node.js 20 或更高版本
- 一个滴答清单账号，以及 OpenAPI token 或 web 会话（二者之一）

## 安装

```bash
npm install -g open-dida-cli
```

`opendida` 与 `open-dida` 指向同一个可执行文件。

包页面与版本历史：[npmjs.com/package/open-dida-cli](https://www.npmjs.com/package/open-dida-cli?activeTab=versions)

## 认证

官方通道（任务、清单、标签、评论、习惯、专注、日历、倒数日、偏好）：

```bash
printf '%s' "$DIDA365_TOKEN" | opendida auth token --token-stdin
```

私有 web 通道（智能清单、回收站、按项目的完成历史、统计、设置、标签合并、评论更新、`project in-all`）：

```bash
printf '%s' '{"t":"...","csrfToken":"...","device":"..."}' | opendida auth web --token-stdin
```

`auth status` 只报告两条通道是否已配置，不打印任何凭据。环境变量优先于文件：`DIDA365_TOKEN`、`DIDA_WEB_COOKIE_T`、`DIDA_WEB_CSRF_TOKEN`、`DIDA_WEB_DEVICE`。

## 命令总览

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

各命令的完整参数用 `opendida <command> --help` 查看。每次调用输出一个稳定的 JSON 信封；`--json` 可以显式指定。写命令支持 `--dry-run`；破坏性命令与批量命令需要 `--yes`。`--debug` 会为每次调用向 stderr 写一行脱敏后的请求。

## 命令覆盖对照

与官方 CLI 的逐命令对照见 [`docs/compatibility.md`](docs/compatibility.md)。

## Inbox 与清单校验

`GET /project` 的返回不包含 Inbox。`project list` 会把它追加进列表，并把 id 放在 `meta.inboxId`。创建任务前会先校验目标清单存在，无效 id 不会静默落到 Inbox。

## 删除语义

`task abandon` 把 `status` 设为 `-1`，是隐藏任务的推荐方式。`task delete` 调用官方删除接口后会读回任务；任务仍可读时返回 `removed: false` 并提示改用 `abandon`。`trash list` 只读。

## 官方 API 与私有 API

官方 `/open/v1` 通道有文档、相对稳定。私有 `/api/v2` 通道没有版本约定，可能随时变化；依赖它的命令在 help 与 skill 里标注为私有。两类请求由独立客户端发出，私有通道从不复用 OpenAPI 凭据。

## 安全

- 凭据只从专用环境变量或 stdin 读取，不接受命令行参数传入。
- 落盘的凭据文件权限为 `0600`。
- 错误信息、debug 输出与 JSON 信封里的凭据值一律脱敏。
- 官方通道从不发送 cookie；私有通道从不发送 `Authorization` 头。

## 开发

```bash
npm ci
npm run typecheck
npm test
npm run build
```

测试只用合成数据与注入的 transport，不访问网络。

## 许可证

MIT