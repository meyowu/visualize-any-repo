const fs = require("fs");
const path = require("path");
const { marked } = require("marked");
const { layout } = require("./templates/page");

const CONTENT_DIR = path.join(__dirname, "..", "content");

function renderPage(url) {
  const slug = url === "/" ? "index" : url.replace(/^\//, "");
  const md = fs.readFileSync(path.join(CONTENT_DIR, slug + ".md"), "utf8");
  return layout(marked(md));
}

module.exports = { renderPage };
