# NOC Cliente — Chat de Suporte

App do cliente (mobile + web) para falar com o suporte técnico da UpDown,
com envio de imagens. Sem login de verdade: telefone + CPF/CNPJ digitados na
tela inicial NUNCA são validados contra o cadastro (`cliente_cadastro` no
backend Topologia-NOC) — eles só abrem uma sessão "convidada" e viram a
primeira mensagem da conversa, pra o atendente humano identificar o cliente
manualmente. Roda contra o mesmo backend do app interno
(`C:\projetoNOC\Topologia-NOC.github.io`) — não tem backend próprio.

## Antes de rodar/publicar

O backend (`Topologia-NOC.github.io`) precisa de duas coisas que ainda não
existiam antes deste app:

1. **Bucket R2 para as imagens** (uma vez só, por ambiente):
   ```bash
   cd C:\projetoNOC\Topologia-NOC.github.io
   npx wrangler r2 bucket create topologia-noc-media
   ```
   O binding (`MEDIA`) já está em `wrangler.jsonc`. Sem o bucket criado, o
   upload de imagem responde `MEDIA_NAO_CONFIGURADO`.

2. **Deploy do worker** com as rotas novas (`/api/auth/client-login`,
   `/api/client/uploads`, `/api/media/*`) — a migração cria a tabela
   `guest_sessions` sozinha no primeiro request após o deploy:
   ```bash
   npx wrangler deploy
   ```

## Rodando localmente

```bash
cd C:\projetoNOC\chat
flutter pub get
flutter run -d chrome --dart-define=API_BASE_URL=https://sistema.updown.com.br
```

`API_BASE_URL` tem um valor padrão embutido (`lib/config/app_config.dart`);
o `--dart-define` só é necessário pra apontar pra outro ambiente (ex.: um
worker de staging).

## Publicando

### Web (Cloudflare Pages — recomendado, funciona em mobile e desktop via navegador)

```bash
flutter build web --release
npx wrangler pages deploy build/web --project-name noc-cliente
```

Gera uma URL HTTPS pública (`https://noc-cliente.pages.dev` ou domínio
customizado), pronta pra abrir de qualquer celular ou computador — sem
precisar instalar nada.

### Android (APK/AAB)

```bash
flutter build apk --release
# ou, pra publicar na Play Store:
flutter build appbundle --release
```

O `.apk` fica em `build/app/outputs/flutter-apk/app-release.apk` — pode ser
distribuído diretamente (fora da Play Store) ou enviado à loja.

## Segurança da identificação

Telefone + CPF/CNPJ **não** são validados contra nenhum cadastro nem têm
verificação de posse (sem SMS/código) — é uma sessão "convidada"
(`guest_sessions`), não uma autenticação real. Os dados só servem pra abrir
o chat identificado: viram a primeira mensagem, e o atendente humano confere
manualmente quem é o cliente. Não use esse app pra expor dados financeiros
ou de cadastro — isso continua exclusivo da Central do Assinante. Ver
comentário de `handleClientLoginPhone` em
`Topologia-NOC.github.io/src/worker.js` para o racional completo.
