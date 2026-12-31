# agc-ts

English | [简体中文](README.md)

A Node.js + TypeScript SDK and CLI for the **AppGallery Connect (AGC) API**, using
**Service Account** authentication.

This is a pnpm workspace with two packages:

| Package | Description |
| --- | --- |
| [`@byterm/agc-sdk`](packages/sdk) | Typed API client (auth, HTTP, resources) |
| [`@byterm/agc-cli`](packages/cli) | `agc` command-line tool with formatted output |

Docs: **[CLI reference](packages/cli/README.md)** ·
**[Workflows](WORKFLOWS.md)** (release / test) · **[Releasing](RELEASING.md)**.

## Requirements

- Node.js >= 18 (uses the built-in `fetch` and WebCrypto)
- pnpm

## Install & build

```bash
pnpm install
pnpm build          # builds @byterm/agc-sdk then @byterm/agc-cli
```

## Authentication (Service Account + API Client for PMS)

1. In AGC → **Users and permissions → API key → Connect API → Service Account**,
   create a **developer-level** Service Account and download the
   `*.private.json` credential file.
2. Point the SDK/CLI at that file.

The SDK signs a **PS256 JWT** (`RSASSA-PSS`, SHA-256) from `key_id`,
`sub_account` and `private_key`, and sends it directly as
`Authorization: Bearer <jwt>`. Tokens are cached and refreshed automatically
(1 h lifetime, refreshed ~5 min early). There is **no** separate token-exchange
step for Service Account auth.

**PMS is the exception**: the PMS gateway rejects Service Account JWTs
(401 `client token auth failed`) and requires an **API Client** (OAuth2
`client_credentials` token exchange, ~48 h tokens). Create one in AGC →
**Users and permissions → API key → Connect API → API Client**. Two hard
requirements: it must be **team-level (project = N/A)** — a project-scoped
client gets 403 on every PMS call — and its role must be **administrator**.
Pass it via `new AgcClient({ credentials, apiClient })` /
`AgcClient.fromApiClientFile(path)`; the CLI resolves `--api-client` →
`$AGC_API_CLIENT` → `./api-client.json` → `~/.agc/api-client.json`.

> Keep the credential file secret. The workspace `.gitignore` excludes
> `*.private.json`, `agc-credentials.json`, `api-client.json` and `.agc/`.

## CLI

```bash
# after `pnpm build`, run via node…
node packages/cli/dist/index.js --help
# …or link it globally
pnpm --filter @byterm/agc-cli exec npm link   # exposes `agc`
```

Credentials are resolved in this order:

1. `--credentials <path>`
2. `$AGC_CREDENTIALS`
3. `./agc-credentials.json`
4. `~/.agc/credentials.json`

Global flags: `--site CN|DE|SG|RU` (or an explicit base URL), `--json` (JSON
output), `--no-mask` (disable redaction of secrets/PII — on by default),
`--verbose` (log requests), `--timeout <seconds>`.

> Sensitive values (tokens, private keys, developer email/phone/name, signed
> URLs) are **redacted by default** in all CLI output. Identifiers like `appId`
> and `versionId` are not. Use `--no-mask` for the raw payload.

**Full command reference: [`packages/cli/README.md`](packages/cli/README.md)**
— every command, its options, output modes, exit codes, and scripting/agent
usage.

### Examples

```bash
agc auth whoami
agc auth token                                   # print a bearer JWT

agc app info 1234567890 --lang zh-CN             # query app info (formatted)
agc app appid com.example.app                    # package name → appId
agc app versions --app-id 1234567890 --state 1

# Workflows (prepare by default; add --submit to send to review)
agc release create 1234567890 ./app.app          # upload → bind → wait for compile
agc release create 1234567890 ./app.app --submit --release-time 2026-08-01T00:00:00+0800
agc test create 1234567890 ./app.app --desc beta --submit

# …or define the release once in a typed .agc/release.ts and run it:
agc release run --submit                          # see WORKFLOWS.md

# …or the individual steps
agc upload 1234567890 ./app.app                  # → prints objectId
agc app update-package 1234567890 -d '{"fileName":"app.app","objectId":"CN/..."}'
agc app compile-status 1234567890 10004151
agc app submit 1234567890 --release-time 2026-01-01T00:00:00+0800
agc app cancel-review 1234567890 155236000

agc device list --name test
agc create-appid --project-id 10059 --name "My App" --package-name com.example.app

agc report crash 1234567890 --start 2026-01-01 --end 2026-01-08 --json
```

