// The built-in tokenizer (Kieran, 6 Dec): file names, the save folder, how the picture fills the frame, and the wiring.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./harness.mjs";
const T = await import("../arneyan/module/tokenizer.mjs");
assert.equal(T.tokenFileName("Cora'zaun the Bold", 123), "cora-zaun-the-bold-123.webp");
assert.equal(T.tokenFileName("Selûne's Ward", 1), "selune-s-ward-1.webp");
assert.equal(T.tokenFileName("", 5), "token-5.webp");
assert.equal(T.tokenFolder("tac"), "worlds/tac/tokens");
// A wide picture covers the frame (height fits), centred.
let p = T.placement(800, 400, 400);
assert.deepEqual([p.w, p.h, p.dx, p.dy], [800, 400, -200, 0]);
p = T.placement(400, 800, 400, { zoom: 2, x: 10, y: -20 });
assert.deepEqual([p.w, p.h, p.dx, p.dy], [800, 1600, -190, -620]);
const read = f => fs.readFileSync(new URL(`../arneyan/${f}`, import.meta.url), "utf8");
assert.match(read("module/arneyan.mjs"), /registerTokenizer\(\)/);
assert.match(read("module/sheets.mjs"), /makeToken: ArneyanActorSheet\.#makeToken/);
assert.match(read("templates/actor/actor-sheet.hbs"), /data-action="makeToken"/);
assert.match(read("styles/arneyan.css"), /\.arn-tokenizer \.arn-tk-canvas/);

assert.equal(T.imageExt("image/jpeg"), "jpg");
assert.equal(T.imageExt("image/png"), "png");
assert.equal(T.imageExt("", "Face.JPEG"), "jpeg");
assert.equal(T.imageExt("", "noext"), "png");
assert.equal(T.tokenFileName("A B", 7, "png"), "a-b-7.png");
// 0.10.168: clicking the portrait opens it (Shift-click: the plain file browser), with a Portrait only button.
assert.match(read("module/sheets.mjs"), /editImage: ArneyanActorSheet\.#editImage/);
assert.match(read("module/sheets.mjs"), /openTokenizer\(doc, \{ fromPortrait: true \}\)/);
assert.match(read("module/tokenizer.mjs"), /action: "portrait", label: "Portrait only"/);
console.log("tokenizer166 ok");
