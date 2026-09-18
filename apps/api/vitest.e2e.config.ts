import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';

export default defineConfig({
  // O esbuild do Vitest nao emite `design:paramtypes`, e a injecao de dependencia do
  // NestJS depende desse metadado — sem SWC, todo construtor chega com os argumentos
  // undefined e o erro aparece longe da causa. Ver docs.nestjs.com sobre Vitest.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    environment: 'node',
    include: ['test/**/*.e2e-spec.ts'],
    // Fala com Postgres, Redis, MinIO e o ws-gw de verdade: e lento, e o contador
    // diario do protocolo e compartilhado, entao nada de paralelismo.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    fileParallelism: false,
  },
});
