import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';

const root = resolve(process.cwd(), 'out');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname);
  const relative = pathname === '/smartstocknews' ? '/' : pathname.startsWith('/smartstocknews/') ? pathname.slice('/smartstocknews'.length) : pathname;
  const candidates = [
    relative,
    relative.replace(/(__next\.[^/]+)\.__PAGE__\.txt$/, '$1/__PAGE__.txt'),
    relative.endsWith('/') ? `${relative}index.html` : `${relative}.html`,
    `${relative}/index.html`,
  ];
  const file = candidates.map(candidate => resolve(root, `.${candidate}`)).find(candidate => candidate.startsWith(`${root}${sep}`) && existsSync(candidate) && statSync(candidate).isFile());
  if (!file) {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(response);
});
server.listen(7101, '127.0.0.1', () => console.log('Static verification: http://127.0.0.1:7101/smartstocknews'));
