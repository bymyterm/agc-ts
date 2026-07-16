import type { Command } from 'commander';
import { withClient } from '../run';
import { output, printKeyValue, success } from '../output';

export function registerUploadCommands(program: Command): void {
  program
    .command('upload <appId> <filePath>')
    .description('Upload a file to the AGC file server and print its objectId')
    .option('--name <fileName>', 'override the file name sent to AGC')
    .option('--cn-mainland <n>', 'chineseMainlandFlag (0=no, 1=yes)')
    .action(
      withClient(async (client, opts, appId, filePath) => {
        const { objectId, urlInfo } = await client.upload.uploadFile({
          appId,
          filePath,
          fileName: opts.name,
          chineseMainlandFlag: opts.cnMainland ? Number(opts.cnMainland) : undefined,
        });
        output({ objectId, url: urlInfo.url }, () => {
          success('File uploaded.');
          printKeyValue({ objectId, url: urlInfo.url });
        });
      }),
    );
}
