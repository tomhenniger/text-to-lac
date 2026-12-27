// Leitet alte v1-Adressen auf die neue Anwendung um und behält alle Parameter.
(function () {
  var extra = { '/app/studio.html': {}, '/app/handschrift.html': { ansicht: 'erfassen' }, '/app/bild.html': { ansicht: 'nachzeichnen' }, '/app/misc.html': { ansicht: 'werkzeuge' } };
  var params = new URLSearchParams(location.search);
  var add = extra[location.pathname.replace(/(\.html)?$/, '.html')] || {};
  for (var key in add) if (!params.has(key)) params.set(key, add[key]);
  // Stift und SVG waren in v1 Werkzeuge unter „Misc“, hier sind es keine Generatoren.
  if (/^(pen|svg)$/.test(params.get('tool')) && params.get('ansicht') === 'werkzeuge') params.delete('ansicht');
  var query = params.toString();
  location.replace('/app/' + (query ? '?' + query : '') + location.hash);
})();
