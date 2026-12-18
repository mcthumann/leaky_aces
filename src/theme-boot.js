// Runs in <head> before the page paints, so the page never flashes the wrong look.
// Modern is the default; only a saved Classic choice switches to Classic.
// Kept tiny and dependency-free; src/theme.js owns the setting after load.
(function () {
  var theme = 'modern';
  try { if (localStorage.getItem('leakyaces.theme') === 'classic') theme = 'classic'; } catch (e) { /* storage blocked */ }
  document.documentElement.setAttribute('data-theme', theme);
  if (theme === 'classic') {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', '#111214');
  }
})();
