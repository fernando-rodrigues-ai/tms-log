import { useState, type FormEvent } from 'react'
import { supabase, supabaseConfigurado } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setErro(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (error) setErro('E-mail ou senha incorretos.')
    setEnviando(false)
  }

  return (
    <div className="min-h-screen grid place-items-center p-4">
      <form onSubmit={entrar} className="w-full max-w-sm bg-white rounded-2xl shadow p-8 space-y-4">
        <img src="/logo.png" alt="Saquetto Industrial" width={187} height={58} className="mx-auto mb-2" />
        <div>
          <h1 className="text-2xl font-bold">Controle de Pátio</h1>
          <p className="text-sm text-slate-500">Portaria, docas e canhotos</p>
        </div>
        {!supabaseConfigurado && (
          <p className="text-sm bg-amber-100 text-amber-900 rounded p-3">
            Supabase não configurado: crie o arquivo <b>.env</b> a partir do <b>.env.example</b>.
          </p>
        )}
        <label className="block">
          <span className="text-sm font-medium">E-mail</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" autoComplete="username" />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Senha</span>
          <input type="password" required value={senha} onChange={(e) => setSenha(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" autoComplete="current-password" />
        </label>
        {erro && <p className="text-sm text-red-700">{erro}</p>}
        <button disabled={enviando || !supabaseConfigurado}
          className="w-full rounded-lg acao-primaria py-3 font-semibold disabled:opacity-50">
          {enviando ? 'Entrando...' : 'Entrar'}
        </button>
        <p className="text-xs text-slate-500 text-center">Esqueceu a senha? Peça um novo link ao administrador.</p>
      </form>
    </div>
  )
}
