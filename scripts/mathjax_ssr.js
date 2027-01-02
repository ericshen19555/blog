const fs = require('node:fs/promises');
const path = require('node:path');
const { init } = require('mathjax');

const CACHE_VERSION = 1;
const CACHE_FILE = path.join(hexo.base_dir, '.cache', 'mathjax.json');
const cacheEntries = new Map();
let cacheDirty = false;
let mathjaxPromise = null;

const cacheReady = loadCache();

async function loadCache() {
  let contents;
  try {
    contents = await fs.readFile(CACHE_FILE, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return;
    hexo.log.warn('[mathjax-ssr] Could not read cache: %s', error.message);
    return;
  }

  try {
    const manifest = JSON.parse(contents);
    if (
      manifest.version !== CACHE_VERSION ||
      !manifest.entries ||
      typeof manifest.entries !== 'object' ||
      Array.isArray(manifest.entries)
    ) {
      hexo.log.warn('[mathjax-ssr] Cache format is invalid; formulas will be re-rendered.');
      return;
    }

    for (const [key, html] of Object.entries(manifest.entries)) {
      if (typeof key === 'string' && typeof html === 'string') {
        cacheEntries.set(key, html);
      }
    }
  } catch {
    hexo.log.warn('[mathjax-ssr] Cache JSON is invalid; formulas will be re-rendered.');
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
      entries
    }), 'utf8');
    await fs.rename(temporaryFile, CACHE_FILE);
    cacheDirty = false;
  } catch (error) {
    await fs.rm(temporaryFile, { force: true }).catch(() => {});
    hexo.log.warn('[mathjax-ssr] Could not write cache: %s', error.message);
  }
}

function getMathJax() {
  if (!mathjaxPromise) {
    mathjaxPromise = init({
      loader: {
        load: ['input/tex', 'output/svg']
      },
      // Keep every SVG self-contained so cached formulas never collide on <defs> IDs.
      svg: {
        fontCache: 'local'
      }
    });
  }
  return mathjaxPromise;
}

async function renderTex(tex, display) {
  await cacheReady;
  const key = `${display ? 'D' : 'I'}:${tex}`;
  const cached = cacheEntries.get(key);
  if (cached !== undefined) return cached;

  const MathJax = await getMathJax();
  const node = await MathJax.tex2svgPromise(tex, { display });
  const html = MathJax.startup.adaptor.outerHTML(node);
  cacheEntries.set(key, html);
  cacheDirty = true;
  return html;
}

function isEscaped(text, index) {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) {
    backslashes++;
  }
  return (backslashes & 1) === 1;
}

function isWhitespace(ch) {
  return ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';
}

