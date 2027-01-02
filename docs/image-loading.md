# Article image loading

Each `{% cimg %}` tag embeds a compact ThumbHash computed from its original image during Hexo rendering and serves a cached WebP display variant (max width 1440px, quality 82) for inline scrolling. The hash travels in the article HTML and is decoded in the browser into the same preview layer; no separate preview request is needed. Generated WebP display variants live under `.cache/images/` with metadata in `.cache/image_display.json`, matching the ThumbHash cache lifecycle (`mtimeMs` + `size` invalidation and post-owner tracking), and are emitted to `public/` during generation. Animated images or cases where WebP is not smaller fall back to the original image automatically. Ordinary Markdown images do not use this behavior.

ThumbHash input is rotated to its display orientation and resized to at most 100×100 pixels before encoding. Hashes are persisted in `.cache/thumbhash.json` and reused across Hexo restarts while the source image modification time and size remain unchanged. Hashes are generated on demand for `{% cimg %}` images, and cache updates are written after generation completes. The cache tracks which posts use each image so Hexo rerenders affected posts when an image changes, including while the local server is running. A cold or invalid cache triggers one full post render to populate those relationships. The image frame still uses the source image's oriented dimensions, so the preview, display variant, and original occupy the same space while loading.

## Animation and debug mode

Normal browsing starts loading each original when it is within 1000 pixels of the viewport. Once it loads, the original above the ThumbHash preview fades in while sharpening from a 12-pixel blur over 500 ms. The preview stays below it as a fallback until those transitions finish and a 120 ms buffer passes, then clears its 3-pixel blur and fades out over 500 ms.

To adjust the original image's starting blur, change `filter blur(12px)` in `themes/frame/source/css/post/media.styl` under `.cimg-reveal`. The preview has a separate, subtle 3-pixel blur. The reveal and blur transitions are currently 500 ms; the post-transition safety buffer is 120 ms in `source/js/lazy_images.js`.

To test on demand, run `npm run server` and add `?imageDebug=1`. Automatic original-image loading is paused; click an article image (or focus it and press Enter/Space) to load its original and play the same blur-to-clear animation. Debug controls are disabled in generated deploy builds.

Set `animation=0` on an individual `{% cimg %}` tag to disable the preview-to-original transition. The original replaces the preview immediately after it loads. The default is `animation=1`, which keeps the blur-to-clear transition unless the device's reduced-motion preference is enabled; in that case, the original replaces the preview immediately without blur or transition. Animated originals keep their native animation; the ThumbHash is only the static placeholder shown before the original loads.

## Image lightbox

Click a `{% cimg %}` image to open it (loading the full original image via `data-original-src` on demand). Use the mouse wheel to zoom around the pointer, drag to move, or use two fingers to zoom and one finger to move on touch screens. Press Escape or click outside the image to close it. Zoom ranges from `1x` to `8x`.

Tune the keep-visible area and tooltip appearance in `themes/frame/source/css/partials/popup.styl` under `:root`:

- `--cimg-lightbox-keep-width` and `--cimg-lightbox-keep-height`: maximum central area that the image must keep covering while panning. Its screen size scales down from `1x` to `8x` with zoom.
- `--cimg-lightbox-tooltip-gap`: distance below the image's bottom edge.
- `--cimg-lightbox-tooltip-color`, `--cimg-lightbox-tooltip-size`, and `--cimg-lightbox-tooltip-weight`: tooltip text appearance.
- `--cimg-lightbox-tooltip-duration`, `--cimg-lightbox-tooltip-offset`, and `--cimg-lightbox-tooltip-scale`: tooltip entrance and exit animation.

Tune zoom range, wheel sensitivity, and the keep-area fallback ratios in the `settings` object at the top of `source/js/cimg_lightbox.js`.
