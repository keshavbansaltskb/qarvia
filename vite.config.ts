import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function localVercelApiPlugin(): Plugin {
  return {
    name: 'local-vercel-api',
    configureServer(server) {
      const env = loadEnv('development', process.cwd(), '');
      for (const [k, v] of Object.entries(env)) {
        if (process.env[k] === undefined) {
          process.env[k] = v;
        }
      }

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const urlPath = (req.url ?? '').split('?')[0];
        if (!urlPath.startsWith('/api/')) return next();

        const rel = urlPath.replace(/^\/api\//, '').replace(/\/+$/, '');
        const candidate = path.resolve(process.cwd(), 'api', `${rel}.ts`);
        if (!fs.existsSync(candidate)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: `API route not found: ${urlPath}` }));
          return;
        }

        try {
          let rawBody = '';
          await new Promise<void>((resolve) => {
            req.on('data', (chunk) => {
              rawBody += chunk;
            });
            req.on('end', () => resolve());
          });

          let parsedBody: unknown = {};
          if (rawBody.trim()) {
            try {
              parsedBody = JSON.parse(rawBody);
            } catch {
              parsedBody = {};
            }
          }

          const mod = await server.ssrLoadModule(`/api/${rel}.ts`);
          const handler = mod.default;

          const mockReq = Object.assign(req, { body: parsedBody });
          const mockRes = Object.assign(res, {
            status(code: number) {
              res.statusCode = code;
              return mockRes;
            },
            json(data: unknown) {
              if (!res.headersSent) {
                res.setHeader('Content-Type', 'application/json');
              }
              res.end(JSON.stringify(data));
              return mockRes;
            },
          });

          await handler(mockReq, mockRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : 'Internal API error',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localVercelApiPlugin()],
  server: {
    // Unrelated workspace folders (and build output) must not trigger page
    // reloads while the dev server is running.
    watch: {
      ignored: ['**/varsity-rack/**', '**/dist/**'],
    },
  },
});
