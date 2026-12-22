import { supabase } from './supabase'
import { formatarPlaca } from './formatos'
import type { StatusPatio } from './tipos'

/** Tamanho de cada horário da grade (depois vira configuração da empresa). */
export const SLOT_MIN = 30
export const HORA_INICIO = 6
export const HORA_FIM = 22

export const COLUNAS_AGENDA =
  'id, codigo, status, tipo, previsto_para, observacao, doca_id, transportadora_id, motorista_id, veiculo_id, ' +
  'veiculos(placa), transportadoras(nome), motoristas(nome), docas(nome)'

export interface ItemAgenda {
  id: string
  codigo: string
  status: StatusPatio
  tipo: 'carregamento' | 'descarga'
  previsto_para: string
  observacao: string | null
  doca_id: string | null
  transportadora_id: string | null
  motorista_id: string | null
  veiculo_id: string | null
  veiculos: { placa: string } | null
  transportadoras: { nome: string } | null
  motoristas: { nome: string } | null
  docas: { nome: string } | null
}

export interface Opcao { id: string; nome: string; ativo: boolean; transportadora_id?: string | null }
export interface Opcoes { docas: Opcao[]; transportadoras: Opcao[]; motoristas: Opcao[]; veiculos: Opcao[] }

export const ENCERRADOS: StatusPatio[] = ['cancelado', 'nao_compareceu']

const pad = (n: number) => String(n).padStart(2, '0')
export const diaLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const horaLocal = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
export const minutosParaHora = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`

export function somarDias(dia: string, n: number) {
  const d = new Date(`${dia}T00:00`)
  d.setDate(d.getDate() + n)
  return diaLocal(d)
}

/** Link do app do motorista: reaproveita um válido por mais de 1 dia ou cria outro (15 dias). */
export async function obterLinkMotorista(agendamentoId: string, empresaId: string): Promise<string> {
  const { data, error } = await supabase.from('links_canhoto').select('token')
    .eq('agendamento_id', agendamentoId)
    .gt('expira_em', new Date(Date.now() + 86400000).toISOString())
    .order('expira_em', { ascending: false })
    .limit(1)
  if (error) throw new Error(error.message)
  let token = data?.[0]?.token as string | undefined
  if (!token) {
    const novo = await supabase.from('links_canhoto')
      .insert({ empresa_id: empresaId, agendamento_id: agendamentoId })
      .select('token').single()
    if (novo.error) throw new Error(novo.error.code === '42501' ? 'Só admin e expedição geram o link do motorista.' : novo.error.message)
    token = novo.data.token as string
  }
  return `${window.location.origin}/m/${token}`
}

const porNome =(a: Opcao, b: Opcao) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true })

/** Listas para os campos de escolha do agendamento. */
export async function carregarOpcoes(): Promise<Opcoes> {
  const [d, t, m, v] = await Promise.all([
    supabase.from('docas').select('id, nome, ativo:ativa'),
    supabase.from('transportadoras').select('id, nome, ativo'),
    supabase.from('motoristas').select('id, nome, ativo, transportadora_id'),
    supabase.from('veiculos').select('id, placa, tipo, ativo, transportadora_id'),
  ])
  const erro = d.error ?? t.error ?? m.error ?? v.error
  if (erro) throw new Error(erro.message)
  const veiculos = (v.data ?? []).map((x) => ({
    id: x.id as string,
    nome: `${formatarPlaca(x.placa as string)}${x.tipo ? ` — ${x.tipo}` : ''}`,
    ativo: x.ativo as boolean,
    transportadora_id: x.transportadora_id as string | null,
  }))
  return {
    docas: (d.data as Opcao[]).sort(porNome),
    transportadoras: (t.data as Opcao[]).sort(porNome),
    motoristas: (m.data as Opcao[]).sort(porNome),
    veiculos: veiculos.sort(porNome),
  }
}
