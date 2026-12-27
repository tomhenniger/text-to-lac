// frame-ancestors wirkt in einem Meta-Tag nicht. Fremde Seiten sollen die App trotzdem nicht einrahmen können.
if (window.top !== window.self) {
  document.documentElement.replaceChildren();
  throw new Error('Handschrift läuft nicht in fremden Rahmen.');
}
export {};
