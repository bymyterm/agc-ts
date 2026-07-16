/**
 * Example: upload a package, bind it, and submit an app for publishing.
 *
 * Run with:  ts-node examples/publish-flow.ts ./my-key.private.json <appId> ./app.app
 */
import { AgcClient, AgcApiError } from '../src';

async function main() {
  const [credPath, appId, filePath] = process.argv.slice(2);
  if (!credPath || !appId || !filePath) {
    throw new Error('usage: publish-flow.ts <credentials.json> <appId> <file>');
  }

  const agc = AgcClient.fromFile(credPath, { site: 'CN' });

  const info = await agc.publishing.getAppInfo({ appId });
  console.log('Current version:', info.appInfo?.versionNumber);

  const { objectId } = await agc.upload.uploadFile({ appId, filePath });
  console.log('Uploaded objectId:', objectId);

  await agc.publishing.updatePackageInfo(appId, { fileName: filePath.split('/').pop(), objectId });
  await agc.publishing.submitPublish({ appId });
  console.log('Submitted for publishing.');
}

main().catch((err) => {
  if (err instanceof AgcApiError) {
    console.error(`AGC API error ${err.code}: ${err.message}`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
