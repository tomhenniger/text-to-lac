import { generator } from '../engine/generators/index.ts';
import { scaleLabel } from '../engine/model3d/sheet.ts';
import type { SheetInfo } from '../engine/types.ts';
import { defineTexts, useTexts } from '../i18n/index.ts';
import { Select } from '../ui/menu.tsx';
import { Notice } from '../ui/status.tsx';

const texts = defineTexts({
  scale: { de: 'Maßstab', en: 'Scale' },
  auto: { de: 'Automatisch', en: 'Automatic' },
  tooLarge: { de: (wanted: string, now: string) => `${wanted} passt nicht auf dieses Papier. Gezeichnet ist ${now}.`, en: (wanted: string, now: string) => `${wanted} does not fit on this paper. Drawn at ${now}.` },
});
const SCALES = generator('model').params.flatMap((p) => (p.key === 'scale' && p.kind === 'select' ? p.options : [])).filter((o) => o.value !== 'auto');

/** Maßstab eines Ansichtenblatts; passt der gewählte nicht, steht dabei, was gezeichnet ist. */
export function SheetScale({ value, sheet, onChange }: { value: string; sheet: SheetInfo | undefined; onChange: (scale: string) => void }) {
  const t = useTexts(texts);
  const now = sheet && scaleLabel(sheet.scale);
  return (
    <>
      <Select label={t.scale} value={value} onChange={onChange} options={[{ value: 'auto', label: t.auto, ...(value === 'auto' && now && { detail: now }) }, ...SCALES.map((o) => ({ value: o.value, label: scaleLabel(Number(o.value)) }))]} />
      {sheet?.tooLarge && value !== 'auto' && <Notice tone="warning" title={t.tooLarge(scaleLabel(Number(value)), now!)} />}
    </>
  );
}
