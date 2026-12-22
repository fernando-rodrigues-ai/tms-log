import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useConfig } from '../lib/config'
import { infoStatus } from '../lib/tipos'
import {
  COLUNAS_AGENDA, ENCERRADOS, diaLocal, horaLocal,
  type ItemAgenda, type Opcao, type Opcoes,
} from '../lib/agenda'

interface Conflito { codigo: string; previsto_para: string; veiculos: { placa: string } | null }

/** Agendamentos ativos na mesma doca a menos de slotMin minutos do horário escolhido. */
async function buscarConflitos(dia: string, hora: string, docaId: string, slotMin: number, ignorarId?: string): Promise<Conflito[]> {
  const quando = new Date(`${dia}T${hora}`).getTime()
  if (Number.isNaN(quando)) return []
  const margem = slotMin * 60000
  let q = supabase.from('agendamentos').select('codigo, previsto_para, veiculos(placa)')
    .eq('doca_id', docaId)
    .gt('previsto_para', new Date(quando - margem).toISOString())
    .lt('previsto_para', new Date(quando + margem).toISOString())
    .not('status', 'in', '(cancelado,nao_compareceu)')
    .order('previsto_para')
  if (ignorarId) q = q.neq('id', ignorarId)
  const { data, error } = await q
  if (error) throw new Error(`Não foi possível verificar a doca: ${error.message}`)
  return data as unknown as Conflito[]
}

const descrever = (c: Conflito) =>
  `#${c.codigo} às ${horaLocal(new Date(c.previsto_para))}${c.veiculos ? ` (${c.veiculos.placa})` : ''}`

interface Props {
  item: ItemAgenda | null          // null = novo
  padrao: { dia: string; hora: string; doca_id: string }
  opcoes: Opcoes
  podeEditar: boolean
  onFechar: () => void
  onSalvo: (item: ItemAgenda, novo: boolean) => void
  onQr: (item: ItemAgenda) => void
  /** agendamentos já carregados na grade (checagem instantânea, sem rede) */
  doDia: ItemAgenda[]
}

/** Mesma doca, ativo, a menos de slotMin minutos. */
function conflitosLocais(lista: ItemAgenda[], dia: string, hora: string, docaId: string, slotMin: number, ignorarId?: string): Conflito[] {
  const quando = new Date(`${dia}T${hora}`).getTime()
  if (!docaId || Number.isNaN(quando)) return []
  return lista.filter((a) =>
    a.id !== ignorarId && a.doca_id === docaId && !ENCERRADOS.includes(a.status) &&
    Math.abs(new Date(a.previsto_para).getTime() - quando) < slotMin * 60000)
}

/** Junta as duas listas sem repetir o mesmo código. */
const juntar = (a: Conflito[], b: Conflito[]) =>
  [...a, ...b.filter((x) => !a.some((y) => y.codigo === x.codigo))]

