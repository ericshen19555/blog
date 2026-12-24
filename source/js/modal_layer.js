(function() {
  const activeDialogs = new Set();
  const root = document.documentElement;

  function syncRootState() {
    const hasOpenDialog = [...activeDialogs].some(dialog => dialog.open);
    if (!hasOpenDialog && activeDialogs.size === 0) {
      root.classList.remove('modal-open', 'modal-has-scrollbar');
    }
  }

  function open(dialog) {
    if (dialog.open) return;
    const hadScrollbar = root.classList.contains('modal-has-scrollbar') || window.innerWidth > root.clientWidth;
    activeDialogs.add(dialog);
    dialog.showModal();
    root.classList.add('modal-open');
    root.classList.toggle('modal-has-scrollbar', hadScrollbar);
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

  window.ModalLayer = { open, close };
})();
