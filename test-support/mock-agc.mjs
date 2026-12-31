// A local stand-in for the AGC API: records every request and answers from
// per-test routes. Tests never reach Huawei and use a throwaway key.
import { execFile } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../packages/cli/dist/index.js', import.meta.url));

export const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
export const credentials = { key_id: 'test-key', sub_account: 'test-account', private_key: privateKey };

/**
 * Start a mock. `routes` maps `"METHOD /path"` (without `/api`) to a response
 * object or `(call, mock) => response`. Unlisted calls succeed with `ret.code` 0.
 */
export async function mockAgc(t, routes = {}) {
  const calls = [];
  const dir = mkdtempSync(join(tmpdir(), 'agc-test-'));
  const mock = { calls, dir, routes };

  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const url = new URL(req.url, 'http://mock');
      const raw = Buffer.concat(chunks).toString();
      const json = req.headers['content-type']?.includes('json') && raw;
      const call = {
        op: `${req.method} ${url.pathname.replace(/^\/api/, '')}`,
        query: Object.fromEntries(url.searchParams),
        appId: req.headers.appid,
        headers: req.headers,
        body: json ? JSON.parse(raw) : raw || undefined,
      };
      calls.push(call);
      const route = mock.routes[call.op];
      const reply = (typeof route === 'function' ? route(call, mock) : route) ?? { ret: { code: 0, msg: 'success' } };
      res.statusCode = reply.httpStatus ?? 200;
      res.end(JSON.stringify(reply));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  mock.url = `http://127.0.0.1:${server.address().port}`;

  mock.file = (name, content) => {
    const path = join(dir, name);
    writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
    return path;
  };
  const key = mock.file('key.private.json', credentials);

  /** Run the built CLI against this mock, isolated from the caller's own AGC setup. */
  mock.agc = (...args) =>
    new Promise((resolve) => {
      const env = { PATH: process.env.PATH, HOME: dir, TZ: 'Asia/Shanghai', NO_COLOR: '1' };
      const child = execFile(process.execPath, [CLI, '-c', key, '-s', mock.url, ...args], { cwd: dir, env }, (err, stdout, stderr) =>
        resolve({ code: err ? err.code : 0, stdout, stderr }),
      );
      child.stdin.end();
    });

  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });
  return mock;
}

/** Calls as `"METHOD /path"` strings, in order. */
export const ops = (mock) => mock.calls.map((c) => c.op);
