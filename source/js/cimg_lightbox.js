(function() {
  const settings = {
    minZoom: 1,
    maxZoom: 8,
    wheelStep: 0.0018,
    keepAreaWidth: 0.25,
    keepAreaHeight: 0.25
  };

  const dialog = document.createElement('dialog');
  dialog.className = 'popup-modal cimg-lightbox';
  dialog.setAttribute('aria-label', 'Image viewer');
  dialog.innerHTML = '<div class="cimg-lightbox-stage"><img class="cimg-lightbox-image" draggable="false"><div class="cimg-lightbox-tooltip"></div></div>';
  document.body.append(dialog);

  const image = dialog.querySelector('.cimg-lightbox-image');
  const stage = dialog.querySelector('.cimg-lightbox-stage');
  const tooltip = dialog.querySelector('.cimg-lightbox-tooltip');
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let baseWidth = 0;
  let baseHeight = 0;
  let baseCenterY = 0;
  let pointers = new Map();
  let dragOrigin = null;
  let pinchOrigin = null;
  let returnFocus = null;
  let frame = 0;
  let wheelTarget = settings.minZoom;
  let wheelAnimationFrame = 0;
  let wheelPointer = { x: 0, y: 0 };
  let lastWheelFrameTime = 0;

  function viewportSize() {
    return { width: document.documentElement.clientWidth, height: window.innerHeight };
  }

  function keepArea() {
    const viewport = viewportSize();
    const rootStyle = getComputedStyle(document.documentElement);
    const widthRatio = parseFloat(rootStyle.getPropertyValue('--cimg-lightbox-keep-width')) / 100 || settings.keepAreaWidth;
    const heightRatio = parseFloat(rootStyle.getPropertyValue('--cimg-lightbox-keep-height')) / 100 || settings.keepAreaHeight;
    const centerOffsetY = Math.abs(baseCenterY - viewport.height / 2);
    return {
      width: Math.min(viewport.width * widthRatio, baseWidth) / zoom,
      height: Math.min(viewport.height * heightRatio, Math.max(0, baseHeight - centerOffsetY * 2)) / zoom
    };
  }

  function clampPan() {
    const area = keepArea();
    const viewport = viewportSize();
    const imageWidth = baseWidth * zoom;
    const imageHeight = baseHeight * zoom;
    const panProgress = Math.max(0, (zoom - settings.minZoom) / zoom);
    const maxX = Math.max(0, (imageWidth - area.width) / 2) * panProgress;
    const halfSlackY = Math.max(0, (imageHeight - area.height) / 2);
    const centerOffsetY = baseCenterY - viewport.height / 2;
    const minY = (-halfSlackY - centerOffsetY) * panProgress;
    const maxY = (halfSlackY - centerOffsetY) * panProgress;
    panX = Math.max(-maxX, Math.min(maxX, panX));
    panY = Math.max(minY, Math.min(maxY, panY));
  }

  function render() {
    frame = 0;
    clampPan();
    image.style.width = `${baseWidth * zoom}px`;
    image.style.height = `${baseHeight * zoom}px`;
    image.style.top = `${baseCenterY}px`;
    image.style.transform = `translate(calc(-50% + ${panX}px), calc(-50% + ${panY}px))`;
    tooltip.classList.toggle('is-visible', zoom === settings.minZoom);
    tooltip.classList.toggle('is-zoomed', zoom > settings.minZoom);
    if (zoom === settings.minZoom) {
      const imageBottom = baseCenterY + baseHeight / 2;
      const gap = parseFloat(getComputedStyle(document.documentElement)
        .getPropertyValue('--cimg-lightbox-tooltip-gap')) || 28;
      tooltip.style.top = `${imageBottom + gap}px`;
    }
  }

  function scheduleRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function applyZoomAt(nextZoom, clientX, clientY) {
    const viewport = viewportSize();
    const boundedZoom = Math.max(settings.minZoom, Math.min(settings.maxZoom, nextZoom));
    const oldLeft = viewport.width / 2 + panX - baseWidth * zoom / 2;
    const oldTop = baseCenterY + panY - baseHeight * zoom / 2;
    const localX = (clientX - oldLeft) / zoom;
    const localY = (clientY - oldTop) / zoom;
    const nextWidth = baseWidth * boundedZoom;
    const nextHeight = baseHeight * boundedZoom;
    panX = clientX - localX * boundedZoom - (viewport.width / 2 - nextWidth / 2);
    panY = clientY - localY * boundedZoom - (baseCenterY - nextHeight / 2);
    zoom = boundedZoom;
    return boundedZoom;
  }

  function setZoomAt(nextZoom, clientX, clientY) {
    const boundedZoom = applyZoomAt(nextZoom, clientX, clientY);
    wheelTarget = boundedZoom;
    if (wheelAnimationFrame) cancelAnimationFrame(wheelAnimationFrame);
    wheelAnimationFrame = 0;
    scheduleRender();
  }

  function animateWheelZoom(timestamp) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(wheelTarget - zoom) < 0.001) {
      applyZoomAt(wheelTarget, wheelPointer.x, wheelPointer.y);
      wheelAnimationFrame = 0;
      render();
      return;
    }

    const elapsed = Math.max(0, timestamp - lastWheelFrameTime);
    const eased = 1 - Math.exp(-elapsed / 65);
    lastWheelFrameTime = timestamp;
    applyZoomAt(zoom + (wheelTarget - zoom) * eased, wheelPointer.x, wheelPointer.y);
    render();
    wheelAnimationFrame = requestAnimationFrame(animateWheelZoom);
  }

  function queueWheelZoom(nextZoom, clientX, clientY) {
    wheelTarget = Math.max(settings.minZoom, Math.min(settings.maxZoom, nextZoom));
    wheelPointer = { x: clientX, y: clientY };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setZoomAt(wheelTarget, clientX, clientY);
      return;
    }
    if (!wheelAnimationFrame) {
      lastWheelFrameTime = performance.now();
      wheelAnimationFrame = requestAnimationFrame(animateWheelZoom);
    }
  }

  function fitImage() {
    const viewport = viewportSize();
    const padding = 48;
    const rootStyle = getComputedStyle(document.documentElement);
    const gap = parseFloat(rootStyle.getPropertyValue('--cimg-lightbox-tooltip-gap')) || 28;
    const tooltipSpace = tooltip.offsetHeight + gap;
    const availableHeight = Math.max(1, viewport.height - padding * 2 - tooltipSpace);
    const ratio = Math.min((viewport.width - padding * 2) / image.naturalWidth,
      availableHeight / image.naturalHeight, 1);
    baseWidth = image.naturalWidth * ratio;
    baseHeight = image.naturalHeight * ratio;
    baseCenterY = padding + availableHeight / 2;
    zoom = settings.minZoom;
    wheelTarget = zoom;
    panX = 0;
    panY = 0;
    render();
  }

  function openFrom(container) {
    const fullImage = container.querySelector('.cimg-full');
    if (!fullImage) return;
    returnFocus = container;
    image.alt = container.dataset.imageAlt || '';
    tooltip.textContent = image.alt;
    image.src = fullImage.currentSrc || fullImage.src || fullImage.dataset.src;
    if (!image.src && fullImage.dataset.src) image.src = fullImage.dataset.src;
    image.onload = () => {
      fitImage();
      image.onload = null;
    };
    if (image.complete && image.naturalWidth) fitImage();
    window.ModalLayer.open(dialog);
  }

  function closeLightbox() {
    tooltip.classList.remove('is-visible', 'is-zoomed');
    return window.ModalLayer.close(dialog);
  }

  document.addEventListener('click', event => {
    const container = event.target.closest && event.target.closest('.cimg');
    if (!container || event.button !== 0) return;
    event.preventDefault();
    openFrom(container);
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const container = event.target.closest && event.target.closest('.cimg');
    if (!container) return;
    event.preventDefault();
    openFrom(container);
  });

  document.querySelectorAll('.cimg').forEach(container => {
    container.tabIndex = 0;
    container.setAttribute('role', 'button');
    container.setAttribute('aria-label', `Open image: ${container.dataset.imageAlt || 'image'}`);
  });

  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target === stage) {
      closeLightbox().then(() => returnFocus && returnFocus.focus());
    }
  });

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    closeLightbox();
  });

  dialog.addEventListener('close', () => {
    if (wheelAnimationFrame) cancelAnimationFrame(wheelAnimationFrame);
    wheelAnimationFrame = 0;
    wheelTarget = settings.minZoom;
    tooltip.classList.remove('is-visible', 'is-zoomed');
    pointers.clear();
    dragOrigin = null;
    pinchOrigin = null;
    if (returnFocus) returnFocus.focus();
  });

  dialog.addEventListener('wheel', event => {
    if (!dialog.open) return;
    event.preventDefault();
    queueWheelZoom(wheelTarget * Math.exp(-event.deltaY * settings.wheelStep), event.clientX, event.clientY);
  }, { passive: false });

  dialog.addEventListener('pointerdown', event => {
    if (event.target !== image) return;
    event.preventDefault();
    image.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      dragOrigin = { x: event.clientX, y: event.clientY, panX, panY };
    } else if (pointers.size === 2) {
      const points = [...pointers.values()];
      pinchOrigin = {
        distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)
      };
    }
  });

  dialog.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2 && pinchOrigin) {
      const points = [...pointers.values()];
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      setZoomAt(zoom * distance / pinchOrigin.distance,
        (points[0].x + points[1].x) / 2, (points[0].y + points[1].y) / 2);
      pinchOrigin.distance = distance;
    } else if (dragOrigin) {
      panX = dragOrigin.panX + event.clientX - dragOrigin.x;
      panY = dragOrigin.panY + event.clientY - dragOrigin.y;
      scheduleRender();
    }
  });

  function endPointer(event) {
    pointers.delete(event.pointerId);
    dragOrigin = null;
    pinchOrigin = null;
    if (pointers.size === 1) {
      const [point] = pointers.values();
      dragOrigin = { x: point.x, y: point.y, panX, panY };
    }
  }
  dialog.addEventListener('pointerup', endPointer);
  dialog.addEventListener('pointercancel', endPointer);

  window.addEventListener('resize', () => {
    if (!dialog.open || !image.naturalWidth) return;
    const oldScale = zoom;
    fitImage();
    zoom = oldScale;
    scheduleRender();
  });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (dialog.open && image.naturalWidth) fitImage();
    });
  }
})();
