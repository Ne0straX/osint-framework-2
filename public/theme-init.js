// Runs before the page paints: a chosen theme ('light' | 'dark') is applied at once, so it never flashes the other
// one. Nothing stored means follow the device.
(function () {
  try {
    var t = localStorage.getItem('nx-theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* storage blocked: follow the device */ }
})();
