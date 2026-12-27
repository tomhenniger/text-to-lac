// Setzt Thema und Sprache, bevor die Seite zum ersten Mal gezeichnet wird. Den Rest übernimmt src/store/settings.ts.
(function () {
  var root = document.documentElement, saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('handschrift-bedienung')) || {};
  } catch (e) {
    // Ohne Speicher gilt die Vorgabe des Systems.
  }
  var dark = saved.theme === 'dunkel' || (saved.theme !== 'hell' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dunkel' : 'hell';
  root.lang = saved.lang === 'de' || saved.lang === 'en' ? saved.lang : /^de/i.test(navigator.language) ? 'de' : 'en';
})();
