const sharp = require('sharp');

const hashCache = new Map();

function getThumbHash(sourcePath) {
  if (!hashCache.has(sourcePath)) {
    hashCache.set(sourcePath, createThumbHash(sourcePath));
  }
  return hashCache.get(sourcePath);
}

async function createThumbHash(sourcePath) {
  const { rgbaToThumbHash } = await import('thumbhash');
  const { data, info } = await sharp(sourcePath)
    .rotate()
    .resize({ width: 100, height: 100, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return Buffer.from(rgbaToThumbHash(info.width, info.height, data)).toString('base64');
}

module.exports = { getThumbHash };
