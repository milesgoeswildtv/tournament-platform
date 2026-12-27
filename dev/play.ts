/** Run the arcade frontend and an isolated development Worker together. */
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { startDevServer } from './server';

const backend = await startDevServer({ port: 8787, staticDir: null });
try {
  const client = await createServer({
    configFile: fileURLToPath(new URL('../web/vite.config.ts', import.meta.url)),
    server: { host: '0.0.0.0', port: Number(process.argv[2] ?? 3000), strictPort: true },
  });
  await client.listen();
  client.printUrls();
  const stop = async () => {
    await Promise.all([client.close(), backend.close()]);
  };
  process.once('SIGTERM', () => void stop());
  process.once('SIGINT', () => void stop());
} catch (error) {
  await backend.close();
  throw error;
}
