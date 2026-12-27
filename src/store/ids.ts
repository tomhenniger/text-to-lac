export const newId = (): string => crypto.randomUUID();
export const now = (): string => new Date().toISOString();

/** Dateien heißen nach ihrem Inhalt: Dieselbe Datei liegt nur einmal in der Datenbank. */
export async function contentId(data: BufferSource): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(hash.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}
