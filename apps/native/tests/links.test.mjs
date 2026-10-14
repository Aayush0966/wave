import assert from "node:assert/strict";
import test from "node:test";
import { splitLinks } from "../lib/links.ts";

test("plain text stays a single part", () => {
	assert.deepEqual(splitLinks("coffee on friday?"), [
		{ text: "coffee on friday?" },
	]);
});

test("links are split out without trailing punctuation", () => {
	assert.deepEqual(splitLinks("look at https://example.com/a?b=1, nice"), [
		{ text: "look at " },
		{ text: "https://example.com/a?b=1", url: "https://example.com/a?b=1" },
		{ text: ", nice" },
	]);
	assert.deepEqual(splitLinks("(see www.example.com)"), [
		{ text: "(see " },
		{ text: "www.example.com", url: "https://www.example.com" },
		{ text: ")" },
	]);
});

test("only web links become tappable", () => {
	assert.deepEqual(splitLinks("javascript:alert(1)"), [
		{ text: "javascript:alert(1)" },
	]);
});
