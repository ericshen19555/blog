import { thumbHashToRGBA } from './thumbhash.js';

(function() {
  const params = new URLSearchParams(window.location.search);
  const debugEnabled = document.body.dataset.imageDebugEnabled === 'true';
  const debug = debugEnabled && params.get('imageDebug') === '1';
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const images = document.querySelectorAll('.cimg');
  const previewImages = [];
  const thumbHashCache = new Map();

  function renderThumbHash(image) {
    const encodedHash = image.dataset.thumbhash;
    if (!encodedHash || image.closest('.cimg')?.classList.contains('has-full-image')) return;

    const cachedSource = thumbHashCache.get(encodedHash);
    if (cachedSource) {
      image.addEventListener('load', () => image.classList.add('is-thumbhash-ready'), { once: true });
      image.src = cachedSource;
      return;
    }

    const hash = Uint8Array.from(atob(encodedHash), character => character.charCodeAt(0));
    const decoded = thumbHashToRGBA(hash);
    const canvas = document.createElement('canvas');
    canvas.width = decoded.w;
    canvas.height = decoded.h;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.putImageData(
      new ImageData(new Uint8ClampedArray(decoded.rgba), decoded.w, decoded.h),
      0,
      0
    );
    image.addEventListener('load', () => image.classList.add('is-thumbhash-ready'), { once: true });
    const source = canvas.toDataURL('image/png');
    thumbHashCache.set(encodedHash, source);
    image.src = source;
  }

  function distanceFromViewport(image) {
    const rect = image.getBoundingClientRect();
    if (rect.bottom < 0) return -rect.bottom;
    if (rect.top > window.innerHeight) return rect.top - window.innerHeight;
    return 0;
  }

  function schedulePreviewDecoding() {
    if (previewImages.length === 0) return;

    if (typeof window.requestIdleCallback === 'function') {
      const queue = previewImages.slice().sort((a, b) => distanceFromViewport(a) - distanceFromViewport(b));
      const decodeBatch = deadline => {
        const batchLimit = deadline.didTimeout ? 4 : 16;
        let decodedCount = 0;
        while (queue.length && decodedCount < batchLimit &&
          (deadline.didTimeout || decodedCount === 0 || deadline.timeRemaining() > 3)) {
          renderThumbHash(queue.shift());
          decodedCount++;
        }
        if (queue.length) window.requestIdleCallback(decodeBatch, { timeout: 100 });
      };
      window.requestIdleCallback(decodeBatch, { timeout: 100 });
      return;
    }

    if ('IntersectionObserver' in window) {
      const previewObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          previewObserver.unobserve(entry.target);
          renderThumbHash(entry.target);
        });
      }, { rootMargin: '1000px 0px', threshold: 0 });
      previewImages.forEach(image => previewObserver.observe(image));
      return;
    }

    previewImages.forEach(renderThumbHash);
  }

  function isInViewport(element) {
    const rect = element.getBoundingClientRect();
    return (
      rect.bottom > 0 &&
      rect.top < window.innerHeight &&
      rect.right > 0 &&
      rect.left < window.innerWidth
    );
  }

  function decodeImage(image) {
    if (typeof image.decode !== 'function') return Promise.resolve();
    return image.decode().catch(() => {});
  }

  function loadFullImage(container) {
    const image = container.querySelector('.cimg-full');
    if (!image || image.dataset.loading === 'true' || image.dataset.loaded === 'true') return;

    const preview = container.querySelector('.cimg-preview');
    const animationDisabled =
      container.dataset.imageAnimation === '0' || prefersReducedMotion.matches;

    image.dataset.loading = 'true';

    let previewHideTimer;
    const hidePreviewAfterBuffer = () => {
      if (previewHideTimer) return;
      previewHideTimer = window.setTimeout(() => {
        container.classList.add('has-full-image');
      }, 120);
    };

    const showInstant = () => {
      image.dataset.loaded = 'true';
      image.dataset.loading = 'false';
      container.classList.add('is-instant', 'has-full-image');
      image.classList.add('is-loaded');
    };

    const showAnimated = () => {
      image.dataset.loaded = 'true';
      image.dataset.loading = 'false';
      image.classList.add('cimg-reveal');
      requestAnimationFrame(() => requestAnimationFrame(() => {
        image.classList.add('is-loaded');
        const onTransitionEnd = event => {
          if (event.target === image && event.propertyName === 'opacity') {
            image.removeEventListener('transitionend', onTransitionEnd);
            hidePreviewAfterBuffer();
          }
        };
        image.addEventListener('transitionend', onTransitionEnd);
        window.setTimeout(hidePreviewAfterBuffer, 650);
      }));
    };

    const onImageLoaded = () => {
      if (animationDisabled) {
        showInstant();
        return;
      }
      decodeImage(image).then(() => {
        if (image.dataset.loaded === 'true') return;
        const previewVisible = !preview || preview.classList.contains('is-thumbhash-ready');
        if (!debug && (!isInViewport(container) || !previewVisible)) {
          showInstant();
        } else {
          showAnimated();
        }
      });
    };

    const onImageError = () => {
      image.dataset.loading = 'false';
    };

    image.addEventListener('load', onImageLoaded, { once: true });
    image.addEventListener('error', onImageError, { once: true });
    image.src = image.dataset.src;

    if (image.complete && image.naturalWidth > 0) {
      image.removeEventListener('load', onImageLoaded);
      image.removeEventListener('error', onImageError);
      if (!debug || animationDisabled) {
        decodeImage(image).then(() => {
          if (image.dataset.loaded === 'true') return;
          showInstant();
        });
      } else {
        onImageLoaded();
      }
    }
  }

  images.forEach(container => {
    const preview = container.querySelector('.cimg-preview');
    if (preview) previewImages.push(preview);

    if (debug) {
      container.tabIndex = 0;
      container.setAttribute('role', 'button');
      container.setAttribute('aria-label', `Load full-resolution image: ${container.dataset.imageAlt || 'image'}`);
      container.addEventListener('click', event => {
        const image = container.querySelector('.cimg-full');
        if (image?.dataset.loaded === 'true') return;
        event.preventDefault();
        event.stopPropagation();
        loadFullImage(container);
      });
      container.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          const image = container.querySelector('.cimg-full');
          if (image?.dataset.loaded === 'true') return;
          event.stopPropagation();
          loadFullImage(container);
        }
      });
    }
  });

  schedulePreviewDecoding();

  if (debug) return;
  if (!('IntersectionObserver' in window)) {
    images.forEach(container => loadFullImage(container));
    return;
  }

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      loadFullImage(entry.target);
    });
  }, { rootMargin: '1000px 0px', threshold: 0 });

  images.forEach(container => observer.observe(container));
})();
