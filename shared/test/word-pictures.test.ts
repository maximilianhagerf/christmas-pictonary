import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { LANGUAGES, WORDS } from "../src/index";

/** Where the client serves Word pictures from (`client/src/components/WordPicture.tsx`). */
const PICTURES = join(import.meta.dir, "../../client/public/words");

test("every Word has a Word picture", () => {
	const missing = WORDS.filter((w) => !existsSync(join(PICTURES, `${w.id}.webp`))).map((w) => w.id);
	expect(missing).toEqual([]);
});

test("every Word has a label in every Language, and labels never repeat within a Language", () => {
	for (const lng of LANGUAGES) {
		const labels = WORDS.map((w) => w.label[lng].trim());
		expect(labels.filter((l) => l === "")).toEqual([]);
		expect(new Set(labels.map((l) => l.toLowerCase())).size).toBe(labels.length);
	}
});
