'use strict';

/**
 * electron-builder afterPack 钩子：
 * 在 Linux 上构建 Windows 包时没有 wine / rcedit，因此用纯 JS 的 resedit
 * 给 exe 写入图标和版本信息（signAndEditExecutable=false 时 electron-builder 会跳过这步）。
 */

const fs = require('node:fs');
const path = require('node:path');
const ResEdit = require('resedit');

function parseVersion(v) {
  const parts = String(v || '1.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts[3] || 0];
}

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const projectDir = context.packager.projectDir;
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const icoPath = path.join(projectDir, 'build', 'icon.ico');
  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) return;

  const [major, minor, micro, revision] = parseVersion(context.packager.appInfo.version);
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const icons = iconFile.icons.map((i) => i.data);
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  if (groups.length) {
    for (const group of groups) {
      ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, icons);
    }
  } else {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, icons);
  }

  const versionStrings = {
    CompanyName: 'Kugou Lite Player',
    FileDescription: 'Kugou Lite Player - 酷狗概念版第三方桌面播放器',
    ProductName: 'Kugou Lite Player',
    InternalName: 'Kugou Lite Player',
    OriginalFilename: exeName,
    LegalCopyright: 'MIT License',
  };
  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (viList.length) {
    for (const vi of viList) {
      const langs = vi.getAllLanguagesForStringValues();
      const targets = langs.length ? langs : [{ lang: 1033, codepage: 1200 }];
      for (const lang of targets) vi.setStringValues(lang, versionStrings);
      vi.setFileVersion(major, minor, micro, revision);
      vi.setProductVersion(major, minor, micro, revision);
      vi.outputToResourceEntries(res.entries);
    }
  }

  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log(`[afterPack] 已写入 exe 图标与版本信息: ${exePath}`);
};
