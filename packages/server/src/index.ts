import { CONFIG } from './config';
import { startServer } from './server';

// Last-resort backstops: the tick loop and command validation already prevent
// the known crashers, but a game server should log and stay up rather than die.
process.on('unhandledRejection', (reason) => console.error('unhandledRejection:', reason));
process.on('uncaughtException', (err) => console.error('uncaughtException:', err));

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
