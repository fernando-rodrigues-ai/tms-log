/** Chamadas do app do motorista à Edge Function "motorista" (sem login). */
import type { StatusPatio } from './tipos'

const URL_FN = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/motorista`
// chave PÚBLICA (anon/publishable): identifica o projeto, não dá acesso a dados
const CHAVE = import.meta.env.VITE_SUPABASE_ANON_KEY as string

export interface NotaMotorista {
  id: string
  serie: string
  numero: string
  cliente_nome: string | null
  cidade_uf: string | null
  canhoto_status: 'pendente' | 'enviado' | 'conferido' | 'recusado'
  motivo_recusa: string | null
}

export interface DadosMotorista {
  expira_em: string
  agendamento: {
    codigo: string
    status: StatusPatio
    tipo: 'carregamento' | 'descarga'
    previsto_para: string
    empresa: string
    doca: string | null
    placa: string | null
  }
  notas: NotaMotorista[]
}

export interface Envio {
  id: string
  token: string
  nota_id: string
  nota_rotulo: string
  recebedor_nome: string
  entregue_em: string
  latitude: number | null
  longitude: number | null
  foto: Blob
  criado_em: string
  erro?: string          // erro definitivo (não adianta tentar de novo)
}

/** Erro de rede (sem sinal) x erro de verdade do servidor. */
export class SemConexao extends Error {}

async function chamar(body: BodyInit, json: boolean) {
  let r: Response
  try {
    r = await fetch(URL_FN, {
      method: 'POST',
      headers: { apikey: CHAVE, ...(json ? { 'Content-Type': 'application/json' } : {}) },
      body,
    })
  } catch {
    throw new SemConexao('Sem conexão com a internet.')
  }
  const dados = await r.json().catch(() => ({}))
  return { status: r.status, dados }
}

export async function consultar(token: string): Promise<DadosMotorista> {
  const { status, dados } = await chamar(JSON.stringify({ acao: 'consultar', token }), true)
  if (status !== 200) throw new Error(dados.erro ?? `Erro ${status}`)
  return dados as DadosMotorista
}

/** ok = enviado; definitivo = servidor recusou (não reenviar); SemConexao = tentar depois. */
export async function enviarCanhoto(e: Envio): Promise<{ ok: true } | { ok: false; erro: string; definitivo: boolean }> {
  const f = new FormData()
  f.set('token', e.token)
  f.set('nota_id', e.nota_id)
  f.set('recebedor_nome', e.recebedor_nome)
  f.set('entregue_em', e.entregue_em)
  if (e.latitude != null) f.set('latitude', String(e.latitude))
  if (e.longitude != null) f.set('longitude', String(e.longitude))
  f.set('foto', e.foto, `canhoto.${e.foto.type === 'image/png' ? 'png' : 'jpg'}`)
  const { status, dados } = await chamar(f, false)
  if (status === 200) return { ok: true }
  // 5xx, 408 e 429 são temporários: tenta de novo depois
  const temporario = status >= 500 || status === 408 || status === 429
  return { ok: false, erro: dados.erro ?? `Erro ${status}`, definitivo: !temporario }
}
