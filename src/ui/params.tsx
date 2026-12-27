import type { Label } from '../engine/types.ts';
import { isVisible, type Param, type ParamValue, type ParamValues } from '../engine/params.ts';
import { useLabel } from '../i18n/index.ts';
import { Field, TextArea } from './field.tsx';
import { Segmented, Switch } from './choice.tsx';
import { useDensity } from './context.tsx';
import { Select } from './menu.tsx';
import { Slider, SliderField } from './slider.tsx';

/** Baut aus der Beschreibung der Engine (`Param[]`) die passenden Regler, im Pro-Modus dicht, im einfachen groß mit Worten an den Enden (`ends`). */
export function ParamControls({ params, values, onChange, ends }: { ends?: Readonly<Record<string, readonly [Label, Label]>>; params: readonly Param[]; values: ParamValues; onChange: (key: string, value: ParamValue) => void }) {
  const density = useDensity();
  const label = useLabel();
  return params
    .filter((p) => isVisible(p, values))
    .map((p) => {
      const name = label(p.label);
      const set = (v: ParamValue): void => onChange(p.key, v);
      switch (p.kind) {
        case 'number': {
          const words = ends?.[p.key];
          const shared = { label: name, value: values[p.key] as number, onChange: set, min: p.min, max: p.max, step: p.step, unit: p.unit ?? '' };
          return density === 'pro' ? <SliderField key={p.key} {...shared} /> : <Slider key={p.key} {...shared} {...(words && { ends: [label(words[0]), label(words[1])] as const })} />;
        }
        case 'bool':
          return (
            <Switch key={p.key} checked={values[p.key] as boolean} onChange={set} {...(density === 'simple' && p.hint && { hint: label(p.hint) })}>
              {name}
            </Switch>
          );
        case 'select': {
          const options = p.options.map((o) => ({ value: o.value, label: label(o.label) }));
          const shared = { label: name, value: values[p.key] as string, onChange: set, options };
          // Kurze Wahl steht offen da, lange in einer Liste.
          const open = options.length <= 3 && options.reduce((n, o) => n + o.label.length, 0) <= 26;
          return (
            <div key={p.key}>
              <span className={density === 'pro' ? 'ui-group-title mb-1 block' : 'ui-label'}>{name}</span>
              {open ? <Segmented {...shared} full /> : <Select {...shared} />}
            </div>
          );
        }
        case 'text':
          return (
            <label key={p.key} className="block">
              <span className={density === 'pro' ? 'ui-group-title mb-1 block' : 'ui-label'}>{name}</span>
              {p.multiline ? (
                <TextArea rows={4} maxLength={p.maxLength} placeholder={p.placeholder} value={values[p.key] as string} onChange={(e) => set(e.target.value)} />
              ) : (
                <Field aria-label={name} maxLength={p.maxLength} placeholder={p.placeholder} value={values[p.key] as string} onChange={(e) => set(e.target.value)} />
              )}
            </label>
          );
      }
    });
}
