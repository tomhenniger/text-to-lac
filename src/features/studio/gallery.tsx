import { useMemo, useState } from 'react';
import { report } from '../../app/notify.ts';
import { Thumb } from '../../app/thumb.tsx';
import { chooseTool, SELECT } from '../../app/tool.ts';
import { GENERATORS, type Generator } from '../../engine/generators/index.ts';
import type { Pen } from '../../engine/types.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { addSpotifyCode } from '../../store/imports.ts';
import { Button } from '../../ui/button.tsx';
import { Field } from '../../ui/field.tsx';
import { Icon, type IconName } from '../../ui/icon.tsx';
import { moveFocus } from '../../ui/context.tsx';
import { errorLabel } from '../../app/notify.ts';
import { generatorContent, insertGenerator, placeGenerator } from './place-tool.ts';
import { usePreview } from './previews.ts';
import { setStudio, useStudio } from './state.ts';
import { shapeTexts } from './layer-texts.ts';

export const GROUPS = [
  ['picture', ['model', 'tsp', 'wave']],
  ['pattern', ['contours', 'flow', 'ridges', 'truchet', 'voronoi', 'spacefill', 'maze']],
  ['swing', ['spiro', 'harmonograph', 'mandala', 'plant', 'shapes']],
  ['useful', ['letter', 'paper', 'qr', 'spotify', 'fxplot', 'pentest']],
] as const;
/** Farbe der Vorschau, nur zum Unterscheiden; gezeichnet wird mit dem gewählten Stift. */
const INK: Record<string, string> = { flow: '#1a6d7f', truchet: '#23408f', voronoi: '#2c6a4a', spacefill: '#1a6d7f', spiro: '#23408f', harmonograph: '#23408f', mandala: '#a63a26', plant: '#2c6a4a', shapes: '#93600f' };
const SIGNS: Partial<Record<string, IconName>> = { model: 'drehen3d', tsp: 'bild', wave: 'wellen', spotify: 'qr' };

/** Alle Generatoren nach Gruppen, jeder mit einer echten kleinen Zeichnung. */
export function Gallery({ close }: { close: () => void }) {
  const t = useTexts(shapeTexts);
  const [spotify, setSpotify] = useState(false);
  const now = useStudio((s) => s.generator.id);
  const pick = (g: Generator): void => {
    setStudio({ generator: { id: g.id, preset: g.presets[0]?.id ?? '' } });
    if (g.id === 'spotify') {
      setSpotify(true);
      return;
    }
    close();
    void insertGenerator(g.id, g.presets[0]?.id ?? '').then(() => chooseTool(SELECT), report);
  };
  if (spotify) return <Spotify back={() => setSpotify(false)} close={close} />;
  return (
    <div className="gallery" onKeyDown={(e) => moveFocus(e)}>
      {GROUPS.map(([group, ids]) => (
        <section key={group} aria-label={t[group]}>
          <h3 className="ui-group-title">{t[group]}</h3>
          <div>
            {ids.map((id) => {
              const g = GENERATORS.find((x) => x.id === id)!;
              return <Tile key={id} generator={g} active={id === now} onClick={() => pick(g)} />;
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Tile({ generator: g, active, onClick }: { generator: Generator; active: boolean; onClick: () => void }) {
  const label = useLabel();
  const pen: Pen = useMemo(() => ({ color: INK[g.id] ?? '#24272b', width: 0.3 }), [g.id]);
  const content = useMemo(() => (g.needs ? null : generatorContent(g.id, g.presets[0]?.id ?? '')), [g]);
  const items = usePreview(content, pen);
  return (
    <button type="button" className="tile" aria-current={active || undefined} title={label(g.hint)} onClick={onClick}>
      <span>{g.needs ? <Icon name={SIGNS[g.id] ?? 'datei'} size={28} /> : items && <Thumb items={items} width={76} height={58} />}</span>
      {label(g.label)}
    </button>
  );
}

const EXAMPLE = 'https://open.spotify.com/track/…';
function Spotify({ back, close }: { back: () => void; close: () => void }) {
  const t = useTexts(shapeTexts);
  const label = useLabel();
  const [link, setLink] = useState('');
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const go = async (): Promise<void> => {
    setState({ busy: true, error: null });
    try {
      const asset = await addSpotifyCode(link);
      await placeGenerator('spotify', '', null, asset);
      close();
      chooseTool(SELECT);
    } catch (e) {
      setState({ busy: false, error: label(errorLabel(e)) });
    }
  };
  return (
    <form
      className="grid gap-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <Field label={t.spotifyLink} autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder={EXAMPLE} error={state.error} />
      <p className="ui-hint">{t.spotifyHint}</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={back}>{t.back}</Button>
        <Button type="submit" disabled={!link.trim() || state.busy}>{state.busy ? t.fetching : t.fetchCode}</Button>
      </div>
    </form>
  );
}
