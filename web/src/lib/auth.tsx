import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Perfil } from './tipos'
import { limparConfig } from './config'

interface Auth {
  session: Session | null
  perfil: Perfil | null
  carregando: boolean
  erroPerfil: string | null
  sair: () => Promise<void>
}

const Ctx = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erroPerfil, setErroPerfil] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    let ativo = true
    async function carregar() {
      if (!session) {
        setPerfil(null)
        setCarregando(false)
        return
      }
      setCarregando(true)
      const { data, error } = await supabase
        .from('perfis')
        .select('user_id, empresa_id, nome, papel, empresas(nome)')
        .eq('user_id', session.user.id)
        .maybeSingle()
      if (!ativo) return
      if (error) setErroPerfil(error.message)
      else if (!data) setErroPerfil('Seu usuário ainda não está ligado a uma empresa. Peça ao administrador.')
      else setErroPerfil(null)
      setPerfil((data as unknown as Perfil) ?? null)
      setCarregando(false)
    }
    carregar()
    return () => { ativo = false }
  }, [session])

  const sair = async () => { limparConfig(); await supabase.auth.signOut() }

  return <Ctx.Provider value={{ session, perfil, carregando, erroPerfil, sair }}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth fora do AuthProvider')
  return c
}
