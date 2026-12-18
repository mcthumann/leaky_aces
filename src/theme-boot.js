// Runs in <head> before the page paints, so a saved Modern look never flashes Classic first.
// Kept tiny and dependency-free; src/theme.js owns the setting after load.
(function () {
  var theme = 'classic';
  try { if (localStorage.getItem('leakyaces.theme') === 'modern') theme = 'modern'; } catch (e) { /* storage blocked */ }
  document.documentElement.setAttribute('data-theme', theme);
  if (theme === 'modern') {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', '#120d26');
  }
})();
