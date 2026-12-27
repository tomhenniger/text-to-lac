import { ContextMenu as C, DropdownMenu as D, Menubar as B } from 'radix-ui';
import { type ComponentType, Fragment, type ReactElement, type ReactNode } from 'react';
import { Kbd, type Forced } from './button.tsx';
import { useDensity } from './context.tsx';
import { Icon, type IconName } from './icon.tsx';

/** Ein Menü als Daten. `null` ist ein Trennstrich. */
export type MenuEntry =
  | null
  | { title: string }
  | {
      id: string;
      label: string;
      icon?: IconName | undefined;
      shortcut?: string | undefined;
      disabled?: boolean | undefined;
      /** Mit Haken davor, wenn wahr. */
      checked?: boolean | undefined;
      run?: () => void;
      items?: readonly MenuEntry[];
    };

/** Die drei Radix-Menüs haben dieselben Teile; hier steht einmal, wie sie aussehen. */
interface Kit {
  Item: ComponentType<{ className?: string; disabled?: boolean; onSelect?: () => void; children?: ReactNode }>;
  CheckboxItem: ComponentType<{ className?: string; checked?: boolean; disabled?: boolean; onSelect?: () => void; children?: ReactNode }>;
  Separator: ComponentType;
  Label: ComponentType<{ className?: string; children?: ReactNode }>;
  Sub: ComponentType<{ children?: ReactNode }>;
  SubTrigger: ComponentType<{ className?: string; disabled?: boolean; children?: ReactNode }>;
  SubContent: ComponentType<{ className?: string; sideOffset?: number; alignOffset?: number; collisionPadding?: number; children?: ReactNode }>;
  Portal: ComponentType<{ children?: ReactNode }>;
}

function Entries({ kit: K, items, density }: { kit: Kit; items: readonly MenuEntry[]; density: string }) {
  return items.map((it, i) => {
    if (!it) return <K.Separator key={i} />;
    if ('title' in it)
      return (
        <K.Label key={i} className="ui-group-title">
          {it.title}
        </K.Label>
      );
    const disabled = it.disabled ?? false;
    const inside = (
      <>
        <span className="ui-head">{it.checked ? <Icon name="haken" size={14} /> : it.icon && <Icon name={it.icon} size={14} />}</span>
        {it.label}
      </>
    );
    if (it.items)
      return (
        <K.Sub key={it.id}>
          <K.SubTrigger className="ui-item" disabled={disabled}>
            {inside}
            <Icon name="rechts" size={14} />
          </K.SubTrigger>
          <K.Portal>
            <K.SubContent className="ui-menu" sideOffset={2} alignOffset={-4} collisionPadding={8} {...{ 'data-density': density }}>
              <Entries kit={K} items={it.items} density={density} />
            </K.SubContent>
          </K.Portal>
        </K.Sub>
      );
    const kbd = it.shortcut && <Kbd keys={it.shortcut} />;
    const select = { className: 'ui-item', disabled, ...(it.run && { onSelect: it.run }) };
    return it.checked === undefined ? (
      <K.Item key={it.id} {...select}>
        {inside}
        {kbd}
      </K.Item>
    ) : (
      <K.CheckboxItem key={it.id} {...select} checked={it.checked}>
        {inside}
        {kbd}
      </K.CheckboxItem>
    );
  });
}

/** Aufklappmenü an einem Knopf. */
export function Menu({ items, align = 'start', fit, children }: { items: readonly MenuEntry[]; align?: 'start' | 'end'; fit?: boolean; children: ReactElement }) {
  const density = useDensity();
  return (
    <D.Root modal={false}>
      <D.Trigger asChild>{children}</D.Trigger>
      <D.Portal>
        <D.Content className="ui-menu" align={align} sideOffset={4} collisionPadding={8} data-density={density} data-fit={fit || undefined}>
          <Entries kit={D as unknown as Kit} items={items} density={density} />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Kontextmenü für alles, was im `children`-Element liegt. */
export function ContextMenu({ items, children }: { items: readonly MenuEntry[]; children: ReactElement }) {
  const density = useDensity();
  return (
    <C.Root modal={false}>
      <C.Trigger asChild>{children}</C.Trigger>
      <C.Portal>
        <C.Content className="ui-menu" collisionPadding={8} data-density={density}>
          <Entries kit={C as unknown as Kit} items={items} density={density} />
        </C.Content>
      </C.Portal>
    </C.Root>
  );
}

export function MenuBar({ label, menus }: { label: string; menus: readonly { id: string; label: string; items: readonly MenuEntry[] }[] }) {
  return (
    <B.Root className="ui-menubar" aria-label={label}>
      {menus.map((m) => (
        <Fragment key={m.id}>
          <B.Menu>
            <B.Trigger>{m.label}</B.Trigger>
            <B.Portal>
              <B.Content className="ui-menu" align="start" sideOffset={4} collisionPadding={8}>
                <Entries kit={B as unknown as Kit} items={m.items} density="pro" />
              </B.Content>
            </B.Portal>
          </B.Menu>
        </Fragment>
      ))}
    </B.Root>
  );
}

export interface SelectOption<V extends string> {
  value: V;
  label: string;
  detail?: string;
  disabled?: boolean;
  /** Eigener Inhalt der Zeile, etwa eine Schriftprobe. */
  preview?: ReactNode;
}

/**
 * Auswahlliste. Gebaut auf dem Aufklappmenü, weil Radix Select ein <style> über innerHTML einsetzt und damit an
 * Trusted Types scheitert. Tippen springt zum Eintrag.
 */
export function Select<V extends string>({ label, value, onChange, options, lead, size, disabled, force, className = '' }: { label: string; value: V; onChange: (value: V) => void; options: readonly SelectOption<V>[]; lead?: ReactNode; size?: 'sm' | 'md' | 'lg'; disabled?: boolean; className?: string } & Forced) {
  const density = useDensity();
  const current = options.find((o) => o.value === value);
  return (
    <D.Root modal={false}>
      <D.Trigger asChild>
        <button type="button" className={`ui-field ${className}`} data-size={size ?? (density === 'pro' ? 'sm' : 'lg')} disabled={disabled} data-force={force} aria-label={`${label}: ${[current?.label, current?.detail].filter(Boolean).join(' ')}`}>
          {lead}
          <span className="ui-truncate">{current?.label}</span>{' '}
          {current?.detail && <span className="ui-quiet ui-num">{current.detail}</span>}
          <Icon name="runter" size={density === 'pro' ? 14 : 16} className="ui-chevron" />
        </button>
      </D.Trigger>
      <D.Portal>
        <D.Content className="ui-menu" data-fit align="start" sideOffset={4} collisionPadding={8} aria-label={label} data-density={density}>
          <D.RadioGroup value={value} onValueChange={(v) => onChange(v as V)}>
            {options.map((o) => (
              <D.RadioItem key={o.value} value={o.value} disabled={o.disabled ?? false} className="ui-item" textValue={o.label} aria-label={o.preview ? o.label : undefined}>
                <span className="ui-head">{o.value === value && <Icon name="haken" size={14} />}</span>
                {o.preview ?? o.label}
                {o.detail && <span className="ui-detail">{o.detail}</span>}
              </D.RadioItem>
            ))}
          </D.RadioGroup>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
