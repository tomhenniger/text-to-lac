import art from './tiles.json';

type Art = { box: string; g: readonly (readonly [color: string, width: number, d: string])[] };
/** Vorab gerechnete Ergebnisse der Generatoren, in Zwanzigstelmillimetern. */
export const TileArt = ({ id }: { id: string }) => {
  const { box, g } = (art as unknown as Record<string, Art>)[id]!;
  return (
    <svg viewBox={box} aria-hidden="true">
      {g.map(([color, width, d], i) => (
        <path key={i} className="ui-line" d={d} stroke={color} strokeWidth={width} />
      ))}
    </svg>
  );
};
