import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importArticle,importImage} from '../article.js';

const project = fileURLToPath(new URL('..', import.meta.url));
const publicRoot = resolve(project, 'public');
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png', '.ttf':'font/ttf', '.woff2':'font/woff2', '.webp':'image/webp'};
createServer(async (request,response) => {
  const requestURL=new URL(request.url,'http://localhost');
  const pathname=requestURL.pathname;
  if (request.method === 'POST' && ['/api/import','/api/asset'].includes(pathname)) {
    try {
      let raw='';
      for await (const chunk of request) { raw+=chunk;if(raw.length>4096)throw new Error('The request is too large.'); }
      const {url}=JSON.parse(raw);
      if(pathname==='/api/import') {
        response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(await importArticle(url)));
      } else {
        const asset=await importImage(url);
        response.writeHead(200,{'Content-Type':asset.mime}).end(asset.bytes);
      }
    } catch(error) { response.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({error:error.message})); }
    return;
  }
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
    if(pathname==='/' && requestURL.searchParams.has('scenarios'))body=body.toString().replace('</body>','<details style="position:fixed;bottom:75px;right:10px;z-index:1000;padding:10px;background:var(--pop);color:var(--text);border:1px solid var(--line);border-radius:8px;font:12px system-ui"><summary>Preview scenarios</summary><button id="preview-offline">Simulate sync interruption</button><button id="preview-conflict">Simulate another-device edit</button></details></body>');
    if (pathname === '/app.js') {
      body = body.toString()
        .replaceAll('Saved to your profile','Saved in this browser')
        .replaceAll('Saved here; syncing if connected','Saved in this browser')
        .replaceAll('Kept for this visit; cloud save queued','Kept for this visit only')
        .replaceAll('Saved here; cloud sync paused','Saved in this browser');
    }
    response.writeHead(200, {'Content-Type':types[extname(file)] || 'application/octet-stream','Cache-Control':'no-store'}).end(body);
  } catch { response.writeHead(404).end(); }
}).listen(Number(process.env.PORT || 4187),'127.0.0.1',()=>console.log(`Local design preview http://127.0.0.1:${process.env.PORT || 4187}`));
