import { defineTexts, useTexts } from '../i18n/index.ts';
import { IconButton } from '../ui/button.tsx';
import { runId } from './commands.ts';

const texts = defineTexts({ photo: { de: 'Foto der Platte', en: 'Photo of the plate' } });
/** Führt aus jedem Editor zum Foto der Platte und danach hierher zurück. */
export const PlateButton = () => <IconButton icon="kamera" size="md" variant="ghost" className="ui-plate" label={useTexts(texts).photo} onClick={() => runId('plate.photo')} />;
