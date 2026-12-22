import { useState, type FormEvent, type ReactNode } from 'react'
import { useAuth } from '../lib/auth'
import { salvarConfig, useConfig, type Config } from '../lib/config'

type Valores = Record<keyof Config, string>

const paraTexto = (c: Config): Valores =>
  Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v == null ? '' : String(v)])) as Valores

export default function Configuracoes() {
  const { perfil } = useAuth()
  const cfg = useConfig()
  // chave: recomeça o formulário quando a configuração carregada muda
  return <Formulario key={JSON.stringify(cfg)} inicial={cfg} empresaId={perfil?.empresa_id ?? ''} />
}

function Formulario({ inicial, empresaId }: { inicial: Config; empresaId: string }) {
  const [v, setV] = useState<Valores>(() => paraTexto(inicial))
  const [autoNaoComp, setAutoNaoComp] = useState(inicial.nao_compareceu_min != null)
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const set = (k: keyof Config) => (e: { target: { value: string } }) => setV((a) => ({ ...a, [k]: e.target.value }))

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const n = (k: keyof Config) => Number(v[k])
    const c: Config = {
      limite_espera_min: n('limite_espera_min'),
      alerta_atraso_min: n('alerta_atraso_min'),
      nao_compareceu_min: autoNaoComp ? n('nao_compareceu_min') : null,
      tolerancia_pontual_min: n('tolerancia_pontual_min'),
      grade_intervalo_min: n('grade_intervalo_min'),
      grade_hora_inicio: n('grade_hora_inicio'),
      grade_hora_fim: n('grade_hora_fim'),
      prazo_canhoto_dias: n('prazo_canhoto_dias'),
    }
    if (Object.values(c).some((x) => x != null && (!Number.isInteger(x) || x < 0))) {
      setMsg({ ok: false, texto: 'Use apenas números inteiros.' }); return
    }
    if (c.grade_hora_fim <= c.grade_hora_inicio) { setMsg({ ok: false, texto: 'O fim da grade precisa ser depois do início.' }); return }
    if (c.nao_compareceu_min != null && c.nao_compareceu_min <= c.alerta_atraso_min) {
      setMsg({ ok: false, texto: '"Não compareceu" precisa ser maior que o tempo do alerta de atraso.' }); return
    }
    setSalvando(true); setMsg(null)
    try { await salvarConfig(empresaId, c); setMsg({ ok: true, texto: 'Configurações salvas ✓' }) }
    catch (err) { setMsg({ ok: false, texto: (err as Error).message }) }
    setSalvando(false)
  }

  const num = 'w-24 rounded-md border border-slate-300 px-2 py-1.5 text-sm text-right'

  return (
    <form onSubmit={salvar} className="space-y-4 max-w-2xl">
      <Grupo titulo="Pátio">
        <Linha rotulo="Espera máxima em “Aguardando doca”" ajuda="Acima disso o cartão fica vermelho no Painel.">
          <input type="number" min={5} max={1440} value={v.limite_espera_min} onChange={set('limite_espera_min')} className={num} /> min
        </Linha>
        <Linha rotulo="Alerta de atraso na chegada" ajuda="Agendado sem check-in há mais que isso: cartão vermelho e contador “Atrasados”.">
          <input type="number" min={0} max={600} value={v.alerta_atraso_min} onChange={set('alerta_atraso_min')} className={num} /> min
        </Linha>
        <Linha rotulo="Marcar “Não compareceu” sozinho" ajuda="O sistema verifica a cada 5 minutos. Desligado = só manual, pela Agenda.">
          <label className="flex items-center gap-1 text-sm mr-2">
            <input type="checkbox" checked={autoNaoComp} onChange={(e) => setAutoNaoComp(e.target.checked)} /> ligado, após
          </label>
          <input type="number" min={15} max={2880} disabled={!autoNaoComp} value={v.nao_compareceu_min}
            onChange={set('nao_compareceu_min')} className={`${num} disabled:bg-slate-100`} /> min
        </Linha>
        <Linha rotulo="Tolerância para “no horário”" ajuda="Usada na Portaria (atrasado/adiantado) e na pontualidade dos Indicadores.">
          <input type="number" min={0} max={240} value={v.tolerancia_pontual_min} onChange={set('tolerancia_pontual_min')} className={num} /> min
        </Linha>
      </Grupo>

      <Grupo titulo="Agenda de docas">
        <Linha rotulo="Intervalo da grade" ajuda="Também é a distância mínima para o aviso de doca ocupada.">
          <select value={v.grade_intervalo_min} onChange={set('grade_intervalo_min')} className={num}>
            {[15, 20, 30, 60].map((m) => <option key={m} value={m}>{m}</option>)}
          </select> min
        </Linha>
        <Linha rotulo="Horário de funcionamento" ajuda="Linhas mostradas na grade (agendamentos fora dele continuam aparecendo).">
          das <input type="number" min={0} max={23} value={v.grade_hora_inicio} onChange={set('grade_hora_inicio')} className={num} />
          às <input type="number" min={1} max={24} value={v.grade_hora_fim} onChange={set('grade_hora_fim')} className={num} /> h
        </Linha>
      </Grupo>

      <Grupo titulo="Canhotos">
        <Linha rotulo="Prazo para enviar o canhoto" ajuda="Contado da saída do veículo. Usado no indicador “Canhotos no prazo”.">
          <input type="number" min={1} max={60} value={v.prazo_canhoto_dias} onChange={set('prazo_canhoto_dias')} className={num} /> dias
        </Linha>
      </Grupo>

      {msg && <p className={`rounded p-3 text-sm ${msg.ok ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-800'}`}>{msg.texto}</p>}
      <button disabled={salvando} className="rounded-md bg-navy text-white px-6 py-2 text-sm font-semibold disabled:opacity-50">
        {salvando ? 'Salvando...' : 'Salvar configurações'}
      </button>
    </form>
  )
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-xl shadow-sm p-4 space-y-3">
      <h2 className="font-semibold">{titulo}</h2>
      {children}
    </section>
  )
}

function Linha({ rotulo, ajuda, children }: { rotulo: string; ajuda: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <div className="flex-1 min-w-56">
        <p className="text-sm font-medium">{rotulo}</p>
        <p className="text-xs text-slate-500">{ajuda}</p>
      </div>
      <div className="flex items-center gap-1 text-sm text-slate-600">{children}</div>
    </div>
  )
}
