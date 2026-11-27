import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { handleMeals } from './meals.js';

const port = Number(process.env.PORT ?? 4173);
const origin = `http://127.0.0.1:${port}`;
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/dates.js', ['dates.js', 'text/javascript']],
]);

createServer(async (request, response) => {
  const url = new URL(request.url, origin);

  if (url.pathname === '/api/meals') {
    const result = await handleMeals(new Request(url, { method: request.method }), {
      apiKey: process.env.NEIS_API_KEY,
      allowSamples: true,
    });
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
    return;
  }

  const asset = assets.get(url.pathname);
  if (!asset) {
    response.writeHead(404).end();
    return;
  }

  const [file, type] = asset;
  try {
    const content = await readFile(new URL(`../public/${file}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` }).end(content);
  } catch {
    response.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`선린 급식 ${origin}`));
