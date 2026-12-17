/** Languages a phone or the Screen can show. `es` is Latin American Spanish. */
export const LANGUAGES = ["en", "sv", "es"] as const;
/** One Language id. */
export type Language = (typeof LANGUAGES)[number];

/**
 * Christmas word list. Each entry becomes one option of Jev's `word` Choice question.
 * - `id`: stable key used in messages and probabilities.
 * - `label`: text shown in the UI, per Language (`en`, `sv`, `es` = Latin American Spanish). Sentences around it stay
 *   article-free ("The word: Snowman"), so no grammatical gender is needed.
 * - `description`: English text sent to Jev as the option description. Always English, whatever the Language.
 * Descriptions match the Word picture (the picture is the spec) and name shapes only: Players draw in one ink, so colours
 *   tell Jev nothing. Each names what sets the Word apart from similar Words, never "not X". Tune with `bun run sketch`.
 */
export const WORDS = [
	{
		id: "tree",
		label: { en: "Christmas tree", sv: "Julgran", es: "Árbol de Navidad" },
		description: "a Christmas tree, a decorated pine tree with a star on top",
	},
	{
		id: "santa",
		label: { en: "Santa Claus", sv: "Tomten", es: "Papá Noel" },
		description: "Santa Claus: a jolly man with a big beard, a pointy hat with a pom-pom and a suit with a belt",
	},
	{
		id: "snowman",
		label: { en: "Snowman", sv: "Snögubbe", es: "Muñeco de nieve" },
		description: "a snowman made of stacked snowballs with a carrot nose",
	},
	{
		id: "reindeer",
		label: { en: "Reindeer", sv: "Ren", es: "Reno" },
		description: "a reindeer with antlers",
	},
	{
		id: "gift",
		label: { en: "Present", sv: "Julklapp", es: "Regalo" },
		description: "a present: a square box wrapped with a ribbon crossing over it and a bow on top",
	},
	{
		id: "star",
		label: { en: "Star", sv: "Stjärna", es: "Estrella" },
		description: "a five-pointed star",
	},
	{
		id: "candy_cane",
		label: { en: "Candy cane", sv: "Polkagriskäpp", es: "Bastón de caramelo" },
		description: "a striped candy cane shaped like a hook",
	},
	{
		id: "stocking",
		label: { en: "Stocking", sv: "Julstrumpa", es: "Bota navideña" },
		description: "a Christmas stocking: a big sock shaped like a boot with a heel and toe, and a fluffy top",
	},
	{
		id: "bell",
		label: { en: "Bell", sv: "Bjällra", es: "Campana" },
		description:
			"a jingle bell: a round ball with a slot across its lower half, a small ball inside the slot and a ring on top",
	},
	{
		id: "ornament",
		label: { en: "Bauble", sv: "Julgranskula", es: "Bola de Navidad" },
		description: "a bauble: a smooth round ball ornament with a small cap and hook on top, sometimes striped",
	},
	{
		id: "snowflake",
		label: { en: "Snowflake", sv: "Snöflinga", es: "Copo de nieve" },
		description: "a six-armed snowflake",
	},
	{
		id: "gingerbread",
		label: { en: "Gingerbread man", sv: "Pepparkaksgubbe", es: "Hombrecito de jengibre" },
		description: "a gingerbread man cookie shaped like a person",
	},
	{
		id: "sleigh",
		label: { en: "Sleigh", sv: "Släde", es: "Trineo" },
		description: "a sleigh, a sled with curved runners",
	},
	{
		id: "candle",
		label: { en: "Candle", sv: "Ljus", es: "Vela" },
		description: "a candle: a thin upright stick of wax with a wick and a teardrop-shaped flame on top",
	},
	{
		id: "elf",
		label: { en: "Elf", sv: "Tomtenisse", es: "Duende" },
		description: "an elf: a small cheerful person with pointy ears and a pointy hat",
	},
	{
		id: "wreath",
		label: { en: "Wreath", sv: "Julkrans", es: "Corona navideña" },
		description: "a wreath: a thick ring of leaves with a hollow middle, like a donut, with a few berries",
	},
	{
		id: "angel",
		label: { en: "Angel", sv: "Ängel", es: "Ángel" },
		description: "an angel with wings and a halo",
	},
	{
		id: "chimney",
		label: { en: "Chimney", sv: "Skorsten", es: "Chimenea del techo" },
		description: "a chimney: a tall stack of bricks with smoke puffing out of the top, sometimes on a roof",
	},
	{
		id: "mitten",
		label: { en: "Mitten", sv: "Vante", es: "Guante" },
		description: "a mitten: a hand-shaped glove with one separate thumb and no fingers, with a cuff at the wrist",
	},
	{
		id: "hot_cocoa",
		label: { en: "Hot cocoa", sv: "Varm choklad", es: "Chocolate caliente" },
		description: "a mug of hot cocoa: a cup with a handle, small marshmallows floating on the drink, wavy steam rising",
	},
	{
		id: "fireplace",
		label: { en: "Fireplace", sv: "Öppen spis", es: "Chimenea encendida" },
		description:
			"a fireplace: a wide frame with a mantel shelf on top and an opening at the bottom with flames and logs inside",
	},
	{
		id: "penguin",
		label: { en: "Penguin", sv: "Pingvin", es: "Pingüino" },
		description: "a penguin",
	},
	{
		id: "polar_bear",
		label: { en: "Polar bear", sv: "Isbjörn", es: "Oso polar" },
		description: "a polar bear: a big bear standing on four legs, with small round ears and a black nose",
	},
	{
		id: "scarf",
		label: { en: "Scarf", sv: "Halsduk", es: "Bufanda" },
		description: "a scarf: a long strip of striped knitted cloth with fringe at both ends, hanging or looped",
	},
	{
		id: "nutcracker",
		label: { en: "Nutcracker", sv: "Nötknäppare", es: "Cascanueces" },
		description:
			"a nutcracker: a stiff toy soldier with a tall flat-topped hat, a big square jaw with teeth, a moustache and a jacket with buttons",
	},
	{
		id: "mistletoe",
		label: { en: "Mistletoe", sv: "Mistel", es: "Muérdago" },
		description: "mistletoe: a hanging sprig with pairs of soft oval leaves and a cluster of small round berries",
	},
] as const satisfies readonly { id: string; label: Record<Language, string>; description: string }[];

/** One Christmas word. */
export type Word = (typeof WORDS)[number];
/** Id of a Christmas word, e.g. `"tree"`. */
export type WordId = Word["id"];

/** All word ids, in list order. */
export const WORD_IDS: readonly WordId[] = WORDS.map((w) => w.id);

/** Look up a word by id; `undefined` if unknown. */
export function getWord(id: string): Word | undefined {
	return WORDS.find((w) => w.id === id);
}
