import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

test("the call overlay's lazy video view resolves to a function for Fabric", async () => {
	const source = readFileSync(
		new URL("../components/chat/CallOverlay.tsx", import.meta.url),
		"utf8",
	);
	const overlay = ts.createSourceFile(
		"CallOverlay.tsx",
		source,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TSX,
	);
	const view = overlay.statements
		.filter(ts.isVariableStatement)
		.flatMap((statement) => [...statement.declarationList.declarations])
		.find((declaration) => declaration.name.getText(overlay) === "RTCView");
	const { outputText } = ts.transpileModule(
		`exports.view = ${view.initializer.getText(overlay)};`,
		{
			compilerOptions: {
				jsx: ts.JsxEmit.React,
				module: ts.ModuleKind.CommonJS,
			},
		},
	);
	const mock = { RTCView: "RTCVideoView" };
	const exports = {};
	const load = new Function("exports", "require", "lazy", "React", outputText);
	load(
		exports,
		() => mock,
		(loader) => loader,
		{
			createElement: (type, props) => ({ type, props }),
		},
	);
	const { default: Component } = await exports.view();
	assert.equal(typeof Component, "function");
	assert.deepEqual(Component({ streamURL: "local" }), {
		type: "RTCVideoView",
		props: { streamURL: "local" },
	});
});
