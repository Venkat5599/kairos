// Puts the landing (site/) and the built console (dist/app/) on one origin.
import fs from "node:fs";
const at = (p) => new URL(`../${p}`, import.meta.url);
if (!fs.existsSync(at("dist/app/index.html"))) throw new Error("dist/app is missing: run vite build first");
fs.cpSync(at("site"), at("dist"), { recursive: true });
console.log("dist/ ready: landing at /, console at /app/");
