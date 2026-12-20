(() => {
  const screens = [
    ['interact_image_1', 'Welcome'],
    ['interact_image_2', 'Pick a layout'],
    ['Interact_image_3', 'Review and retake'],
    ['interact_image_4', 'Select photos'],
    ['app_image_3', 'Choose a frame'],
    ['interact_image_7', 'Print and download']
  ];
  const image = document.getElementById('guestScreen');
  const label = document.getElementById('screenLabel');
  const tips = [
    'Guests tap the welcome screen to begin their session.',
    'Offer a selection of layouts so guests can pick the format they want to take home.',
    'Guests can choose a single photo to retake and keep the rest of the session.',
    'Guests pick their favorite shots and see how they fit on the strip before printing.',
    'Guests can change the tone and frame while previewing the finished strip.',
    'Guests collect their prints and scan the QR code to download a digital copy.'
  ];
  const steps = document.querySelectorAll('.feature-list [data-step]');
  let current = 3;
  function showGuest(index) {
    current = (index + screens.length) % screens.length;
    const [file, title] = screens[current];
    image.src = image.parentElement.href = '/' + file + '.webp';
    image.alt = 'Guest screen — ' + title;
    label.textContent = '0' + (current + 1) + ' / 06   ' + title;
    document.querySelector('#feature-description').textContent = tips[current];
    steps.forEach(button => button.setAttribute('aria-pressed', String(+button.dataset.step === current)));
  }
  steps.forEach(button => button.addEventListener('click', () => showGuest(+button.dataset.step)));
  document.querySelectorAll('.walk [data-move]').forEach(button =>
    button.addEventListener('click', () => showGuest(current + Number(button.dataset.move))));
  const focusButtons = document.querySelectorAll('.focus-controls button');
  focusButtons.forEach(button => button.addEventListener('click', () => {
    focusButtons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  }));
})();
