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
 * The final list is tuned by the sketch test (issue #4).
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
		description: "Santa Claus, a bearded man with a red hat and suit",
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
		description: "a wrapped gift box with a ribbon and bow",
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
		description: "a Christmas stocking, a large sock hung up for gifts",
	},
	{
		id: "bell",
		label: { en: "Bell", sv: "Bjällra", es: "Campana" },
		description: "a jingle bell or church bell",
	},
	{
		id: "ornament",
		label: { en: "Bauble", sv: "Julgranskula", es: "Bola de Navidad" },
		description: "a round Christmas bauble ornament hanging from a hook",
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
		description: "a lit candle with a flame",
	},
	{
		id: "elf",
		label: { en: "Elf", sv: "Tomtenisse", es: "Duende" },
		description: "a Christmas elf with pointy ears and a pointy hat",
	},
	{
		id: "wreath",
		label: { en: "Wreath", sv: "Julkrans", es: "Corona navideña" },
		description: "a round Christmas wreath of green leaves with a bow",
	},
	{
		id: "angel",
		label: { en: "Angel", sv: "Ängel", es: "Ángel" },
		description: "an angel with wings and a halo",
	},
	{
		id: "chimney",
		label: { en: "Chimney", sv: "Skorsten", es: "Chimenea del techo" },
		description: "a brick chimney on a rooftop",
	},
	{
		id: "mitten",
		label: { en: "Mitten", sv: "Vante", es: "Guante" },
		description: "a mitten, a winter glove with a thumb",
	},
	{
		id: "hot_cocoa",
		label: { en: "Hot cocoa", sv: "Varm choklad", es: "Chocolate caliente" },
		description: "a mug of hot cocoa with steam",
	},
	{
		id: "fireplace",
		label: { en: "Fireplace", sv: "Öppen spis", es: "Chimenea encendida" },
		description: "a fireplace with a burning fire",
	},
	{
		id: "holly",
		label: { en: "Holly", sv: "Järnek", es: "Acebo" },
		description: "holly leaves with red berries",
	},
	{
		id: "penguin",
		label: { en: "Penguin", sv: "Pingvin", es: "Pingüino" },
		description: "a penguin",
	},
	{
		id: "polar_bear",
		label: { en: "Polar bear", sv: "Isbjörn", es: "Oso polar" },
		description: "a polar bear",
	},
	{
		id: "scarf",
		label: { en: "Scarf", sv: "Halsduk", es: "Bufanda" },
		description: "a knitted winter scarf",
	},
	{
		id: "cookies",
		label: { en: "Cookies", sv: "Småkakor", es: "Galletas" },
		description: "a plate of cookies",
	},
	{
		id: "nutcracker",
		label: { en: "Nutcracker", sv: "Nötknäppare", es: "Cascanueces" },
		description: "a nutcracker soldier figure with a tall hat",
	},
	{
		id: "mistletoe",
		label: { en: "Mistletoe", sv: "Mistel", es: "Muérdago" },
		description: "a sprig of mistletoe with white berries",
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
