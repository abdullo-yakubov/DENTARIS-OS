// Applies the stored theme before first paint to avoid a flash. A separate file: the production CSP forbids inline scripts.
(function () {
  try {
    var t = localStorage.getItem('dentalis.theme') || 'system';
    var dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {}
})();
