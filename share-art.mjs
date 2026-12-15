import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
const colors = [
  "#ff5378",
  "#ff9349",
  "#ffde55",
  "#57e0a6",
  "#53b6fa",
  "#b28aff",
];
const rainbow = colors
  .map((c, i) => '<stop offset="' + i * 20 + '%" stop-color="' + c + '"/>')
  .join("");
const defs =
  '<defs><linearGradient id="rain" x2="95%" y2="30%">' +
  rainbow +
  "</linearGradient></defs>";
const portrait = readFileSync("public/icon.svg", "utf8")
  .split('<path fill="#ffc398"')[1]
  .split("</svg>")[0];
const face =
  '<path fill="#ffc398"' +
  portrait.replace("#ffce63", "url(#rain)") +
  '<path fill="#ff5086" d="M90 97l-6-6a3.5 3.5 0 0 1 6-4 3.5 3.5 0 0 1 6 4Z"/><path d="M88 63l-9 16m17-16L85 82" stroke="#ffffff" opacity=".25" stroke-width="3"/>';
const avatar =
  '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 128 128">' +
  defs +
  '<rect width="128" height="128" rx="34" fill="url(#rain)"/><rect x="4" y="4" width="120" height="120" rx="30" fill="#caacff"/>' +
  face +
  "</svg>";
writeFileSync("public/jhoco.svg", avatar);
await sharp(Buffer.from(avatar)).png().toFile("public/jhoco.png");
const stripes = colors
  .map(
    (color, i) =>
      '<path d="M-120 ' +
      (280 + i * 40) +
      " Q230 " +
      (150 + i * 40) +
      " 600 " +
      (350 + i * 40) +
      " T1320 " +
      (310 + i * 40) +
      '" fill="none" stroke="' +
      color +
      '" stroke-width="41"/>',
  )
  .join("");
const svg = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
${defs}<defs><radialGradient id="bg"><stop stop-color="#613e9e"/><stop offset="1" stop-color="#211436"/></radialGradient></defs>
<rect width="1200" height="630" fill="url(#bg)"/>
<g opacity=".85">${stripes}</g>
<circle cx="600" cy="252" r="217" fill="#1e112f" stroke="url(#rain)" stroke-width="12"/>
<circle cx="600" cy="252" r="195" fill="#c8acff"/>
<g transform="translate(410 57) scale(2.97)">${face}</g>
<g fill="#ffeda8"><path id="star" d="M330 105q5 38 36 42-31 4-36 42-5-38-36-42 31-4 36-42"/><path d="M888 165q7 52 52 58-45 6-52 58-7-52-52-58 45-6 52-58"/><circle cx="850" cy="109" r="10"/><circle cx="262" cy="196" r="8"/></g>
<text x="600" y="567" font-family="Arial" font-weight="900" font-size="112" text-anchor="middle" fill="#fff" stroke="#211436" stroke-width="18" paint-order="stroke">Jhocobai</text>
</svg>`;
await sharp(Buffer.from(svg)).png().toFile("public/jhocobai-pride.png");
