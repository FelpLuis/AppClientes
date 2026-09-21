'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ErroDaApi, guardarSessaoDoParceiro } from '../../../lib/api';

/**
 * Entrada do parceiro do clube (§10).
 *
 * Rota separada de `/entrar`, e não uma aba dentro dela. O parceiro não é atendente:
 * ele não vê fila, não vê cliente e não deve sequer descobrir que existe um console
 * de atendimento do outro lado desta aplicação.
 */
export default function EntrarParceiro() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      guardarSessaoDoParceiro(await api.entrarComoParceiro(email, senha));
      router.replace('/parceiro');
    } catch (erroDaApi) {
      setErro(
        erroDaApi instanceof ErroDaApi ? erroDaApi.message : 'Não deu certo. Tente de novo.',
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <p className="text-xs font-bold tracking-widest" style={{ color: 'var(--marca-vivid)' }}>
        UPDOWN · CLUBE DE PARCEIROS
      </p>
      <h1 className="mt-1 text-2xl font-bold">Painel do parceiro</h1>
      <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
        Dê baixa nos cupons e acompanhe a conversão das suas ofertas.
      </p>

      <form onSubmit={entrar} className="mt-8 space-y-4">
        <label className="block">
          <span className="text-sm font-semibold">E-mail</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="username"
            className="alvo mt-1 w-full rounded border px-3 py-2"
            style={{ borderColor: 'var(--borda)' }}
          />
        </label>

        <label className="block">
          <span className="text-sm font-semibold">Senha</span>
          <input
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            required
            autoComplete="current-password"
            className="alvo mt-1 w-full rounded border px-3 py-2"
            style={{ borderColor: 'var(--borda)' }}
          />
        </label>

        {erro && (
          <p className="text-sm" style={{ color: 'var(--perigo)' }}>
            {erro}
          </p>
        )}

        <button
          type="submit"
          disabled={enviando}
          className="alvo w-full rounded px-4 py-2 font-semibold text-white disabled:opacity-50"
          style={{ background: 'var(--marca-vivid)' }}
        >
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>

      <p className="mt-8 text-xs" style={{ color: 'var(--texto-suave)' }}>
        Você vê o primeiro nome do assinante e o código do cupom. Documento, telefone,
        endereço e contrato não são acessíveis por este painel.
      </p>
    </main>
  );
}
