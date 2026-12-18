// src/clients/viewer/src/runtime/input.ts
var e = "pointer";
addEventListener("keydown", () => {
	e = "key";
}, !0), addEventListener("pointerdown", () => {
	e = "pointer";
}, !0);
var t = () => e === "key";
export { t as lastInputWasKey };
