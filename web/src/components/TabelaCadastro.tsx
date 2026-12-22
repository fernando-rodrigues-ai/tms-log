import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { podeEditarCadastros } from '../lib/tipos'
import { cnpjValido, cpfValido, normalizarPlaca, placaValida, soDigitos } from '../lib/formatos'

export type Registro = { id: string } & Record<string, unknown>

export interface Campo {
  nome: string
  rotulo: string
  tipo: 'texto' | 'cnpj' | 'cpf' | 'telefone' | 'placa' | 'checkbox' | 'transportadora'
  obrigatorio?: boolean
  dica?: string
}

export interface ConfigCadastro {
  tabela: 'transportadoras' | 'motoristas' | 'veiculos' | 'docas'
  singular: string
  /** colunas do select (o CPF completo NUNCA vem aqui: só cpf_mascara) */
  colunas: string
  ordem: string
  campoAtivo: 'ativo' | 'ativa'
  campos: Campo[]
  /** linha da lista */
  linha: (r: Registro) => { titulo: string; detalhes: string[] }
  /** mensagem quando bate na regra "unique" do banco */
  duplicado: string
}

type Valores = Record<string, string | boolean>
interface Opcao { id: string; nome: string; ativo: boolean }

export default function TabelaCadastro({ config }: { config: ConfigCadastro }) {
  const { perfil } = useAuth()
  const podeEditar = !!perfil && podeEditarCadastros(perfil.papel)
  const usaTransportadora = config.campos.some((c) => c.tipo === 'transportadora')

  const [lista, setLista] = useState<Registro[]>([])
  const [transportadoras, setTransportadoras] = useState<Opcao[]>([])
  const [busca, setBusca] = useState('')
  const [mostrarInativos, setMostrarInativos] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  // formulário: null = fechado; id null = novo
  const [form, setForm] = useState<{ id: string | null; valores: Valores } | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erroForm, setErroForm] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from(config.tabela).select(config.colunas).order(config.ordem)
    if (error) setErro(error.message)
    else { setErro(null); setLista(data as unknown as Registro[]) }
    if (usaTransportadora) {
      const t = await supabase.from('transportadoras').select('id, nome, ativo').order('nome')
      if (!t.error) setTransportadoras(t.data as Opcao[])
    }
    setCarregando(false)
  }, [config.tabela, config.colunas, config.ordem, usaTransportadora])

  useEffect(() => { void carregar() }, [carregar])

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return lista.filter((r) => {
      if (!mostrarInativos && !r[config.campoAtivo]) return false
      if (!termo) return true
      const { titulo, detalhes } = config.linha(r)
      return [titulo, ...detalhes].join(' ').toLowerCase().includes(termo)
    })
  }, [lista, busca, mostrarInativos, config])

  function valoresIniciais(r?: Registro): Valores {
    const v: Valores = {}
    for (const c of config.campos) {
      const atual = r?.[c.nome]
      v[c.nome] = c.tipo === 'checkbox' ? Boolean(atual) : (atual as string | null) ?? ''
    }
    return v
  }

  function abrirNovo() {
    setErroForm(null)
    setForm({ id: null, valores: valoresIniciais() })
  }

  async function abrirEdicao(r: Registro) {
    setErroForm(null)
    const valores = valoresIniciais(r)
    // CPF completo só vem pela função do banco (admin/expedição)
    if (config.campos.some((c) => c.tipo === 'cpf')) {
      const { data } = await supabase.rpc('cpf_motorista', { p_id: r.id })
      valores.cpf = (data as string | null) ?? ''
    }
    setForm({ id: r.id, valores })
  }

  /** Converte o formulário no que vai para o banco. Retorna string = erro. */
  function montarDados(v: Valores): Record<string, unknown> | string {
    const dados: Record<string, unknown> = {}
    for (const c of config.campos) {
      const bruto = v[c.nome]
      if (c.tipo === 'checkbox') { dados[c.nome] = Boolean(bruto); continue }
      let valor = String(bruto ?? '').trim()
      if (c.tipo === 'cnpj' || c.tipo === 'cpf' || c.tipo === 'telefone') valor = soDigitos(valor)
      if (c.tipo === 'placa') valor = normalizarPlaca(valor)
      if (!valor) {
        if (c.obrigatorio) return `Preencha: ${c.rotulo}`
        dados[c.nome] = null
        continue
      }
      if (c.tipo === 'cnpj' && !cnpjValido(valor)) return 'CNPJ inválido.'
      if (c.tipo === 'cpf' && !cpfValido(valor)) return 'CPF inválido.'
      if (c.tipo === 'telefone' && (valor.length < 10 || valor.length > 11)) return 'Telefone deve ter DDD + número.'
      if (c.tipo === 'placa' && !placaValida(valor)) return 'Placa inválida. Use ABC1234 ou ABC1D23.'
      dados[c.nome] = valor
    }
    return dados
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!form || !perfil) return
    const dados = montarDados(form.valores)
    if (typeof dados === 'string') { setErroForm(dados); return }
    setSalvando(true)
    const { error } = form.id
      ? await supabase.from(config.tabela).update(dados).eq('id', form.id)
      : await supabase.from(config.tabela).insert({ ...dados, empresa_id: perfil.empresa_id })
    setSalvando(false)
    if (error) { setErroForm(traduzirErro(error.code, error.message, config.duplicado)); return }
    setForm(null)
    await carregar()
  }

  async function alternarAtivo(r: Registro) {
    const ativo = Boolean(r[config.campoAtivo])
    const { titulo } = config.linha(r)
    if (ativo && !window.confirm(`Desativar "${titulo}"? Ele deixa de aparecer nas opções, mas o histórico continua.`)) return
    const { error } = await supabase.from(config.tabela).update({ [config.campoAtivo]: !ativo }).eq('id', r.id)
    if (error) setErro(traduzirErro(error.code, error.message, config.duplicado))
    else await carregar()
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar..."
          className="rounded-md border border-slate-300 px-3 py-2 text-sm w-64" />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} />
          Mostrar inativos
        </label>
        {podeEditar && (
          <button onClick={abrirNovo} className="ml-auto rounded-md bg-navy text-white px-4 py-2 text-sm font-semibold">
            + Novo {config.singular.toLowerCase()}
          </button>
        )}
      </div>

      {erro && <p className="bg-red-100 text-red-800 rounded p-3 text-sm">{erro}</p>}
      {!podeEditar && <p className="text-xs text-slate-500">Seu perfil pode apenas consultar os cadastros.</p>}

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {carregando && <p className="p-4 text-sm text-slate-400">Carregando...</p>}
        {!carregando && visiveis.length === 0 && <p className="p-4 text-sm text-slate-400">Nenhum cadastro encontrado.</p>}
        {visiveis.map((r) => {
          const { titulo, detalhes } = config.linha(r)
          const ativo = Boolean(r[config.campoAtivo])
          return (
            <div key={r.id} className={`flex items-center gap-3 p-3 ${ativo ? '' : 'opacity-50'}`}>
              <div className="flex-1 min-w-0">
                <p className="font-semibold">
                  {titulo}
                  {!ativo && <span className="ml-2 text-xs font-normal bg-slate-200 rounded px-1.5 py-0.5">inativo</span>}
                </p>
                <p className="text-sm text-slate-500 truncate">{detalhes.filter(Boolean).join(' · ') || '—'}</p>
              </div>
              {podeEditar && (
                <>
                  <button onClick={() => abrirEdicao(r)} className="text-sm rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-100">
                    Editar
                  </button>
                  <button onClick={() => alternarAtivo(r)} className="text-sm rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-100">
                    {ativo ? 'Desativar' : 'Reativar'}
                  </button>
                </>
              )}
            </div>
          )
        })}
      </div>

      {form && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-10" onClick={() => setForm(null)}>
          <form onSubmit={salvar} onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl shadow-lg p-5 w-full max-w-md space-y-3">
            <h2 className="text-lg font-bold">{form.id ? 'Editar' : 'Novo'} {config.singular.toLowerCase()}</h2>
            {config.campos.map((c) => (
              <CampoForm key={c.nome} campo={c} valor={form.valores[c.nome]} transportadoras={transportadoras}
                onChange={(v) => setForm({ ...form, valores: { ...form.valores, [c.nome]: v } })} />
            ))}
            {erroForm && <p className="bg-red-100 text-red-800 rounded p-2 text-sm">{erroForm}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setForm(null)} className="rounded-md border border-slate-300 px-4 py-2 text-sm">
                Cancelar
              </button>
              <button disabled={salvando} className="rounded-md bg-navy text-white px-4 py-2 text-sm font-semibold disabled:opacity-50">
                {salvando ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function CampoForm({ campo, valor, transportadoras, onChange }: {
  campo: Campo
  valor: string | boolean
  transportadoras: Opcao[]
  onChange: (v: string | boolean) => void
}) {
  if (campo.tipo === 'checkbox') {
    return (
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(valor)} onChange={(e) => onChange(e.target.checked)} />
        {campo.rotulo}
      </label>
    )
  }
  const rotulo = <span className="text-sm text-slate-600">{campo.rotulo}{campo.obrigatorio && ' *'}</span>
  const classe = 'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm'
  if (campo.tipo === 'transportadora') {
    // inativas não aparecem, exceto a que já está gravada no registro
    const opcoes = transportadoras.filter((t) => t.ativo || t.id === valor)
    return (
      <label className="block">{rotulo}
        <select value={String(valor)} onChange={(e) => onChange(e.target.value)} className={classe}>
          <option value="">— nenhuma —</option>
          {opcoes.map((t) => <option key={t.id} value={t.id}>{t.nome}{t.ativo ? '' : ' (inativa)'}</option>)}
        </select>
      </label>
    )
  }
  return (
    <label className="block">{rotulo}
      <input value={String(valor)} onChange={(e) => onChange(e.target.value)} className={classe}
        placeholder={campo.dica} inputMode={['cnpj', 'cpf', 'telefone'].includes(campo.tipo) ? 'numeric' : undefined}
        style={campo.tipo === 'placa' ? { textTransform: 'uppercase' } : undefined} />
    </label>
  )
}

function traduzirErro(code: string | undefined, msg: string, duplicado: string) {
  if (code === '23505') return duplicado
  if (code === '42501') return 'Sem permissão. Só admin e expedição alteram cadastros.'
  return msg
}
