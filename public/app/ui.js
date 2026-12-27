// Alle Seiten aus Version 1 laden diese Datei. Kommt eine davon noch aus dem Zwischenspeicher, holt das Neuladen die Weiterleitung.
(function () {
  try {
    if (sessionStorage.getItem('handschrift-v1')) return;
    sessionStorage.setItem('handschrift-v1', '1');
  } catch (e) {
    return;
  }
  location.reload();
})();
