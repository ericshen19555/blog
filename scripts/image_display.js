const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

function createDisplayImageCache(hexo) {
  const CACHE_VERSION = 1;
  const MAX_WIDTH = 1440;
  const WEBP_QUALITY = 82;
  const WEBP_EFFORT = 4;
  const CACHE_DIR = path.join(hexo.base_dir, '.cache', 'images');
  const CACHE_FILE = path.join(hexo.base_dir, '.cache', 'image_display.json');
  const cacheEntries = new Map();
  const displayCache = new Map();
  const ownersBySource = new Map();
  const missingCacheOwners = new Set();
  let cacheInitialized = false;
  let cacheDirty = false;

  const cacheReady = loadCache();

  async function loadCache() {
    let contents;
    try {
      contents = await fs.readFile(CACHE_FILE, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return;
      hexo.log.warn('[image display] Could not read cache: %s', error.message);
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
        hexo.log.warn('[image display] Cache format is invalid; display images will be regenerated as needed.');
        return;
      }

      for (const [source, entry] of Object.entries(manifest.entries)) {
        const useOriginal = entry?.useOriginal === true;
        const validEntry =
          isSafeCachePath(source) &&
          typeof entry?.outputPath === 'string' &&
          Number.isFinite(entry.mtimeMs) &&
          Number.isFinite(entry.size) &&
          isValidContentHash(entry.contentHash) &&
          Array.isArray(entry.owners) &&
          entry.owners.every(isSafeCachePath) &&
          (useOriginal || (typeof entry.cacheFile === 'string' && isSafeCacheFile(entry.cacheFile)));
        if (!validEntry) {
          cacheEntries.clear();
          missingCacheOwners.clear();
          hexo.log.warn('[image display] Cache entry is invalid; display images will be regenerated as needed.');
          return;
        }

        if (!useOriginal) {
          try {
            await fs.access(path.join(CACHE_DIR, entry.cacheFile));
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            for (const owner of entry.owners) missingCacheOwners.add(owner);
            cacheDirty = true;
            continue;
          }
        }

        const normalized = {
          outputPath: entry.outputPath,
          cacheFile: useOriginal ? null : entry.cacheFile,
          mtimeMs: entry.mtimeMs,
          size: entry.size,
          owners: entry.owners,
          useOriginal
        };
        if (entry.contentHash) normalized.contentHash = entry.contentHash;
        cacheEntries.set(source, normalized);
      }
      cacheInitialized = true;
    } catch {
      hexo.log.warn('[image display] Cache JSON is invalid; display images will be regenerated as needed.');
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

  function isSafeCacheFile(fileName) {
    return /^[a-f0-9]{16}\.webp$/.test(fileName);
  }

  function cacheFileName(source) {
    return `${crypto.createHash('sha1').update(source).digest('hex').slice(0, 16)}.webp`;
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

  function getDisplayImage(asset, ownerPath) {
    return getDisplayImageForSource(asset, path.resolve(asset.source), ownerPath);
  }

  async function getDisplayImageForSource(asset, absolutePath, ownerPath) {
    await cacheReady;
    const stats = await fs.stat(absolutePath);
    const source = sourceKey(absolutePath);
    addOwner(source, ownerPath);

    const inMemory = displayCache.get(absolutePath);
    if (hasSameSource(inMemory, stats)) return inMemory.promise;

    const persisted = cacheEntries.get(source);
    if (await matchesSource(persisted, absolutePath, stats)) {
      const result = persisted.useOriginal ? null : persisted.outputPath;
      const promise = Promise.resolve(result);
      displayCache.set(absolutePath, { mtimeMs: stats.mtimeMs, size: stats.size, promise });
      return promise;
    }

    const outputPath = `${asset.path}.display.webp`;
    const promise = createDisplayImage(absolutePath, source, stats, outputPath).then(entry => {
      if (displayCache.get(absolutePath)?.promise === promise) {
        entry.owners = [...(ownersBySource.get(source) || [])];
        cacheEntries.set(source, entry);
        cacheDirty = true;
      }
      return entry.useOriginal ? null : entry.outputPath;
    }).catch(error => {
      if (displayCache.get(absolutePath)?.promise === promise) displayCache.delete(absolutePath);
      throw error;
    });

    displayCache.set(absolutePath, { mtimeMs: stats.mtimeMs, size: stats.size, promise });
    return promise;
  }

  async function createDisplayImage(absolutePath, source, stats, outputPath) {
    const [metadata, contentHash] = await Promise.all([
      sharp(absolutePath).metadata(),
      hashFile(absolutePath)
    ]);
    if ((metadata.pages || 1) > 1) {
      return {
        outputPath,
        cacheFile: null,
        mtimeMs: stats.mtimeMs,
        size: stats.size,
        contentHash,
        owners: [],
        useOriginal: true
      };
    }

    const buffer = await sharp(absolutePath)
      .rotate()
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY, effort: WEBP_EFFORT })
      .toBuffer();

    if (buffer.length >= stats.size) {
      return {
        outputPath,
        cacheFile: null,
        mtimeMs: stats.mtimeMs,
        size: stats.size,
        contentHash,
        owners: [],
        useOriginal: true
      };
    }

    const fileName = cacheFileName(source);
    const targetPath = path.join(CACHE_DIR, fileName);
    const temporaryFile = `${targetPath}.${process.pid}.${Date.now()}.tmp`;

    await fs.mkdir(CACHE_DIR, { recursive: true });
    try {
      await fs.writeFile(temporaryFile, buffer);
      await fs.rename(temporaryFile, targetPath);
    } catch (error) {
      await fs.rm(temporaryFile, { force: true }).catch(() => {});
      throw error;
    }

    return {
      outputPath,
      cacheFile: fileName,
      mtimeMs: stats.mtimeMs,
      size: stats.size,
      contentHash,
      owners: [],
      useOriginal: false
    };
  }

  function invalidateOwnerPosts(owners, postsBySource) {
    for (const owner of owners || []) {
      const post = postsBySource.get(owner);
      if (post) post.content = null;
    }
  }

  async function removeOrphanedCacheFiles() {
    let entries;
    try {
      entries = await fs.readdir(CACHE_DIR, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }

    const referenced = new Set();
    for (const entry of cacheEntries.values()) {
      if (!entry.useOriginal && entry.cacheFile) referenced.add(entry.cacheFile);
    }

    await Promise.all(entries.map(async entry => {
      if (!entry.isFile() || !entry.name.endsWith('.webp')) return;
      if (referenced.has(entry.name)) return;
      await fs.rm(path.join(CACHE_DIR, entry.name), { force: true });
    }));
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
      await removeOrphanedCacheFiles();
      return;
    }

    if (missingCacheOwners.size > 0) {
      invalidateOwnerPosts(missingCacheOwners, postsBySource);
      missingCacheOwners.clear();
    }

    for (const [source, entry] of cacheEntries) {
      const sourcePath = path.join(hexo.base_dir, ...source.split('/'));
      let stats;
      try {
        stats = await fs.stat(sourcePath);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        invalidateOwnerPosts(entry.owners, postsBySource);
        if (entry.cacheFile) {
          await fs.rm(path.join(CACHE_DIR, entry.cacheFile), { force: true }).catch(() => {});
        }
        cacheEntries.delete(source);
        ownersBySource.delete(source);
        cacheDirty = true;
        continue;
      }

      if (!(await matchesSource(entry, sourcePath, stats))) {
        invalidateOwnerPosts(entry.owners, postsBySource);
        if (entry.cacheFile) {
          await fs.rm(path.join(CACHE_DIR, entry.cacheFile), { force: true }).catch(() => {});
        }
        cacheEntries.delete(source);
        ownersBySource.delete(source);
        displayCache.delete(sourcePath);
        cacheDirty = true;
      }
    }

    await removeOrphanedCacheFiles();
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
      hexo.log.warn('[image display] Could not write cache: %s', error.message);
    }
  }

  hexo.extend.filter.register('before_generate', invalidateStalePosts, 0);
  hexo.extend.filter.register('after_generate', persistCache);

  hexo.extend.generator.register('cimg_display_images', async () => {
    await cacheReady;
    const files = [];
    for (const entry of cacheEntries.values()) {
      if (entry.useOriginal || !entry.outputPath || !entry.cacheFile) continue;
      const cachePath = path.join(CACHE_DIR, entry.cacheFile);
      files.push({
        path: entry.outputPath,
        data: () => fs.readFile(cachePath)
      });
    }
    return files;
  });

  return { getDisplayImage };
}

module.exports = createDisplayImageCache;
