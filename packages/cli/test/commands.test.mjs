import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { mockAgc, ops } from '../../../test-support/mock-agc.mjs';

/** The single request a command should make: operation, app id location, query and body. */
const requests = [
  ['app release-time 1 --at 2099-08-01T00:00:00+08:00 -y', 'PUT /publish/v2/on-shelf-time',
    { query: { appId: '1' }, body: { changeType: 3, releaseTime: '2099-08-01T00:00:00+0800', releaseType: 1 } }],
  ['app release-time 1 --on-approval -y', 'PUT /publish/v2/on-shelf-time',
    { query: { appId: '1' }, body: { changeType: 2, releaseType: 1 } }],
  ['app delete-language 1 --lang en-US -y', 'DELETE /publish/v2/app-language-info', { query: { appId: '1', lang: 'en-US' } }],
  ['app update-info 1 --privacy-url https://example.com/p', 'PUT /publish/v3/app-info',
    { query: { appId: '1' }, body: { privacyPolicy: 'https://example.com/p' } }],
  ['app update-info 1 -d {"defaultLang":"zh-CN"}', 'PUT /publish/v3/app-info', { query: { appId: '1' }, body: { defaultLang: 'zh-CN' } }],
  ['app submit 1 --phased gradual -y', 'POST /publish/v3/app-submit', {}],
  ['app phased 1 V --pause -y', 'PUT /publish/v2/version/phased-release',
    { appId: '1', body: { versionId: 'V', releasePhase: 3, state: 'SUSPEND' } }],
  ['device delete --ids a,b -y', 'POST /publish/v2/device/delete', { query: {}, body: { deviceIdList: ['a', 'b'] } }],
  ['agreement list 1', 'POST /publish/v2/agreement/list', { appId: '1', body: { name: '' } }],
  ['agreement list 1 --type privacy --status draft --ids x,y --from 2 --max 5', 'POST /publish/v2/agreement/list',
    { appId: '1', body: { name: '', type: 1, status: 1, agreementIdList: ['x', 'y'], fromRecCount: 2, maxReqCount: 5 } }],
  ['agreement create 1 -d {"defaultLang":"zh"}', 'POST /publish/v2/agreement', { appId: '1', body: { defaultLang: 'zh', type: 2 } }],
  ['agreement update 1 --id A -d {"defaultLang":"zh"}', 'PUT /publish/v2/agreement', { appId: '1', body: { defaultLang: 'zh', id: 'A' } }],
  ['agreement submit 1 --id A -y', 'PUT /publish/v2/agreement/submit', { appId: '1', body: { id: 'A' } }],
  ['agreement submit 1 --id A --require-confirm -y', 'PUT /publish/v2/agreement/submit', { appId: '1', body: { id: 'A', requireConfirm: 1 } }],
  ['test create-group 1 --name QA', 'POST /app-test/v1/test-group', { appId: '1', body: { groupName: 'QA' } }],
  ['test rename-group 1 --group g --name New', 'PUT /app-test/v2/test-group', { appId: '1', body: { groupId: 'g', groupName: 'New' } }],
  ['test invite 1 --group g --days 7 --limit 10', 'POST /app-test/v1/invitation-code',
    { appId: '1', body: { groupId: 'g', invitationCodeValidDays: 7, invitationCodeInviteLimit: 10 } }],
  ['test delete-code 1 --code-id c -y', 'DELETE /app-test/v1/invitation-code', { appId: '1', query: { invitationCodeId: 'c' } }],
];
describe('requests', { concurrency: true }, () => {
  for (const [command, op, expected] of requests) {
    test(`agc ${command}`, async (t) => {
      const mock = await mockAgc(t);
      const run = await mock.agc(...command.split(' '));
      assert.equal(run.code, 0, run.stderr);
      assert.deepEqual(ops(mock), [op]);
      for (const [key, value] of Object.entries(expected)) assert.deepEqual(mock.calls[0][key], value, key);
    });
  }
});

