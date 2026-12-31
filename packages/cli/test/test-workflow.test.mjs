import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { mockAgc, ops } from '../../../test-support/mock-agc.mjs';

/** Routes for a successful `test create` / `test run`. */
const happyPath = {
  'POST /publish/v2/test/app/version': { ret: { code: 0 }, versionId: 'V1' },
  'GET /publish/v2/upload-url/for-obs': (_call, mock) => ({
    ret: { code: 0 },
    urlInfo: { objectId: 'CN/obj.app', url: `${mock.url}/upload`, method: 'PUT', headers: {} },
  }),
  'POST /publish/v2/test/version/pkg': { ret: { code: 0 }, pkgVersion: ['P1'] },
  'GET /publish/v3/package/compile/status': { ret: { code: 0 }, pkgStateList: [{ pkgId: 'P1', successStatus: 0 }] },
};
const PREPARE = [
  'POST /publish/v2/test/app/version',
  'GET /publish/v2/upload-url/for-obs',
  'PUT /upload',
  'POST /publish/v2/test/version/pkg',
  'GET /publish/v3/package/compile/status',
  'PUT /publish/v2/test/app/version',
];
const SUBMIT = 'POST /publish/v2/test/app/version/submit';
const find = (mock, op) => mock.calls.find((c) => c.op === op);

async function setup(t, config) {
  const mock = await mockAgc(t, happyPath);
  mock.file('entry.app', 'package bytes');
  if (config) mock.file('test.json', { appId: '1', file: 'entry.app', desc: 'beta', ...config });
  return mock;
}

describe('agc test run', { concurrency: true }, () => {
  test('binds the compiled package and settings, and does not submit by default', async (t) => {
    const mock = await setup(t, {
      startTime: '2026-08-01T00:00:00+08:00',
      endTime: '2026-08-31T00:00:00+08:00',
      groupIds: ['g1'],
      review: { remark: 'Tap Start', testUserName: 'demo', testUserPassword: 'pw' },
    });
    const run = await mock.agc('--json', 'test', 'run', '--config', 'test.json');
    assert.equal(run.code, 0, run.stdout + run.stderr);
    assert.deepEqual(ops(mock), PREPARE);

    const created = find(mock, 'POST /publish/v2/test/app/version');
    assert.deepEqual(created.body, { releaseType: 6, testType: 3, testDesc: 'beta', onshelfSelfDetect: 1 });
    assert.equal(find(mock, 'PUT /upload').body, 'package bytes');
    assert.deepEqual(find(mock, 'PUT /publish/v2/test/app/version').body, {
      versionId: 'V1',
      pkgId: 'P1',
      extInfo: { appRemark: 'Tap Start', testUserName: 'demo', testUserPassword: 'pw' },
      openTestInfo: {
        startTime: Date.parse('2026-08-01T00:00:00+08:00'),
        endTime: Date.parse('2026-08-31T00:00:00+08:00'),
        testDesc: 'beta',
        testTaskInfo: { groupInfos: [{ groupId: 'g1' }], displayArea: '1' },
      },
    });
    const summary = JSON.parse(run.stdout);
    assert.deepEqual([summary.packageBound, summary.submitted], [true, false]);
  });

  test('--submit submits last, after the reviewer note is saved', async (t) => {
    const mock = await setup(t, { review: { remark: 'note' } });
    assert.equal((await mock.agc('test', 'run', '--config', 'test.json', '--submit')).code, 0);
    assert.deepEqual(ops(mock), [...PREPARE, SUBMIT]);
  });

  test('sends no extInfo without a review block, so AGC keeps what it has', async (t) => {
    const mock = await setup(t, {});
    assert.equal((await mock.agc('test', 'run', '--config', 'test.json')).code, 0);
    assert.deepEqual(find(mock, 'PUT /publish/v2/test/app/version').body, { versionId: 'V1', pkgId: 'P1' });
  });

  test('--no-wait saves the reviewer note but leaves the package unbound', async (t) => {
    const mock = await setup(t, { review: { remark: 'note' } });
    assert.equal((await mock.agc('test', 'run', '--config', 'test.json', '--no-wait')).code, 0);
    assert.deepEqual(find(mock, 'PUT /publish/v2/test/app/version').body, { versionId: 'V1', extInfo: { appRemark: 'note' } });
  });

  test('stops before submitting when the package fails to compile', async (t) => {
    const mock = await setup(t, {});
    mock.routes = { ...happyPath, 'GET /publish/v3/package/compile/status': { pkgStateList: [{ pkgId: 'P1', successStatus: 2 }] } };
    const run = await mock.agc('test', 'run', '--config', 'test.json', '--submit');
    assert.equal(run.code, 1);
    assert.match(run.stderr, /compile failed/);
    assert.ok(!ops(mock).includes(SUBMIT));
  });

  const invalid = {
    'a missing description': [{ desc: undefined }, /description is required/],
    'a description over 50 characters': [{ desc: 'x'.repeat(51) }, /at most 50/],
    'groups without a test window': [{ groupIds: ['g'] }, /startTime and endTime are required/],
    'a window that ends before it starts': [{ startTime: 2, endTime: 1 }, /after startTime/],
    'countries on an invitation test': [{ countries: ['CN'] }, /only applies to public/],
    'groups on a public test': [{ type: 'public', groupIds: ['g'] }, /only applies to invitation/],
    'a reviewer note over 300 characters': [{ review: { remark: 'x'.repeat(301) } }, /review\.remark: must be at most 300/],
  };
  for (const [name, [config, message]] of Object.entries(invalid)) {
    test(`rejects ${name} before calling AGC`, async (t) => {
      const mock = await setup(t, config);
      const [run, validate] = await Promise.all([
        mock.agc('test', 'run', '--config', 'test.json'),
        mock.agc('test', 'validate', '--config', 'test.json'),
      ]);
      assert.equal(run.code, 1);
      assert.match(run.stderr, message);
      assert.equal(validate.code, 1);
      assert.match(validate.stdout + validate.stderr, message);
      assert.deepEqual(mock.calls, []);
    });
  }

  test('validate rejects unknown review keys and accepts a valid block', async (t) => {
    const mock = await setup(t, { review: { remrak: 'typo' } });
    const bad = await mock.agc('test', 'validate', '--config', 'test.json');
    assert.match(bad.stdout + bad.stderr, /unknown key "remrak"/);
    mock.file('test.json', { appId: '1', file: 'entry.app', desc: 'beta', review: { remark: '测'.repeat(300) } });
    assert.equal((await mock.agc('test', 'validate', '--config', 'test.json', '--strict')).code, 0);
  });
});

