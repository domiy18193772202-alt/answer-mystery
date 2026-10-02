import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';

const listenPort = Number(process.env.GATE13_F3_HTTPS_PORT ?? '3443');
const upstreamPort = Number(process.env.GATE13_F3_UPSTREAM_PORT ?? '3100');
const certificatePath = process.env.GATE13_F3_CERTIFICATE_PATH;
const privateKeyPath = process.env.GATE13_F3_PRIVATE_KEY_PATH;
const canonicalHost = process.env.GATE13_F3_CANONICAL_HOST ?? `gate13.local:${listenPort}`;

if (!Number.isSafeInteger(listenPort) || listenPort < 1024 || listenPort > 65535) {
  throw new Error('GATE13_F3_HTTPS_PORT is invalid');
}
if (!Number.isSafeInteger(upstreamPort) || upstreamPort < 1024 || upstreamPort > 65535) {
  throw new Error('GATE13_F3_UPSTREAM_PORT is invalid');
}
if (!certificatePath || !privateKeyPath) throw new Error('F3 TLS file paths are required');

const server = https.createServer(
  {
    cert: readFileSync(certificatePath),
    key: readFileSync(privateKeyPath),
    minVersion: 'TLSv1.2',
  },
  (request, response) => {
    if (request.headers.host !== canonicalHost) {
      response.writeHead(421, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Misdirected request');
      return;
    }
    const upstream = http.request(
      {
        hostname: '127.0.0.1',
        port: upstreamPort,
        path: request.url,
        method: request.method,
        headers: {
          ...request.headers,
          host: canonicalHost,
          'x-forwarded-for': request.socket.remoteAddress ?? '127.0.0.1',
          'x-forwarded-host': canonicalHost,
          'x-forwarded-proto': 'https',
          'x-real-ip': request.socket.remoteAddress ?? '127.0.0.1',
        },
      },
      (upstreamResponse) => {
        response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
        upstreamResponse.pipe(response);
      },
    );
    upstream.on('error', () => {
      if (!response.headersSent) {
        response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      }
      response.end('Upstream unavailable');
    });
    request.pipe(upstream);
  },
);

server.listen(listenPort, '127.0.0.1', () => {
  console.log(`GATE13_F3_HTTPS_PROXY_READY=https://${canonicalHost}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
