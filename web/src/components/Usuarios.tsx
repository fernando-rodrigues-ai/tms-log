import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import type { Papel } from '../lib/tipos'

interface Usuario {
  user_id: string
  nome: string
  papel: Papel
  ativo: boolean
  email: string
  ultimo_acesso: string | null
  convite_pendente: boolean
  eu: boolean
}

const PAPEIS: { valor: Papel; rotulo: string; descricao: string }[] = [
  { valor: 'admin', rotulo: 'Administrador', descricao: 'Tudo, inclusive usuários' },
  { valor: 'expedicao', rotulo: 'Expedição', descricao: 'Agenda, cadastros, pátio, canhotos' },
  { valor: 'portaria', rotulo: 'Portaria', descricao: 'Check-in e saída' },
  { valor: 'consulta', rotulo: 'Consulta', descricao: 'Só visualiza' },
]

/** Chama a Edge Function "usuarios" (só admin) e traduz o erro que ela devolve. */
async function chamar<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('usuarios', { body })
  if (error) {
    let msg = error.message
    try {
      const resp = (error as { context?: Response }).context
      const j = resp ? await resp.json() : null
      if (j?.erro) msg = j.erro
    } catch { /* mantém a mensagem original */ }
    if (/Failed to send|fetch/i.test(msg)) msg = 'Não foi possível falar com o servidor. A Edge Function "usuarios" já foi publicada?'
    throw new Error(msg)
  }
  return data as T
}

