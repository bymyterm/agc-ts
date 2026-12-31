# agc-ts

[English](README.en.md) | 简体中文

面向 **AppGallery Connect（AGC）API** 的 Node.js + TypeScript SDK 与 CLI，使用**服务账号（Service Account）**认证。

本仓库是一个 pnpm workspace，包含两个包：

| 包 | 说明 |
| --- | --- |
| [`@byterm/agc-sdk`](packages/sdk) | 类型化的 API 客户端（认证、HTTP、资源封装） |
| [`@byterm/agc-cli`](packages/cli) | 带格式化输出的 `agc` 命令行工具 |

文档：**[CLI 参考](packages/cli/README.md)** · **[工作流](WORKFLOWS.md)**（release / test）· **[发布流程](RELEASING.md)**。

## 环境要求

- Node.js >= 18（使用内置 `fetch` 与 WebCrypto）
- pnpm

## 安装与构建

```bash
pnpm install
pnpm build          # 先构建 @byterm/agc-sdk，再构建 @byterm/agc-cli
```

## 认证（服务账号 + PMS 的 API Client）

1. 在 AGC → **用户和权限 → API 密钥 → Connect API → 服务账号** 中，
   创建**开发者级别**的服务账号，并下载 `*.private.json` 凭据文件。
2. 将 SDK/CLI 指向该文件。

SDK 使用 `key_id`、`sub_account` 和 `private_key` 签名一个 **PS256 JWT**
（`RSASSA-PSS`，SHA-256），并直接作为 `Authorization: Bearer <jwt>` 发送。
Token 会自动缓存和刷新（有效期 1 小时，提前约 5 分钟刷新）。服务账号认证
**没有**单独的换 token 步骤。

**PMS 接口例外**：PMS 网关拒绝服务账号 JWT（401 `client token auth failed`），
必须用 **API Client**（OAuth2 `client_credentials` 换 token）。在 AGC →
**用户和权限 → API 密钥 → Connect API → API 客户端** 创建。两个硬性要求：
必须是**团队级**（项目 = N/A，项目级凭据每个 PMS 调用都会 403），角色必须是
**管理员**。SDK 侧用 `new AgcClient({ credentials, apiClient })` 或
`AgcClient.fromApiClientFile(path)`；CLI 按
`--api-client` → `$AGC_API_CLIENT` → `./api-client.json` → `~/.agc/api-client.json`
解析。

> 请妥善保管凭据文件。workspace 的 `.gitignore` 已排除
> `*.private.json`、`agc-credentials.json`、`api-client.json` 和 `.agc/`。

## CLI

```bash
# 执行 `pnpm build` 后，可通过 node 运行…
node packages/cli/dist/index.js --help
# …或全局 link
pnpm --filter @byterm/agc-cli exec npm link   # 之后可直接使用 `agc`
```

凭据按以下顺序解析：

1. `--credentials <path>`
2. `$AGC_CREDENTIALS`
3. `./agc-credentials.json`
4. `~/.agc/credentials.json`

全局参数：`--site CN|DE|SG|RU`（或显式指定 base URL）、`--json`（JSON 输出）、
`--no-mask`（关闭敏感信息脱敏——默认开启）、`--verbose`（打印请求日志）、
`--timeout <秒>`。

> 敏感值（token、私钥、开发者邮箱/电话/姓名、签名 URL 等）在所有 CLI 输出中
> **默认脱敏**。`appId`、`versionId` 等标识符不脱敏。需要原始数据时请使用
> `--no-mask`。

**完整命令参考：[`packages/cli/README.md`](packages/cli/README.md)**
—— 包含每条命令的选项、输出模式、退出码，以及脚本/Agent 用法。

### 示例

```bash
agc auth whoami
agc auth token                                   # 打印一个 bearer JWT

agc app info 1234567890 --lang zh-CN             # 查询应用信息（格式化输出）
agc app appid com.example.app                    # 包名 → appId
agc app versions --app-id 1234567890 --state 1

# 工作流（默认只做准备；加 --submit 才会送审）
agc release create 1234567890 ./app.app          # 上传 → 绑定 → 等待编译
agc release create 1234567890 ./app.app --submit --release-time 2026-08-01T00:00:00+0800
agc test create 1234567890 ./app.app --desc beta --submit

# …或在 .agc/release.ts 中定义一次发布流程，然后运行：
agc release run --submit                          # 见 WORKFLOWS.md

# …或执行单个步骤
agc upload 1234567890 ./app.app                  # → 打印 objectId
agc app update-package 1234567890 -d '{"fileName":"app.app","objectId":"CN/..."}'
agc app compile-status 1234567890 10004151
agc app submit 1234567890 --release-time 2026-01-01T00:00:00+0800
agc app cancel-review 1234567890 155236000

agc device list --name test
agc create-appid --project-id 10059 --name "My App" --package-name com.example.app

agc report crash 1234567890 --start 2026-01-01 --end 2026-01-08 --json
```

