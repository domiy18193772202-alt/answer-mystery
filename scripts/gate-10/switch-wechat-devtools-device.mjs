import { createHash } from 'node:crypto';
import {
  constants,
  copyFileSync,
  existsSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [action, configInput, backupInput] = process.argv.slice(2);
if (!['prepare-small', 'activate-small', 'restore'].includes(action)) {
  throw new Error(
    'Usage: switch-wechat-devtools-device.mjs prepare-small|activate-small|restore CONFIG BACKUP',
  );
}
if (!configInput || !backupInput) throw new Error('CONFIG and BACKUP paths are required');

const configPath = path.resolve(configInput);
const backupPath = path.resolve(backupInput);
const tempRoot = `${path.resolve(os.tmpdir())}${path.sep}`;
if (!backupPath.startsWith(tempRoot))
  throw new Error('The device configuration backup must be in Temp');
if (!path.basename(backupPath).startsWith('answer-mystery-gate10-')) {
  throw new Error('The device configuration backup must use the Gate 10 prefix');
}

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function readConfig(filePath) {
  const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
  if (!Array.isArray(parsed?.device?.list) || !parsed.deviceInfo) {
    throw new Error('Unexpected WeChat DevTools device configuration shape');
  }
  return parsed;
}

if (action === 'prepare-small' || action === 'activate-small') {
  if (!existsSync(configPath)) throw new Error(`Missing device configuration: ${configPath}`);
  if (action === 'prepare-small' && existsSync(backupPath)) {
    throw new Error(`Refusing to overwrite backup: ${backupPath}`);
  }
  if (action === 'activate-small' && !existsSync(backupPath)) {
    throw new Error(`Missing exact device backup: ${backupPath}`);
  }
  const config = readConfig(configPath);
  const small = config.device.list[0];
  if (
    !['iPhone 12/13 (Pro)', 'iPhone 5'].includes(config.deviceInfo.model) ||
    ![390, 320].includes(config.deviceInfo.screenWidth)
  ) {
    throw new Error('Expected the preserved 390px source configuration before switching');
  }
  if (small?.name !== 'iPhone 5' || small?.info?.screenWidth !== 320) {
    throw new Error('Expected iPhone 5 to be the first built-in device');
  }
  const originalSha256 = action === 'prepare-small' ? sha256(configPath) : sha256(backupPath);
  if (action === 'prepare-small') {
    copyFileSync(configPath, backupPath, constants.COPYFILE_EXCL);
  }
  if (sha256(backupPath) !== originalSha256) throw new Error('Device backup hash mismatch');
  const original = readConfig(backupPath);
  if (
    original.deviceInfo.model !== 'iPhone 12/13 (Pro)' ||
    original.deviceInfo.screenWidth !== 390
  ) {
    throw new Error('The exact backup is not the preserved 390px source configuration');
  }
  config.device.current = 0;
  config.deviceInfo = small.info;
  writeFileSync(configPath, JSON.stringify(config), 'utf8');
  const changed = readConfig(configPath);
  if (changed.deviceInfo.model !== 'iPhone 5' || changed.deviceInfo.screenWidth !== 320) {
    throw new Error('Failed to activate the 320px device configuration');
  }
  process.stdout.write(
    `${JSON.stringify({
      action,
      beforeModel: 'iPhone 12/13 (Pro)',
      afterModel: changed.deviceInfo.model,
      afterWidth: changed.deviceInfo.screenWidth,
      originalSha256,
      backupSha256: sha256(backupPath),
      temporarySha256: sha256(configPath),
    })}\n`,
  );
} else {
  if (!existsSync(configPath)) throw new Error(`Missing device configuration: ${configPath}`);
  if (!existsSync(backupPath)) throw new Error(`Missing exact device backup: ${backupPath}`);
  const backupSha256 = sha256(backupPath);
  copyFileSync(backupPath, configPath);
  if (sha256(configPath) !== backupSha256) throw new Error('Exact device restore hash mismatch');
  const restored = readConfig(configPath);
  if (
    restored.deviceInfo.model !== 'iPhone 12/13 (Pro)' ||
    restored.deviceInfo.screenWidth !== 390
  ) {
    throw new Error('Restored configuration is not the original 390px device');
  }
  unlinkSync(backupPath);
  process.stdout.write(
    `${JSON.stringify({
      action,
      restoredModel: restored.deviceInfo.model,
      restoredWidth: restored.deviceInfo.screenWidth,
      restoredSha256: sha256(configPath),
      backupSha256,
      backupRemoved: !existsSync(backupPath),
    })}\n`,
  );
}
