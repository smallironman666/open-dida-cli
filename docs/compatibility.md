# 官方 CLI 命令覆盖

对照对象是 `dida` 的公开命令面：`@suibiji/dida-cli` 0.1.16 的 README 命令清单与端点映射表。本文件只列命令级覆盖情况，参数差异见各命令的 `--help`。

## 与官方命令对齐

| 官方命令族 | odida | 通道 |
|---|---|---|
| `auth logout` / `auth status` / `auth token` | `auth logout` / `auth status` / `auth token` | 本地凭据 |
| `project list/get/data/members/create/update/delete` | 同名 | 官方 OpenAPI |
| `project group list/create/update/delete` | 同名 | 官方 OpenAPI |
| `project column list/create/update` | 同名 | 官方 OpenAPI |
| `task get/create/update/complete/complete-batch/delete/abandon/move/assign/unassign` | 同名 | 官方 OpenAPI |
| `task completed/filter/search` | 同名 | 官方 OpenAPI |
| `task comment list/add/delete` | 同名 | 官方 OpenAPI |
| `task comment update` | 同名 | 私有 Web API |
| `tag list/create/update/rename/delete` | 同名 | 官方 OpenAPI |
| `habit get/list/section list/create/update/checkin/checkins` | 同名 | 官方 OpenAPI |
| `focus get/list/create/update/delete` | 同名 | 官方 OpenAPI |
| `calendar account list` / `calendar event query` | 同名 | 官方 OpenAPI |
| `countdown list` | 同名 | 官方 OpenAPI |
| `preference get` | 同名 | 官方 OpenAPI |

## 官方有、本项目暂缓

| 命令 | 原因 |
|---|---|
| `auth login` | 走官方 OAuth 应用，需要复用官方 `client_id` 与回调地址；本项目只支持 API token 与 web 会话，见设计说明「认证设计」 |

## 本项目额外提供

| 命令 | 通道 | 说明 |
|---|---|---|
| `auth web` | 本地凭据 | 写入私有通道的 cookie 三件套 |
| `inbox tasks` | 官方 OpenAPI | 直接读收件箱；`project list` 的 `meta.inboxId` 同样可用 |
| `project in-all` | 私有 Web API | 清单是否进入「今天/全部」汇总 |
| `tag merge` | 私有 Web API | 把一个标签合并进另一个；需要 `--yes` |
| `trash list` | 私有 Web API | 回收站列表 |
| `closed list` | 私有 Web API | 单个项目在时间区间内的已完成任务历史（服务端返回 status=2，不接受 status 过滤） |
| `smart-list list/create/update/delete` | 私有 Web API | 智能清单；写入的 `rule` 是 JSON 字符串 |
| `stats general` / `settings get` | 私有 Web API | 统计与设置读取 |
| `batch create` | CLI 层编排 | 从 JSON 文件批量创建任务，逐条读回；不调用 `/api/v2/batch/*` |

## 参数层面的已知差异

- 官方 `task complete-batch` 在存在未完成项时以退出码 1 结束；odida 按自身的错误码契约返回 0，未完成项体现在结果的 `failed` 计数里。
- 官方 `task search` 接受位置参数关键词；odida 同样接受，并额外支持 `--projects`、`--tags` 过滤。
- odida 的所有命令都输出 JSON 信封；官方 CLI 有普通与 `--json` 两种形态。
