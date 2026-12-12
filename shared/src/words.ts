/**
 * Christmas word list. Each entry becomes one option of Jev's `word` Choice question.
 * - `id`: stable key used in messages and probabilities.
 * - `label`: text shown in the UI.
 * - `description`: English text sent to Jev as the option description.
 * The final list is tuned by the sketch test (issue #4).
 */
export const WORDS = [
	{ id: "tree", label: "Christmas tree", description: "a Christmas tree, a decorated pine tree with a star on top" },
	{ id: "santa", label: "Santa Claus", description: "Santa Claus, a bearded man with a red hat and suit" },
	{ id: "snowman", label: "Snowman", description: "a snowman made of stacked snowballs with a carrot nose" },
	{ id: "reindeer", label: "Reindeer", description: "a reindeer with antlers" },
	{ id: "gift", label: "Present", description: "a wrapped gift box with a ribbon and bow" },
	{ id: "star", label: "Star", description: "a five-pointed star" },
	{ id: "candy_cane", label: "Candy cane", description: "a striped candy cane shaped like a hook" },
	{ id: "stocking", label: "Stocking", description: "a Christmas stocking, a large sock hung up for gifts" },
	{ id: "bell", label: "Bell", description: "a jingle bell or church bell" },
	{ id: "ornament", label: "Bauble", description: "a round Christmas bauble ornament hanging from a hook" },
	{ id: "snowflake", label: "Snowflake", description: "a six-armed snowflake" },
	{ id: "gingerbread", label: "Gingerbread man", description: "a gingerbread man cookie shaped like a person" },
	{ id: "sleigh", label: "Sleigh", description: "a sleigh, a sled with curved runners" },
	{ id: "candle", label: "Candle", description: "a lit candle with a flame" },
	{ id: "elf", label: "Elf", description: "a Christmas elf with pointy ears and a pointy hat" },
	{ id: "wreath", label: "Wreath", description: "a round Christmas wreath of green leaves with a bow" },
	{ id: "angel", label: "Angel", description: "an angel with wings and a halo" },
	{ id: "chimney", label: "Chimney", description: "a brick chimney on a rooftop" },
	{ id: "mitten", label: "Mitten", description: "a mitten, a winter glove with a thumb" },
	{ id: "hot_cocoa", label: "Hot cocoa", description: "a mug of hot cocoa with steam" },
	{ id: "fireplace", label: "Fireplace", description: "a fireplace with a burning fire" },
	{ id: "holly", label: "Holly", description: "holly leaves with red berries" },
	{ id: "penguin", label: "Penguin", description: "a penguin" },
	{ id: "polar_bear", label: "Polar bear", description: "a polar bear" },
	{ id: "scarf", label: "Scarf", description: "a knitted winter scarf" },
	{ id: "cookies", label: "Cookies", description: "a plate of cookies" },
	{ id: "nutcracker", label: "Nutcracker", description: "a nutcracker soldier figure with a tall hat" },
	{ id: "mistletoe", label: "Mistletoe", description: "a sprig of mistletoe with white berries" },
] as const;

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
