const http = require("http");
const { renderPage } = require("./render");

http
  .createServer((req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(renderPage(req.url));
  })
  .listen(4000);
