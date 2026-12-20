(() => {
  const search = document.getElementById('releaseSearch');
  if (search) {
    const notes = Array.from(document.querySelectorAll('.releases article'), article => ({
      article, text: article.textContent.toLowerCase()
    }));
    search.addEventListener('input', () => {
      const query = search.value.trim().toLowerCase();
      let count = 0;
      for (const {article, text} of notes) {
        article.hidden = !text.includes(query);
        if (!article.hidden) count++;
      }
      document.getElementById('matches').textContent = !query ? '' :
        count ? count + (count === 1 ? ' release' : ' releases') : 'No releases found. Try a version or camera brand.';
    });
  }

  const tabs = Array.from(document.querySelectorAll('#guest [role=tab]'));
  tabs.forEach((tab, index) => {
    tab.addEventListener('keydown', event => {
      const targets = {ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1};
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      const next = tabs[(targets[event.key] + tabs.length) % tabs.length];
      next.focus();
      next.click();
    });
  });

  const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  for (const art of document.querySelectorAll('.screen-frame')) {
    art.addEventListener('pointermove', event => {
      if (!motion.matches) return;
      const box = art.getBoundingClientRect();
      const range = 5;
      art.style.setProperty('--tilt-x', (0.5 - (event.clientY - box.top) / box.height) * range + 'deg');
      art.style.setProperty('--tilt-y', ((event.clientX - box.left) / box.width - 0.5) * range + 'deg');
    });
    art.addEventListener('pointerleave', () => {
      art.style.removeProperty('--tilt-x');
      art.style.removeProperty('--tilt-y');
    });
  }
})();
