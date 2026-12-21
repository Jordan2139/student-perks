import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';

const root = new URL('../', import.meta.url);
const port = Number(process.env.STUDENT_PERKS_PORT ?? 8000);
const mount = process.env.STUDENT_PERKS_MOUNT ?? '';
if (mount && !/^\/[a-zA-Z0-9._-]+$/.test(mount)) throw new Error('Set a single project path such as /student-perks');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };

createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (!pathname.startsWith(`${mount}/`)) throw new Error('Unserved path');
    const relative = decodeURIComponent(pathname.slice(mount.length + 1)) || 'index.html';
    const segments = relative.split('/');
    if (segments.some(segment => !segment || segment.startsWith('.') || segment.includes('\\') || segment.includes(':'))) {
      throw new Error('Unserved path');
    }
    const extension = extname(relative);
    if (!(relative === 'index.html' || segments.length === 2 && ['assets', 'data'].includes(segments[0]) && Object.hasOwn(types, extension))) {
      throw new Error('Unserved file');
    }
    const path = fileURLToPath(new URL(segments.map(encodeURIComponent).join('/'), root));
    if (!(await stat(path)).isFile()) throw new Error('Unserved file');
    response.writeHead(200, { 'Content-Type': `${types[extension]}; charset=utf-8`, 'Cache-Control': 'no-store' });
    createReadStream(path).pipe(response);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${mount}/`));
