import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve, extname} from 'node:path';
import {fileURLToPath} from 'node:url';

const project = fileURLToPath(new URL('..', import.meta.url));
const publicRoot = resolve(project, 'public');
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png', '.ttf':'font/ttf'};
createServer(async (request,response) => {
  const pathname = new URL(request.url,'http://localhost').pathname;
  if (request.method !== 'GET') {
    response.writeHead(405, {'Content-Type':'application/json'}).end(JSON.stringify({error:'Use the sample articles in this local design preview.'}));
    return;
  }
  const file = pathname === '/cloud.js' ? resolve(project,'local-preview/cloud.js') :
    resolve(publicRoot, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (pathname !== '/cloud.js' && !file.startsWith(publicRoot + '/')) {
    response.writeHead(404).end(); return;
  }
  try {
    let body = await readFile(file);
    if (pathname === '/app.js') {
      body = body.toString()
        .replaceAll('Saved to your profile','Saved in this browser')
        .replaceAll('Saved here; syncing if connected','Saved in this browser')
        .replaceAll('Kept for this visit; cloud save queued','Kept for this visit only')
        .replaceAll('Saved here; cloud sync paused','Saved in this browser');
    }
    response.writeHead(200, {'Content-Type':types[extname(file)] || 'application/octet-stream','Cache-Control':'no-store'}).end(body);
  } catch { response.writeHead(404).end(); }
}).listen(4187,'127.0.0.1',()=>console.log('Local design preview http://127.0.0.1:4187'));
