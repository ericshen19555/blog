# ThumbHash persistent cache design

## Intent

Avoid recomputing ThumbHash values for unchanged `{% cimg %}` images after Hexo restarts, while keeping hashes embedded in generated article HTML.

## Goals and constraints

- Persist hashes in a single project-local cache at `.cache/thumbhash.json`.
- Key entries by source-relative image path and validate each entry against source file modification time and size. Store the relative paths of posts that use each image.
- On a cache hit, reuse the stored hash. On a miss or changed signature, run the existing Sharp resize and ThumbHash encoding path.
- Keep the existing in-process promise cache so repeated tags for one image share work. Invalidate affected post content before Hexo’s built-in post-render filter when an image signature changes.
- Write cache updates once per successful generate using a temporary file and rename; avoid concurrent writes from tag handlers.
- Remove entries whose source files no longer exist, while retaining valid entries for unchanged posts that Hexo does not rerender in a given generate.
- Ignore `.cache/` in Git. Do not alter generated HTML format or browser-side decoding.

## Approaches considered

- **A. Central JSON cache, populated on demand by `{% cimg %}` (chosen):** only referenced images are checked or encoded; no cache files appear in Hexo's source asset tree.
- **B. Sidecar per image:** follows the old `.preview.webp` placement, but sidecars under `source` may be discovered as Hexo assets and need exclusion/cleanup rules.
- **C. `before_generate` preflight:** mirrors the old preview hook, but scans assets before post rendering and can check unused images.

## Lifecycle

Load the cache manifest once per Node process. A cold or invalid cache marks posts for a one-time render so all cimg owner relationships are recorded. Before each generate, compare cached image signatures and clear `content` for affected owner posts so Hexo’s built-in render filter rerenders them. When a cimg tag requests an image, stat the source and compare its `mtimeMs` and byte size with the manifest entry. Reuse a matching hash; otherwise encode the hash and store the result in the in-memory map along with its owner post. After generation, atomically write the updated manifest, retaining prior entries whose source files still exist so unchanged posts do not lose their cache entries. Remove entries for missing source files. If the manifest is missing or invalid, treat it as an empty cache and rebuild entries on demand. In-process memoization must include the source signature so an image changed while the server is running is recomputed. Only the latest in-flight computation for a source may replace its persistent entry.

## Limits

Modification time plus size is a fast change detector and matches the prior preview cache's mtime-based invalidation. An image replaced while preserving both values could keep a stale hash; content hashing would avoid that but requires reading every image's bytes on each validation.
