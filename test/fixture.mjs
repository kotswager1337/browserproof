import { once } from "node:events";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const pages = {
  "/ready": '<main id="root"></main><script>setTimeout(() => { document.getElementById("root").textContent = "Panel   administratora [v1]"; }, 120);</script>',
  "/blank": '<main id="root"></main>',
  "/hidden": '<p hidden>Panel administratora</p>',
  "/mixed": '<p hidden>Panel administratora</p><p>Panel administratora</p>',
  "/error": '<p>Panel administratora</p>',
  "/exception": '<p>Panel administratora</p><script>throw new Error("fixture exploded");</script>',
  "/broken-assets": '<main id="root"></main><script src="/missing-client.js?private=example#part"></script><img src="/missing-image.png" alt="">',
  "/transport-error": '<main></main><script>fetch("/drop?private=example", { method: "POST" }).catch(() => { document.querySelector("main").textContent = "Panel administratora"; });</script>',
  "/noisy": '<main></main><script>Promise.all(Array.from({ length: 53 }, (_, i) => fetch("/unavailable-api/" + i))).then(() => { document.querySelector("main").textContent = "Panel administratora"; });</script>',
};

export async function startFixture(port = 0) {
  const server = createServer((request, response) => {
    const path = request.url;
    if (path === "/drop?private=example") {
      request.socket.destroy();
      return;
    }
    if (path === "/redirect") {
      response.writeHead(302, { Location: "/ready" }).end();
      return;
    }
    if (path === "/slow") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.write('<main id="root"></main>');
      // Keep the main document open so DOMContentLoaded cannot fire.
      return;
    }
    if (path === "/shared-budget") {
      setTimeout(() => {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        response.end('<!doctype html><main></main><script>setTimeout(() => { document.querySelector("main").textContent = "Panel administratora"; }, 800);</script>');
      }, 800);
      return;
    }
    const body = Object.hasOwn(pages, path) ? pages[path] : undefined;
    response.writeHead(path === "/error" ? 500 : body === undefined ? 404 : 200, {
      "Content-Type": "text/html; charset=utf-8",
    });
    response.end(`<!doctype html><meta charset="utf-8">${body ?? "Not found"}`);
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startFixture(Number(process.argv[2] ?? 4173));
  console.log(url);
}
