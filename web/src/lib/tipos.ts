export type Papel = 'admin' | 'expedicao' | 'portaria' | 'consulta'

export type StatusPatio =
  | 'agendado' | 'na_portaria' | 'aguardando' | 'na_doca' | 'carregando'
  | 'carregado' | 'liberado' | 'cancelado' | 'nao_compareceu'

export interface Perfil {
  user_id: string
  empresa_id: string
  nome: string
  papel: Papel
  empresas: { nome: string } | null
}

export interface Agendamento {
  id: string
  codigo: string
  status: StatusPatio
  previsto_para: string
  chegada_em: string | null
  doca_em: string | null
  inicio_carga_em: string | null
  fim_carga_em: string | null
  doca_id: string | null
  veiculos: { placa: string } | null
  transportadoras: { nome: string } | null
  docas: { nome: string } | null
}

/** Colunas do painel, na ordem do fluxo, com rótulo e cor. */
export const ETAPAS: { status: StatusPatio; rotulo: string; cor: string; proximo?: StatusPatio }[] = [
  { status: 'agendado', rotulo: 'Agendado', cor: 'status-neutro', proximo: 'na_portaria' },
  { status: 'na_portaria', rotulo: 'Na portaria', cor: 'status-info', proximo: 'aguardando' },
  { status: 'aguardando', rotulo: 'Aguardando doca', cor: 'status-espera', proximo: 'na_doca' },
  { status: 'na_doca', rotulo: 'Na doca', cor: 'status-doca', proximo: 'carregando' },
  { status: 'carregando', rotulo: 'Carregando', cor: 'status-carga', proximo: 'carregado' },
  { status: 'carregado', rotulo: 'Carregado', cor: 'status-carregado', proximo: 'liberado' },
  { status: 'liberado', rotulo: 'Liberado', cor: 'status-ok' },
]

/** Etapa anterior no fluxo (undefined na primeira). */
export function etapaAnterior(status: StatusPatio): StatusPatio | undefined {
  const i = ETAPAS.findIndex((e) => e.status === status)
  return i > 0 ? ETAPAS[i - 1].status : undefined
}

/** Horário que cada etapa grava (preenchido pelo trigger registrar_status). */
const CAMPO_HORARIO: Partial<Record<StatusPatio, string>> = {
  na_portaria: 'chegada_em',
  na_doca: 'doca_em',
  carregando: 'inicio_carga_em',
  carregado: 'fim_carga_em',
  liberado: 'saida_em',
}

/** Horários a limpar ao voltar para `destino`: os de todas as etapas depois dele. */
export function horariosApos(destino: StatusPatio): Record<string, null> {
  const i = ETAPAS.findIndex((e) => e.status === destino)
  const limpar: Record<string, null> = {}
  for (const e of ETAPAS.slice(i + 1)) {
    const campo = CAMPO_HORARIO[e.status]
    if (campo) limpar[campo] = null
  }
  return limpar
}

/** Quem pode voltar uma etapa: quem pode fazer o avanço que está sendo desfeito.
 *  Voltar de "Liberado" (veículo já saiu) só o admin. */
export function podeVoltar(papel: Papel, de: StatusPatio): boolean {
  const anterior = etapaAnterior(de)
  if (!anterior) return false
  if (de === 'liberado') return papel === 'admin'
  return podeAvancar(papel, anterior)
}

/** Rótulo e cor de qualquer status (inclui os que não viram coluna no painel). */
export function infoStatus(s: StatusPatio): { rotulo: string; cor: string } {
  const etapa = ETAPAS.find((e) => e.status === s)
  if (etapa) return etapa
  if (s === 'cancelado') return { rotulo: 'Cancelado', cor: 'status-alerta' }
  return { rotulo: 'Não compareceu', cor: 'status-alerta' }
}

/** Quem cria, edita e cancela agendamentos (regra também no banco, 004_agenda.sql). */
export function podeAgendar(papel: Papel): boolean {
  return papel === 'admin' || papel === 'expedicao'
}

/** Quem confere/recusa canhotos (regra também no banco, 008_canhotos.sql). */
export function podeConferir(papel: Papel): boolean {
  return papel === 'admin' || papel === 'expedicao'
}

/** Quem vê a foto do canhoto (LGPD: a portaria não precisa). */
export function podeVerFotoCanhoto(papel: Papel): boolean {
  return papel !== 'portaria'
}

/** Quem cria e altera cadastros (a regra também está no banco, 003_cadastros.sql). */
export function podeEditarCadastros(papel: Papel): boolean {
  return papel === 'admin' || papel === 'expedicao'
}

/** Quem pode avançar cada etapa. */
export function podeAvancar(papel: Papel, de: StatusPatio): boolean {
  if (papel === 'admin') return true
  if (papel === 'portaria') return de === 'agendado' || de === 'na_portaria' || de === 'carregado'
  if (papel === 'expedicao') return de !== 'agendado'
  return false
}
