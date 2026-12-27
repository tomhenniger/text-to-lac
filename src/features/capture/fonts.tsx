import { useState } from 'react';
import { pickFiles } from '../../app/files.ts';
import { notify, report } from '../../app/notify.ts';
import { back } from '../../app/route.ts';
import { WizardFrame } from '../../app/wizard-frame.tsx';
import type { HandFont } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useTexts } from '../../i18n/index.ts';
import { newId } from '../../store/ids.ts';
import { addFont, changeFont, deleteFont, importFile, useLibrary } from '../../store/library.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { Menu } from '../../ui/menu.tsx';
import { Empty } from '../../ui/status.tsx';
import { ProofView, useProof } from './proof.tsx';
import { saveFont, writeWith } from './review.tsx';
import { texts } from './review-texts.ts';
import { step } from './session.ts';

/** Eigene Schriften: ansehen, benutzen, sichern, laden, löschen. */
export default function Fonts() {
  const t = useTexts(texts);
  const fonts = useLibrary((s) => s.fonts);
  const load = async (): Promise<void> => {
    for (const file of await pickFiles(['json', 'handschrift'])) {
      const { fonts: got } = await importFile(file);
      if (got.length) notify({ tone: 'info', title: { de: texts.loaded.de(got.map((x) => x.name).join(', ')), en: texts.loaded.en(got.map((x) => x.name).join(', ')) } });
    }
  };
  return (
    <WizardFrame
      leave={{ label: t.done, run: back }}
      foot={
        <span className="ui-end">
          <Button variant="ghost" size="lg" icon="ordner" onClick={() => void load().catch(report)}>
            {t.load}
          </Button>
          <Button variant="primary" size="lg" icon="plus" onClick={() => step('wahl', { font: null, umfang: null })}>
            {t.create}
          </Button>
        </span>
      }
    >
      <div className="cap-page">
        <h1>{t.fonts}</h1>
        <p className="ui-quiet">{t.fontsText}</p>
        {fonts.length ? (
          <ul className="cap-fonts">
            {fonts.map((x) => (
              <Row key={x.id} font={x} />
            ))}
          </ul>
        ) : (
          <Empty text={t.none} />
        )}
      </div>
    </WizardFrame>
  );
}

function Row({ font }: { font: HandFont }) {
  const t = useTexts(texts);
  const f = useFormat();
  const [name, setName] = useState(font.name);
  const proof = useProof(font, t.proof, 5, null, SEED);
  const rename = (): void => {
    const next = name.trim().slice(0, 100);
    if (next && next !== font.name) void changeFont(font.id, (x) => ({ ...x, name: next })).catch(report);
    else setName(font.name);
  };
  const remove = async (): Promise<void> => {
    await deleteFont(font.id);
    notify({ tone: 'info', title: { de: texts.removed.de(font.name), en: texts.removed.en(font.name) }, actions: [{ label: texts.restore, run: () => void addFont(font).catch(report) }] });
  };
  return (
    <li>
      <ProofView proof={proof} x={6} y={7} w={(proof?.w ?? 170) + 12} h={20} pen={0.55} label={t.proofLabel(t.proof)} />
      <div className="cap-font">
        <span className="min-w-0 flex-1">
          <input className="cap-name" aria-label={t.name} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          <span className="ui-hint block">
            {t.own(font.glyphs.length)} · {t.changed} {f.date(new Date(font.updatedAt))}
          </span>
        </span>
        <Button size="md" onClick={() => step('pruefen', { font: font.id })}>
          {t.open}
        </Button>
        <Button size="md" onClick={() => void writeWith(font, t.textLayer).catch(report)}>
          {t.use}
        </Button>
        <Menu
          align="end"
          items={[
            { id: 'file', label: t.toFile, icon: 'runterladen', run: () => saveFont(font) },
            { id: 'sheet', label: t.testSheet, icon: 'blatt', run: () => step('pruefblatt', { font: font.id }) },
            { id: 'copy', label: t.copy, icon: 'kopie', run: () => void addFont({ ...font, id: newId(), name: t.copyName(font.name) }).catch(report) },
            null,
            { id: 'remove', label: t.remove, icon: 'papierkorb', run: () => void remove().catch(report) },
          ]}
        >
          <IconButton icon="mehr" size="md" label={t.more(font.name)} />
        </Menu>
      </div>
    </li>
  );
}
const SEED = { seed: 6 };
