import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/** Configurações da empresa (tabela configuracoes_empresa, 012_configuracoes.sql). */
export interface Config {
  limite_espera_min: number
  alerta_atraso_min: number
  nao_compareceu_min: number | null
  tolerancia_pontual_min: number
  grade_intervalo_min: number
  grade_hora_inicio: number
  grade_hora_fim: number
  prazo_canhoto_dias: number
}

/** Usados enquanto carrega, ou se o 012 ainda não foi rodado. */
export const PADRAO: Config = {
  limite_espera_min: 60,
  alerta_atraso_min: 15,
  nao_compareceu_min: 240,
  tolerancia_pontual_min: 15,
  grade_intervalo_min: 30,
  grade_hora_inicio: 6,
  grade_hora_fim: 22,
  prazo_canhoto_dias: 5,
}

const COLUNAS = Object.keys(PADRAO).join(', ')

// Carrega uma vez e compartilha entre as telas.
let atual: Config = PADRAO
let pedido: Promise<void> | null = null
const ouvintes = new Set<(c: Config) => void>()

function avisar(c: Config) {
  atual = c
  ouvintes.forEach((f) => f(c))
}

export function recarregarConfig() {
  pedido = (async () => {
    const { data } = await supabase.from('configuracoes_empresa').select(COLUNAS).maybeSingle()
    if (data) avisar({ ...PADRAO, ...(data as unknown as Partial<Config>) })
  })()
  return pedido
}

export function useConfig(): Config {
  const [c, setC] = useState(atual)
  useEffect(() => {
    ouvintes.add(setC)
    if (!pedido) void recarregarConfig()
    return () => { ouvintes.delete(setC) }
  }, [])
  return c
}

export async function salvarConfig(empresaId: string, c: Config) {
  const { data, error } = await supabase.from('configuracoes_empresa').update(c).eq('empresa_id', empresaId).select('empresa_id')
  if (error) throw new Error(error.code === '23514' ? 'Valores fora do permitido. Confira os campos.' : error.message)
  // RLS bloqueia em silêncio (0 linhas): sem permissão ou o 012 não foi rodado
  if (!data?.length) throw new Error('Não foi possível salvar: só o administrador altera, e o script 012_configuracoes.sql precisa ter sido rodado.')
  avisar(c)
}

/** Ao sair (troca de usuário/empresa), esquece a configuração carregada. */
export function limparConfig() {
  pedido = null
  avisar(PADRAO)
}
