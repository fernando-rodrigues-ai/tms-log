// Edge Function "motorista" — acesso do motorista SEM login, pelo token do link.
// Publicar com a verificação de JWT DESLIGADA (o token do link é a autenticação):
//   npx supabase functions deploy motorista --no-verify-jwt --project-ref SEU-REF
// A service_role vem das variáveis do próprio Supabase: nunca vai para o navegador.
//
// POST JSON  { acao: "consultar", token }          -> status do agendamento + notas
// POST multipart (token, nota_id, recebedor_nome,
//   entregue_em, latitude?, longitude?, foto)      -> grava o canhoto

import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const TIPOS_FOTO: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const MAX_FOTO = 8 * 1024 * 1024

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
)

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

interface Link { token: string; empresa_id: string; agendamento_id: string; expira_em: string; usado_em: string | null }

async function validarToken(token: unknown): Promise<Link | null> {
  if (typeof token !== 'string' || !/^[0-9a-f]{36}$/.test(token)) return null
  const { data } = await admin.from('links_canhoto')
    .select('token, empresa_id, agendamento_id, expira_em, usado_em')
    .eq('token', token).maybeSingle()
  if (!data || new Date(data.expira_em) < new Date()) return null
  return data as Link
}

const umOuNada = <T>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v)

async function consultar(token: unknown) {
  const link = await validarToken(token)
  if (!link) return json({ erro: 'Link inválido ou vencido. Peça um novo link à expedição.' }, 404)

  if (!link.usado_em) {
    await admin.from('links_canhoto').update({ usado_em: new Date().toISOString() }).eq('token', link.token)
  }

  const { data: ag, error } = await admin.from('agendamentos')
    .select('codigo, status, tipo, previsto_para, empresas(nome), docas(nome), veiculos(placa)')
    .eq('id', link.agendamento_id).single()
  if (error || !ag) return json({ erro: 'Agendamento não encontrado.' }, 404)

  const { data: notas } = await admin.from('notas_fiscais')
    .select('id, serie, numero, cliente_nome, cidade_uf, canhotos(status, motivo_recusa, enviado_em)')
    .eq('agendamento_id', link.agendamento_id)
    .order('numero')

  // Só o necessário para o motorista (nada de CPF, valores etc.)
  return json({
    expira_em: link.expira_em,
    agendamento: {
      codigo: ag.codigo,
      status: ag.status,
      tipo: ag.tipo,
      previsto_para: ag.previsto_para,
      empresa: umOuNada(ag.empresas as { nome: string } | null)?.nome ?? '',
      doca: umOuNada(ag.docas as { nome: string } | null)?.nome ?? null,
      placa: umOuNada(ag.veiculos as { placa: string } | null)?.placa ?? null,
    },
    notas: (notas ?? []).map((n) => {
      const c = umOuNada(n.canhotos as { status: string; motivo_recusa: string | null; enviado_em: string | null } | null)
      return {
        id: n.id, serie: n.serie, numero: n.numero, cliente_nome: n.cliente_nome, cidade_uf: n.cidade_uf,
        canhoto_status: c?.status ?? 'pendente',
        motivo_recusa: c?.motivo_recusa ?? null,
      }
    }),
  })
}

function numeroOuNull(v: FormDataEntryValue | null, min: number, max: number) {
  if (v === null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}

async function enviar(form: FormData) {
  const link = await validarToken(form.get('token'))
  if (!link) return json({ erro: 'Link inválido ou vencido.' }, 404)

  const notaId = String(form.get('nota_id') ?? '')
  const recebedor = String(form.get('recebedor_nome') ?? '').trim()
  const foto = form.get('foto')

  if (!(foto instanceof File)) return json({ erro: 'Foto não enviada.' }, 400)
  const ext = TIPOS_FOTO[foto.type]
  if (!ext) return json({ erro: 'A foto deve ser JPG, PNG ou WEBP.' }, 400)
  if (foto.size > MAX_FOTO) return json({ erro: 'Foto muito grande (máx. 8 MB).' }, 413)
  if (!recebedor || recebedor.length > 120) return json({ erro: 'Informe o nome de quem recebeu.' }, 400)

  // Data da entrega: a informada (envio offline pode chegar depois), sem aceitar futuro.
  let entregue = new Date(String(form.get('entregue_em') ?? ''))
  if (Number.isNaN(entregue.getTime()) || entregue.getTime() > Date.now() + 5 * 60000) entregue = new Date()

  const latitude = numeroOuNull(form.get('latitude'), -90, 90)
  const longitude = numeroOuNull(form.get('longitude'), -180, 180)

  // A nota precisa ser DESTE agendamento e DESTA empresa.
  const { data: nota } = await admin.from('notas_fiscais').select('id')
    .eq('id', notaId).eq('agendamento_id', link.agendamento_id).eq('empresa_id', link.empresa_id)
    .maybeSingle()
  if (!nota) return json({ erro: 'Nota não pertence a este agendamento.' }, 403)

  const { data: atual } = await admin.from('canhotos').select('status').eq('nota_id', notaId).maybeSingle()
  if (atual?.status === 'conferido') return json({ erro: 'O canhoto desta nota já foi conferido.' }, 409)

  const caminho = `${link.empresa_id}/${notaId}/${Date.now()}.${ext}`
  const up = await admin.storage.from('canhotos').upload(caminho, foto, { contentType: foto.type, upsert: false })
  if (up.error) {
    console.error(up.error)
    return json({ erro: 'Falha ao gravar a foto. Tente de novo.' }, 500)
  }

  const { error } = await admin.from('canhotos').upsert({
    empresa_id: link.empresa_id,
    nota_id: notaId,
    status: 'enviado',
    foto_path: caminho,
    recebedor_nome: recebedor,
    entregue_em: entregue.toISOString(),
    latitude,
    longitude,
    enviado_em: new Date().toISOString(),
    motivo_recusa: null,
    conferido_por: null,
    conferido_em: null,
  }, { onConflict: 'nota_id' })
  if (error) {
    console.error(error)
    return json({ erro: 'Falha ao registrar o canhoto.' }, 500)
  }
  return json({ ok: true })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405)
  try {
    const tipo = req.headers.get('content-type') ?? ''
    if (tipo.includes('multipart/form-data')) return await enviar(await req.formData())
    const body = await req.json().catch(() => ({}))
    if (body?.acao === 'consultar') return await consultar(body.token)
    return json({ erro: 'Ação inválida.' }, 400)
  } catch (e) {
    console.error(e)
    return json({ erro: 'Erro interno.' }, 500)
  }
})
