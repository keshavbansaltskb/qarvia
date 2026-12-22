import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, defineConfig, loadEnv, type Connect, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

type LoadModule = ViteDevServer['ssrLoadModule'];
const MAX_BODY = 2 * 1024 * 1024;

/** Runs the files in /api the way Vercel does, for `npm run dev` and `preview`. */
function serveApi(middlewares: Connect.Server, load: LoadModule) {
  for (const [key, value] of Object.entries(loadEnv('development', process.cwd(), ''))) {
    process.env[key] ??= value;
  }
  const local =
    process.env.QARVIA_LOCAL_DB === '1'
      ? (load('/test/local-server.ts') as Promise<typeof import('./test/local-server')>).then((m) =>
          m.startLocalServices()
        )
      : null;

  const fail = (res: ServerResponse, status: number, error: string) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: false, error }));
  };

  middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    if (local && pathname === '/local-google') {
      (await local).googlePage(req, res);
      return;
    }
    if (!pathname.startsWith('/api/')) return next();
    const route = pathname.slice(5).replace(/\/+$/, '');
    // Files starting with _ are helpers, which Vercel never serves either.
    if (!/^[a-z-]+(\/[a-z-]+)*$/.test(route) || !fs.existsSync(path.resolve('api', `${route}.ts`))) {
      return fail(res, 404, 'Not found.');
    }
    try {
      if (local) {
        await local;
        process.env.GOOGLE_AUTH_URL = `http://${req.headers.host}/local-google`;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) return fail(res, 413, 'Too large.');
        chunks.push(chunk);
      }
      let body: unknown = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch {
        return fail(res, 400, 'Invalid JSON.');
      }
      const reply = Object.assign(res, {
        status(code: number) {
          res.statusCode = code;
          return reply;
        },
        json(data: unknown) {
          if (!res.headersSent) res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(data));
          return reply;
        },
      });
      const { default: handler } = await load(`/api/${route}.ts`);
      await handler(Object.assign(req, { body }), reply);
    } catch (err) {
      console.error(err);
      if (!res.writableEnded) fail(res, 500, 'The local API failed. See the terminal.');
    }
  });
}

function localVercel(): Plugin {
  return {
    name: 'local-vercel',
    configureServer(server) {
      serveApi(server.middlewares, (url) => server.ssrLoadModule(url));
    },
    // `npm run preview` serves the real build with the same headers as Vercel.
    async configurePreviewServer(server) {
      const { headers } = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as {
        headers: { source: string; headers: { key: string; value: string }[] }[];
      };
      server.middlewares.use((req, res, next) => {
        for (const rule of headers) {
          if (!new RegExp(`^${rule.source}$`).test((req.url ?? '/').split('?')[0])) continue;
          for (const { key, value } of rule.headers) res.setHeader(key, value);
        }
        next();
      });
      const loader = await createServer({
        configFile: false,
        appType: 'custom',
        server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true },
      });
      server.httpServer.once('close', () => void loader.close());
      serveApi(server.middlewares, (url) => loader.ssrLoadModule(url));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localVercel()],
  server: { watch: { ignored: ['**/dist/**'] } },
});
