// Leitet alte v1-Adressen auf die neue Anwendung um und behält alle Parameter.
(function () {
  var extra = { '/app/studio.html': {}, '/app/handschrift.html': { ansicht: 'erfassen' }, '/app/bild.html': { ansicht: 'nachzeichnen' }, '/app/misc.html': { ansicht: 'werkzeuge' } };
  var params = new URLSearchParams(location.search);
  var add = extra[location.pathname.replace(/(\.html)?$/, '.html')] || {};
  for (var key in add) if (!params.has(key)) params.set(key, add[key]);
  var query = params.toString();
  location.replace('/app/' + (query ? '?' + query : '') + location.hash);
})();
