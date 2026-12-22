import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { SemConexao, consultar, type DadosMotorista, type Envio, type NotaMotorista } from '../lib/motorista'
import { adicionar, enviarPendentes, listar, remover } from '../lib/filaCanhotos'
import { reduzirFoto } from '../lib/imagem'
import { formatarPlaca } from '../lib/formatos'
import { horaLocal } from '../lib/agenda'

const chaveCache = (token: string) => `motorista:${token}`

function lerCache(token: string): DadosMotorista | null {
  try { return JSON.parse(localStorage.getItem(chaveCache(token)) ?? 'null') } catch { return null }
}

const novoId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`)

/** App do motorista: abre pelo link, sem login. */
export default function Motorista() {
  const { token = '' } = useParams()
  const [dados, setDados] = useState<DadosMotorista | null>(() => lerCache(token))
  const [erro, setErro] = useState<string | null>(null)
  const [offline, setOffline] = useState(() => !navigator.onLine)
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null)
  const [fila, setFila] = useState<Envio[]>([])
  const [formNota, setFormNota] = useState<NotaMotorista | null>(null)
  const [mensagem, setMensagem] = useState<string | null>(null)

  const atualizar = useCallback(async () => {
    try {
      const d = await consultar(token)
      setDados(d); setErro(null); setOffline(false); setAtualizadoEm(new Date())
      localStorage.setItem(chaveCache(token), JSON.stringify(d))
    } catch (e) {
      if (e instanceof SemConexao) setOffline(true)
      else setErro((e as Error).message)
    }
  }, [token])

  const sincronizar = useCallback(async () => {
    try {
      const { enviados } = await enviarPendentes(token)
      if (enviados > 0) {
        setMensagem(`${enviados} canhoto(s) enviado(s) ✓`)
        await atualizar()
      }
    } catch { /* tenta de novo no próximo ciclo */ }
    setFila(await listar(token))
  }, [token, atualizar])

  useEffect(() => {
    void atualizar()
    void sincronizar()
    const voltou = () => { setOffline(false); void sincronizar(); void atualizar() }
    const caiu = () => setOffline(true)
    window.addEventListener('online', voltou)
    window.addEventListener('offline', caiu)
    const ciclo = setInterval(() => { if (navigator.onLine) { void atualizar(); void sincronizar() } }, 30000)
    return () => {
      window.removeEventListener('online', voltou)
      window.removeEventListener('offline', caiu)
      clearInterval(ciclo)
    }
  }, [atualizar, sincronizar])

  if (!dados) {
    return (
      <Tela>
        <p className="bg-white rounded-2xl p-6 text-center text-lg">
          {erro ?? (offline ? 'Sem internet. Abra este link de novo quando tiver sinal.' : 'Carregando...')}
        </p>
      </Tela>
    )
  }

  const a = dados.agendamento
  const s = situacao(dados)
  const naFila = (notaId: string) => fila.find((e) => e.nota_id === notaId)

  async function descartar(e: Envio) {
    if (!window.confirm('Descartar este envio? Será preciso tirar a foto de novo.')) return
    await remover(e.id)
    setFila(await listar(token))
  }

  return (
    <Tela>
      <header className="text-center">
        <span className="inline-block bg-white rounded-xl px-3 py-2 mb-2">
          <img src="/logo.png" alt={a.empresa} width={150} height={46} className="h-11 w-auto" />
        </span>
        <p className="text-base text-white/80">{a.empresa}</p>
        <p className="text-4xl font-mono font-bold text-white">{a.placa ? formatarPlaca(a.placa) : `#${a.codigo}`}</p>
      </header>

      {offline && <p className="bg-amber-400 text-amber-950 rounded-xl p-3 text-center font-semibold">Sem internet — mostrando a última informação.</p>}
      {erro && <p className="bg-red-100 text-red-800 rounded-xl p-3">{erro}</p>}

      <section className={`${s.cor} rounded-2xl px-4 py-8 text-center space-y-2`}>
        <p className="text-4xl font-bold">{s.titulo}</p>
        {s.texto && <p className="text-xl">{s.texto}</p>}
      </section>

      {a.status === 'agendado' && (
        <section className="bg-white rounded-2xl p-5 text-center space-y-2">
          <p className="text-slate-600">Mostre este código na portaria</p>
          <div className="flex justify-center"><QRCodeSVG value={a.codigo} size={180} marginSize={2} /></div>
          <p className="text-3xl font-mono font-bold tracking-widest">{a.codigo}</p>
        </section>
      )}

      {mensagem && (
        <p className="bg-emerald-100 text-emerald-900 rounded-xl p-3 text-center font-semibold" onClick={() => setMensagem(null)}>
          {mensagem}
        </p>
      )}

      <section className="bg-white rounded-2xl p-4 space-y-3">
        <h2 className="text-xl font-bold">Canhotos</h2>
        {dados.notas.length === 0 && <p className="text-slate-500">Nenhuma nota fiscal vinculada a este agendamento ainda.</p>}
        {dados.notas.map((n) => {
          const envio = naFila(n.id)
          const podeEnviar = !envio && (n.canhoto_status === 'pendente' || n.canhoto_status === 'recusado')
          return (
            <div key={n.id} className="border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex justify-between gap-2">
                <div>
                  <p className="font-bold">NF {n.numero}{n.serie ? `-${n.serie}` : ''}</p>
                  <p className="text-sm text-slate-600">{n.cliente_nome}{n.cidade_uf ? ` · ${n.cidade_uf}` : ''}</p>
                </div>
                <SeloCanhoto status={envio ? (envio.erro ? 'erro' : 'fila') : n.canhoto_status} />
              </div>
              {n.canhoto_status === 'recusado' && n.motivo_recusa && !envio && (
                <p className="text-sm bg-red-50 text-red-800 rounded p-2">Recusado: {n.motivo_recusa}. Envie uma nova foto.</p>
              )}
              {envio?.erro && (
                <div className="text-sm bg-red-50 text-red-800 rounded p-2 space-y-2">
                  <p>Não foi aceito: {envio.erro}</p>
                  <button onClick={() => descartar(envio)} className="w-full min-h-14 border-2 border-red-700 bg-white text-base font-semibold">Descartar e tirar outra foto</button>
                </div>
              )}
              {podeEnviar && (
                <button onClick={() => setFormNota(n)} className="w-full rounded-xl acao-primaria min-h-14 py-3 text-lg font-semibold">
                  📷 Enviar canhoto
                </button>
              )}
            </div>
          )
        })}
      </section>

      <p className="text-center text-sm text-white/80">
        {atualizadoEm ? `Atualizado às ${horaLocal(atualizadoEm)}` : ''} · Link válido até {new Date(dados.expira_em).toLocaleDateString('pt-BR')}
        {' · '}<a href="/privacidade" target="_blank" rel="noopener" className="underline">Privacidade</a>
      </p>

      {formNota && (
        <FormCanhoto token={token} nota={formNota}
          onFechar={() => setFormNota(null)}
          onSalvo={async () => {
            setFormNota(null)
            setMensagem(navigator.onLine ? 'Canhoto salvo. Enviando...' : 'Sem internet: o canhoto ficou guardado e será enviado sozinho quando o sinal voltar.')
            await sincronizar()
          }} />
      )}
    </Tela>
  )
}

