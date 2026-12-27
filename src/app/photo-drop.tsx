import { defineTexts, useTexts } from '../i18n/index.ts';
import { Button, IconButton } from '../ui/button.tsx';
import { Icon } from '../ui/icon.tsx';
import { useMedia } from '../ui/media.ts';
import { pickFiles } from './files.ts';
import { report } from './notify.ts';
import { PHOTO_TYPES, takePhoto, useDrop } from './photo.ts';

const texts = defineTexts({
  or: { de: 'oder', en: 'or' },
  choose: { de: 'auswählen', en: 'choose files' },
  pick: { de: 'Foto auswählen', en: 'Choose a photo' },
});

/** Nimmt Fotos an: auf Telefon und Tablet mit der Kamera zuerst, am Rechner hineingezogen oder ausgewählt. */
export function PhotoDrop({ shoot, drop, hint, many = true, onFiles }: { shoot: string; drop: string; hint: string; many?: boolean; onFiles: (files: readonly File[]) => void }) {
  const t = useTexts(texts);
  const touch = useMedia('(pointer: coarse)');
  const over = useDrop(onFiles);
  const choose = (): void => void pickFiles(PHOTO_TYPES, many).then((l) => l.length && onFiles(l), report);
  return (
    <div className="ui-photo-drop" data-over={over || undefined}>
      {touch ? (
        <span className="ui-shoot">
          <Button size="lg" full icon="kamera" onClick={() => void takePhoto().then((x) => x && onFiles([x]), report)}>
            {shoot}
          </Button>
          <IconButton variant="outline" size="lg" icon="bild" label={t.pick} onClick={choose} />
        </span>
      ) : (
        <>
          <Icon name="hochladen" size={22} />
          <span>
            <strong>{drop}</strong> {t.or}{' '}
            <button type="button" onClick={choose}>
              {t.choose}
            </button>
            <span className="ui-hint block">{hint}</span>
          </span>
        </>
      )}
    </div>
  );
}
