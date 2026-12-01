import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('./index.html', import.meta.url));
const server = createServer((request, response) => {
  // Never log incoming URLs, headers or cookies. OAuth returns the encrypted
  // session in the query string; even an encrypted session is a bearer credential.
  const path = (request.url || '/').split('?')[0];
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; script-src http://utterances.holm.localhost:4698; style-src 'unsafe-inline'; frame-src http://utterances.holm.localhost:4698; base-uri 'none'; object-src 'none'",
  };
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { ...headers, Allow: 'GET, HEAD' }).end();
    return;
  }
  if (path !== '/' && path !== '/index.html') {
    response.writeHead(404, headers).end();
    return;
  }
  response.writeHead(200, headers).end(request.method === 'HEAD' ? undefined : page);
});
server.on('clientError', (_error, socket) => socket.destroy());
server.on('error', () => {
  console.error('Could not start the demo server. Check that port 4000 is free.');
  process.exitCode = 1;
});
server.listen(4000, '127.0.0.1', () => {
  console.log('Local integration page: http://localhost:4000/');
  console.log('Loopback only. Request logging is disabled. PID: ' + process.pid);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
