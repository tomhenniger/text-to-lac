import { EngineError } from '../engine/errors.ts';
import { spotifyUri } from '../engine/generators/codes.ts';
import { audioPeaks } from '../engine/generators/media.ts';
import { checkImage } from '../engine/imaging/header.ts';
import { MAX_MODEL_BYTES, modelFormat } from '../engine/model3d/load.ts';
import { MAX_SVG_BYTES } from '../engine/svg/xml.ts';
import { tasks } from '../workers/client.ts';
import { MAX_ASSET_BYTES } from './files.ts';
import { addAsset } from './library.ts';

/** Dateien annehmen: erst prüfen, dann ablegen. Jede Funktion liefert die Kennung für die Ebene. */

const MAX_AUDIO_BYTES = 100e6;
const tooLarge = (mb: number): EngineError => new EngineError('file-too-large', { de: `Die Datei ist größer als ${mb} MB.`, en: `The file is larger than ${mb} MB.` });

export async function addImage(file: File): Promise<string> {
  if (file.size > MAX_ASSET_BYTES) throw tooLarge(60);
  const data = await file.arrayBuffer();
  const { type } = checkImage(new Uint8Array(data));
  return addAsset('image', file.name, `image/${type}`, data);
}

export async function addMesh(file: File): Promise<string> {
  if (file.size > MAX_MODEL_BYTES) throw tooLarge(200);
  const data = await file.arrayBuffer();
  await tasks.run('checkMesh', { data, name: file.name });
  return addAsset('mesh', file.name, `model/${modelFormat(new Uint8Array(data), file.name)}`, data);
}

/** Abgelegt werden nur die Spitzen, nicht die Aufnahme. */
export async function addAudio(file: File): Promise<string> {
  if (file.size > MAX_AUDIO_BYTES) throw tooLarge(100);
  const data = await file.arrayBuffer();
  let peaks: Float32Array;
  try {
    // Nur zum Entpacken; klingen soll nichts. Niedrige Abtastrate spart Speicher.
    const audio = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(data);
    peaks = audioPeaks(audio.getChannelData(0));
  } catch {
    throw new EngineError('audio-unreadable', { de: 'Diese Audiodatei kann der Browser nicht lesen.', en: 'The browser cannot read this audio file.' });
  }
  return addAsset('audio', file.name, 'application/octet-stream', peaks.slice().buffer as ArrayBuffer);
}

/** Quelltext einer SVG für eine SVG-Ebene. Prüft, ob sie sich lesen lässt. */
export async function readSvgFile(file: File): Promise<string> {
  if (file.size > MAX_SVG_BYTES) throw tooLarge(12);
  const source = await file.text();
  await tasks.run('checkSvg', { source });
  return source;
}

/** Holt den Code zu einem Link bei Spotify. Nur auf Klick aufrufen und vorher sagen, dass Spotify den Link erfährt. */
export async function addSpotifyCode(link: string, signal?: AbortSignal): Promise<string> {
  const uri = spotifyUri(link);
  if (!uri) throw new EngineError('spotify-link', { de: 'Das ist kein Spotify-Link.', en: 'This is not a Spotify link.' });
  const failed = new EngineError('spotify-code', { de: 'Spotify hat zu diesem Link keinen Code geliefert.', en: 'Spotify did not return a code for this link.' });
  const res = await fetch(`https://scannables.scdn.co/uri/plain/svg/ffffff/black/640/${encodeURIComponent(uri)}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.any([AbortSignal.timeout(15_000), ...(signal ? [signal] : [])]) }).catch((e: unknown) => {
    if (signal?.aborted) throw e;
    throw failed;
  });
  const data = res.ok ? await res.arrayBuffer() : new ArrayBuffer(0);
  if (!data.byteLength || data.byteLength > 1e6) throw failed;
  await tasks.run('checkSvg', { source: new TextDecoder().decode(data) }, { ...(signal && { signal }) });
  return addAsset('code', uri, 'image/svg+xml', data);
}