/** Commands refused before any request, with the reason and exit code (2 = bad option value). */
const refused = [
  ['app release-time 1 -y', /either --at <time> or --on-approval/, 1],
  ['app release-time 1 --at 2099-08-01T00:00:00+0800 --on-approval -y', /either --at/, 1],
  ['app release-time 1 --at 2020-08-01T00:00:00+0800 -y', /in the future/, 2],
  ['app release-time 1 --at 2099-13-01T00:00:00+0800 -y', /must look like/, 2],
  ['app release-time 1 --at tomorrow -y', /must look like/, 2],
  ['app update-info 1', /Nothing to update/, 1],
  ['app update-info 1 --privacy-url example.com', /http\(s\) URL/, 2],
  ['app update-info 1 --privacy-url https://example.com -d {}', /cannot be combined/, 1],
  ['device delete --ids , -y', /at least one device id/, 1],
  ['agreement create 1 -d {"type":1}', /on the AGC website/, 1],
  ['agreement update 1 -d {}', /agreement id is required/, 1],
  ['agreement update 1 --id A -d {"id":"B"}', /does not match/, 1],
  ['agreement update 1 --id A -d {"phoneNum":"15••••56"}', /masked values.*--no-mask/, 1],
  ['test invite 1 --group g --days 31 --limit 1', /<= 30/, 2],
  // Nothing irreversible runs unattended without --yes.
  ['app submit 1', /--yes/, 1],
  ['app release-time 1 --on-approval', /--yes/, 1],
  ['app delete-language 1 --lang en-US', /--yes/, 1],
  ['device delete --ids a', /--yes/, 1],
  ['agreement submit 1 --id A', /--yes/, 1],
  ['test submit 1 V', /--yes/, 1],
  ['test delete-code 1 --code-id c', /--yes/, 1],
];
describe('refused without calling AGC', { concurrency: true }, () => {
  for (const [command, message, code] of refused) {
    test(`agc ${command}`, async (t) => {
      const mock = await mockAgc(t);
      const run = await mock.agc(...command.split(' '));
      assert.match(run.stderr, message);
      assert.equal(run.code, code);
      assert.deepEqual(mock.calls, []);
    });
  }
});

describe('output', { concurrency: true }, () => {
  const LIST = 'POST /publish/v2/agreement/list';
  const agreements = {
    totalCount: 9,
    agreements: [{
      id: 'A', type: 1, status: 2, defaultLang: 'zh', updateTime: Date.parse('2026-12-31T08:00:00+08:00'),
      agreementInfos: [
        { lang: 'en', baseInfo: { name: 'Policy' } },
        { lang: 'zh', baseInfo: { name: '隐私政策' }, extInfo: { contactInfo: { phoneNum: ['15900001234'] } } },
      ],
    }],
  };

  test('agreement list shows a readable row and what is left', async (t) => {
    const mock = await mockAgc(t, { [LIST]: agreements });
    const { stdout } = await mock.agc('agreement', 'list', '1');
    for (const text of ['隐私政策', 'privacy (1)', 'complete (2)', 'en, zh', '2026-12-31 08:00 +08:00', '1 of 9 shown']) {
      assert.ok(stdout.includes(text), `missing "${text}" in:\n${stdout}`);
    }
  });

  test('--json masks personal data unless --no-mask is given', async (t) => {
    const mock = await mockAgc(t, { [LIST]: agreements });
    assert.ok(!(await mock.agc('--json', 'agreement', 'list', '1')).stdout.includes('15900001234'));
    const raw = JSON.parse((await mock.agc('--json', '--no-mask', 'agreement', 'list', '1')).stdout);
    assert.deepEqual(raw, agreements);
  });

  test('API errors go to stderr with exit code 5, or into the JSON envelope', async (t) => {
    const mock = await mockAgc(t, { [LIST]: { ret: { code: 7, msg: 'denied' } } });
    const text = await mock.agc('agreement', 'list', '1');
    assert.deepEqual([text.code, text.stdout], [5, '']);
    assert.match(text.stderr, /API error 7.*denied/);
    const json = await mock.agc('--envelope', 'agreement', 'list', '1');
    assert.equal(json.code, 5);
    const { ok, error } = JSON.parse(json.stdout);
    assert.deepEqual([ok, error.code], [false, 7]);
  });
});
