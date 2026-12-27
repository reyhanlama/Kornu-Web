import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.PORT || 4186);
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
createServer(async (request, response) => {
  const pathname = new URL(request.url, `http://${request.headers.host}`).pathname;
  if (pathname === '/' || pathname === '/reading-lab') {
    response.writeHead(302, { Location: '/reading-lab/' }).end();
    return;
  }
  const relative = pathname === '/reading-lab/' ? 'reading-lab/index.html' : pathname.slice(1);
  const folder = relative.startsWith('reading-lab/') ? resolve(root, 'reading-lab') : relative.startsWith('public/') ? resolve(root, 'public') : null;
  const file = resolve(root, relative);
  if (!folder || (file !== folder && !file.startsWith(`${folder}${sep}`))) {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(file);
    const extension = file.slice(file.lastIndexOf('.'));
    response.writeHead(200, { 'Content-Type': `${types[extension] || 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(bytes);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Reading lab: http://127.0.0.1:${port}/reading-lab/`));
