import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

const eslint = new ESLint();
const lint = async (code: string, filePath = 'src/features/x/view.tsx'): Promise<number> => {
  const [r] = await eslint.lintText(code, { filePath });
  return r!.messages.filter((m) => m.ruleId === 'texte/fest').length;
};

test('fester Text in der Oberfläche fällt auf', async () => {
  for (const code of ['const A = () => <p>Sichern</p>;', 'const A = () => <button aria-label="Zu" />;', "const A = (p: { a: boolean }) => <p>{p.a ? 'An' : null}</p>;", 'const A = (p: { n: number }) => <p>{`${p.n} Zeilen`}</p>;', "const a = { id: 'x', label: 'Duplizieren' };"]) expect(await lint(code), code).toBe(1);
});

test('Wörterbuch, Zeichen und Technisches bleiben erlaubt', async () => {
  for (const code of ['const A = (p: { t: { save: string } }) => <p aria-label={p.t.save}>{p.t.save} · 2</p>;', "const a = { id: 'x', icon: 'kopie', label: { de: 'Ja', en: 'Yes' } };", 'const A = () => <div className="ui-row" role="option" />;']) expect(await lint(code), code).toBe(0);
  expect(await lint('const A = () => <p>Bausteine</p>;', 'src/dev/x.tsx')).toBe(0);
});
