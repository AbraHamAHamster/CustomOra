// Run node tools/build.mjs after changing a source image or tools/catalog.json.
import { readFileSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";
const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const groups = JSON.parse(read("tools/catalog.json"));
const items = groups.flatMap((g) => g.items);
const media = {
  PNG: "image/png",
  JPG: "image/jpeg",
  WEBP: "image/webp",
  SVG: "image/svg+xml",
};
function embed(path) {
  assert(/^[a-z0-9-]+\/[a-z0-9-]+\.(png|jpg|svg|webp)$/.test(path));
  const mime = media[path.split(".").pop().toUpperCase()];
  return "data:" + mime + ";base64," + read(path).toString("base64");
}
function escape(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
const sections = groups
  .map((group, i) => {
    const cards = group.items
      .map(({ path, title, format }) => {
        const label = escape(title);
        return `<button class="card" aria-label="${label}"><span class="pic"><img data-file="${path.split("/").pop()}" loading="lazy" alt="${label}" src="${embed(path)}"></span><footer>${label}<small>${format}</small></footer></button>`;
      })
      .join("\n");
    const name = escape(group.name);
    return `<section data-category="${name}"><h2>${name}</h2><p class="description">${escape(group.desc)}</p><div class="grid" data-mode="${i}">\n${cards}\n</div></section>`;
  })
  .join("\n");
const html = read("tools/gallery.html.in")
  .toString()
  .replaceAll("__LOGO__", embed("04-brand/customora.svg"))
  .replace("__ORBIT__", embed("04-brand/orbit-field.svg"))
  .replace("__NUM__", items.length)
  .replace("__SECTIONS__", () => sections);
writeFileSync(new URL("index.html", root), html);
console.log(items.length, "images embedded");

const repo = "https://github.com/AbraHamAHamster/CustomOra";
const readme = [
  "# Customora image gallery",
  "Select an image below to open the original. To browse all " +
    items.length +
    " images offline, [download the gallery](" +
    repo +
    "/raw/refs/heads/image-pack/index.html) and open the downloaded HTML file in your browser. All images are built in.",
  "[Download the ZIP with all originals](" +
    repo +
    "/archive/refs/heads/image-pack.zip) · [Open Customora](https://customora.fun) · [Source code](" +
    repo +
    "/tree/main)",
  groups
    .map((g) => "[" + g.name + "](#" + g.name.toLowerCase() + ")")
    .join(" · "),
];
for (const g of groups) {
  readme.push("## " + g.name, g.desc);
  const photos =
    g.name === "Desktop" || g.name === "Mobile"
      ? [...g.items.slice(-2), ...g.items.slice(0, -2)]
      : g.items;
  const size = g.name === "Mobile" ? 3 : 2;
  for (let i = 0; i < photos.length; i += size) {
    const row = photos.slice(i, i + size);
    const header = row.map((x) => "[" + x.title + "](" + x.path + ")");
    const images = row.map(
      (x) =>
        "[![" + g.name + " · " + x.title + "](" + x.path + ")](" + x.path + ")",
    );
    if (row.length === 1) {
      readme.push("**" + header[0] + "**", images[0]);
    } else {
      readme.push(
        [header, row.map(() => ":---:"), images]
          .map((line) => "| " + line.join(" | ") + " |")
          .join("\n"),
      );
    }
  }
  readme.push("[Back to top](#customora-image-gallery)");
}
readme.push(
  "## Updating the gallery",
  "After editing a source image or `tools/catalog.json`, run `node tools/build.mjs` from the image-pack branch. This refreshes the offline gallery and this page with the same originals.",
);
writeFileSync(new URL("README.md", root), readme.join("\n\n") + "\n");
