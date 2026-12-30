import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const DEV_API_ROUTES = new Map<string, string>([
  ['/api/rooms', '/api/rooms.ts'],
  ['/api/room', '/api/room.ts'],
  ['/api/signal', '/api/signal.ts'],
]);

/** Lets `npm run dev` serve the Vercel Functions with an in-memory KV store. */
function devApiPlugin(): Plugin {
  return {
    name: 'dev-api-routes',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? '';
        const pathname = rawUrl.split('?')[0];
        const modulePath = DEV_API_ROUTES.get(pathname);
        if (!modulePath) {
          next();
          return;
        }
        try {
          const mod = await server.ssrLoadModule(modulePath);
          const method = (req.method ?? 'GET').toUpperCase();
          const handler = mod[method] as
            | ((request: Request) => Promise<Response>)
            | undefined;
          if (typeof handler !== 'function') {
            res.statusCode = 405;
            res.end('Method Not Allowed');
            return;
          }
          const host = req.headers.host ?? 'localhost:5173';
          const url = `http://${host}${rawUrl}`;
          const chunks: Buffer[] = [];
          if (method !== 'GET' && method !== 'HEAD') {
            for await (const chunk of req) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
          }
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (Array.isArray(value)) {
              for (const item of value) headers.append(key, item);
            } else if (value !== undefined) {
              headers.set(key, value);
            }
          }
          const request = new Request(url, {
            method,
            headers,
            body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
          });
          const response = await handler(request);
          res.statusCode = response.status;
          response.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          const body = Buffer.from(await response.arrayBuffer());
          res.end(body);
        } catch (error) {
          console.error('[dev-api]', error);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Dev API error' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devApiPlugin()],
});