describe('agc test info', { concurrency: true }, () => {
  const APP_INFO = 'GET /publish/v3/app-info';
  const now = Date.now();
  const code = (invitationCode, over = {}) => ({
    invitationCode, status: 1, startTime: now - 1000, endTime: now + 86_400_000, waitInviteNum: 5, ...over,
  });
  const routes = {
    [APP_INFO]: {
      appInfo: { releaseState: 4 },
      openTestInfo: {
        startTime: Date.parse('2026-12-30T17:00:00+08:00'),
        testTaskInfo: {
          shareLink: 'https://example.com/wap?taskId=1',
          groupInfos: [{ groupId: 'g1', groupName: 'QA', bind: 1 }, { groupId: 'g2', bind: 0 }],
        },
      },
    },
    'POST /publish/v3/version/brief-info/list': {
      versionList: [{ versionId: 'V1', state: 12, testType: 3, packageList: [{ versionName: '1.0', versionCode: 9, buildVersion: '2' }] }],
    },
    'GET /app-test/v1/test-group/invitation-code': {
      rtnCode: 0,
      invitationCodes: [
        code('GOOD'),
        code('STOPPED', { status: 2 }),
        code('EXPIRED', { endTime: now - 1 }),
        code('FUTURE', { startTime: now + 60_000 }),
        code('FULL', { waitInviteNum: 0 }),
      ],
    },
  };

  test('shows the version, and an invitation link for usable codes only', async (t) => {
    const mock = await mockAgc(t, routes);
    const { stdout } = await mock.agc('test', 'info', '1', 'V1');
    for (const text of ['in pre-review (12)', 'invitation', '1.0 (code 9, build 2)', '2026-12-30 17:00 +08:00']) {
      assert.ok(stdout.includes(text), `missing "${text}" in:\n${stdout}`);
    }
    const json = JSON.parse((await mock.agc('--json', 'test', 'info', '1', 'V1')).stdout);
    assert.deepEqual(json.invitationLinks.map((l) => l.link), ['https://example.com/wap?taskId=1&invitationCode=GOOD']);
    const lookups = mock.calls.filter((c) => c.op.endsWith('/invitation-code'));
    assert.ok(lookups.every((c) => c.query.groupId === 'g1'), 'only attached groups are looked up');
  });

  test('still shows the version when invitation codes cannot be read', async (t) => {
    const mock = await mockAgc(t, { ...routes, 'GET /app-test/v1/test-group/invitation-code': { rtnCode: 2, rtnDesc: 'denied' } });
    const run = await mock.agc('test', 'info', '1', 'V1');
    assert.equal(run.code, 0);
    assert.match(run.stdout, /Could not look up invitation codes for group g1.*denied/);
  });

  test('explains an unknown version', async (t) => {
    const mock = await mockAgc(t, { [APP_INFO]: { ret: { code: 204144755, msg: 'The versionId of application is null' } } });
    const run = await mock.agc('test', 'info', '1', 'gone');
    assert.equal(run.code, 5);
    assert.match(run.stderr, /no test version gone/);
  });
});
