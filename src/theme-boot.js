// Runs in <head> before the page paints, so the page never flashes the wrong look.
// Classic is the default; only a saved Neon choice (once called 'modern') switches to Neon.
// Kept tiny and dependency-free; src/theme.js owns the setting after load.
(function () {
  var theme = 'classic';
  try {
    var saved = localStorage.getItem('leakyaces.theme');
    if (saved === 'neon' || saved === 'modern') theme = 'neon';
  } catch (e) { /* storage blocked */ }
  document.documentElement.setAttribute('data-theme', theme);
  if (theme === 'neon') {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', '#120d26');
  }
})();
