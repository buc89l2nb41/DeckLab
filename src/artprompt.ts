// The picture prompt shared by the local dev-server generator (Cursor agent) and the
// in-browser generator (the user's own image API key), so both give the same look.

/** one house style for every picture so the set looks like one artist's notebook */
export const HOUSE_STYLE = [
  'Art style: a page from an old alchemist\'s field notebook. Hand-drawn brown iron-gall ink linework with fine cross-hatching,',
  'washed with a few transparent watercolour tints (rust red, verdigris green, ochre), like a 19th-century natural history plate.',
  'Background: plain warm off-white paper (#efe6d2) with no scenery, no vignette and no drop shadow, so the picture can sit on the page.',
  'No text, no letters, no numbers, no labels, no border, no frame, no watermark, no signature.',
].join(' ');

export const STYLE: Record<string, string> = {
  enemy: 'Subject framing: one creature, full body, centered, three-quarter view facing left, generous empty paper around it. Square image.',
  card: 'Subject framing: a single clear object or moment that illustrates the card, centered, wider than tall (4:3). Keep it simple and readable at small size.',
  relic: 'Subject framing: one small object, centered, like a specimen sketch, square image.',
  player: 'Subject framing: one young alchemist in a hooded cloak and round brass goggles, full body, three-quarter view facing right, centered, square image.',
  scene: 'Subject framing: a wide notebook page spread (16:9) with faint sketches of laboratory glassware, shelves and margin notes drawn lightly so characters can stand in front. Very low contrast, mostly empty paper in the lower middle.',
};

/** the full prompt for one item (without file instructions) */
export function artPrompt(kind: string, name: string, description: string) {
  return [
    'Game art for an original deckbuilding card game set in a living alchemy laboratory.',
    `Subject (Korean description): ${description || name}`,
    `Name: ${name}`,
    STYLE[kind] ?? STYLE.card,
    HOUSE_STYLE,
  ].join(' ');
}