export default function FormAgendamento({ item, padrao, opcoes, podeEditar, onFechar, onSalvo, onQr, doDia }: Props) {
  const { perfil } = useAuth()
  const slotMin = useConfig().grade_intervalo_min
  const previsto = item ? new Date(item.previsto_para) : null
  const [v, setV] = useState({
    dia: previsto ? diaLocal(previsto) : padrao.dia,
    hora: previsto ? horaLocal(previsto) : padrao.hora,
    doca_id: item ? item.doca_id ?? '' : padrao.doca_id,
    tipo: item?.tipo ?? 'carregamento',
    transportadora_id: item?.transportadora_id ?? '',
    veiculo_id: item?.veiculo_id ?? '',
    motorista_id: item?.motorista_id ?? '',
    observacao: item?.observacao ?? '',
  })
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // horário já passou? (calculado ao abrir o formulário)
  const [passou] = useState(() => !!previsto && previsto < new Date())

  // Depois do check-in, horário/doca/etc. não mudam aqui (o pátio segue pelo Painel).
  const editavel = podeEditar && (!item || item.status === 'agendado')
  const set = (campo: keyof typeof v, valor: string) => setV((a) => ({ ...a, [campo]: valor }))

  // Aviso ao vivo de doca ocupada: refaz a consulta quando muda dia, hora ou doca.
  const verificar = editavel && !!v.doca_id && !!v.dia && !!v.hora
  const [conflitos, setConflitos] = useState<{ chave: string; lista: Conflito[]; erro?: string } | null>(null)
  const chave = `${v.dia}|${v.hora}|${v.doca_id}`
  useEffect(() => {
    if (!verificar) return
    let ativo = true
    buscarConflitos(v.dia, v.hora, v.doca_id, slotMin, item?.id)
      .then((lista) => { if (ativo) setConflitos({ chave, lista }) })
      .catch((e: Error) => { if (ativo) setConflitos({ chave, lista: [], erro: e.message }) })
    return () => { ativo = false }
  }, [verificar, chave, v.dia, v.hora, v.doca_id, slotMin, item?.id])
  const doBanco = verificar && conflitos?.chave === chave ? conflitos : null
  const locais = editavel ? conflitosLocais(doDia, v.dia, v.hora, v.doca_id, slotMin, item?.id) : []
  const ocupados = juntar(locais, doBanco?.lista ?? [])

  /** Ativos (ou o já escolhido) e da transportadora escolhida (ou sem transportadora). */
  const filtrar = (lista: Opcao[], atual: string) => lista.filter((o) =>
    (o.ativo || o.id === atual) &&
    (!v.transportadora_id || !o.transportadora_id || o.transportadora_id === v.transportadora_id || o.id === atual))

  function mudarTransportadora(id: string) {
    const daOutra = (lista: Opcao[], sel: string) => {
      const o = lista.find((x) => x.id === sel)
      return !!id && !!o?.transportadora_id && o.transportadora_id !== id
    }
    setV((a) => ({
      ...a,
      transportadora_id: id,
      veiculo_id: daOutra(opcoes.veiculos, a.veiculo_id) ? '' : a.veiculo_id,
      motorista_id: daOutra(opcoes.motoristas, a.motorista_id) ? '' : a.motorista_id,
    }))
  }

  /** Escolheu veículo/motorista sem transportadora → completa com a dele. */
  function escolher(campo: 'veiculo_id' | 'motorista_id', id: string, lista: Opcao[]) {
    const t = lista.find((x) => x.id === id)?.transportadora_id
    setV((a) => ({ ...a, [campo]: id, transportadora_id: a.transportadora_id || t || '' }))
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!perfil) return
    if (!v.dia || !v.hora) { setErro('Informe data e hora.'); return }
    const quando = new Date(`${v.dia}T${v.hora}`)
    setErro(null)
    setSalvando(true)

    // Doca ocupada: consulta de novo na hora de salvar (pode ter mudado) e pede confirmação.
    if (v.doca_id) {
      let lista: Conflito[]
      try {
        lista = juntar(conflitosLocais(doDia, v.dia, v.hora, v.doca_id, slotMin, item?.id),
          await buscarConflitos(v.dia, v.hora, v.doca_id, slotMin, item?.id))
      } catch (err) {
        setErro((err as Error).message)
        setSalvando(false)
        return
      }
      if (lista.length > 0) {
        const ok = window.confirm(`Essa doca já tem ${lista.map(descrever).join(', ')}. Agendar mesmo assim?`)
        if (!ok) { setSalvando(false); return }
      }
    }

    const dados = {
      previsto_para: quando.toISOString(),
      doca_id: v.doca_id || null,
      tipo: v.tipo,
      transportadora_id: v.transportadora_id || null,
      veiculo_id: v.veiculo_id || null,
      motorista_id: v.motorista_id || null,
      observacao: v.observacao.trim() || null,
    }
    const res = item
      ? await supabase.from('agendamentos').update(dados).eq('id', item.id).select(COLUNAS_AGENDA).single()
      : await supabase.from('agendamentos').insert({ ...dados, empresa_id: perfil.empresa_id }).select(COLUNAS_AGENDA).single()
    setSalvando(false)
    if (res.error) { setErro(traduzir(res.error.code, res.error.message)); return }
    onSalvo(res.data as unknown as ItemAgenda, !item)
  }

  async function encerrar(status: 'cancelado' | 'nao_compareceu') {
    if (!item) return
    const texto = status === 'cancelado' ? 'Cancelar este agendamento?' : 'Marcar que o veículo não compareceu?'
    if (!window.confirm(`${texto} Ele continua no histórico.`)) return
    const res = await supabase.from('agendamentos').update({ status }).eq('id', item.id).select(COLUNAS_AGENDA).single()
    if (res.error) { setErro(traduzir(res.error.code, res.error.message)); return }
    onSalvo(res.data as unknown as ItemAgenda, false)
  }

  const status = item ? infoStatus(item.status) : null

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-10" onClick={onFechar}>
      <form onSubmit={salvar} onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl shadow-lg p-5 w-full max-w-lg space-y-3 max-h-[95vh] overflow-y-auto">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold flex-1">{item ? `Agendamento #${item.codigo}` : 'Novo agendamento'}</h2>
          {status && <span className={`${status.cor} text-white text-xs rounded px-2 py-0.5`}>{status.rotulo}</span>}
        </div>
        {item && !editavel && podeEditar && (
          <p className="text-xs bg-amber-50 text-amber-800 rounded p-2">
            O veículo já passou da etapa "Agendado": acompanhe pelo Painel do pátio.
          </p>
        )}

        <fieldset disabled={!editavel} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Data *"><input type="date" value={v.dia} onChange={(e) => set('dia', e.target.value)} className={CLASSE} /></Campo>
            <Campo rotulo="Hora *"><input type="time" value={v.hora} onChange={(e) => set('hora', e.target.value)} className={CLASSE} /></Campo>
            <Campo rotulo="Doca">
              <Escolha valor={v.doca_id} opcoes={filtrar(opcoes.docas, v.doca_id)} vazio="— definir depois —" onChange={(x) => set('doca_id', x)} />
            </Campo>
            <Campo rotulo="Tipo">
              <select value={v.tipo} onChange={(e) => set('tipo', e.target.value)} className={CLASSE}>
                <option value="carregamento">Carregamento</option>
                <option value="descarga">Descarga</option>
              </select>
            </Campo>
          </div>
          <Campo rotulo="Transportadora">
            <Escolha valor={v.transportadora_id} opcoes={filtrar(opcoes.transportadoras, v.transportadora_id)} onChange={mudarTransportadora} />
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Veículo">
              <Escolha valor={v.veiculo_id} opcoes={filtrar(opcoes.veiculos, v.veiculo_id)}
                onChange={(x) => escolher('veiculo_id', x, opcoes.veiculos)} />
            </Campo>
            <Campo rotulo="Motorista">
              <Escolha valor={v.motorista_id} opcoes={filtrar(opcoes.motoristas, v.motorista_id)}
                onChange={(x) => escolher('motorista_id', x, opcoes.motoristas)} />
            </Campo>
          </div>
          <Campo rotulo="Observação">
            <textarea value={v.observacao} onChange={(e) => set('observacao', e.target.value)} rows={2} className={CLASSE} />
          </Campo>
        </fieldset>

        {doBanco?.erro && <p className="bg-red-100 text-red-800 rounded p-2 text-sm">{doBanco.erro}</p>}
        {ocupados.length > 0 && (
          <p className="bg-amber-100 text-amber-900 rounded p-2 text-sm">
            ⚠ Doca já agendada perto desse horário: {ocupados.map(descrever).join(', ')}.
          </p>
        )}
        {erro && <p className="bg-red-100 text-red-800 rounded p-2 text-sm">{erro}</p>}

        <div className="flex flex-wrap gap-2 pt-2">
          {item && <button type="button" onClick={() => onQr(item)} className={BOTAO}>Ver QR</button>}
          {item && editavel && (
            <>
              <button type="button" onClick={() => encerrar('cancelado')} className={`${BOTAO} text-red-700`}>Cancelar agendamento</button>
              {passou && <button type="button" onClick={() => encerrar('nao_compareceu')} className={`${BOTAO} text-red-700`}>Não compareceu</button>}
            </>
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onFechar} className={BOTAO}>Fechar</button>
            {editavel && (
              <button disabled={salvando} className="rounded-md bg-navy text-white px-4 py-2 text-sm font-semibold disabled:opacity-50">
                {salvando ? 'Salvando...' : 'Salvar'}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  )
}

const CLASSE = 'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100'
const BOTAO = 'rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100'

function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return <label className="block"><span className="text-sm text-slate-600">{rotulo}</span>{children}</label>
}

function Escolha({ valor, opcoes, vazio = '— nenhum —', onChange }: {
  valor: string; opcoes: Opcao[]; vazio?: string; onChange: (v: string) => void
}) {
  return (
    <select value={valor} onChange={(e) => onChange(e.target.value)} className={CLASSE}>
      <option value="">{vazio}</option>
      {opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}{o.ativo ? '' : ' (inativo)'}</option>)}
    </select>
  )
}

function traduzir(code: string | undefined, msg: string) {
  if (code === '42501') return 'Sem permissão. Só admin e expedição criam ou alteram agendamentos.'
  if (code === 'PGRST116') return 'Não foi possível salvar (sem permissão ou registro não encontrado).'
  return msg
}
