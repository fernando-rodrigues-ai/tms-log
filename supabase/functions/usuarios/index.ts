// Edge Function "usuarios" — gestão de usuários da empresa (SÓ para admin).
// Publicar com a verificação de JWT LIGADA (padrão): quem chama é o usuário logado no site.
// A service_role vem das variáveis do próprio Supabase: nunca vai para o navegador.
//
// POST { acao: "listar" }
// POST { acao: "convidar", email, nome, papel }        -> devolve o link de primeiro acesso
// POST { acao: "alterar", user_id, nome?, papel?, ativo? }
// POST { acao: "link_acesso", user_id }                -> novo link para (re)definir a senha

import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const PAPEIS = ['admin', 'expedicao', 'portaria', 'consulta']
const BANIDO = '876000h' // ~100 anos = desativado

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
)

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** Para onde o link leva depois de validar: a tela "Definir senha" do próprio site. */
function destino(req: Request) {
  const origem = req.headers.get('origin') ?? ''
  return /^https?:\/\/[^/]+$/.test(origem) ? `${origem}/definir-senha` : undefined
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405)

  try {
    // Quem está chamando? (confere o token aqui também, não só no gateway)
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: quem } = await admin.auth.getUser(jwt)
    if (!quem?.user) return json({ erro: 'Faça login novamente.' }, 401)

    const { data: eu } = await admin.from('perfis').select('empresa_id, papel, ativo')
      .eq('user_id', quem.user.id).maybeSingle()
    if (!eu?.ativo || eu.papel !== 'admin') return json({ erro: 'Só o administrador gerencia usuários.' }, 403)

    const body = await req.json().catch(() => ({}))

    // Perfil alvo, sempre DA MESMA EMPRESA do admin
    async function alvo(userId: unknown) {
      if (typeof userId !== 'string') return null
      const { data } = await admin.from('perfis').select('user_id, nome, papel, ativo')
        .eq('user_id', userId).eq('empresa_id', eu!.empresa_id).maybeSingle()
      return data
    }

    switch (body.acao) {
      case 'listar': {
        const { data: perfis, error } = await admin.from('perfis')
          .select('user_id, nome, papel, ativo').eq('empresa_id', eu.empresa_id).order('nome')
        if (error) throw error
        const usuarios = await Promise.all((perfis ?? []).map(async (p) => {
          const { data } = await admin.auth.admin.getUserById(p.user_id)
          const u = data?.user
          return {
            ...p,
            email: u?.email ?? '',
            ultimo_acesso: u?.last_sign_in_at ?? null,
            convite_pendente: !u?.last_sign_in_at,
            eu: p.user_id === quem.user!.id,
          }
        }))
        return json({ usuarios })
      }

      case 'convidar': {
        const email = String(body.email ?? '').trim().toLowerCase()
        const nome = String(body.nome ?? '').trim()
        const papel = String(body.papel ?? '')
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ erro: 'E-mail inválido.' }, 400)
        if (nome.length < 2 || nome.length > 80) return json({ erro: 'Informe o nome (2 a 80 letras).' }, 400)
        if (!PAPEIS.includes(papel)) return json({ erro: 'Papel inválido.' }, 400)

        // Cria o usuário e devolve o link de primeiro acesso (sem depender de envio de e-mail)
        const { data, error } = await admin.auth.admin.generateLink({
          type: 'invite', email, options: { redirectTo: destino(req), data: { nome } },
        })
        if (error || !data.user) {
          const msg = error?.message ?? ''
          if (/already|registered|exists/i.test(msg)) return json({ erro: 'Este e-mail já tem cadastro no sistema.' }, 409)
          throw error ?? new Error('Falha ao criar usuário')
        }

        const { error: ePerfil } = await admin.from('perfis').insert({
          user_id: data.user.id, empresa_id: eu.empresa_id, nome, papel,
        })
        if (ePerfil) {
          await admin.auth.admin.deleteUser(data.user.id) // desfaz: não deixa usuário sem empresa
          throw ePerfil
        }
        return json({ link: data.properties.action_link })
      }

      case 'alterar': {
        if (body.user_id === quem.user.id) {
          return json({ erro: 'Você não pode alterar o seu próprio acesso (evita ficar sem administrador).' }, 400)
        }
        const p = await alvo(body.user_id)
        if (!p) return json({ erro: 'Usuário não encontrado nesta empresa.' }, 404)

        const mudar: Record<string, unknown> = {}
        if (body.nome !== undefined) {
          const nome = String(body.nome).trim()
          if (nome.length < 2 || nome.length > 80) return json({ erro: 'Nome inválido.' }, 400)
          mudar.nome = nome
        }
        if (body.papel !== undefined) {
          if (!PAPEIS.includes(body.papel)) return json({ erro: 'Papel inválido.' }, 400)
          mudar.papel = body.papel
        }
        if (body.ativo !== undefined) mudar.ativo = Boolean(body.ativo)
        if (Object.keys(mudar).length === 0) return json({ ok: true })

        const { error } = await admin.from('perfis').update(mudar).eq('user_id', p.user_id)
        if (error) throw error
        // Desativado = não consegue mais entrar (além de o RLS já bloquear os dados)
        if (mudar.ativo !== undefined && mudar.ativo !== p.ativo) {
          await admin.auth.admin.updateUserById(p.user_id, { ban_duration: mudar.ativo ? 'none' : BANIDO })
        }
        return json({ ok: true })
      }

      case 'link_acesso': {
        const p = await alvo(body.user_id)
        if (!p) return json({ erro: 'Usuário não encontrado nesta empresa.' }, 404)
        if (!p.ativo) return json({ erro: 'Usuário desativado. Reative antes de gerar o link.' }, 400)
        const { data: u } = await admin.auth.admin.getUserById(p.user_id)
        if (!u?.user?.email) return json({ erro: 'Usuário sem e-mail.' }, 400)
        const { data, error } = await admin.auth.admin.generateLink({
          type: 'recovery', email: u.user.email, options: { redirectTo: destino(req) },
        })
        if (error) throw error
        return json({ link: data.properties.action_link })
      }

      default:
        return json({ erro: 'Ação inválida.' }, 400)
    }
  } catch (e) {
    console.error(e)
    return json({ erro: 'Erro interno.' }, 500)
  }
})