请求体复杂的接口均支持用 `-d/--data` 传入内联 JSON、`@file.json`，或用 `-`
从 stdin 读取 JSON。脚本场景请配合 `--json` 获取原始 API 响应。

## SDK

```ts
import { AgcClient } from '@byterm/agc-sdk';

const agc = AgcClient.fromFile('./my-key.private.json', { site: 'CN' });

const res = await agc.publishing.getAppInfo({ appId: '1234567890', lang: 'zh-CN' });
console.log(res.appInfo?.versionNumber);

// 上传软件包并绑定
const { objectId } = await agc.upload.uploadFile({ appId: '1234567890', filePath: './app.app' });
await agc.publishing.updatePackageInfo('1234567890', { fileName: 'app.app', objectId });
await agc.publishing.submitPublish({ appId: '1234567890' });
```

错误是类型化的：`AgcCredentialsError`、`AgcHttpError`（传输层/非 2xx）、
`AgcApiError`（2xx 但 `ret.code` 非 0）。客户端会自动检查 `ret` 信封，
业务失败时抛出 `AgcApiError`。

### 资源覆盖

`agc.publishing`、`agc.provisioning`、`agc.testing`、`agc.reports`、
`agc.comments`、`agc.upload`、`agc.domain`、`agc.pms` —— 覆盖 Publishing、Provisioning、Testing、
Reports、Comments（评论与评分）、Upload Management、Domain Management 与 PMS（数字商品管理）各 API 分组。方法名与 AGC
接口一一对应（见 [`packages/sdk/src/resources`](packages/sdk/src/resources)
中的各个资源）。尚未封装的接口可直接使用底层客户端：`agc.http.get(...)` /
`.post(...)` 等，同样会自动附加认证并检查 `ret`。

PMS（`agc.pms`）与其他分组不同：它**只接受 API Client 认证**（Service Account
JWT 会被网关以 401 `client token auth failed` 拒绝）——通过
`AgcClient` 的 `apiClient` 选项（或 `AgcClient.fromApiClientFile`）传入 API Client
凭据，SDK 自动做 `client_credentials` token 交换（约 48h 有效期，提前 5 分钟刷新），
请求携带 `Authorization: Bearer <access_token>` + `client_id` + `appId` 头。API Client
必须是**团队级（项目 = N/A）**且角色为**管理员**——项目级凭据每个调用都会 403。
响应信封是 `{ error: { errorCode, errorMsg } }` 而非 `ret`（`errorCode` 非 0 抛
`AgcApiError`，含批量接口的 `-2` 部分成功，逐项明细在 `err.response` 上）。

## 区域站点

| 站点 | 域名 |
| --- | --- |
| CN | `connect-api.cloud.huawei.com` |
| DE | `connect-api-dre.cloud.huawei.com` |
| SG | `connect-api-dra.cloud.huawei.com` |
| RU | `connect-api-drru.cloud.huawei.com` |

域名必须与项目配置的数据处理位置一致。

## 开发

```bash
pnpm --filter @byterm/agc-sdk build      # 编译 SDK
pnpm --filter @byterm/agc-cli dev        # 通过 ts-node 运行 CLI（例如追加：-c key.json auth whoami）
pnpm -r typecheck                 # 对两个包做类型检查
pnpm test                         # 构建并运行测试（使用本地模拟服务器，不会访问 AGC）
```

## 发布

两个包以**锁步**方式（相同版本、同时发布）发布到 npm，均为 `byterm` org 下的
public scoped 包。用 `pnpm version:set <semver>` 更新版本号，用 `pnpm release` 发布。完整
流程见 **[RELEASING.md](RELEASING.md)** —— 注意必须使用 **pnpm 而非
`npm publish`**（只有 pnpm 会把 `workspace:^` 链接改写为真实版本范围）。
