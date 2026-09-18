# @updown/db

Esquema, migrations, criptografia de campo e auditoria encadeada.

## Por que as migrations sao SQL escrito a mao

O esquema usa quatro recursos que o DSL do Prisma nao sabe emitir:

- `messages` **particionada por mes** (`PARTITION BY RANGE`);
- **Row Level Security** com politicas por papel (§6.2 do plano);
- gatilho que torna `audit_log` **append-only** de verdade, inclusive para o dono do banco;
- coluna `GENERATED ALWAYS AS ... STORED` e funcao `uuidv7()` (o PostgreSQL 16 nao tem).

Entao a fonte da verdade do esquema e `migrations/manual/NNN_nome.sql`, aplicada por
`src/migrate.ts` e registrada na tabela `_migrations` com checksum. Cada arquivo tem um
`.down.sql` par — migration reversivel, como manda o CLAUDE.md.

O `prisma/schema.prisma` espelha essas tabelas e serve para **gerar o client tipado**
(`prisma generate`). Ele nao e usado para `prisma migrate`.

## Comandos

```bash
pnpm db:migrate         # aplica o que falta + gera o client
pnpm db:seed            # dados de demonstracao deterministicos
pnpm --filter @updown/db run migrate:down   # desfaz a ultima migration
```

## Dois usuarios de banco, de proposito

| Papel | Uso | RLS |
|---|---|---|
| `updown` | migrations e seed (dono) | ignora politicas |
| `updown_app` | API e workers (`DATABASE_URL_APP`) | sujeito as politicas |

Se a API conectasse como dona, a RLS seria decorativa: o dono da tabela nao e filtrado
por politica. E por isso que existem duas URLs no `.env`.
