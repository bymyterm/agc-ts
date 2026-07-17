# Changelog

All notable changes to `@byterm/agc-sdk` and `@byterm/agc-cli`, which are
versioned in lockstep (one version covers both). Format follows
[Keep a Changelog](https://keepachangelog.com/); pre-1.0, minor bumps may
include breaking changes.

## [0.1.0] - 2026-07-17

First public release.

- `@byterm/agc-sdk`: typed AppGallery Connect API client with Service Account
  auth (PS256 JWT, automatic caching/refresh), covering the Publishing,
  Provisioning, Testing, Reports, Upload Management and Domain Management API
  groups.
- `@byterm/agc-cli`: `agc` command-line tool — formatted tables or
  single-document `--json` output, secret/PII masking on by default,
  config-file release/test workflows (`.agc/release.ts`, `.agc/test.ts`), and
  confirmation guards on destructive commands.
