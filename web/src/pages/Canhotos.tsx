import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { podeConferir, podeVerFotoCanhoto } from '../lib/tipos'
import { formatarPlaca } from '../lib/formatos'
import { diaLocal, horaLocal, somarDias } from '../lib/agenda'

type StatusCanhoto = 'pendente' | 'enviado' | 'conferido' | 'recusado'

interface Canhoto {
  id: string
  status: StatusCanhoto
  foto_path: string | null
  recebedor_nome: string | null
  entregue_em: string | null
  latitude: number | null
  longitude: number | null
  enviado_em: string | null
  conferido_em: string | null
  motivo_recusa: string | null
}

interface Nota {
  id: string
  serie: string
  numero: string
  emitida_em: string | null
  cliente_nome: string | null
  cidade_uf: string | null
  valor: number | null
  transportadoras: { nome: string } | null
  agendamentos: { codigo: string; veiculos: { placa: string } | null } | null
  canhoto: Canhoto | null
}

const COLUNAS =
  'id, serie, numero, emitida_em, cliente_nome, cidade_uf, valor, transportadoras(nome), ' +
  'agendamentos(codigo, veiculos(placa)), ' +
  'canhotos(id, status, foto_path, recebedor_nome, entregue_em, latitude, longitude, enviado_em, conferido_em, motivo_recusa)'

const FILTROS: { valor: StatusCanhoto | 'todos'; rotulo: string; cor: string }[] = [
  { valor: 'enviado', rotulo: 'Para conferir', cor: 'bg-blue-600' },
  { valor: 'pendente', rotulo: 'Pendentes', cor: 'bg-slate-500' },
  { valor: 'recusado', rotulo: 'Recusados', cor: 'bg-red-600' },
  { valor: 'conferido', rotulo: 'Conferidos', cor: 'bg-emerald-600' },
  { valor: 'todos', rotulo: 'Todos', cor: 'bg-navy' },
]

const MOTIVOS = ['Foto ilegível', 'Sem assinatura', 'Sem data de recebimento', 'Canhoto de outra nota', 'Foto cortada']

const statusDe = (n: Nota): StatusCanhoto => n.canhoto?.status ?? 'pendente'
const umOuNada = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v)
const dataHora = (iso: string | null) => (iso ? `${new Date(iso).toLocaleDateString('pt-BR')} ${horaLocal(new Date(iso))}` : '—')

export default function Canhotos() {
  const { perfil } = useAuth()
  const pode = !!perfil && podeConferir(perfil.papel)
  const verFoto = !!perfil && podeVerFotoCanhoto(perfil.papel)

  const [dias, setDias] = useState(30)
  const [notas, setNotas] = useState<Nota[]>([])
  const [filtro, setFiltro] = useState<StatusCanhoto | 'todos'>('enviado')
  const [busca, setBusca] = useState('')
  const [selId, setSelId] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    const desde = somarDias(diaLocal(new Date()), -dias)
    const { data, error } = await supabase.from('notas_fiscais').select(COLUNAS)
      .gte('emitida_em', desde)
      .order('emitida_em', { ascending: false })
      .order('numero', { ascending: false })
      .limit(1000)
    if (error) { setErro(error.message); return }
    setErro(null)
    setNotas((data as unknown as (Omit<Nota, 'canhoto'> & { canhotos: Canhoto | Canhoto[] | null })[])
      .map(({ canhotos, ...n }) => ({ ...n, canhoto: umOuNada(canhotos) })))
  }, [dias])

  useEffect(() => {
    void carregar()
    const canal = supabase.channel('canhotos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'canhotos' }, () => void carregar())
      .subscribe()
    return () => { supabase.removeChannel(canal) }
  }, [carregar])

  const contagem = useMemo(() => {
    const c: Record<string, number> = { todos: notas.length }
    for (const n of notas) c[statusDe(n)] = (c[statusDe(n)] ?? 0) + 1
    return c
  }, [notas])

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase()
    return notas.filter((n) =>
      (filtro === 'todos' || statusDe(n) === filtro) &&
      (!t || [n.numero, n.cliente_nome, n.transportadoras?.nome, n.agendamentos?.codigo, n.agendamentos?.veiculos?.placa]
        .some((x) => x?.toLowerCase().includes(t))))
  }, [notas, filtro, busca])

  const selecionada = notas.find((n) => n.id === selId) ?? null

  /** Depois de conferir/recusar, pula para a próxima da lista (agiliza a fila). */
  function proxima(atualId: string) {
    const i = visiveis.findIndex((n) => n.id === atualId)
    const seguinte = visiveis[i + 1] ?? visiveis[i - 1]
    setSelId(seguinte && seguinte.id !== atualId ? seguinte.id : null)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold mr-2">Canhotos</h1>
        {FILTROS.map((f) => (
          <button key={f.valor} onClick={() => setFiltro(f.valor)}
            className={`rounded-full px-3 py-1 text-sm border ${filtro === f.valor ? `${f.cor} text-white border-transparent` : 'bg-white border-slate-300'}`}>
            {f.rotulo} <span className="opacity-80">({contagem[f.valor] ?? 0})</span>
          </button>
        ))}
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="NF, cliente, placa, código..."
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm w-56" />
        <select value={dias} onChange={(e) => setDias(Number(e.target.value))}
          className="rounded-md border border-slate-300 px-2 py-1.5 text-sm">
          <option value={7}>Emitidas nos últimos 7 dias</option>
          <option value={30}>Últimos 30 dias</option>
          <option value={90}>Últimos 90 dias</option>
        </select>
      </div>

      {erro && <p className="bg-red-100 text-red-800 rounded p-3 text-sm">{erro}</p>}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-3 items-start">
        <div className="bg-white rounded-xl shadow-sm divide-y max-h-[calc(100vh-10rem)] overflow-y-auto">
          {visiveis.length === 0 && <p className="p-4 text-sm text-slate-400">Nenhuma nota neste filtro.</p>}
          {visiveis.map((n) => (
            <button key={n.id} onClick={() => setSelId(n.id)}
              className={`w-full text-left p-3 flex gap-3 items-center hover:bg-slate-50 ${selId === n.id ? 'bg-blue-50' : ''}`}>
              <div className="flex-1 min-w-0">
                <p className="font-semibold">NF {n.numero}-{n.serie} <span className="font-normal text-slate-500">· {n.cliente_nome ?? '—'}</span></p>
                <p className="text-xs text-slate-500 truncate">
                  {[n.cidade_uf, n.transportadoras?.nome, n.agendamentos?.veiculos?.placa && formatarPlaca(n.agendamentos.veiculos.placa)]
                    .filter(Boolean).join(' · ')}
                </p>
              </div>
              <Selo status={statusDe(n)} />
            </button>
          ))}
        </div>

        {selecionada
          ? <Detalhe key={selecionada.id + statusDe(selecionada)} nota={selecionada} pode={pode} verFoto={verFoto}
              onFeito={() => { proxima(selecionada.id); void carregar() }} />
          : <p className="bg-white rounded-xl shadow-sm p-6 text-sm text-slate-400 hidden lg:block">Selecione uma nota para ver o canhoto.</p>}
      </div>
    </div>
  )
}