function extractMath(content) {
  const tokens = [];
  let out = '';
  let i = 0;
  const len = content.length;
  let atLineStart = true;
  let fenceChar = null;
  let fenceLen = 0;

  while (i < len) {
    if (atLineStart) {
      let j = i;
      let spaces = 0;
      while (j < len && content[j] === ' ' && spaces < 4) {
        j++;
        spaces++;
      }
      if (spaces < 4 && j < len && (content[j] === '`' || content[j] === '~')) {
        const ch = content[j];
        let k = j;
        while (k < len && content[k] === ch) k++;
        const runLen = k - j;
        if (runLen >= 3) {
          if (!fenceChar) {
            fenceChar = ch;
            fenceLen = runLen;
          } else if (ch === fenceChar && runLen >= fenceLen) {
            let m = k;
            while (m < len && (content[m] === ' ' || content[m] === '\t')) m++;
            if (m === len || content[m] === '\n' || content[m] === '\r') {
              fenceChar = null;
              fenceLen = 0;
            }
          }
          const lineEnd = content.indexOf('\n', i);
          if (lineEnd === -1) {
            out += content.slice(i);
            break;
          }
          out += content.slice(i, lineEnd + 1);
          i = lineEnd + 1;
          atLineStart = true;
          continue;
        }
      }
    }

    if (fenceChar) {
      const lineEnd = content.indexOf('\n', i);
      if (lineEnd === -1) {
        out += content.slice(i);
        break;
      }
      out += content.slice(i, lineEnd + 1);
      i = lineEnd + 1;
      atLineStart = true;
      continue;
    }

    const ch = content[i];

    // Skip inline code spans.
    if (ch === '`' && !isEscaped(content, i)) {
      let k = i;
      while (k < len && content[k] === '`') k++;
      const tickLen = k - i;
      let searchFrom = k;
      let foundClose = -1;
      while (searchFrom < len) {
        const next = content.indexOf('`', searchFrom);
        if (next === -1) break;
        let endRun = next;
        while (endRun < len && content[endRun] === '`') endRun++;
        if (endRun - next === tickLen) {
          foundClose = endRun;
          break;
        }
        searchFrom = endRun;
      }
      if (foundClose !== -1) {
        const chunk = content.slice(i, foundClose);
        out += chunk;
        atLineStart = chunk.endsWith('\n');
        i = foundClose;
        continue;
      }
    }

    // Skip Hexo tag expressions {% ... %} except {% spoiler ... %}, which can contain inline math.
    if (ch === '{' && content[i + 1] === '%') {
      const closeIdx = content.indexOf('%}', i + 2);
      if (closeIdx !== -1) {
        const chunk = content.slice(i, closeIdx + 2);
        if (!/^\{%\s*spoiler\b/.test(chunk)) {
          out += chunk;
          atLineStart = false;
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // Display math: $$...$$ (multiline allowed).
    if (ch === '$' && content[i + 1] === '$' && !isEscaped(content, i)) {
      let closeIdx = -1;
      let searchFrom = i + 2;
      while (searchFrom < len) {
        const candidate = content.indexOf('$$', searchFrom);
        if (candidate === -1) break;
        if (!isEscaped(content, candidate)) {
          closeIdx = candidate;
          break;
        }
        searchFrom = candidate + 2;
      }
      if (closeIdx !== -1) {
        const tex = content.slice(i + 2, closeIdx).trim();
        if (tex.length > 0) {
          const idx = tokens.length;
          tokens.push({ tex, display: true });
          out += `<div data-mjx-ssr="${idx}"></div>`;
          atLineStart = false;
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // Inline math: $...$ (single-line; Pandoc-style flanking rules).
    if (ch === '$' && content[i + 1] !== '$' && !isEscaped(content, i)) {
      const nextCh = content[i + 1];
      if (nextCh !== undefined && !isWhitespace(nextCh)) {
        let closeIdx = -1;
        let scan = i + 1;
        while (scan < len) {
          const c = content[scan];
          if (c === '\n' || c === '\r') break;
          if (c === '$' && !isEscaped(content, scan)) {
            const prevCh = content[scan - 1];
            const afterCh = content[scan + 1];
            const validClose = !isWhitespace(prevCh) && !(afterCh !== undefined && afterCh >= '0' && afterCh <= '9');
            if (validClose && scan > i + 1) {
              closeIdx = scan;
              break;
            }
          }
          scan++;
        }
        if (closeIdx !== -1) {
          const tex = content.slice(i + 1, closeIdx);
          const idx = tokens.length;
          tokens.push({ tex, display: false });
          out += `<span data-mjx-ssr="${idx}"></span>`;
          atLineStart = false;
          i = closeIdx + 1;
          continue;
        }
      }
    }

    out += ch;
    atLineStart = ch === '\n';
    i++;
  }

  return { content: out, tokens };
}

hexo.extend.filter.register('before_post_render', function(data) {
  if (!data || typeof data.content !== 'string' || !data.content.includes('$')) {
    return data;
  }
  const { content, tokens } = extractMath(data.content);
  if (tokens.length > 0) {
    data.content = content;
    data._mathjaxTokens = tokens;
  }
  return data;
});

hexo.extend.filter.register('after_post_render', async function(data) {
  const tokens = data && data._mathjaxTokens;
  if (!tokens || tokens.length === 0) return data;

  delete data._mathjaxTokens;
  const rendered = await Promise.all(tokens.map(token => renderTex(token.tex, token.display)));

  let html = data.content;
  html = html.replace(/<p>\s*<div data-mjx-ssr="?(\d+)"?><\/div>\s*<\/p>/g, (_, idx) => {
    return rendered[Number(idx)] ?? '';
  });
  html = html.replace(/<(div|span) data-mjx-ssr="?(\d+)"?><\/\1>/g, (_, _tag, idx) => {
    return rendered[Number(idx)] ?? '';
  });
  data.content = html;
  return data;
});

hexo.extend.filter.register('after_generate', persistCache);
