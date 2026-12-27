import { useCommand } from '../../app/commands.ts';
import { useTexts } from '../../i18n/index.ts';
import { setSettings, useSettings } from '../../store/settings.ts';
import { IconButton } from '../../ui/button.tsx';
import { Switch } from '../../ui/choice.tsx';
import type { IconName } from '../../ui/icon.tsx';
import { texts } from './texts.ts';

const EDGES = [['left', 'alLinks'], ['centerX', 'alMitteH'], ['right', 'alRechts'], ['top', 'alOben'], ['centerY', 'alMitteV'], ['bottom', 'alUnten']] as const;

/** Optionen des Auswahlwerkzeugs. */
export default function SelectOptions() {
  const t = useTexts(texts);
  const snap = useSettings((s) => s.snap);
  const guides = useSettings((s) => s.guides);
  return (
    <>
      <div className="ui-group" role="group" aria-label={t.alignGroup}>
        {EDGES.map(([edge, icon]) => (
          <CommandButton key={edge} id={`studio.align-${edge}`} icon={icon} />
        ))}
      </div>
      <span className="ui-sep" />
      <div className="ui-group">
        <CommandButton id="studio.turn" icon="drehen" />
      </div>
      <span className="ui-sep" />
      <Switch inline checked={snap} onChange={(v) => setSettings({ snap: v })}>
        {t.snap}
      </Switch>
      <Switch inline checked={guides} onChange={(v) => setSettings({ guides: v })}>
        {t.guides}
      </Switch>
    </>
  );
}

function CommandButton({ id, icon }: { id: string; icon: IconName }) {
  return <IconButton icon={icon} {...useCommand(id)} />;
}
