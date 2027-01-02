(function() {
  const activeDialogs = new Set();
  const scrollLocks = new Set();
  const root = document.documentElement;

  // Why: Centralize scroll locking so classic scrollbars disappearing under html { overflow: hidden }
  // won't shift position: fixed UI (e.g. .mask-border::before); scrollbar-gutter: stable did not prevent that shift.
  function lockScroll(key) {
    if (scrollLocks.has(key)) return;
    if (scrollLocks.size === 0) {
      const scrollbarWidth = Math.max(0, window.innerWidth - root.clientWidth);
      root.style.setProperty('--scrollbar-compensation', scrollbarWidth + 'px');
      root.classList.add('is-scroll-locked');
    }
    scrollLocks.add(key);
  }

  function unlockScroll(key) {
    if (!scrollLocks.delete(key)) return;
    if (scrollLocks.size === 0) {
      root.classList.remove('is-scroll-locked');
      root.style.removeProperty('--scrollbar-compensation');
    }
  }

  function syncRootState() {
    const hasOpenDialog = [...activeDialogs].some(dialog => dialog.open);
    if (!hasOpenDialog && activeDialogs.size === 0) {
      unlockScroll('modal');
    }
  }

  function open(dialog) {
    if (dialog.open) return;
    lockScroll('modal');
    activeDialogs.add(dialog);
    dialog.showModal();
  }

  function close(dialog) {
    if (!dialog.open) return Promise.resolve();
    dialog.close();
    const transitions = dialog.getAnimations({ subtree: true });
    return Promise.all(transitions.map(animation => animation.finished.catch(() => {}))).then(() => {
      if (dialog.open) return;
      activeDialogs.delete(dialog);
      syncRootState();
    });
  }

  window.ModalLayer = { open, close, lockScroll, unlockScroll };
})();
