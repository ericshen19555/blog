// Frame content feature module.
// Wide-mode hover intent: 0-50ms silent, 50-150ms peek, 150ms open; collapse via CSS buffer hitbox or outside interaction.
document.addEventListener('DOMContentLoaded', function () {
  var TOC_PEEK_DELAY = 50;
  var TOC_OPEN_DELAY = 150;
  var toc = document.getElementById('floating-toc');
  if (!toc) return;

  document.body.classList.add('has-post-toc');
  var panel = toc.querySelector('.post-toc-panel');
  var pin = toc.querySelector('.toc-pin');
  var rail = toc.querySelector('.post-toc-rail');
  var toggleBtn = toc.querySelector('.toc-rail-toggle');
  var header = document.querySelector('.header');
  var entries = Array.prototype.slice.call(toc.querySelectorAll('.toc-entries a'));
  var narrowQuery = window.matchMedia('(max-width: 700px)');
  var savedPinned = false;
  var peekTimer;
  var openTimer;
  var openSettleTimer;
  var onOpenSettleEnd = null;
  var swipeCloseTimer;
  var railAnimTimer;
  var railRafId = 0;
  var swipeStartX = 0;
  var swipeStartY = 0;
  var swipeStartTime = 0;
  var swipeCurrentDx = 0;
  var isHorizontalSwipe = null;
  var isTrackingSwipe = false;
  var headingToIndex = new Map();
  entries.forEach(function (link, index) {
    var href = link.getAttribute('href');
    if (!href || href.charAt(0) !== '#') return;
    var heading = document.getElementById(decodeURIComponent(href.slice(1)));
    if (heading && !headingToIndex.has(heading)) headingToIndex.set(heading, index);
  });

  function isNarrow() {
    return narrowQuery.matches;
  }
  function setActive(index) {
    entries.forEach(function (item, i) { item.classList.toggle('toc-active', i === index); });
  }
  function applyPinnedVisual(pinned) {
    toc.classList.toggle('is-pinned', pinned);
    document.body.classList.toggle('toc-is-pinned', pinned);
    pin.setAttribute('aria-pressed', String(pinned));
  }
  function setPinned(pinned) {
    if (!isNarrow()) savedPinned = pinned;
    applyPinnedVisual(pinned);
  }
  function setMobileScrollLock(locked) {
    if (!window.ModalLayer) return;
    if (locked) {
      window.ModalLayer.lockScroll('toc-mobile');
    } else {
      window.ModalLayer.unlockScroll('toc-mobile');
    }
  }
  function updateNarrowRailOffset() {
    if (!isNarrow() || !header) {
      toc.style.removeProperty('--toc-rail-offset');
      return;
    }
    var headerBottom = Math.ceil(header.getBoundingClientRect().bottom);
    var offset = Math.max(0, headerBottom - 4);
    toc.style.setProperty('--toc-rail-offset', offset + 'px');
    toc.classList.add('is-rail-ready');
  }
  function scheduleRailOffsetUpdate() {
    if (!isNarrow() || railRafId) return;
    railRafId = window.requestAnimationFrame(function () {
      railRafId = 0;
      updateNarrowRailOffset();
    });
  }
  function animateRailTransition() {
    toc.classList.add('is-rail-animating');
    window.clearTimeout(railAnimTimer);
    railAnimTimer = window.setTimeout(function () {
      toc.classList.remove('is-rail-animating');
    }, 320);
  }
  function clearSwipeClosing() {
    window.clearTimeout(swipeCloseTimer);
    panel.classList.remove('is-swipe-closing');
  }
  function clearOpenSettled() {
    window.clearTimeout(openSettleTimer);
    if (onOpenSettleEnd) {
      panel.removeEventListener('transitionend', onOpenSettleEnd);
      onOpenSettleEnd = null;
    }
    toc.classList.remove('is-open-settled');
  }
  function scheduleOpenSettled() {
    clearOpenSettled();
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      toc.classList.add('is-open-settled');
      return;
    }
    onOpenSettleEnd = function (ev) {
      if (ev.target !== panel || ev.propertyName !== 'width') return;
      clearOpenSettled();
      if (!isNarrow() && toc.classList.contains('is-open')) {
        toc.classList.add('is-open-settled');
      }
    };
    panel.addEventListener('transitionend', onOpenSettleEnd);
    openSettleTimer = window.setTimeout(function () {
      clearOpenSettled();
      if (!isNarrow() && toc.classList.contains('is-open')) {
        toc.classList.add('is-open-settled');
      }
    }, 320);
  }
  function openToc(open) {
    cancelOpenIntent();
    var changed = toc.classList.contains('is-open') !== open;
    if (!open) clearOpenSettled();
    if (changed && isNarrow()) {
      updateNarrowRailOffset();
      animateRailTransition();
    }
    if (open) clearSwipeClosing();
    toc.classList.toggle('is-open', open);
    if (open && !isNarrow() && changed) scheduleOpenSettled();
    panel.setAttribute('aria-hidden', String(!open));
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(open));
    setMobileScrollLock(Boolean(open && isNarrow()));
  }
  function resetSwipeState() {
    panel.classList.remove('is-swiping');
    panel.style.transform = '';
    swipeCurrentDx = 0;
    isHorizontalSwipe = null;
    isTrackingSwipe = false;
  }
  function cancelOpenIntent() {
    window.clearTimeout(peekTimer);
    window.clearTimeout(openTimer);
    toc.classList.remove('is-peeking');
  }
  function syncViewportMode() {
    cancelOpenIntent();
    clearOpenSettled();
    clearSwipeClosing();
    resetSwipeState();
    window.clearTimeout(railAnimTimer);
    toc.classList.remove('is-rail-animating');
    updateNarrowRailOffset();
    if (isNarrow()) {
      applyPinnedVisual(false);
      openToc(false);
    } else {
      setMobileScrollLock(false);
      applyPinnedVisual(savedPinned);
      openToc(savedPinned);
    }
  }

  pin.setAttribute('aria-pressed', 'false');
  pin.addEventListener('click', function () {
    if (isNarrow()) return;
    setPinned(!savedPinned);
  });
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      if (isNarrow()) {
        openToc(!toc.classList.contains('is-open'));
        return;
      }
      if (!toc.classList.contains('is-open')) {
        openToc(true);
      } else if (!toc.classList.contains('is-pinned')) {
        openToc(false);
      }
    });
  }
  if (rail) {
    rail.addEventListener('click', function (e) {
      if (isNarrow() || (toggleBtn && toggleBtn.contains(e.target))) return;
      if (!toc.classList.contains('is-open')) {
        openToc(true);
      }
    });
  }
  entries.forEach(function (link, index) {
    link.addEventListener('click', function () {
      setActive(index);
      if (isNarrow()) openToc(false);
    });
  });
  if (window.IntersectionObserver && headingToIndex.size > 0) {
    var observer = new IntersectionObserver(function (records) {
      records.forEach(function (record) {
        if (record.isIntersecting) {
          var idx = headingToIndex.get(record.target);
          if (idx !== undefined) setActive(idx);
        }
      });
    }, { rootMargin: '-15% 0px -70% 0px' });
    headingToIndex.forEach(function (_, heading) { observer.observe(heading); });
  }
  toc.addEventListener('mouseenter', function () {
    if (isNarrow()) return;
    if (toc.classList.contains('is-open')) return;
    cancelOpenIntent();
    peekTimer = window.setTimeout(function () {
      if (!isNarrow() && !toc.classList.contains('is-open')) {
        toc.classList.add('is-peeking');
      }
    }, TOC_PEEK_DELAY);
    openTimer = window.setTimeout(function () {
      if (!isNarrow()) openToc(true);
    }, TOC_OPEN_DELAY);
  });
  toc.addEventListener('mouseleave', function () {
    if (isNarrow()) return;
    cancelOpenIntent();
    if (toc.classList.contains('is-open') && !toc.classList.contains('is-pinned')) {
      openToc(false);
    }
  });
  document.addEventListener('mousedown', function (e) {
    if (!isNarrow() && toc.classList.contains('is-open') && !toc.classList.contains('is-pinned') && !panel.contains(e.target) && !(rail && rail.contains(e.target))) {
      openToc(false);
    }
  });
  document.addEventListener('wheel', function (e) {
    if (!isNarrow() && toc.classList.contains('is-open') && !toc.classList.contains('is-pinned') && !panel.contains(e.target) && !(rail && rail.contains(e.target))) {
      openToc(false);
    }
  }, { passive: true });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isNarrow() && toc.classList.contains('is-open')) {
      openToc(false);
      if (toggleBtn && toc.contains(document.activeElement)) toggleBtn.focus();
    }
  });
  panel.addEventListener('touchstart', function (e) {
    if (!isNarrow() || !toc.classList.contains('is-open') || e.touches.length !== 1) return;
    var touch = e.touches[0];
    swipeStartX = touch.clientX;
    swipeStartY = touch.clientY;
    swipeStartTime = Date.now();
    swipeCurrentDx = 0;
    isHorizontalSwipe = null;
    isTrackingSwipe = true;
  }, { passive: true });
  panel.addEventListener('touchmove', function (e) {
    if (!isTrackingSwipe || e.touches.length !== 1) return;
    var touch = e.touches[0];
    var dx = touch.clientX - swipeStartX;
    var dy = touch.clientY - swipeStartY;
    if (isHorizontalSwipe === null) {
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        isHorizontalSwipe = Math.abs(dx) > Math.abs(dy) * 1.2 && dx < 0;
      } else {
        return;
      }
    }
    if (!isHorizontalSwipe) return;
    swipeCurrentDx = Math.min(0, dx);
    panel.classList.add('is-swiping');
    panel.style.transform = 'translateX(' + swipeCurrentDx + 'px)';
    e.preventDefault();
  }, { passive: false });
  panel.addEventListener('touchend', function () {
    if (!isTrackingSwipe) return;
    var dx = swipeCurrentDx;
    var horizontal = isHorizontalSwipe === true;
    var velocity = Math.abs(dx) / Math.max(1, Date.now() - swipeStartTime);
    var shouldClose = horizontal && (dx <= -60 || (dx <= -30 && velocity >= 0.35));
    if (shouldClose) {
      isTrackingSwipe = false;
      isHorizontalSwipe = null;
      swipeCurrentDx = 0;
      panel.classList.remove('is-swiping');
      panel.classList.add('is-swipe-closing');
      panel.style.transform = '';
      openToc(false);
      var onEnd = function (ev) {
        if (ev.target !== panel || ev.propertyName !== 'transform') return;
        panel.removeEventListener('transitionend', onEnd);
        clearSwipeClosing();
      };
      panel.addEventListener('transitionend', onEnd);
      window.clearTimeout(swipeCloseTimer);
      swipeCloseTimer = window.setTimeout(function () {
        panel.removeEventListener('transitionend', onEnd);
        clearSwipeClosing();
      }, 260);
    } else {
      resetSwipeState();
    }
  });
  panel.addEventListener('touchcancel', function () {
    if (!isTrackingSwipe) return;
    resetSwipeState();
  });
  if (narrowQuery.addEventListener) {
    narrowQuery.addEventListener('change', syncViewportMode);
  } else if (narrowQuery.addListener) {
    narrowQuery.addListener(syncViewportMode);
  }
  window.addEventListener('scroll', scheduleRailOffsetUpdate, { passive: true });
  window.addEventListener('resize', scheduleRailOffsetUpdate, { passive: true });
  window.addEventListener('load', scheduleRailOffsetUpdate, { passive: true });
  window.addEventListener('pageshow', scheduleRailOffsetUpdate, { passive: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleRailOffsetUpdate);
  }
  if (header && window.ResizeObserver) {
    new ResizeObserver(scheduleRailOffsetUpdate).observe(header);
  }
  syncViewportMode();
  setActive(0);
});
