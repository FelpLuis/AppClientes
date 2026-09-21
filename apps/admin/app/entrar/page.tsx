'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ErroDaApi, guardarSessao } from '../../lib/api';

/**
 * Login do atendente: senha e depois TOTP (§6.1).
 *
 * As duas etapas são separadas na tela porque são separadas no servidor: a senha
 * sozinha não entrega sessão nenhuma. No primeiro acesso, a tela mostra o segredo
 * para cadastrar no aplicativo autenticador.
 */
export default function Entrar() {
  const router = useRouter();
  const [email, setEmail] = useState('supervisor@updown.net.br');
  const [senha, setSenha] = useState('');
  const [totp, setTotp] = useState('');
  const [etapa, setEtapa] = useState<'senha' | 'totp'>('senha');
  const [cadastro, setCadastro] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const r = await api.entrar(email, senha, etapa === 'totp' ? totp : undefined);
      if ('precisaDeTotp' in r) {
        setEtapa('totp');
        setCadastro(r.segredoParaCadastro);
        return;
      }
      guardarSessao(r);
      router.push('/fila');
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form
        onSubmit={enviar}
        className="w-full max-w-sm rounded-2xl border p-8"
        style={{ background: 'var(--superficie)', borderColor: 'var(--borda)' }}
      >
        <div
          className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl text-xl font-bold text-white"
          style={{ background: 'linear-gradient(135deg, var(--marca-up), var(--marca-vivid))' }}
        >
          U
        </div>

        <h1 className="text-xl font-bold">Console do atendente</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
          {etapa === 'senha'
            ? 'Entre com seu e-mail corporativo.'
            : 'Informe o código do aplicativo autenticador.'}
        </p>

        {etapa === 'senha' ? (
          <>
            <label className="mt-6 block text-sm font-medium" htmlFor="email">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="alvo mt-1 w-full rounded-lg border px-3 py-2"
              style={{ borderColor: 'var(--borda)' }}
            />

            <label className="mt-4 block text-sm font-medium" htmlFor="senha">
              Senha
            </label>
            <input
              id="senha"
              type="password"
              required
              autoFocus
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              className="alvo mt-1 w-full rounded-lg border px-3 py-2"
              style={{ borderColor: 'var(--borda)' }}
            />
          </>
        ) : (
          <>
            {cadastro && (
              <div
                className="mt-6 rounded-lg p-3 text-sm"
                style={{ background: 'var(--atencao-fundo)', color: 'var(--atencao)' }}
              >
                <strong className="block">Primeiro acesso</strong>
                Cadastre este segredo no seu aplicativo autenticador:
                <code className="mt-2 block break-all rounded bg-white/60 p-2 font-mono text-xs">
                  {cadastro}
                </code>
              </div>
            )}

            <label className="mt-4 block text-sm font-medium" htmlFor="totp">
              Código de 6 dígitos
            </label>
            <input
              id="totp"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoFocus
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              className="alvo mt-1 w-full rounded-lg border px-3 py-2 text-center text-2xl tracking-[0.4em]"
              style={{ borderColor: 'var(--borda)' }}
            />
          </>
        )}

        {erro && (
          <p
            className="mt-4 rounded-lg p-3 text-sm"
            style={{ background: 'var(--perigo-fundo)', color: 'var(--perigo)' }}
          >
            {erro}
          </p>
        )}

        <button
          type="submit"
          disabled={enviando}
          className="alvo mt-6 w-full rounded-lg font-bold text-white disabled:opacity-50"
          style={{ background: 'var(--marca-vivid)' }}
        >
          {enviando ? 'Verificando…' : etapa === 'senha' ? 'Continuar' : 'Entrar'}
        </button>

        <p className="mt-6 text-xs" style={{ color: 'var(--texto-suave)' }}>
          O segundo fator é obrigatório: quem entra aqui vê o chamado de todo assinante.
        </p>
      </form>
    </main>
  );
}
