const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

function createThumbHashCache(hexo) {
  const CACHE_VERSION = 2;
  const CACHE_FILE = path.join(hexo.base_dir, '.cache', 'thumbhash.json');
  const cacheEntries = new Map();
  const hashCache = new Map();
  const ownersBySource = new Map();
  let cacheInitialized = false;
  let cacheDirty = false;

  const cacheReady = loadCache();

  async function loadCache() {
    let contents;
    try {
      contents = await fs.readFile(CACHE_FILE, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return;
      hexo.log.warn('[thumbhash] Could not read cache: %s', error.message);
      return;
    }

    try {
      const manifest = JSON.parse(contents);
      if (
        manifest.version !== CACHE_VERSION ||
        manifest.initialized !== true ||
        !manifest.entries ||
        typeof manifest.entries !== 'object' ||
        Array.isArray(manifest.entries)
      ) {
        hexo.log.warn('[thumbhash] Cache format is invalid; hashes will be regenerated as needed.');
        return;
      }

      for (const [source, entry] of Object.entries(manifest.entries)) {
        const validEntry =
          isSafeCachePath(source) &&
          typeof entry?.hash === 'string' &&
          /^[A-Za-z0-9+/]+={0,2}$/.test(entry.hash) &&
          Number.isFinite(entry.mtimeMs) &&
          Number.isFinite(entry.size) &&
          isValidContentHash(entry.contentHash) &&
          Array.isArray(entry.owners) &&
          entry.owners.every(isSafeCachePath);
        if (!validEntry) {
          cacheEntries.clear();
          hexo.log.warn('[thumbhash] Cache entry is invalid; hashes will be regenerated as needed.');
          return;
        }

        const normalized = {
          hash: entry.hash,
          mtimeMs: entry.mtimeMs,
          size: entry.size,
          owners: entry.owners
        };
        if (entry.contentHash) normalized.contentHash = entry.contentHash;
        cacheEntries.set(source, normalized);
      }
      cacheInitialized = true;
    } catch {
      hexo.log.warn('[thumbhash] Cache JSON is invalid; hashes will be regenerated as needed.');
    }
  }

  function sourceKey(sourcePath) {
    return path.relative(hexo.base_dir, sourcePath).split(path.sep).join('/');
  }

  function isSafeCachePath(source) {
    return typeof source === 'string' &&
      source.length > 0 &&
      !path.posix.isAbsolute(source) &&
      !source.includes('\\') &&
      !source.split('/').includes('..');
  }

  function isValidContentHash(value) {
    return value === undefined || (typeof value === 'string' && /^[a-f0-9]{40}$/.test(value));
  }

  async function hashFile(filePath) {
    const contents = await fs.readFile(filePath);
    return crypto.createHash('sha1').update(contents).digest('hex');
  }

  function hasSameSource(entry, stats) {
    return entry && entry.mtimeMs === stats.mtimeMs && entry.size === stats.size;
  }

  async function matchesSource(entry, filePath, stats) {
    if (!entry) return false;
    if (hasSameSource(entry, stats)) return true;
    if (entry.size !== stats.size || !entry.contentHash) return false;
    const digest = await hashFile(filePath);
    if (digest !== entry.contentHash) return false;
    entry.mtimeMs = stats.mtimeMs;
    cacheDirty = true;
    return true;
  }

  function addOwner(source, ownerPath) {
    if (!ownerPath) return;

    const owner = sourceKey(path.resolve(ownerPath));
    let owners = ownersBySource.get(source);
    if (!owners) {
      owners = [...(cacheEntries.get(source)?.owners || [])];
      ownersBySource.set(source, owners);
    }

    if (owners.includes(owner)) return;
    owners.push(owner);
    const entry = cacheEntries.get(source);
    if (entry) entry.owners = owners;
    cacheDirty = true;
  }

  function getThumbHash(sourcePath, ownerPath) {
    return getThumbHashForSource(path.resolve(sourcePath), ownerPath);
  }

  async function getThumbHashForSource(absolutePath, ownerPath) {
    await cacheReady;
    const stats = await fs.stat(absolutePath);
    const source = sourceKey(absolutePath);
    addOwner(source, ownerPath);

    const inMemory = hashCache.get(absolutePath);
    if (hasSameSource(inMemory, stats)) return inMemory.promise;

    const persisted = cacheEntries.get(source);
    if (await matchesSource(persisted, absolutePath, stats)) {
      const promise = Promise.resolve(persisted.hash);
      hashCache.set(absolutePath, { mtimeMs: stats.mtimeMs, size: stats.size, promise });
      return promise;
    }

    const promise = Promise.all([
      createThumbHash(absolutePath),
      hashFile(absolutePath)
    ]).then(([hash, contentHash]) => {
      if (hashCache.get(absolutePath)?.promise === promise) {
        cacheEntries.set(source, {
          hash,
          mtimeMs: stats.mtimeMs,
          size: stats.size,
          contentHash,
          owners: [...(ownersBySource.get(source) || [])]
        });
        cacheDirty = true;
      }
      return hash;
    }).catch(error => {
      if (hashCache.get(absolutePath)?.promise === promise) hashCache.delete(absolutePath);
      throw error;
    });

    hashCache.set(absolutePath, { mtimeMs: stats.mtimeMs, size: stats.size, promise });
    return promise;
  }

  function invalidateOwnerPosts(source, owners, postsBySource) {
    for (const owner of owners || []) {
      const post = postsBySource.get(owner);
      if (post) post.content = null;
    }
  }

  async function invalidateStalePosts() {
    await cacheReady;
    const posts = hexo.model('Post').toArray();
    const postsBySource = new Map(
      posts.map(post => [sourceKey(path.resolve(post.full_source)), post])
    );

    if (!cacheInitialized) {
      for (const post of posts) post.content = null;
      cacheDirty = true;
      return;
    }

    for (const [source, entry] of cacheEntries) {
      const sourcePath = path.join(hexo.base_dir, ...source.split('/'));
      let stats;
      try {
        stats = await fs.stat(sourcePath);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        invalidateOwnerPosts(source, entry.owners, postsBySource);
        cacheEntries.delete(source);
        ownersBySource.delete(source);
        cacheDirty = true;
        continue;
      }

      if (!(await matchesSource(entry, sourcePath, stats))) {
        invalidateOwnerPosts(source, entry.owners, postsBySource);
        cacheEntries.delete(source);
        ownersBySource.delete(source);
        hashCache.delete(sourcePath);
        cacheDirty = true;
      }
    }
  }

  async function persistCache() {
    await cacheReady;
    if (!cacheDirty) return;

    const cacheDirectory = path.dirname(CACHE_FILE);
    const temporaryFile = `${CACHE_FILE}.${process.pid}.${Date.now()}.tmp`;
    const entries = Object.fromEntries(cacheEntries);

    try {
      await fs.mkdir(cacheDirectory, { recursive: true });
      await fs.writeFile(temporaryFile, JSON.stringify({
        version: CACHE_VERSION,
        initialized: true,
        entries
      }), 'utf8');
      await fs.rename(temporaryFile, CACHE_FILE);
      cacheDirty = false;
      cacheInitialized = true;
    } catch (error) {
      await fs.rm(temporaryFile, { force: true }).catch(() => {});
      hexo.log.warn('[thumbhash] Could not write cache: %s', error.message);
    }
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

  hexo.extend.filter.register('before_generate', invalidateStalePosts, 0);
  hexo.extend.filter.register('after_generate', persistCache);

  return { getThumbHash };
}

module.exports = createThumbHashCache;
