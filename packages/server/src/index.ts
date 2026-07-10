import { CONFIG } from './config';
import { startServer } from './server';

const srv = startServer();
void srv.ready.then((port) => {
  console.log(`@claudescape/server listening on :${port} (tick ${CONFIG.TICK_MS}ms)`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    console.log(`\n${sig} — flushing rooms…`);
    void srv.close().then(() => process.exit(0));
  });
}
