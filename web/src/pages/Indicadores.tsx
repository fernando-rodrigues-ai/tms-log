import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { diaLocal, somarDias, type Opcao } from '../lib/agenda'
import { useConfig } from '../lib/config'

interface Tempo {
  id: string
  dia: string
  status: string
  transportadora_id: string | null
  transportadora: string | null
  doca_id: string | null
  doca: string | null
  atraso_chegada_min: number | null
  espera_portaria_min: number | null
  tempo_carga_min: number | null
  tempo_doca_min: number | null
  tempo_total_min: number | null
}

interface CanhotoInd {
  nota_id: string
  transportadora_id: string | null
  status: string
  base_prazo: string | null
  dias_ate_envio: number | null
}

// ---------- cálculos ----------
const media = (v: (number | null)[]) => {
  const n = v.filter((x): x is number => x != null && Number.isFinite(x))
  return n.length ? n.reduce((s, x) => s + x, 0) / n.length : null
}
const pct = (parte: number, total: number) => (total ? (parte / total) * 100 : null)

function fmtMin(m: number | null) {
  if (m == null) return '—'
  const r = Math.round(m)
  if (Math.abs(r) < 60) return `${r} min`
  const h = Math.floor(Math.abs(r) / 60), min = Math.abs(r) % 60
  return `${r < 0 ? '-' : ''}${h}h${min ? ` ${String(min).padStart(2, '0')}min` : ''}`
}
const fmtPct = (p: number | null) => (p == null ? '—' : `${Math.round(p)}%`)

/** tol: chegou até tol min depois do horário = pontual */
function resumoPatio(l: Tempo[], tol: number) {
  const validos = l.filter((t) => t.status !== 'cancelado')
  const chegaram = validos.filter((t) => t.atraso_chegada_min != null)
  return {
    agendados: validos.length,
    atendidos: validos.filter((t) => t.status === 'liberado').length,
    naoCompareceu: validos.filter((t) => t.status === 'nao_compareceu').length,
    pontualidade: pct(chegaram.filter((t) => t.atraso_chegada_min! <= tol).length, chegaram.length),
    atrasoMedio: media(chegaram.filter((t) => t.atraso_chegada_min! > tol).map((t) => t.atraso_chegada_min)),
    espera: media(validos.map((t) => t.espera_portaria_min)),
    carga: media(validos.map((t) => t.tempo_carga_min)),
    doca: media(validos.map((t) => t.tempo_doca_min)),
    total: media(validos.map((t) => t.tempo_total_min)),
  }
}

/** No prazo = enviado até X dias. Fora = enviado depois ou ainda pendente com o prazo vencido.
 *  Pendentes ainda dentro do prazo não entram na conta. */
function resumoCanhotos(l: CanhotoInd[], prazoDias: number, agora: number) {
  let noPrazo = 0, fora = 0, vencidos = 0
  for (const c of l) {
    if (c.dias_ate_envio != null) {
      if (c.dias_ate_envio <= prazoDias) noPrazo++
      else fora++
    } else if (c.base_prazo && agora - new Date(c.base_prazo).getTime() > prazoDias * 86400000) {
      fora++; vencidos++
    }
  }
  return { noPrazo, fora, vencidos, percentual: pct(noPrazo, noPrazo + fora) }
}

