import { montarApp } from './app.js';
import { pool } from './db.js';
import { migrar } from './migrar.js';
import { semear } from './seed.js';

await migrar();
await semear();

const app = await montarApp();

// O Node como PID 1 ignora SIGTERM por padrão; sem isto o down.sh espera 10 s.
for (const sinal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sinal, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({ host: '0.0.0.0', port: 3000 });
