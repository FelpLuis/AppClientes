import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Teste de auditoria fala com o Postgres do compose (CLAUDE.md: nada de mock de banco).
    testTimeout: 20000,
    pool: 'forks',
  },
});
