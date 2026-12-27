// Nach dem Ausrollen kann eine zwischengespeicherte Seite nach Dateien fragen, die es nicht mehr gibt: einmal frisch laden.
var leaving = false;
// Wer die Seite verlässt, bricht laufendes Laden ab. Das ist kein fehlender Teil, ein Neuladen käme dem Wechsel in die Quere.
addEventListener('beforeunload', function () { leaving = true; });
addEventListener('error', function (e) {
  var tag = e.target && e.target.tagName;
  if (leaving || (tag !== 'SCRIPT' && tag !== 'LINK')) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem('handschrift-frisch')) < 60000) return;
    sessionStorage.setItem('handschrift-frisch', String(Date.now()));
  } catch (x) {
    return; // Ohne Gedächtnis drohte eine Schleife.
  }
  location.reload();
}, true);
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