export default function Usuarios() {
  const [lista, setLista] = useState<Usuario[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [novo, setNovo] = useState(false)
  const [link, setLink] = useState<{ nome: string; url: string; primeiro: boolean } | null>(null)

  const carregar = useCallback(async () => {
    try {
      const r = await chamar<{ usuarios: Usuario[] }>({ acao: 'listar' })
      setLista(r.usuarios); setErro(null)
    } catch (e) { setErro((e as Error).message) }
    setCarregando(false)
  }, [])

  useEffect(() => { void carregar() }, [carregar])

  async function alterar(u: Usuario, mudar: Partial<Pick<Usuario, 'papel' | 'ativo'>>) {
    if (mudar.ativo === false && !window.confirm(`Desativar ${u.nome}? Ele não conseguirá mais entrar no sistema.`)) return
    try { await chamar({ acao: 'alterar', user_id: u.user_id, ...mudar }); await carregar() }
    catch (e) { setErro((e as Error).message) }
  }

  async function gerarLink(u: Usuario) {
    try {
      const r = await chamar<{ link: string }>({ acao: 'link_acesso', user_id: u.user_id })
      setLink({ nome: u.nome, url: r.link, primeiro: u.convite_pendente })
    } catch (e) { setErro((e as Error).message) }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <p className="text-sm text-slate-500 flex-1">
          Cada pessoa entra com o próprio e-mail. Ao convidar, o sistema gera um link de acesso para você enviar (WhatsApp ou e-mail).
        </p>
        <button onClick={() => setNovo(true)} className="rounded-md bg-navy text-white px-4 py-2 text-sm font-semibold">
          + Convidar usuário
        </button>
      </div>

      {erro && <p className="bg-red-100 text-red-800 rounded p-3 text-sm">{erro}</p>}

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {carregando && <p className="p-4 text-sm text-slate-400">Carregando...</p>}
        {lista.map((u) => (
          <div key={u.user_id} className={`flex flex-wrap items-center gap-3 p-3 ${u.ativo ? '' : 'opacity-50'}`}>
            <div className="flex-1 min-w-48">
              <p className="font-semibold">
                {u.nome} {u.eu && <span className="text-xs font-normal text-slate-500">(você)</span>}
                {!u.ativo && <span className="ml-2 text-xs font-normal bg-slate-200 rounded px-1.5 py-0.5">desativado</span>}
                {u.ativo && u.convite_pendente && <span className="ml-2 text-xs font-normal bg-amber-100 text-amber-900 rounded px-1.5 py-0.5">nunca entrou</span>}
              </p>
              <p className="text-sm text-slate-500">
                {u.email}
                {u.ultimo_acesso && ` · último acesso ${new Date(u.ultimo_acesso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`}
              </p>
            </div>
            <select value={u.papel} disabled={u.eu || !u.ativo} onChange={(e) => alterar(u, { papel: e.target.value as Papel })}
              className="rounded-md border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-100">
              {PAPEIS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
            </select>
            {!u.eu && (
              <>
                {u.ativo && (
                  <button onClick={() => gerarLink(u)} className={BOTAO}>
                    {u.convite_pendente ? 'Novo convite' : 'Link de nova senha'}
                  </button>
                )}
                <button onClick={() => alterar(u, { ativo: !u.ativo })} className={BOTAO}>
                  {u.ativo ? 'Desativar' : 'Reativar'}
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      <div className="text-xs text-slate-500 space-y-0.5">
        {PAPEIS.map((p) => <p key={p.valor}><b>{p.rotulo}:</b> {p.descricao}</p>)}
      </div>

      {novo && (
        <FormConvite onFechar={() => setNovo(false)}
          onConvidado={(nome, url) => { setNovo(false); setLink({ nome, url, primeiro: true }); void carregar() }} />
      )}
      {link && <JanelaLink {...link} onFechar={() => setLink(null)} />}
    </div>
  )
}

const BOTAO = 'text-sm rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-100'

function FormConvite({ onFechar, onConvidado }: { onFechar: () => void; onConvidado: (nome: string, url: string) => void }) {
  const [email, setEmail] = useState('')
  const [nome, setNome] = useState('')
  const [papel, setPapel] = useState<Papel>('portaria')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setSalvando(true); setErro(null)
    try {
      const r = await chamar<{ link: string }>({ acao: 'convidar', email, nome, papel })
      onConvidado(nome.trim(), r.link)
    } catch (err) { setErro((err as Error).message); setSalvando(false) }
  }

  const campo = 'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm'
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-10" onClick={onFechar}>
      <form onSubmit={salvar} onClick={(e) => e.stopPropagation()} className="bg-white rounded-xl shadow-lg p-5 w-full max-w-md space-y-3">
        <h2 className="text-lg font-bold">Convidar usuário</h2>
        <label className="block"><span className="text-sm text-slate-600">Nome *</span>
          <input value={nome} onChange={(e) => setNome(e.target.value)} required maxLength={80} className={campo} />
        </label>
        <label className="block"><span className="text-sm text-slate-600">E-mail *</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={campo} />
        </label>
        <fieldset className="space-y-1">
          <legend className="text-sm text-slate-600">Papel *</legend>
          {PAPEIS.map((p) => (
            <label key={p.valor} className="flex items-start gap-2 text-sm">
              <input type="radio" name="papel" checked={papel === p.valor} onChange={() => setPapel(p.valor)} className="mt-1" />
              <span><b>{p.rotulo}</b> — {p.descricao}</span>
            </label>
          ))}
        </fieldset>
        {erro && <p className="bg-red-100 text-red-800 rounded p-2 text-sm">{erro}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onFechar} className="rounded-md border border-slate-300 px-4 py-2 text-sm">Cancelar</button>
          <button disabled={salvando} className="rounded-md bg-navy text-white px-4 py-2 text-sm font-semibold disabled:opacity-50">
            {salvando ? 'Criando...' : 'Criar e gerar link'}
          </button>
        </div>
      </form>
    </div>
  )
}

function JanelaLink({ nome, url, primeiro, onFechar }: { nome: string; url: string; primeiro: boolean; onFechar: () => void }) {
  const [copiado, setCopiado] = useState(false)
  const mensagem = primeiro
    ? `Olá, ${nome}! Seu acesso ao Controle de Pátio foi criado. Abra o link para definir sua senha:\n${url}`
    : `Olá, ${nome}! Use este link para definir uma nova senha no Controle de Pátio:\n${url}`
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-20" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-xl shadow-lg p-5 w-full max-w-md space-y-3">
        <h2 className="text-lg font-bold">Link de acesso de {nome}</h2>
        <p className="text-sm text-slate-600">
          Envie para a pessoa. O link <b>só funciona uma vez</b> e vence em pouco tempo (padrão do Supabase: 1 hora).
          Se vencer, gere outro na lista.
        </p>
        <p className="text-xs bg-slate-100 rounded p-2 break-all">{url}</p>
        <div className="flex gap-2">
          <button onClick={async () => { await navigator.clipboard.writeText(mensagem); setCopiado(true) }}
            className="flex-1 rounded-md border border-slate-300 py-2 text-sm">
            {copiado ? 'Copiado ✓' : 'Copiar mensagem'}
          </button>
          <button onClick={onFechar} className="flex-1 rounded-md bg-navy text-white py-2 text-sm font-semibold">Fechar</button>
        </div>
      </div>
    </div>
  )
}
