const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const yaml = require('js-yaml');
const version = require('../package.json').version;
const directory = process.argv[2] || 'release';
const platform = process.argv[3];
if (!['windows', 'linux', 'all'].includes(platform)) throw new Error('Specify windows, linux or all');
for (const name of platform === 'all' ? ['latest.yml', 'latest-linux.yml'] : [platform === 'windows' ? 'latest.yml' : 'latest-linux.yml']) {
  const manifest = yaml.load(fs.readFileSync(path.join(directory, name), 'utf8'));
  if (manifest.version !== version) throw new Error(`${name}: version mismatch`);
  if (!manifest.files?.length) throw new Error(`${name}: no update files`);
  for (const file of manifest.files) {
    const filename = decodeURIComponent(file.url);
    if (path.basename(filename) !== filename) throw new Error('Invalid update filename');
    const bytes = fs.readFileSync(path.join(directory, filename));
    if (bytes.length !== file.size || crypto.createHash('sha512').update(bytes).digest('base64') !== file.sha512) {
      throw new Error(`${filename}: update size or checksum mismatch`);
    }
    if (name === 'latest.yml' && (!filename.startsWith('Kairo-Setup-') || !fs.existsSync(path.join(directory, filename + '.blockmap')))) {
      throw new Error('Windows updates require the NSIS installer and blockmap');
    }
  }
  console.log(`Verified ${name} for ${version}`);
}
