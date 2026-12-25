# ThumbHash Persistent Cache Implementation Plan

> **For agentic workers:** Implement this plan task-by-task in the current session.

**Goal:** Reuse ThumbHash values for unchanged cimg images across Hexo restarts.

**Architecture:** `scripts/thumbhash.js` will load a project-local JSON manifest, validate entries using source-relative path, modification time, and size, track owner posts, and memoize in-flight or completed hashes in memory. A Hexo `after_generate` filter will prune missing source entries and atomically persist updates; cimg output stays unchanged.

**Tech Stack:** Node.js CommonJS, `fs/promises`, Hexo filters, Sharp, ThumbHash.

**Spec:** `docs/superpowers/specs/2026-12-24-thumbhash-cache-design.md`

## Global Constraints

- Store persistent data at `.cache/thumbhash.json` and ignore `.cache/` in Git.
- Preserve the existing 100×100 max ThumbHash input and generated HTML format.
- Recompute only when the source mtime or byte size differs from the saved signature.
- Before Hexo’s built-in render filter, invalidate cached owner posts whose image signature changed.
- Keep prior entries for existing sources even when Hexo does not rerender their posts.
- Persist updates once after generate using a temporary file and rename.

## Review Focus

- Missing cache manifest: treat as empty and compute on demand.
- Malformed cache manifest: recover as empty without breaking Hexo startup.
- Repeated cimg tags for one source: share one in-flight computation.
- Image changes while server remains alive: signature change invalidates in-process memoization.
- Removed image source: prune its persistent entry on a later successful generate.

---

### Task 1: Persistent ThumbHash cache lifecycle

**Files:**
- Modify: `scripts/thumbhash.js`
- Modify: `.gitignore`
- Modify: `docs/image-loading.md`

**Interfaces:**
- Keep `getThumbHash(sourcePath, ownerPath)` as the module export.
- Register an `after_generate` filter to persist the in-memory manifest.

- [x] Add `.cache/` to `.gitignore`.
- [x] Update `getThumbHash(sourcePath, ownerPath)` to load and validate `.cache/thumbhash.json`, compare source-relative path plus `mtimeMs` and size, share in-flight computations, record owner posts, and refresh changed images.
- [x] Register a priority-0 `before_generate` filter to cold-render posts once and invalidate owners of changed or removed images before Hexo’s render filter.
- [x] Prevent an older in-flight encode from replacing a newer source signature in the manifest.
- [x] Add atomic manifest persistence after generate; preserve live source entries and prune missing files.
- [x] Update image-loading documentation to describe persistent cache behavior and invalidation.
- [x] Run `node --check scripts/thumbhash.js` and `git diff --check`.

### Task 2: Keep cimg integration aligned

**Files:**
- Inspect: `scripts/custom_img.js`
- Modify only if the existing call site needs adjustment.

**Interfaces:**
- `custom_img.js` calls `getThumbHash(asset.source, this.full_source)` and embeds the returned Base64 hash in `data-thumbhash`.

- [x] Pass the current post source to the persistent cache API without changing emitted HTML.
- [x] Run `node --check scripts/custom_img.js` and review the final diff for unrelated changes.
