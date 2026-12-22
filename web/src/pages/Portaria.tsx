import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useConfig } from '../lib/config'
import { infoStatus, podeAvancar } from '../lib/tipos'
import { formatarPlaca, normalizarPlaca } from '../lib/formatos'
import {
  COLUNAS_AGENDA, carregarOpcoes, diaLocal, horaLocal, somarDias,
  type ItemAgenda, type Opcao, type Opcoes,
} from '../lib/agenda'
import LeitorQr from '../components/LeitorQr'


export default function Portaria() {
  const { perfil } = useAuth()
  const pode = !!perfil && podeAvancar(perfil.papel, 'agendado')
  const campo = useRef<HTMLInputElement>(null)

  const [lista, setLista] = useState<ItemAgenda[]>([])
  const [opcoes, setOpcoes] = useState<Opcoes | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [aviso, setAviso] = useState<string | null>(null)
  const [varios, setVarios] = useState<ItemAgenda[] | null>(null)
  const [selecionado, setSelecionado] = useState<ItemAgenda | null>(null)
  const [sucesso, setSucesso] = useState<ItemAgenda | null>(null)
  const [camera, setCamera] = useState(false)
  const [agora, setAgora] = useState(() => new Date())

  // Janela: de ontem até amanhã (pega quem chega adiantado ou de madrugada).
  const carregar = useCallback(async () => {
    const hoje = diaLocal(new Date())
    const { data, error } = await supabase.from('agendamentos').select(COLUNAS_AGENDA)
      .gte('previsto_para', new Date(`${somarDias(hoje, -1)}T00:00`).toISOString())
      .lt('previsto_para', new Date(`${somarDias(hoje, 2)}T00:00`).toISOString())
      .order('previsto_para')
    if (error) setErro(error.message)
    else { setErro(null); setLista(data as unknown as ItemAgenda[]) }
  }, [])

  useEffect(() => {
    void carregar()
    const canal = supabase.channel('portaria')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos' }, () => void carregar())
      .subscribe()
    const relogio = setInterval(() => setAgora(new Date()), 30000)
    return () => { supabase.removeChannel(canal); clearInterval(relogio) }
  }, [carregar])

  useEffect(() => {
    carregarOpcoes().then(setOpcoes).catch((e: Error) => setErro(e.message))
  }, [])

  // Depois do check-in, volta sozinho para a busca.
  useEffect(() => {
    if (!sucesso) return
    const t = setTimeout(() => recomecar(), 8000)
    return () => clearTimeout(t)
  }, [sucesso])

  function recomecar() {
    setSucesso(null); setSelecionado(null); setVarios(null); setAviso(null); setBusca('')
    setTimeout(() => campo.current?.focus(), 0)
  }

  const pendentes = lista.filter((a) => a.status === 'agendado')

  function procurar(texto: string) {
    const t = normalizarPlaca(texto)
    setAviso(null); setVarios(null); setSelecionado(null)
    if (!t) return
    const achou = (a: ItemAgenda) => a.codigo === t || a.veiculos?.placa === t
    const perto = (a: ItemAgenda) => Math.abs(new Date(a.previsto_para).getTime() - Date.now())
    const encontrados = pendentes.filter(achou).sort((a, b) => perto(a) - perto(b))
    if (encontrados.length === 1) { setSelecionado(encontrados[0]); return }
    if (encontrados.length > 1) { setVarios(encontrados); return }
    const outro = lista.find(achou)
    setAviso(outro
      ? `${formatarPlaca(outro.veiculos?.placa ?? outro.codigo)} já está com status "${infoStatus(outro.status).rotulo}".`
      : `Nenhum agendamento pendente encontrado para "${texto.trim()}". Confira o código/placa ou procure a expedição.`)
  }

  function enviar(e: FormEvent) {
    e.preventDefault()
    procurar(busca)
  }

  function lido(texto: string) {
    setCamera(false)
    setBusca(texto)
    procurar(texto)
  }

  const deHoje = pendentes.filter((a) => diaLocal(new Date(a.previsto_para)) === diaLocal(agora))

  if (sucesso) {
    return (
      <div className="max-w-2xl mx-auto status-ok rounded-2xl p-10 text-center space-y-4 shadow">
        <p className="text-5xl">✓</p>
        <p className="text-3xl font-bold">Check-in feito</p>
        <p className="text-5xl font-mono font-bold">{formatarPlaca(sucesso.veiculos?.placa ?? '') || `#${sucesso.codigo}`}</p>
        <p className="text-xl">
          {sucesso.docas ? `Doca prevista: ${sucesso.docas.nome}. ` : ''}Aguarde ser chamado no pátio.
        </p>
        <button onClick={recomecar} className="rounded-xl bg-white text-emerald-700 px-10 py-4 text-xl font-bold">
          Próximo veículo
        </button>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Portaria — check-in</h1>
      {!pode && <p className="bg-amber-100 text-amber-900 rounded p-3">Seu perfil pode apenas consultar. O check-in é feito pela portaria.</p>}
      {erro && <p className="bg-red-100 text-red-800 rounded p-3">{erro}</p>}

      <form onSubmit={enviar} className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
        <label className="block text-lg font-semibold">Código do agendamento ou placa</label>
        <div className="flex gap-2">
          <input ref={campo} autoFocus value={busca} onChange={(e) => setBusca(e.target.value)}
            placeholder="K7MP3X ou ABC1D23"
            className="flex-1 min-w-0 rounded-xl border-2 border-slate-300 px-4 py-4 text-2xl font-mono uppercase tracking-wider focus:border-primary" />
          <button className="rounded-xl acao-primaria px-8 text-xl font-semibold">Buscar</button>
        </div>
        <button type="button" onClick={() => setCamera(true)}
          className="w-full rounded-xl border-2 border-slate-300 min-h-16 text-lg font-semibold hover:bg-slate-50">
          📷 Ler QR com a câmera
        </button>
      </form>

      {aviso && <p className="bg-amber-100 text-amber-900 rounded-xl p-4 text-lg">{aviso}</p>}

      {varios && (
        <div className="bg-white rounded-2xl shadow-sm p-4 space-y-2">
          <p className="font-semibold">Mais de um agendamento para essa placa. Escolha:</p>
          {varios.map((a) => <Linha key={a.id} a={a} onClick={() => { setVarios(null); setSelecionado(a) }} />)}
        </div>
      )}

      {selecionado && opcoes && (
        <Confirmacao key={selecionado.id} a={selecionado} opcoes={opcoes} pode={pode} agora={agora}
          onCancelar={recomecar}
          onFeito={(a) => { setSucesso(a); void carregar() }} />
      )}

      {!selecionado && (
        <div className="bg-white rounded-2xl shadow-sm p-4 space-y-2">
          <p className="font-semibold">Previstos para hoje ({deHoje.length})</p>
          {deHoje.map((a) => <Linha key={a.id} a={a} onClick={() => setSelecionado(a)} />)}
          {deHoje.length === 0 && <p className="text-slate-400">Nenhum veículo aguardando chegada hoje.</p>}
        </div>
      )}

      {camera && <LeitorQr onLido={lido} onFechar={() => setCamera(false)} />}
    </div>
  )
}

function Linha({ a, onClick }: { a: ItemAgenda; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 min-h-16 rounded-xl border border-slate-300 p-3 text-left hover:bg-slate-50">
      <span className="text-lg font-bold w-16">{horaLocal(new Date(a.previsto_para))}</span>
      <span className="text-xl font-mono font-bold flex-1">{a.veiculos ? formatarPlaca(a.veiculos.placa) : 'sem placa'}</span>
      <span className="text-slate-600 hidden sm:block">{a.transportadoras?.nome ?? '—'}</span>
      <span className="text-slate-400 font-mono">#{a.codigo}</span>
    </button>
  )
}

function Confirmacao({ a, opcoes, pode, agora, onCancelar, onFeito }: {
  a: ItemAgenda; opcoes: Opcoes; pode: boolean; agora: Date
  onCancelar: () => void; onFeito: (a: ItemAgenda) => void
}) {
  const [motorista, setMotorista] = useState(a.motorista_id ?? '')
  const [veiculo, setVeiculo] = useState(a.veiculo_id ?? '')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const tol = useConfig().tolerancia_pontual_min // até X min de diferença = "no horário"

  const previsto = new Date(a.previsto_para)
  const dif = Math.round((agora.getTime() - previsto.getTime()) / 60000)
  const situacao = dif > tol
    ? { texto: `Atrasado ${dif} min`, cor: 'status-alerta' }
    : dif < -tol
      ? { texto: `Adiantado ${-dif} min`, cor: 'status-info' }
      : { texto: 'No horário', cor: 'status-ok' }
  const outroDia = diaLocal(previsto) !== diaLocal(agora)

  // Só da transportadora do agendamento (a portaria não muda transportadora).
  const filtrar = (l: Opcao[], atual: string) => l.filter((o) =>
    (o.ativo || o.id === atual) &&
    (!a.transportadora_id || !o.transportadora_id || o.transportadora_id === a.transportadora_id || o.id === atual))

  async function checkin() {
    setSalvando(true); setErro(null)
    const { data, error } = await supabase.from('agendamentos')
      .update({ status: 'na_portaria', motorista_id: motorista || null, veiculo_id: veiculo || null })
      .eq('id', a.id)
      .eq('status', 'agendado') // evita check-in duplo
      .select(COLUNAS_AGENDA)
      .maybeSingle()
    setSalvando(false)
    if (error) { setErro(error.code === '42501' ? 'Sem permissão para fazer check-in.' : error.message); return }
    if (!data) { setErro('Esse agendamento já teve check-in feito (ou foi cancelado). Atualize a tela.'); return }
    onFeito(data as unknown as ItemAgenda)
  }

  const classeSelect = 'mt-1 w-full rounded-xl border-2 border-slate-300 px-3 min-h-14 text-lg disabled:bg-slate-100'

  return (
    <div className="bg-white rounded-2xl shadow p-5 space-y-4 border-2 border-primary">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-5xl font-mono font-bold">{a.veiculos ? formatarPlaca(a.veiculos.placa) : 'Sem placa'}</p>
          <p className="text-lg text-slate-600">{a.transportadoras?.nome ?? 'Sem transportadora'}</p>
        </div>
        <span className="font-mono text-slate-400 text-lg">#{a.codigo}</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
        <Info rotulo="Previsto" valor={`${outroDia ? previsto.toLocaleDateString('pt-BR').slice(0, 5) + ' ' : ''}${horaLocal(previsto)}`} />
        <Info rotulo="Doca" valor={a.docas?.nome ?? 'a definir'} />
        <Info rotulo="Tipo" valor={a.tipo === 'descarga' ? 'Descarga' : 'Carregamento'} />
        <div className={`${situacao.cor} text-lg rounded-xl p-2 flex items-center justify-center font-semibold`}>{situacao.texto}</div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="font-semibold">Motorista</span>
          <select value={motorista} onChange={(e) => setMotorista(e.target.value)} disabled={!pode} className={classeSelect}>
            <option value="">— não informado —</option>
            {filtrar(opcoes.motoristas, motorista).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-semibold">Veículo</span>
          <select value={veiculo} onChange={(e) => setVeiculo(e.target.value)} disabled={!pode} className={classeSelect}>
            <option value="">— não informado —</option>
            {filtrar(opcoes.veiculos, veiculo).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
      </div>
      {a.observacao && <p className="bg-slate-100 rounded-xl p-3">Obs.: {a.observacao}</p>}
      {erro && <p className="bg-red-100 text-red-800 rounded-xl p-3">{erro}</p>}

      <div className="flex gap-3">
        <button onClick={onCancelar} className="rounded-xl border-2 border-slate-300 px-6 min-h-16 text-lg font-semibold hover:bg-slate-50">Voltar</button>
        {pode && (
          <button onClick={checkin} disabled={salvando}
            className="flex-1 rounded-xl acao-ok min-h-16 py-4 text-2xl font-bold disabled:opacity-50">
            {salvando ? 'Registrando...' : 'Fazer check-in'}
          </button>
        )}
      </div>
    </div>
  )
}

function Info({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="bg-slate-100 rounded-xl p-2">
      <p className="text-sm text-slate-500">{rotulo}</p>
      <p className="text-lg font-semibold">{valor}</p>
    </div>
  )
}