export default function Indicadores() {
  const [dias, setDias] = useState(30)
  const [transp, setTransp] = useState('')
  const cfg = useConfig()
  const tol = cfg.tolerancia_pontual_min
  const [prazoEscolhido, setPrazo] = useState<number | null>(null)
  const prazo = prazoEscolhido ?? cfg.prazo_canhoto_dias
  const [tempos, setTempos] = useState<Tempo[]>([])
  const [canhotos, setCanhotos] = useState<CanhotoInd[]>([])
  const [transportadoras, setTransportadoras] = useState<Opcao[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [agora, setAgora] = useState(() => Date.now())
  const [hoje, setHoje] = useState(() => diaLocal(new Date()))

  const carregar = useCallback(async () => {
    const desde = somarDias(diaLocal(new Date()), -(dias - 1))
    const [t, c, tr] = await Promise.all([
      supabase.from('vw_tempos_patio')
        .select('id, dia, status, transportadora_id, transportadora, doca_id, doca, atraso_chegada_min, espera_portaria_min, tempo_carga_min, tempo_doca_min, tempo_total_min')
        .gte('dia', desde).lte('dia', diaLocal(new Date())).limit(10000),
      supabase.from('vw_canhotos')
        .select('nota_id, transportadora_id, status, base_prazo, dias_ate_envio')
        .gte('emitida_em', desde).limit(10000),
      supabase.from('transportadoras').select('id, nome, ativo').order('nome'),
    ])
    const e = t.error ?? c.error ?? tr.error
    if (e) { setErro(e.message.includes('vw_canhotos') || e.message.includes('column') ? `${e.message} — rode o supabase/009_indicadores.sql` : e.message); return }
    setErro(null)
    setTempos(t.data as unknown as Tempo[])
    setCanhotos(c.data as unknown as CanhotoInd[])
    setTransportadoras(tr.data as Opcao[])
    setAgora(Date.now())
    setHoje(diaLocal(new Date()))
  }, [dias])

  useEffect(() => { void carregar() }, [carregar])

  const tFiltrado = useMemo(() => tempos.filter((t) => !transp || t.transportadora_id === transp), [tempos, transp])
  const cFiltrado = useMemo(() => canhotos.filter((c) => !transp || c.transportadora_id === transp), [canhotos, transp])
  const r = useMemo(() => resumoPatio(tFiltrado, tol), [tFiltrado, tol])
  const rc = useMemo(() => resumoCanhotos(cFiltrado, prazo, agora), [cFiltrado, prazo, agora])

  const porTransportadora = useMemo(() => {
    const grupos = new Map<string, { nome: string; t: Tempo[]; c: CanhotoInd[] }>()
    const grupo = (id: string | null, nome: string) => {
      const k = id ?? 'sem'
      if (!grupos.has(k)) grupos.set(k, { nome, t: [], c: [] })
      return grupos.get(k)!
    }
    for (const t of tFiltrado) grupo(t.transportadora_id, t.transportadora ?? 'Sem transportadora').t.push(t)
    for (const c of cFiltrado) {
      const nome = transportadoras.find((x) => x.id === c.transportadora_id)?.nome ?? 'Sem transportadora'
      grupo(c.transportadora_id, nome).c.push(c)
    }
    return [...grupos.values()]
      .map((g) => ({ nome: g.nome, p: resumoPatio(g.t, tol), c: resumoCanhotos(g.c, prazo, agora) }))
      .sort((a, b) => b.p.agendados - a.p.agendados)
  }, [tFiltrado, cFiltrado, transportadoras, prazo, agora, tol])

  const porDoca = useMemo(() => {
    const g = new Map<string, Tempo[]>()
    for (const t of tFiltrado) if (t.doca_id) g.set(t.doca ?? '?', [...(g.get(t.doca ?? '?') ?? []), t])
    return [...g.entries()].map(([nome, l]) => ({ nome, p: resumoPatio(l, tol) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }))
  }, [tFiltrado, tol])

  const porDia = useMemo(() => {
    const lista: { dia: string; atendidos: number; agendados: number; espera: number | null }[] = []
    for (let i = dias - 1; i >= 0; i--) {
      const d = somarDias(hoje, -i)
      const doDia = tFiltrado.filter((t) => t.dia === d)
      const p = resumoPatio(doDia, tol)
      lista.push({ dia: d, atendidos: p.atendidos, agendados: p.agendados, espera: p.espera })
    }
    return lista
  }, [tFiltrado, dias, hoje, tol])

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold mr-2">Indicadores</h1>
        <select value={dias} onChange={(e) => setDias(Number(e.target.value))} className={CAMPO}>
          <option value={7}>Últimos 7 dias</option>
          <option value={30}>Últimos 30 dias</option>
          <option value={90}>Últimos 90 dias</option>
        </select>
        <select value={transp} onChange={(e) => setTransp(e.target.value)} className={CAMPO}>
          <option value="">Todas as transportadoras</option>
          {transportadoras.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
        <label className="text-sm text-slate-600 flex items-center gap-1">
          Prazo do canhoto
          <select value={prazo} onChange={(e) => setPrazo(Number(e.target.value))} className={CAMPO}>
            {[...new Set([2, 3, 5, 7, 10, cfg.prazo_canhoto_dias])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d} dias</option>)}
          </select>
        </label>
        <button onClick={() => void carregar()} className={`${CAMPO} ml-auto hover:bg-slate-50`}>Atualizar</button>
      </div>

      {erro && <p className="bg-red-100 text-red-800 rounded p-3 text-sm">{erro}</p>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Tile rotulo="Veículos atendidos" valor={String(r.atendidos)} nota={`de ${r.agendados} agendados`} />
        <Tile rotulo="Pontualidade na chegada" valor={fmtPct(r.pontualidade)} nota={`até ${tol} min do horário`} />
        <Tile rotulo="Espera portaria → doca" valor={fmtMin(r.espera)} nota="média" />
        <Tile rotulo="Tempo total no pátio" valor={fmtMin(r.total)} nota="média, da chegada à saída" />
        <Tile rotulo="Tempo de doca" valor={fmtMin(r.doca)} nota="média, encostou → carregado" />
        <Tile rotulo="Tempo de carga" valor={fmtMin(r.carga)} nota="média" />
        <Tile rotulo="Não compareceram" valor={String(r.naoCompareceu)} nota={r.agendados ? `${fmtPct(pct(r.naoCompareceu, r.agendados))} dos agendados` : ''} />
        <Tile rotulo="Canhotos no prazo" valor={fmtPct(rc.percentual)}
          nota={`${rc.noPrazo} no prazo · ${rc.fora} fora${rc.vencidos ? ` (${rc.vencidos} ainda pendentes)` : ''}`} />
      </div>

      <GraficoDias dados={porDia} />

      <section className="bg-white rounded-xl shadow-sm overflow-x-auto">
        <h2 className="font-semibold px-4 pt-3">Por transportadora</h2>
        <table className="w-full text-sm tabular-nums">
          <thead className="text-left text-slate-500">
            <tr className="border-b">
              <th className={TH}>Transportadora</th><th className={THN}>Agendados</th><th className={THN}>Atendidos</th>
              <th className={THN}>Pontualidade</th><th className={THN}>Atraso médio*</th><th className={THN}>Espera média</th>
              <th className={THN}>Tempo total</th><th className={THN}>Não comp.</th><th className={THN}>Canhotos no prazo</th>
            </tr>
          </thead>
          <tbody>
            {porTransportadora.length === 0 && <tr><td colSpan={9} className="px-4 py-3 text-slate-400">Sem dados no período.</td></tr>}
            {porTransportadora.map((g) => (
              <tr key={g.nome} className="border-b last:border-0">
                <td className={TD}>{g.nome}</td>
                <td className={TDN}>{g.p.agendados}</td>
                <td className={TDN}>{g.p.atendidos}</td>
                <td className={TDN}>{fmtPct(g.p.pontualidade)}</td>
                <td className={TDN}>{fmtMin(g.p.atrasoMedio)}</td>
                <td className={TDN}>{fmtMin(g.p.espera)}</td>
                <td className={TDN}>{fmtMin(g.p.total)}</td>
                <td className={TDN}>{g.p.naoCompareceu}</td>
                <td className={TDN}>{fmtPct(g.c.percentual)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-slate-500 px-4 pb-3">* Atraso médio só dos que chegaram mais de {tol} min depois do horário.</p>
      </section>

      <section className="bg-white rounded-xl shadow-sm overflow-x-auto">
        <h2 className="font-semibold px-4 pt-3">Por doca</h2>
        <table className="w-full text-sm tabular-nums">
          <thead className="text-left text-slate-500">
            <tr className="border-b">
              <th className={TH}>Doca</th><th className={THN}>Atendidos</th><th className={THN}>Tempo de doca</th>
              <th className={THN}>Tempo de carga</th><th className={THN}>Espera até a doca</th>
            </tr>
          </thead>
          <tbody>
            {porDoca.length === 0 && <tr><td colSpan={5} className="px-4 py-3 text-slate-400">Sem dados no período.</td></tr>}
            {porDoca.map((g) => (
              <tr key={g.nome} className="border-b last:border-0">
                <td className={TD}>{g.nome}</td>
                <td className={TDN}>{g.p.atendidos}</td>
                <td className={TDN}>{fmtMin(g.p.doca)}</td>
                <td className={TDN}>{fmtMin(g.p.carga)}</td>
                <td className={TDN}>{fmtMin(g.p.espera)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

const CAMPO = 'rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm'
const TH = 'px-4 py-2 font-medium'
const THN = 'px-4 py-2 font-medium text-right'
const TD = 'px-4 py-2'
const TDN = 'px-4 py-2 text-right'

function Tile({ rotulo, valor, nota }: { rotulo: string; valor: string; nota?: string }) {
  return (
    <div className="bg-white rounded-xl shadow-sm p-4">
      <p className="text-sm text-slate-500">{rotulo}</p>
      <p className="text-3xl font-semibold mt-1">{valor}</p>
      {nota && <p className="text-xs text-slate-500 mt-1">{nota}</p>}
    </div>
  )
}

// ---------- Gráfico: veículos atendidos por dia (uma série, sem legenda) ----------
const COR_SERIE = 'var(--color-primary)' // cores do tema (index.css)
const COR_GRADE = 'var(--color-slate-200)'
const COR_BASE = 'var(--color-slate-300)'
const COR_TEXTO2 = 'var(--color-slate-500)'

function GraficoDias({ dados }: { dados: { dia: string; atendidos: number; agendados: number; espera: number | null }[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const [tabela, setTabela] = useState(false)

  const L = 760, A = 220, M = { t: 12, r: 12, b: 28, l: 36 }
  const larg = L - M.l - M.r, alt = A - M.t - M.b
  const max = Math.max(1, ...dados.map((d) => d.atendidos))
  const passo = max <= 5 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5 / 5) * 5
  const topo = Math.ceil(max / passo) * passo
  const ticks = Array.from({ length: topo / passo + 1 }, (_, i) => i * passo)
  const banda = larg / dados.length
  const barra = Math.min(24, Math.max(2, banda - 2)) // ≤24px, 2px de folga entre barras
  const y = (v: number) => M.t + alt - (v / topo) * alt
  const cadaRotulo = Math.ceil(dados.length / 10) // no máx. ~10 datas no eixo
  const rotuloDia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
  const h = hover != null ? dados[hover] : null

  return (
    <section className="bg-white rounded-xl shadow-sm p-4 space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Veículos atendidos por dia</h2>
        <button onClick={() => setTabela((x) => !x)} className="text-sm underline text-slate-600">
          {tabela ? 'Ver gráfico' : 'Ver tabela'}
        </button>
      </div>

      {tabela ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-left text-slate-500 sticky top-0 bg-white">
              <tr className="border-b"><th className={TH}>Dia</th><th className={THN}>Agendados</th><th className={THN}>Atendidos</th><th className={THN}>Espera média</th></tr>
            </thead>
            <tbody>
              {[...dados].reverse().map((d) => (
                <tr key={d.dia} className="border-b last:border-0">
                  <td className={TD}>{rotuloDia(d.dia)}</td><td className={TDN}>{d.agendados}</td>
                  <td className={TDN}>{d.atendidos}</td><td className={TDN}>{fmtMin(d.espera)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${L} ${A}`} className="w-full h-auto" role="img"
            aria-label={`Veículos atendidos por dia, máximo de ${max} em um dia`} onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={M.l} x2={L - M.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? COR_BASE : COR_GRADE} strokeWidth={1} />
                <text x={M.l - 6} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill={COR_TEXTO2}>{t}</text>
              </g>
            ))}
            {dados.map((d, i) => {
              const cx = M.l + banda * i + banda / 2
              const hgt = y(0) - y(d.atendidos)
              const raio = Math.min(4, barra / 2, hgt)
              return (
                <g key={d.dia}>
                  {/* área de hover maior que a barra: a faixa inteira do dia */}
                  <rect x={M.l + banda * i} y={M.t} width={banda} height={alt} fill={hover === i ? 'rgba(0,0,0,0.04)' : 'transparent'}
                    onMouseEnter={() => setHover(i)} />
                  {d.atendidos > 0 && (
                    <path pointerEvents="none" fill={COR_SERIE}
                      d={`M${cx - barra / 2},${y(0)} V${y(d.atendidos) + raio} q0,-${raio} ${raio},-${raio} H${cx + barra / 2 - raio} q${raio},0 ${raio},${raio} V${y(0)} Z`} />
                  )}
                  {i % cadaRotulo === 0 && (
                    <text x={cx} y={A - 8} textAnchor="middle" fontSize={11} fill={COR_TEXTO2}>{rotuloDia(d.dia)}</text>
                  )}
                </g>
              )
            })}
          </svg>
          {h && hover != null && (
            <div className="absolute top-0 pointer-events-none bg-white border border-slate-200 shadow rounded-md px-3 py-2 text-xs"
              style={{ left: `${((M.l + banda * hover + banda / 2) / L) * 100}%`, transform: hover > dados.length / 2 ? 'translateX(-105%)' : 'translateX(5%)' }}>
              <p className="font-semibold">{rotuloDia(h.dia)}</p>
              <p><span className="inline-block w-2 h-2 rounded-sm mr-1" style={{ background: COR_SERIE }} />Atendidos: {h.atendidos}</p>
              <p className="text-slate-500">Agendados: {h.agendados}</p>
              <p className="text-slate-500">Espera média: {fmtMin(h.espera)}</p>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
