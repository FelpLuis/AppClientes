'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ErroDaApi, guardarSessao } from '../../lib/api';

/**
 * Login do atendente.
 *
 * A tela tem duas etapas porque o servidor pode ter duas: com `STAFF_MFA=true` a
 * senha não entrega sessão nenhuma e o segundo passo pede o código — no primeiro
 * acesso, mostrando o segredo para cadastrar no autenticador. Com `STAFF_MFA=false`,
 * o padrão desta versão de demonstração, a resposta da primeira etapa já é a sessão
 * e a segunda tela nunca aparece. Quem manda é o servidor; a tela obedece.
 */
export default function Entrar() {
  const router = useRouter();
  const [email, setEmail] = useState('admin');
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
      router.push('/');
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="auth grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="hidden flex-col justify-between p-12 lg:flex">
        <span className="marca-arte" style={{ width: 180, height: 52 }} aria-hidden="true" />
        <div className="max-w-md">
          <span className="kicker">App do Assinante · Console</span>
          <h2 className="mt-3 text-4xl font-bold leading-tight">
            Atendimento, campanhas e vantagens do assinante num lugar só.
          </h2>
          <p className="mt-4 text-sm" style={{ color: 'var(--texto-suave)' }}>
            Fila priorizada, campanhas da home do app, clube de descontos, sorteios
            verificáveis e auditoria encadeada.
          </p>
        </div>
        <p className="text-xs" style={{ color: 'var(--texto-suave)' }}>
          UpDown Internet · NOC
        </p>
      </section>

      <div className="flex items-center justify-center p-6">
      <form
        onSubmit={enviar}
        className="cartao w-full max-w-sm p-8"
        style={{ boxShadow: 'var(--shadow-3)' }}
      >
        <span className="marca-arte mb-6 lg:hidden" aria-hidden="true" />

        <span className="kicker">Acesso restrito</span>
        <h1 className="mt-1 text-xl font-bold">Entrar no console</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
          {etapa === 'senha'
            ? 'Entre com seu usuário ou e-mail corporativo.'
            : 'Informe o código do aplicativo autenticador.'}
        </p>

        {etapa === 'senha' ? (
          <>
            <label className="mt-6 block text-sm font-medium" htmlFor="email">
              Usuário
            </label>
            {/* `type="text"`, não `email`: a conta curta da demonstração é `admin`,
                sem arroba, e o navegador recusaria o envio antes de chegar na API. */}
            <input
              id="email"
              type="text"
              autoComplete="username"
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
                <code className="mt-2 block break-all rounded p-2 font-mono text-xs">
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
          className="alvo btn btn-primario mt-6 w-full"
        >
          {enviando ? 'Verificando…' : etapa === 'senha' ? 'Continuar' : 'Entrar'}
        </button>

        <p className="mt-6 text-xs" style={{ color: 'var(--texto-suave)' }}>
          Cada perfil vê os chamados do próprio departamento, e toda ação fica no
          registro de auditoria com o nome de quem a fez.
        </p>
      </form>
      </div>
    </main>
  );
}
