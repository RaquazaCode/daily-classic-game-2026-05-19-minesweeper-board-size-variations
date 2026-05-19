import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
};

function parseArgs(argv) {
  const args = [...argv];
  let rootDir = '.';
  let host = '127.0.0.1';
  let port = 5173;

  if (args[0] && !args[0].startsWith('-')) {
    rootDir = args.shift();
  }

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === '--host') {
      host = args[index + 1] ?? host;
      index += 1;
    } else if (token === '--port') {
      port = Number(args[index + 1] ?? port);
      index += 1;
    }
  }

  return { rootDir, host, port };
}

function safeJoin(baseDir, requestPath) {
  const normalized = requestPath.split('?')[0].replace(/^\/+/, '');
  const target = path.resolve(baseDir, normalized || 'index.html');
  if (!target.startsWith(baseDir)) {
    return null;
  }
  return target;
}

const { rootDir, host, port } = parseArgs(process.argv.slice(2));
const resolvedRoot = path.resolve(process.cwd(), rootDir);

if (!existsSync(resolvedRoot) || !statSync(resolvedRoot).isDirectory()) {
  throw new Error(`serve root does not exist: ${resolvedRoot}`);
}

const server = http.createServer((request, response) => {
  const requested = safeJoin(resolvedRoot, request.url || '/');
  const fallback = path.join(resolvedRoot, 'index.html');

  if (!requested) {
    response.writeHead(403);
    response.end('forbidden');
    return;
  }

  let filePath = requested;
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = fallback;
  }

  const extension = path.extname(filePath);
  response.writeHead(200, {
    'Cache-Control': 'no-store',
    'Content-Type': mimeTypes[extension] ?? 'application/octet-stream',
  });
  createReadStream(filePath).pipe(response);
});

server.listen(port, host, () => {
  console.log(`http://${host}:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
