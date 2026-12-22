import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

/** Aberta pelo link de convite ou de nova senha (o link já faz o login). */
export default function DefinirSenha() {
  const { perfil } = useAuth()
  const navegar = useNavigate()
  const [senha, setSenha] = useState('')
  const [confirma, setConfirma] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (senha.length < 8) { setErro('A senha precisa ter pelo menos 8 caracteres.'); return }
    if (senha !== confirma) { setErro('As duas senhas não são iguais.'); return }
    setSalvando(true); setErro(null)
    const { error } = await supabase.auth.updateUser({ password: senha })
    setSalvando(false)
    if (error) { setErro(/same|different/i.test(error.message) ? 'Escolha uma senha diferente da anterior.' : error.message); return }
    navegar('/', { replace: true })
  }

  return (
    <div className="min-h-screen grid place-items-center p-4">
      <form onSubmit={salvar} className="w-full max-w-sm bg-white rounded-2xl shadow p-8 space-y-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Definir senha</h1>
          <p className="text-sm text-slate-500">{perfil ? `Olá, ${perfil.nome}. ` : ''}Crie a senha que você vai usar para entrar.</p>
        </div>
        <label className="block">
          <span className="text-sm font-medium">Nova senha</span>
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Repita a senha</span>
          <input type="password" value={confirma} onChange={(e) => setConfirma(e.target.value)} autoComplete="new-password"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        {erro && <p className="text-sm text-red-700">{erro}</p>}
        <button disabled={salvando} className="w-full rounded-lg bg-navy text-white py-2.5 font-semibold disabled:opacity-50">
          {salvando ? 'Salvando...' : 'Salvar e entrar'}
        </button>
      </form>
    </div>
  )
}
