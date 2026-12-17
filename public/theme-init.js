(function () {
  try {
    var stored = window.localStorage.getItem('credibas-theme-v2');
    var colors = {
      gold: '#f2f6ef',
      green: '#16211f',
      gray: '#18181b',
      ocean: '#0c1a2b',
      sunset: '#fbf3ec',
    };
    var mode =
      stored === 'dark' || stored === 'green'
        ? 'green'
        : stored && Object.prototype.hasOwnProperty.call(colors, stored)
          ? stored
          : 'gold';
    if (mode === 'green') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', mode);
    }
    var meta = document.getElementById('theme-color-meta');
    if (meta) {
      meta.setAttribute('content', colors[mode]);
    }
  } catch (error) {
    /* Sin acceso a localStorage se usa el tema claro (oro) por defecto. */
  }
})();
