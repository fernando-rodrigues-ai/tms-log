import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useConfig } from '../lib/config'
import { infoStatus, podeAgendar } from '../lib/tipos'
import { formatarPlaca } from '../lib/formatos'
import {
  COLUNAS_AGENDA, ENCERRADOS,
  carregarOpcoes, diaLocal, horaLocal, minutosParaHora, somarDias,
  type ItemAgenda, type Opcao, type Opcoes,
} from '../lib/agenda'
import FormAgendamento from '../components/FormAgendamento'
import QrAgendamento from '../components/QrAgendamento'

const minutosDoDia = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes() }
const SEM_DOCA = ''

export default function Agenda() {
  const { perfil } = useAuth()
  const cfg = useConfig()
  const SLOT_MIN = cfg.grade_intervalo_min
  const pode = !!perfil && podeAgendar(perfil.papel)
  const [dia, setDia] = useState(() => diaLocal(new Date()))
  const [itens, setItens] = useState<ItemAgenda[]>([])
  const [opcoes, setOpcoes] = useState<Opcoes | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [mostrarEncerrados, setMostrarEncerrados] = useState(false)
  const [form, setForm] = useState<{ item: ItemAgenda | null; hora: string; doca_id: string } | null>(null)
  const [qr, setQr] = useState<{ item: ItemAgenda; novo: boolean } | null>(null)
  const [agoraData, setAgoraData] = useState(() => new Date())

  useEffect(() => {
    const relogio = setInterval(() => setAgoraData(new Date()), 60000) // marca a linha do horário atual
    return () => clearInterval(relogio)
  }, [])

  const carregar = useCallback(async () => {
    const inicio = new Date(`${dia}T00:00`)
    const fim = new Date(`${somarDias(dia, 1)}T00:00`)
    const { data, error } = await supabase.from('agendamentos').select(COLUNAS_AGENDA)
      .gte('previsto_para', inicio.toISOString())
      .lt('previsto_para', fim.toISOString())
      .order('previsto_para')
    if (error) setErro(error.message)
    else { setErro(null); setItens(data as unknown as ItemAgenda[]) }
  }, [dia])

  useEffect(() => {
    void carregar()
    const canal = supabase.channel('agenda')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos' }, () => void carregar())
      .subscribe()
    return () => { supabase.removeChannel(canal) }
  }, [carregar])

  useEffect(() => {
    carregarOpcoes().then(setOpcoes).catch((e: Error) => setErro(e.message))
  }, [])

  const visiveis = useMemo(
    () => itens.filter((a) => mostrarEncerrados || !ENCERRADOS.includes(a.status)),
    [itens, mostrarEncerrados])

  // Colunas: docas ativas + inativas que ainda têm agendamento no dia + "Sem doca" se precisar.
  const colunas = useMemo(() => {
    if (!opcoes) return []
    const usadas = new Set(visiveis.map((a) => a.doca_id ?? SEM_DOCA))
    const cols: Opcao[] = opcoes.docas.filter((d) => d.ativo || usadas.has(d.id))
    if (usadas.has(SEM_DOCA)) cols.push({ id: SEM_DOCA, nome: 'Sem doca', ativo: true })
    return cols
  }, [opcoes, visiveis])

  // Linhas: horário da grade da empresa, esticando se houver agendamento fora desse intervalo.
  const { grade_hora_inicio: horaIni, grade_hora_fim: horaFim } = cfg
  const slots = useMemo(() => {
    const mins = visiveis.map((a) => minutosDoDia(a.previsto_para))
    const ini = Math.floor(Math.min(horaIni * 60, ...mins) / SLOT_MIN) * SLOT_MIN
    const fim = Math.max(horaFim * 60, ...mins.map((m) => m + 1))
    const lista: number[] = []
    for (let m = ini; m < fim; m += SLOT_MIN) lista.push(m)
    return lista
  }, [visiveis, horaIni, horaFim, SLOT_MIN])

  const ehHoje = dia === diaLocal(agoraData)
  const agora = agoraData.getHours() * 60 + agoraData.getMinutes()

  function celula(slot: number, docaId: string) {
    return visiveis.filter((a) => {
      const m = minutosDoDia(a.previsto_para)
      return (a.doca_id ?? SEM_DOCA) === docaId && m >= slot && m < slot + SLOT_MIN
    })
  }

  function aoSalvar(item: ItemAgenda, novo: boolean) {
    setForm(null)
    void carregar()
    if (novo) setQr({ item, novo: true })
  }

  const total = itens.filter((a) => !ENCERRADOS.includes(a.status)).length

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold mr-2">Agenda de docas</h1>
        <button onClick={() => setDia(somarDias(dia, -1))} className={BOTAO}>←</button>
        <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
        <button onClick={() => setDia(somarDias(dia, 1))} className={BOTAO}>→</button>
        {!ehHoje && <button onClick={() => setDia(diaLocal(agoraData))} className={BOTAO}>Hoje</button>}
        <span className="text-sm text-slate-500">{total} agendamento(s)</span>
        <label className="flex items-center gap-2 text-sm text-slate-600 ml-2">
          <input type="checkbox" checked={mostrarEncerrados} onChange={(e) => setMostrarEncerrados(e.target.checked)} />
          Mostrar cancelados
        </label>
        {pode && (
          <button onClick={() => setForm({ item: null, hora: '08:00', doca_id: SEM_DOCA })}
            className="ml-auto rounded-md acao-primaria px-4 py-2 text-sm font-semibold">
            + Novo agendamento
          </button>
        )}
      </div>

      {erro && <p className="bg-red-100 text-red-800 rounded p-3 text-sm">{erro}</p>}
      {pode && <p className="text-xs text-slate-500">Clique num horário vazio para agendar naquela doca.</p>}

      {opcoes && colunas.length === 0 && (
        <p className="bg-white rounded-xl p-6 text-sm text-slate-500">Nenhuma doca ativa. Cadastre em Cadastros → Docas.</p>
      )}

      {colunas.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm overflow-auto max-h-[calc(100vh-14rem)]">
          <div className="grid text-sm" style={{ gridTemplateColumns: `4rem repeat(${colunas.length}, minmax(11rem, 1fr))` }}>
            <div className="sticky top-0 z-[1] bg-slate-50 border-b" />
            {colunas.map((c) => (
              <div key={c.id || 'sem'} className="sticky top-0 z-[1] bg-slate-50 border-b border-l px-2 py-2 font-semibold">
                {c.nome}{!c.ativo && <span className="ml-1 text-xs font-normal text-slate-400">(inativa)</span>}
              </div>
            ))}
            {slots.map((s) => {
              const atual = ehHoje && agora >= s && agora < s + SLOT_MIN
              return (
                <Fragment key={s}>
                  <div className={`border-t px-2 py-1 text-xs ${atual ? 'text-blue-700 font-bold' : 'text-slate-500'}`}>
                    {minutosParaHora(s)}
                  </div>
                  {colunas.map((c) => {
                    const lista = celula(s, c.id)
                    return (
                      <div key={c.id || 'sem'}
                        onClick={() => pode && setForm({ item: null, hora: minutosParaHora(s), doca_id: c.id })}
                        className={`border-t border-l min-h-11 p-1 space-y-1 ${atual ? 'bg-blue-50' : ''} ${pode ? 'cursor-pointer hover:bg-slate-50' : ''}`}>
                        {lista.map((a) => <Cartao key={a.id} a={a} onClick={() => setForm({ item: a, hora: '', doca_id: '' })} />)}
                      </div>
                    )
                  })}
                </Fragment>
              )
            })}
          </div>
        </div>
      )}

      {form && opcoes && (
        <FormAgendamento item={form.item} opcoes={opcoes} podeEditar={pode} doDia={itens}
          padrao={{ dia, hora: form.hora, doca_id: form.doca_id }}
          onFechar={() => setForm(null)} onSalvo={aoSalvar}
          onQr={(item) => setQr({ item, novo: false })} />
      )}
      {qr && <QrAgendamento item={qr.item} novo={qr.novo} onFechar={() => setQr(null)} />}
    </div>
  )
}

const BOTAO = 'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-100'

function Cartao({ a, onClick }: { a: ItemAgenda; onClick: () => void }) {
  const st = infoStatus(a.status)
  const encerrado = ENCERRADOS.includes(a.status)
  return (
    <button onClick={(e) => { e.stopPropagation(); onClick() }}
      className={`block w-full text-left rounded-md border-l-4 border-primary bg-slate-50 hover:bg-slate-100 px-2 py-1 ${encerrado ? 'opacity-50 line-through' : ''}`}>
      <div className="flex justify-between gap-1">
        <span className="font-semibold">{horaLocal(new Date(a.previsto_para))} · {a.veiculos ? formatarPlaca(a.veiculos.placa) : 'sem placa'}</span>
        <span className="text-xs text-slate-400">#{a.codigo}</span>
      </div>
      <div className="flex justify-between gap-1 text-xs">
        <span className="text-slate-600 truncate">{a.transportadoras?.nome ?? '—'}</span>
        <span className={`${st.cor} font-semibold px-1.5 py-0.5 shrink-0`}>{st.rotulo}</span>
      </div>
    </button>
  )
}
