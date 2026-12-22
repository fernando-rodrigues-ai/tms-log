import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { ETAPAS, etapaAnterior, horariosApos, podeAvancar, podeVoltar, type Agendamento, type StatusPatio } from '../lib/tipos'

const LIMITE_ESPERA_MIN = 60 // depois vira configuração da empresa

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
  const [, setTick] = useState(0)

  const carregar = useCallback(async () => {
    const inicio = new Date(); inicio.setHours(0, 0, 0, 0)
    const fim = new Date(inicio); fim.setDate(fim.getDate() + 1)
    const { data, error } = await supabase
      .from('agendamentos')
      .select('id, codigo, status, previsto_para, chegada_em, doca_em, inicio_carga_em, fim_carga_em, veiculos(placa), transportadoras(nome), docas(nome)')
      .gte('previsto_para', inicio.toISOString())
      .lt('previsto_para', fim.toISOString())
      .order('previsto_para')
    if (error) setErro(error.message)
    else { setErro(null); setLista(data as unknown as Agendamento[]) }
  }, [])

  useEffect(() => {
    carregar()
    const canal = supabase.channel('patio')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos' }, () => carregar())
      .subscribe()
    const relogio = setInterval(() => setTick((t) => t + 1), 30000) // atualiza os minutos na tela
    return () => { supabase.removeChannel(canal); clearInterval(relogio) }
  }, [carregar])

  async function avancar(a: Agendamento, proximo: StatusPatio) {
    const { error } = await supabase.from('agendamentos').update({ status: proximo }).eq('id', a.id)
    if (error) setErro(error.message)
  }

  async function voltar(a: Agendamento, anterior: StatusPatio) {
    const rotulo = ETAPAS.find((e) => e.status === anterior)?.rotulo
    const placa = a.veiculos?.placa ?? `#${a.codigo}`
    if (!window.confirm(`Voltar ${placa} para "${rotulo}"? Os horários das etapas seguintes serão apagados.`)) return
    const { error } = await supabase.from('agendamentos')
      .update({ status: anterior, ...horariosApos(anterior) })
      .eq('id', a.id)
    if (error) setErro(error.message)
  }

  const noPatio = lista.filter((a) => ['na_portaria', 'aguardando', 'na_doca', 'carregando', 'carregado'].includes(a.status)).length
  const atrasados = lista.filter((a) => a.status === 'agendado' && new Date(a.previsto_para) < new Date()).length

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Contador rotulo="Agendados hoje" valor={lista.filter((a) => a.status !== 'cancelado' && a.status !== 'nao_compareceu').length} />
        <Contador rotulo="No pátio agora" valor={noPatio} />
        <Contador rotulo="Atrasados" valor={atrasados} alerta={atrasados > 0} />
        <Contador rotulo="Liberados hoje" valor={lista.filter((a) => a.status === 'liberado').length} />
      </div>
      {erro && <p className="bg-red-100 text-red-800 rounded p-3 text-sm">{erro}</p>}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {ETAPAS.map((etapa) => {
          const itens = lista.filter((a) => a.status === etapa.status)
          return (
            <section key={etapa.status} className="min-w-60 w-60 shrink-0 bg-white rounded-xl shadow-sm">
              <h2 className={`${etapa.cor} text-white rounded-t-xl px-3 py-2 text-sm font-semibold flex justify-between`}>
                {etapa.rotulo}<span>{itens.length}</span>
              </h2>
              <div className="p-2 space-y-2">
                {itens.length === 0 && <p className="text-xs text-slate-400 p-2">Nenhum veículo</p>}
                {itens.map((a) => {
                  const min = minutosDesde(inicioEtapa(a))
                  const estourou = etapa.status === 'aguardando' && (min ?? 0) > LIMITE_ESPERA_MIN
                  return (
                    <article key={a.id} className={`rounded-lg border p-3 text-sm ${estourou ? 'border-red-500 bg-red-50' : 'border-slate-200'}`}>
                      <div className="flex justify-between font-bold">
                        <span>{a.veiculos?.placa ?? 'Sem placa'}</span>
                        <span className="text-slate-500">#{a.codigo}</span>
                      </div>
                      <p className="text-slate-600">{a.transportadoras?.nome ?? '—'}</p>
                      <p className="text-slate-500">
                        {new Date(a.previsto_para).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        {a.docas && ` · ${a.docas.nome}`}
                        {min != null && ` · ${min} min`}
                      </p>
                      {etapa.proximo && perfil && podeAvancar(perfil.papel, etapa.status) && (
                        <button onClick={() => avancar(a, etapa.proximo!)}
                          className="mt-2 w-full rounded-md bg-navy text-white py-1.5 text-xs font-semibold">
                          Avançar → {ETAPAS.find((e) => e.status === etapa.proximo)?.rotulo}
                        </button>
                      )}
                      {perfil && podeVoltar(perfil.papel, etapa.status) && (() => {
                        const anterior = etapaAnterior(etapa.status)!
                        return (
                          <button onClick={() => voltar(a, anterior)}
                            className="mt-1.5 w-full rounded-md border border-slate-300 text-slate-600 py-1 text-xs hover:bg-slate-100">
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
    <div className={`rounded-xl p-4 shadow-sm ${alerta ? 'bg-red-600 text-white' : 'bg-white'}`}>
      <p className="text-3xl font-bold">{valor}</p>
      <p className="text-sm opacity-80">{rotulo}</p>
    </div>
  )
}
