/**
 * Lint-Regel: Kein fester Text in der Oberfläche. Alles, was Menschen lesen oder hören, kommt aus einer `texts.ts`,
 * sonst fehlt es in der zweiten Sprache. Trifft JSX-Text, lesbare Attribute und Objektfelder mit diesen Namen.
 */
const READABLE = new Set(['aria-label', 'aria-description', 'aria-valuetext', 'aria-roledescription', 'title', 'placeholder', 'alt', 'label', 'hint', 'text', 'detail', 'beforeLabel', 'afterLabel', 'error', 'summary']);
const LETTERS = /\p{L}{2,}/u;

/** Text, der fest im Code steht, auch hinter ?:, && und in Vorlagen. */
function fixed(node) {
  switch (node?.type) {
    case 'Literal':
      return typeof node.value === 'string' && LETTERS.test(node.value) ? node : null;
    case 'TemplateLiteral':
      return node.quasis.some((q) => LETTERS.test(q.value.cooked ?? '')) ? node : null;
    case 'JSXExpressionContainer':
      return fixed(node.expression);
    case 'ConditionalExpression':
      return fixed(node.consequent) ?? fixed(node.alternate);
    case 'LogicalExpression':
      return fixed(node.left) ?? fixed(node.right);
    case 'BinaryExpression':
      return node.operator === '+' ? (fixed(node.left) ?? fixed(node.right)) : null;
    default:
      return null;
  }
}

export default {
  meta: { type: 'problem', schema: [], messages: { fixed: 'Fester Text. Gehört mit Deutsch und Englisch in die texts.ts des Ordners.' } },
  create(context) {
    const report = (node) => node && context.report({ node, messageId: 'fixed' });
    return {
      JSXText: (node) => LETTERS.test(node.value) && report(node),
      JSXAttribute: (node) => READABLE.has(node.name.name) && report(fixed(node.value)),
      'JSXElement > JSXExpressionContainer': (node) => report(fixed(node)),
      'JSXFragment > JSXExpressionContainer': (node) => report(fixed(node)),
      Property(node) {
        const key = node.key.name ?? node.key.value;
        if (READABLE.has(key) && node.parent.type === 'ObjectExpression') report(fixed(node.value));
      },
      "CallExpression[callee.name='announce']": (node) => report(fixed(node.arguments[0])),
    };
  },
};
