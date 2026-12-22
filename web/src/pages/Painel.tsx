import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useConfig } from '../lib/config'
import { ETAPAS, etapaAnterior, horariosApos, podeAgendar, podeAvancar, podeVoltar, type Agendamento, type StatusPatio } from '../lib/tipos'

const NO_PATIO: StatusPatio[] = ['na_portaria', 'aguardando', 'na_doca', 'carregando', 'carregado']
/** Até "Na doca" a expedição ainda pode trocar a doca; depois que começou a carga, não. */
const TROCA_DOCA: StatusPatio[] = ['agendado', 'na_portaria', 'aguardando', 'na_doca']
const OCUPA_DOCA: StatusPatio[] = ['na_doca', 'carregando']

interface Doca { id: string; nome: string; ativa: boolean }

function minutosDesde(iso: string | null) {
  if (!iso) return null
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
}

/** Momento em que o veículo entrou na etapa atual. */
function inicioEtapa(a: Agendamento) {
  switch (a.status) {
    case 'na_portaria': case 'aguardando': return a.chegada_em
    case 'na_doca': return a.doca_em
    case 'carregando': return a.inicio_carga_em
    case 'carregado': return a.fim_carga_em
    default: return null
  }
}

export default function Painel() {
  const { perfil } = useAuth()
  const [lista, setLista] = useState<Agendamento[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [docas, setDocas] = useState<Doca[]>([])
  const [agora, setAgora] = useState(() => Date.now())
  const trocaDoca = !!perfil && podeAgendar(perfil.papel)
  const cfg = useConfig()

  const carregar = useCallback(async () => {
    const inicio = new Date(); inicio.setHours(0, 0, 0, 0)
    const fim = new Date(inicio); fim.setDate(fim.getDate() + 1)
    // Previstos para hoje + quem está no pátio agora (mesmo que agendado para outro dia)
    const { data, error } = await supabase
      .from('agendamentos')
      .select('id, codigo, status, previsto_para, chegada_em, doca_em, inicio_carga_em, fim_carga_em, doca_id, veiculos(placa), transportadoras(nome), docas(nome)')
      .or(`and(previsto_para.gte.${inicio.toISOString()},previsto_para.lt.${fim.toISOString()}),status.in.(${NO_PATIO.join(',')})`)
      .order('previsto_para')
    if (error) setErro(error.message)
    else { setErro(null); setLista(data as unknown as Agendamento[]) }
  }, [])

  useEffect(() => {
    supabase.from('docas').select('id, nome, ativa').then(({ data }) => {
      if (data) setDocas((data as Doca[]).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true })))
    })
  }, [])

  useEffect(() => {
    carregar()
    const canal = supabase.channel('patio')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos' }, () => carregar())
      .subscribe()
    const relogio = setInterval(() => setAgora(Date.now()), 30000) // atualiza os minutos na tela
    return () => { supabase.removeChannel(canal); clearInterval(relogio) }
  }, [carregar])

  async function avancar(a: Agendamento, proximo: StatusPatio) {
    if (proximo === 'na_doca' && !a.doca_id) {
      setErro(`Escolha a doca de ${a.veiculos?.placa ?? `#${a.codigo}`} antes de mandá-lo para a doca.`)
      return
    }
    const { error } = await supabase.from('agendamentos').update({ status: proximo }).eq('id', a.id)
    if (error) setErro(error.message)
  }

  async function mudarDoca(a: Agendamento, docaId: string) {
    const ocupante = docaId && lista.find((x) => x.id !== a.id && x.doca_id === docaId && OCUPA_DOCA.includes(x.status))
    if (ocupante && !window.confirm(
      `${docas.find((d) => d.id === docaId)?.nome} está ocupada por ${ocupante.veiculos?.placa ?? `#${ocupante.codigo}`}. Usar mesmo assim?`)) return
    const { error } = await supabase.from('agendamentos').update({ doca_id: docaId || null }).eq('id', a.id)
    if (error) setErro(error.code === '42501' ? 'Só admin e expedição trocam a doca.' : error.message)
    else setErro(null)
  }

  const ocupadas = new Set(lista.filter((a) => OCUPA_DOCA.includes(a.status) && a.doca_id).map((a) => a.doca_id))

  async function voltar(a: Agendamento, anterior: StatusPatio) {
    const rotulo = ETAPAS.find((e) => e.status === anterior)?.rotulo
    const placa = a.veiculos?.placa ?? `#${a.codigo}`
    if (!window.confirm(`Voltar ${placa} para "${rotulo}"? Os horários das etapas seguintes serão apagados.`)) return
    const { error } = await supabase.from('agendamentos')
      .update({ status: anterior, ...horariosApos(anterior) })
      .eq('id', a.id)
    if (error) setErro(error.message)
  }

  const noPatio = lista.filter((a) => NO_PATIO.includes(a.status)).length
  /** Minutos de atraso de quem ainda não fez check-in (null = no prazo). */
  const atrasoMin = (a: Agendamento) => {
    if (a.status !== 'agendado') return null
    const m = Math.round((agora - new Date(a.previsto_para).getTime()) / 60000)
    return m > cfg.alerta_atraso_min ? m : null
  }
  const atrasados = lista.filter((a) => atrasoMin(a) != null).length
  const ehHoje = (iso: string) => new Date(iso).toDateString() === new Date().toDateString()

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Contador rotulo="Agendados hoje" valor={lista.filter((a) => ehHoje(a.previsto_para) && a.status !== 'cancelado' && a.status !== 'nao_compareceu').length} />
        <Contador rotulo="No pátio agora" valor={noPatio} />
        <Contador rotulo="Atrasados" valor={atrasados} alerta={atrasados > 0} />
        <Contador rotulo="Liberados hoje" valor={lista.filter((a) => a.status === 'liberado' && ehHoje(a.previsto_para)).length} />
      </div>
      {erro && <p className="bg-red-100 text-red-800 rounded p-3 text-sm">{erro}</p>}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {ETAPAS.map((etapa) => {
          const itens = lista.filter((a) => a.status === etapa.status)
          return (
            <section key={etapa.status} className="min-w-60 flex-1 bg-white rounded-xl shadow-sm">
              <h2 className={`${etapa.cor} rounded-t-xl px-3 py-2.5 text-base font-semibold flex justify-between`}>
                {etapa.rotulo}<span>{itens.length}</span>
              </h2>
              <div className="p-2 space-y-2">
                {itens.length === 0 && <p className="text-xs text-slate-400 p-2">Nenhum veículo</p>}
                {itens.map((a) => {
                  const min = minutosDesde(inicioEtapa(a))
                  const atraso = atrasoMin(a)
                  const estourou = (etapa.status === 'aguardando' && (min ?? 0) > cfg.limite_espera_min) || atraso != null
                  return (
                    <article key={a.id} className={`rounded-lg border p-3 text-sm ${estourou ? 'border-red-500 bg-red-50' : 'border-slate-200'}`}>
                      <div className="flex justify-between items-baseline font-bold font-mono">
                        <span className="text-xl">{a.veiculos?.placa ?? 'Sem placa'}</span>
                        <span className="text-slate-500">#{a.codigo}</span>
                      </div>
                      {atraso != null && <p className="text-sm font-semibold text-red-700">⚠ Atrasado {atraso} min — sem check-in</p>}
                      {etapa.status === 'aguardando' && (min ?? 0) > cfg.limite_espera_min && (
                        <p className="text-sm font-semibold text-red-700">⚠ Esperando há mais de {cfg.limite_espera_min} min</p>
                      )}
                      <p className="text-slate-600">{a.transportadoras?.nome ?? '—'}</p>
                      <p className="text-slate-500">
                        {!ehHoje(a.previsto_para) && `${new Date(a.previsto_para).toLocaleDateString('pt-BR').slice(0, 5)} `}
                        {new Date(a.previsto_para).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        {!(trocaDoca && TROCA_DOCA.includes(a.status)) && a.docas && ` · ${a.docas.nome}`}
                        {min != null && ` · ${min} min`}
                      </p>
                      {trocaDoca && TROCA_DOCA.includes(a.status) && (
                        <select value={a.doca_id ?? ''} onChange={(e) => mudarDoca(a, e.target.value)}
                          aria-label="Doca"
                          className={`mt-2 w-full min-h-11 rounded-md border px-2 text-sm ${!a.doca_id && a.status === 'aguardando' ? 'border-amber-500 bg-amber-50' : 'border-slate-300'}`}>
                          <option value="">— sem doca —</option>
                          {docas.filter((d) => d.ativa || d.id === a.doca_id).map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.nome}{d.id !== a.doca_id && ocupadas.has(d.id) ? ' (ocupada)' : ''}
                            </option>
                          ))}
                        </select>
                      )}
                      {etapa.proximo && perfil && podeAvancar(perfil.papel, etapa.status) && (
                        <button onClick={() => avancar(a, etapa.proximo!)}
                          className="mt-2 w-full min-h-11 rounded-md acao-primaria px-1 py-1.5 text-sm font-semibold">
                          Avançar → {ETAPAS.find((e) => e.status === etapa.proximo)?.rotulo}
                        </button>
                      )}
                      {perfil && podeVoltar(perfil.papel, etapa.status) && (() => {
                        const anterior = etapaAnterior(etapa.status)!
                        return (
                          <button onClick={() => voltar(a, anterior)}
                            className="mt-2 w-full min-h-11 rounded-md border border-slate-300 text-slate-600 px-1 py-1 text-sm hover:bg-slate-100">
                            ← Voltar para {ETAPAS.find((e) => e.status === anterior)?.rotulo}
                          </button>
                        )
                      })()}
                    </article>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function Contador({ rotulo, valor, alerta }: { rotulo: string; valor: number; alerta?: boolean }) {
  return (
    <div className={`rounded-xl p-4 shadow-sm ${alerta ? 'status-alerta' : 'bg-white'}`}>
      <p className="text-4xl font-bold">{valor}</p>
      <p className="text-sm">{rotulo}</p>
    </div>
  )
}