function Selo({ status }: { status: StatusCanhoto }) {
  const f = FILTROS.find((x) => x.valor === status)!
  const rotulo = { pendente: 'Pendente', enviado: 'Para conferir', conferido: 'Conferido', recusado: 'Recusado' }[status]
  return <span className={`${f.cor} text-white text-xs rounded-full px-2 py-0.5 whitespace-nowrap`}>{rotulo}</span>
}

function Detalhe({ nota, pode, verFoto, onFeito }: { nota: Nota; pode: boolean; verFoto: boolean; onFeito: () => void }) {
  const c = nota.canhoto
  const [url, setUrl] = useState<string | null>(null)
  const [erroFoto, setErroFoto] = useState<string | null>(null)
  const [ampliada, setAmpliada] = useState(false)
  const [giro, setGiro] = useState(0)
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  // Link temporário (5 min) para a foto do bucket privado.
  useEffect(() => {
    if (!verFoto || !c?.foto_path) return
    let ativo = true
    supabase.storage.from('canhotos').createSignedUrl(c.foto_path, 300).then(({ data, error }) => {
      if (!ativo) return
      if (error) setErroFoto('Não foi possível carregar a foto.')
      else setUrl(data.signedUrl)
    })
    return () => { ativo = false }
  }, [c?.foto_path, verFoto])

  async function mudar(status: 'conferido' | 'recusado') {
    if (!c) return
    if (status === 'recusado' && !motivo.trim()) { setErro('Informe o motivo da recusa.'); return }
    setSalvando(true); setErro(null)
    const { error } = await supabase.from('canhotos')
      .update(status === 'recusado' ? { status, motivo_recusa: motivo.trim() } : { status })
      .eq('id', c.id)
    setSalvando(false)
    if (error) { setErro(error.code === '42501' ? 'Sem permissão para conferir canhotos.' : error.message); return }
    onFeito()
  }

  const status = statusDe(nota)
  const imgEstilo = { transform: `rotate(${giro}deg)` }

  return (
    <div className="bg-white rounded-xl shadow-sm p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">NF {nota.numero}-{nota.serie}</h2>
          <p className="text-slate-600">{nota.cliente_nome} {nota.cidade_uf && `· ${nota.cidade_uf}`}</p>
        </div>
        <Selo status={status} />
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <Item rotulo="Emitida" valor={nota.emitida_em ? new Date(`${nota.emitida_em}T00:00`).toLocaleDateString('pt-BR') : '—'} />
        <Item rotulo="Valor" valor={nota.valor != null ? nota.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'} />
        <Item rotulo="Transportadora" valor={nota.transportadoras?.nome ?? '—'} />
        <Item rotulo="Agendamento" valor={nota.agendamentos
          ? `#${nota.agendamentos.codigo}${nota.agendamentos.veiculos ? ` · ${formatarPlaca(nota.agendamentos.veiculos.placa)}` : ''}` : '—'} />
        {c && <>
          <Item rotulo="Recebido por" valor={c.recebedor_nome ?? '—'} />
          <Item rotulo="Entregue em" valor={dataHora(c.entregue_em)} />
          <Item rotulo="Enviado em" valor={dataHora(c.enviado_em)} />
          <Item rotulo="Localização" valor={c.latitude != null && c.longitude != null
            ? <a className="underline text-blue-700" target="_blank" rel="noreferrer"
                href={`https://www.google.com/maps?q=${c.latitude},${c.longitude}`}>ver no mapa</a>
            : 'não enviada'} />
          {c.conferido_em && <Item rotulo={status === 'recusado' ? 'Recusado em' : 'Conferido em'} valor={dataHora(c.conferido_em)} />}
        </>}
      </dl>

      {status === 'recusado' && c?.motivo_recusa && (
        <p className="bg-red-50 text-red-800 rounded p-2 text-sm">Motivo da recusa: {c.motivo_recusa}</p>
      )}

      {!c?.foto_path && <p className="bg-slate-100 rounded p-6 text-center text-slate-500">O motorista ainda não enviou a foto.</p>}
      {c?.foto_path && !verFoto && <p className="bg-slate-100 rounded p-4 text-sm text-slate-500">Seu perfil não tem acesso à foto.</p>}
      {erroFoto && <p className="bg-red-100 text-red-800 rounded p-2 text-sm">{erroFoto}</p>}
      {url && (
        <div className="space-y-2">
          <div className="bg-slate-900 rounded-lg overflow-hidden flex justify-center items-center h-80 cursor-zoom-in" onClick={() => setAmpliada(true)}>
            <img src={url} alt="Canhoto" style={imgEstilo} className="max-h-full max-w-full object-contain transition-transform" />
          </div>
          <div className="flex gap-2 text-sm">
            <button onClick={() => setGiro((g) => g - 90)} className={BOTAO}>↺ Girar</button>
            <button onClick={() => setGiro((g) => g + 90)} className={BOTAO}>↻ Girar</button>
            <button onClick={() => setAmpliada(true)} className={BOTAO}>🔍 Ampliar</button>
          </div>
        </div>
      )}

      {pode && c?.foto_path && (
        recusando ? (
          <div className="space-y-2 border-t pt-3">
            <p className="font-semibold text-sm">Motivo da recusa (o motorista verá no celular)</p>
            <div className="flex flex-wrap gap-1">
              {MOTIVOS.map((m) => (
                <button key={m} onClick={() => setMotivo(m)}
                  className={`text-xs rounded-full border px-2 py-1 ${motivo === m ? 'bg-red-600 text-white border-red-600' : 'border-slate-300'}`}>{m}</button>
              ))}
            </div>
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={300}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="Ou escreva o motivo..." />
            <div className="flex gap-2">
              <button onClick={() => { setRecusando(false); setErro(null) }} className={BOTAO}>Voltar</button>
              <button onClick={() => mudar('recusado')} disabled={salvando}
                className="flex-1 rounded-md bg-red-600 text-white py-2 font-semibold disabled:opacity-50">Confirmar recusa</button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2 border-t pt-3">
            {status !== 'recusado' && (
              <button onClick={() => setRecusando(true)} className="rounded-md border border-red-300 text-red-700 px-4 py-2 font-semibold">
                Recusar
              </button>
            )}
            {status !== 'conferido' && (
              <button onClick={() => mudar('conferido')} disabled={salvando}
                className="flex-1 rounded-md bg-emerald-600 text-white py-2 font-semibold disabled:opacity-50">
                {salvando ? 'Salvando...' : '✓ Conferir'}
              </button>
            )}
          </div>
        )
      )}
      {erro && <p className="bg-red-100 text-red-800 rounded p-2 text-sm">{erro}</p>}

      {ampliada && url && (
        <div className="fixed inset-0 bg-black/90 z-20 flex flex-col" onClick={() => setAmpliada(false)}>
          <div className="flex gap-2 p-3 justify-end" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setGiro((g) => g - 90)} className={BOTAO_ESCURO}>↺</button>
            <button onClick={() => setGiro((g) => g + 90)} className={BOTAO_ESCURO}>↻</button>
            <a href={url} target="_blank" rel="noreferrer" className={BOTAO_ESCURO}>Abrir original</a>
            <button onClick={() => setAmpliada(false)} className={BOTAO_ESCURO}>Fechar ✕</button>
          </div>
          <div className="flex-1 flex items-center justify-center overflow-auto p-4">
            <img src={url} alt="Canhoto ampliado" style={imgEstilo} className="max-h-full max-w-full object-contain" />
          </div>
        </div>
      )}
    </div>
  )
}

const BOTAO = 'rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-100'
const BOTAO_ESCURO = 'rounded-md bg-white/10 text-white px-3 py-2 hover:bg-white/20'

function Item({ rotulo, valor }: { rotulo: string; valor: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{rotulo}</dt>
      <dd>{valor}</dd>
    </div>
  )
}
