// Keep interactive controls, QR codes and transaction details immediately usable.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const artwork = [
    '#hero img', '.studio-band img', 'img.studio-photo', 'img.guide-photo',
    'img.gear', '.demo-panel img', '.screen-frame img'
  ].join(', ');

  function update(photo) {
    photo.classList.toggle('is-loading', Boolean(photo.getAttribute('src')) && !photo.complete);
  }

  function finish(event) {
    const photo = event.target;
    if (!(photo instanceof HTMLImageElement) || !photo.matches(artwork)) return;
    const pending = photo.classList.contains('is-loading');
    update(photo);
    if (pending && !photo.classList.contains("arriving") && photo.complete && photo.naturalWidth && !reduced.matches && photo.animate) {
      photo.animate([{opacity:.45}, {opacity:1}], {duration:220});
    }
  }

  document.addEventListener('load', finish, true);
  document.addEventListener('error', finish, true);
  // Auth tabs and the guest walkthrough reuse images with different sources.
  const sources = new MutationObserver(records => {
    for (const record of records) update(record.target);
  });
  document.querySelectorAll(artwork).forEach(photo => {
    update(photo);
    sources.observe(photo, {attributes:true, attributeFilter:['src', 'srcset']});
  });

  if (reduced.matches || !('IntersectionObserver' in window)) return;
  const sections = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      sections.unobserve(entry.target);
      if (!reduced.matches && !entry.target.matches(':focus-within, :target')) {
        entry.target.classList.add('arriving');
      }
    }
  });
  document.querySelectorAll([
    '.studio-band .edition', '.guide-row', '.releases article', '.workspace-page > .showroom',
    '.admin-demo', '.policy-text h2', '.access-body .studio-photo', '.checkout .studio-photo',
    '.ops-heading .studio-photo', '.account-intro .studio-photo'
  ].join(', ')).forEach(section => sections.observe(section));
})();