function Tela({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-slate-900 p-4"><div className="max-w-md mx-auto space-y-4">{children}</div></div>
}

function situacao({ agendamento: a }: DadosMotorista): { titulo: string; texto: string; cor: string } {
  const quando = new Date(a.previsto_para)
  const doca = a.doca ?? 'doca'
  switch (a.status) {
    case 'agendado':
      return { titulo: 'Agendado', cor: 'status-neutro',
        texto: `${quando.toLocaleDateString('pt-BR')} às ${horaLocal(quando)}${a.doca ? ` · ${a.doca}` : ''}` }
    case 'na_portaria':
    case 'aguardando':
      return { titulo: 'Aguarde ser chamado', texto: 'Você está na fila do pátio.', cor: 'status-espera' }
    case 'na_doca':
      return { titulo: `Siga para a ${doca}`, texto: '', cor: 'status-doca' }
    case 'carregando':
      return { titulo: a.tipo === 'descarga' ? 'Descarregando' : 'Carregando', texto: doca, cor: 'status-carga' }
    case 'carregado':
      return { titulo: 'Concluído', texto: 'Aguarde a liberação dos documentos.', cor: 'status-carregado' }
    case 'liberado':
      return { titulo: 'Liberado', texto: 'Boa viagem! Depois de cada entrega, envie o canhoto abaixo.', cor: 'status-ok' }
    default:
      return { titulo: 'Agendamento cancelado', texto: 'Fale com a expedição.', cor: 'status-alerta' }
  }
}

function SeloCanhoto({ status }: { status: string }) {
  const mapa: Record<string, [string, string]> = {
    pendente: ['Pendente', 'bg-slate-200 text-slate-700'],
    fila: ['Aguardando envio', 'bg-amber-200 text-amber-900'],
    erro: ['Erro', 'status-alerta'],
    enviado: ['Enviado ✓', 'bg-blue-100 text-blue-800'],
    conferido: ['Conferido ✓', 'status-ok'],
    recusado: ['Recusado', 'status-alerta'],
  }
  const [rotulo, cor] = mapa[status] ?? mapa.pendente
  return <span className={`${cor} text-sm font-semibold rounded-full px-3 py-1 h-fit whitespace-nowrap`}>{rotulo}</span>
}

function FormCanhoto({ token, nota, onFechar, onSalvo }: {
  token: string; nota: NotaMotorista; onFechar: () => void; onSalvo: () => void
}) {
  const [foto, setFoto] = useState<File | null>(null)
  const [previa, setPrevia] = useState<string | null>(null)
  const [recebedor, setRecebedor] = useState('')
  const [localizacao, setLocalizacao] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa) }, [previa])

  function escolher(f: File | undefined) {
    if (!f) return
    setFoto(f)
    setPrevia(URL.createObjectURL(f))
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!foto) { setErro('Tire a foto do canhoto.'); return }
    if (!recebedor.trim()) { setErro('Informe o nome de quem recebeu.'); return }
    setSalvando(true); setErro(null)
    const pos = localizacao ? await pegarLocalizacao() : null
    try {
      await adicionar({
        id: novoId(),
        token,
        nota_id: nota.id,
        nota_rotulo: `NF ${nota.numero}`,
        recebedor_nome: recebedor.trim(),
        entregue_em: new Date().toISOString(),
        latitude: pos?.latitude ?? null,
        longitude: pos?.longitude ?? null,
        foto: await reduzirFoto(foto),
        criado_em: new Date().toISOString(),
      })
      onSalvo()
    } catch {
      setErro('Não foi possível guardar a foto no celular. Tente de novo.')
      setSalvando(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-10" onClick={onFechar}>
      <form onSubmit={salvar} onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md p-5 space-y-4 max-h-[95vh] overflow-y-auto">
        <h2 className="text-xl font-bold">Canhoto da NF {nota.numero}</h2>
        <p className="text-sm text-slate-600">{nota.cliente_nome}</p>

        <label className="block">
          {previa
            ? <img src={previa} alt="Foto do canhoto" className="w-full rounded-xl border" />
            : <span className="block rounded-xl border-2 border-dashed border-slate-300 py-10 text-center text-lg">📷 Tirar foto do canhoto</span>}
          <input type="file" accept="image/*" capture="environment" className="hidden"
            onChange={(e) => escolher(e.target.files?.[0])} />
          {previa && <span className="flex items-center justify-center min-h-14 border-2 border-slate-300 text-lg font-semibold mt-2">Tirar outra foto</span>}
        </label>

        <label className="block">
          <span className="font-semibold">Nome de quem recebeu</span>
          <input value={recebedor} onChange={(e) => setRecebedor(e.target.value)} maxLength={120} autoComplete="off"
            className="mt-1 w-full rounded-xl border-2 border-slate-300 px-3 min-h-14 text-lg" />
        </label>

        <label className="flex items-center gap-3 min-h-14">
          <input type="checkbox" checked={localizacao} onChange={(e) => setLocalizacao(e.target.checked)} className="w-6 h-6 shrink-0" />
          <span>Enviar minha localização junto (opcional)</span>
        </label>

        <p className="text-sm text-slate-600 bg-slate-50 rounded-xl p-3">
          🔒 A foto, o nome de quem recebeu e, se você marcar, a localização vão só para a empresa que agendou a
          carga, para comprovar a entrega.{' '}
          <a href="/privacidade" target="_blank" rel="noopener" className="underline font-semibold">Política de privacidade</a>
        </p>

        {erro && <p className="bg-red-100 text-red-800 rounded-xl p-3">{erro}</p>}

        <div className="flex gap-3">
          <button type="button" onClick={onFechar} className="rounded-xl border-2 border-slate-300 px-6 min-h-14 text-lg font-semibold">Voltar</button>
          <button disabled={salvando} className="flex-1 rounded-xl acao-ok min-h-14 py-3 text-lg font-bold disabled:opacity-50">
            {salvando ? 'Salvando...' : 'Enviar'}
          </button>
        </div>
      </form>
    </div>
  )
}

/** Pede a localização só agora (no envio). Se negar ou demorar, segue sem. */
function pegarLocalizacao(): Promise<{ latitude: number; longitude: number } | null> {
  if (!('geolocation' in navigator)) return Promise.resolve(null)
  return new Promise((ok) => {
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      () => ok(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  })
}
