import assert from 'node:assert/strict';
import { constants, verify } from 'node:crypto';
import { test } from 'node:test';
import sdk from '../dist/index.js';
import { credentials, mockAgc, publicKey } from '../../../test-support/mock-agc.mjs';

const { AgcClient, AgcApiError, AgcHttpError } = sdk;
const clientFor = (mock, options) => new AgcClient({ credentials, site: mock.url, ...options });

test('signs requests with a valid PS256 service-account JWT', async (t) => {
  const mock = await mockAgc(t);
  await clientFor(mock).publishing.getAppInfo({ appId: '1' });
  const [head, payload, signature] = mock.calls[0].headers.authorization.replace('Bearer ', '').split('.');
  const decode = (part) => JSON.parse(Buffer.from(part, 'base64url'));
  assert.deepEqual([decode(head).alg, decode(head).kid, decode(payload).iss], ['PS256', 'test-key', 'test-account']);
  assert.equal(decode(payload).exp - decode(payload).iat, 3600);
  const key = { key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 };
  assert.ok(verify('sha256', Buffer.from(`${head}.${payload}`), key, Buffer.from(signature, 'base64url')));
});

// AGC takes the app id as a header on some endpoints and as a query param on
// others, and rejects the call when it is in the wrong place.
const inHeader = {
  'POST /publish/v3/version/brief-info/list': (c) => c.publishing.listVersions({ appId: '1' }),
  'PUT /publish/v2/version/phased-release': (c) => c.publishing.updatePhasedRelease('1', { versionId: 'v' }),
  'POST /publish/v2/agreement/list': (c) => c.publishing.listAgreements('1', { name: '' }),
  'POST /publish/v2/agreement': (c) => c.publishing.createAgreement('1', {}),
  'PUT /publish/v2/agreement': (c) => c.publishing.updateAgreement('1', {}),
  'PUT /publish/v2/agreement/submit': (c) => c.publishing.submitAgreement('1', { id: 'a' }),
  'GET /publish/v2/qualification-review-task': (c) => c.publishing.getQualificationTask('1', { tagIds: 'x' }),
  'POST /publish/v1/app-voc/version-voc': (c) => c.publishing.listVersionVocs('1', {}),
  'POST /provision/v1/fingerprints': (c) => c.provisioning.addFingerprints('1', {}),
  'POST /provision/v1/user/permission/apply/list': (c) => c.provisioning.listApplicableAclPermissions('1'),
  'GET /app-test/v1/test-group/list': (c) => c.testing.listGroups('1'),
  'POST /app-test/v1/test-group': (c) => c.testing.createGroup('1', { groupName: 'g' }),
  'PUT /app-test/v2/test-group': (c) => c.testing.updateGroup('1', { groupId: 'g', groupName: 'n' }),
  'POST /app-test/v1/invitation-code': (c) => c.testing.generateInvitationCode('1', {}),
  'DELETE /app-test/v1/invitation-code': (c) => c.testing.deleteInvitationCode('1', { invitationCodeId: 'c' }),
  'POST /report/harmony-report/v1/harmony/analyticsReport/1': (c) => c.reports.getAnalyticsReport('1', {}),
};
const inQuery = {
  'GET /publish/v3/app-info': (c) => c.publishing.getAppInfo({ appId: '1' }),
  'PUT /publish/v3/app-info': (c) => c.publishing.updateAppInfo('1', {}),
  'PUT /publish/v3/app-language-info': (c) => c.publishing.updateLanguageInfo('1', {}),
  'DELETE /publish/v2/app-language-info': (c) => c.publishing.deleteLanguageInfo({ appId: '1', lang: 'en-US' }),
  'PUT /publish/v2/on-shelf-time': (c) => c.publishing.updateOnShelfTime('1', { changeType: 2, releaseType: 1 }),
  'POST /publish/v2/test/app/version': (c) => c.testing.createVersion('1', {}),
  'PUT /publish/v2/test/app/version': (c) => c.testing.updateVersion('1', { versionId: 'v' }),
};
for (const [where, endpoints] of Object.entries({ header: inHeader, query: inQuery })) {
  test(`sends the app id as a ${where} where AGC expects it`, async (t) => {
    const mock = await mockAgc(t);
    const client = clientFor(mock);
    for (const [op, call] of Object.entries(endpoints)) {
      await call(client);
      const sent = mock.calls.at(-1);
      assert.equal(sent.op, op);
      assert.equal(where === 'header' ? sent.appId : sent.query.appId, '1', op);
    }
  });
}

test('raises AgcApiError for a failed ret envelope', async (t) => {
  const mock = await mockAgc(t, { 'GET /publish/v3/app-info': { ret: { code: 42, msg: 'nope' } } });
  await assert.rejects(clientFor(mock).publishing.getAppInfo({ appId: '1' }), (err) => {
    assert.ok(err instanceof AgcApiError);
    assert.equal(err.code, 42);
    assert.match(err.message, /nope/);
    return true;
  });
});

test('raises AgcApiError for a failed rtnCode envelope, sent as a string or a number', async (t) => {
  const mock = await mockAgc(t);
  for (const rtnCode of ['2', 2]) {
    mock.routes['GET /app-test/v1/test-group/list'] = { rtnCode, rtnDesc: 'not allowed' };
    await assert.rejects(clientFor(mock).testing.listGroups('1'), (err) => err instanceof AgcApiError && err.code === 2);
  }
  mock.routes['GET /app-test/v1/test-group/list'] = { rtnCode: '0', groups: [] };
  await clientFor(mock).testing.listGroups('1');
});

test('raises AgcHttpError with the status for HTTP failures', async (t) => {
  const mock = await mockAgc(t, { 'GET /publish/v3/app-info': { httpStatus: 401 } });
  await assert.rejects(
    clientFor(mock).publishing.getAppInfo({ appId: '1' }),
    (err) => err instanceof AgcHttpError && err.status === 401,
  );
});

test('waitForPackageCompile polls until ready, and stops on failure or timeout', async (t) => {
  const op = 'GET /publish/v3/package/compile/status';
  const states = [1, 1, 0];
  const mock = await mockAgc(t, { [op]: () => ({ pkgStateList: [{ pkgId: 'p', successStatus: states.shift() }] }) });
  const wait = (options) => clientFor(mock).publishing.waitForPackageCompile({ appId: '1', pkgIds: 'p' }, { pollIntervalMs: 5, ...options });
  await wait();
  assert.equal(mock.calls.length, 3);

  mock.routes[op] = { pkgStateList: [{ pkgId: 'p', successStatus: 2 }] };
  await assert.rejects(wait(), /compile failed for: p/);
  mock.routes[op] = { pkgStateList: [{ pkgId: 'p', successStatus: 1 }] };
  await assert.rejects(wait({ timeoutMs: 20 }), /Timed out/);
});