Any endpoint whose body is complex accepts `-d/--data` as inline JSON,
`@file.json`, or `-` to read JSON from stdin. Use `--json` to get the raw API
response for scripting.

## SDK

```ts
import { AgcClient } from '@byterm/agc-sdk';

const agc = AgcClient.fromFile('./my-key.private.json', { site: 'CN' });

const res = await agc.publishing.getAppInfo({ appId: '1234567890', lang: 'zh-CN' });
console.log(res.appInfo?.versionNumber);

// Upload a package and bind it
const { objectId } = await agc.upload.uploadFile({ appId: '1234567890', filePath: './app.app' });
await agc.publishing.updatePackageInfo('1234567890', { fileName: 'app.app', objectId });
await agc.publishing.submitPublish({ appId: '1234567890' });
```

Errors are typed: `AgcCredentialsError`, `AgcHttpError` (transport/non-2xx),
`AgcApiError` (2xx with non-zero `ret.code`). The client automatically checks
the `ret` envelope and throws `AgcApiError` on business failures.

### Resource coverage

`agc.publishing`, `agc.provisioning`, `agc.testing`, `agc.reports`,
`agc.comments`, `agc.upload`, `agc.domain`, `agc.pms` — covering the Publishing, Provisioning, Testing,
Reports, Comments (reviews & ratings), Upload Management, Domain Management and PMS (digital product
management) API groups. Method names map
1:1 to AGC endpoints (see each resource in [`packages/sdk/src/resources`](packages/sdk/src/resources)).
For anything not yet wrapped, drop to the raw client: `agc.http.get(...)` /
`.post(...)` etc., which still applies auth and the `ret` check.

PMS (`agc.pms`) differs: it **requires API Client auth** — the PMS gateway
rejects Service Account JWTs with 401, so pass API Client credentials via
`new AgcClient({ apiClient })` / `AgcClient.fromApiClientFile(...)` and the
SDK performs the `client_credentials` token exchange (~48 h tokens, refreshed
~5 min early), sending `Authorization: Bearer <access_token>` + `client_id` +
`appId` headers. The API Client must be **team-level (project = N/A)** with an
**administrator** role — a project-scoped client gets 403 on every call. The
response envelope is `{ error: { errorCode, errorMsg } }` instead of `ret`
(a non-zero `errorCode` throws `AgcApiError`, including `-2` "partial success"
on batch calls — the per-item details stay on `err.response`).

## Region sites

| Site | Domain |
| --- | --- |
| CN | `connect-api.cloud.huawei.com` |
| DE | `connect-api-dre.cloud.huawei.com` |
| SG | `connect-api-dra.cloud.huawei.com` |
| RU | `connect-api-drru.cloud.huawei.com` |

The domain must match the project's configured data-processing location.

## Development

```bash
pnpm --filter @byterm/agc-sdk build      # compile SDK
pnpm --filter @byterm/agc-cli dev        # run CLI via ts-node (e.g. append: -c key.json auth whoami)
pnpm -r typecheck                 # typecheck both packages
pnpm test                         # build and run the tests (against a local mock server, never AGC)
```

## Publishing

Both packages are published to npm **in lockstep** (same version, together) as
public scoped packages under the `byterm` org. Bump with
`pnpm version:set <semver>` and publish with
`pnpm release`. See **[RELEASING.md](RELEASING.md)** for the full flow — and note
you must publish with **pnpm, not `npm publish`** (only pnpm rewrites the
`workspace:^` link to a real range).
