import { montarApp } from './app.js';
import { pool } from './db.js';
import { iniciarWorkerGateway } from './ingressos/worker.js';
import { migrar } from './migrar.js';
import { semear } from './seed.js';

await migrar();
await semear();

const app = await montarApp();
let pararWorker = async (): Promise<void> => {};

// O Node como PID 1 ignora SIGTERM por padrão; sem isto o down.sh espera 10 s.
for (const sinal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sinal, async () => {
    try {
      await app.close();
      await pararWorker();
      await pool.end();
    } finally {
      process.exit(0);
    }
  });
}

await app.listen({ host: '0.0.0.0', port: 3000 });

// Registrado só depois de subir: um erro na inicialização ainda derruba o processo.
process.on('unhandledRejection', (erro) => {
  console.error(`promessa rejeitada sem tratamento: ${erro instanceof Error ? erro.message : String(erro)}`);
});
pararWorker = iniciarWorkerGateway(200);
