import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/auth'

const MENU = [
  { to: '/', rotulo: 'Painel do pátio' },
  { to: '/agenda', rotulo: 'Agenda de docas' },
  { to: '/portaria', rotulo: 'Portaria' },
  { to: '/canhotos', rotulo: 'Canhotos' },
  { to: '/cadastros', rotulo: 'Cadastros' },
  { to: '/indicadores', rotulo: 'Indicadores' },
]

const ANO = new Date().getFullYear()

export default function Layout() {
  const { perfil, sair } = useAuth()
  return (
    <div className="min-h-dvh md:h-dvh print:h-auto flex flex-col">
      <header className="bg-slate-900 text-white">
        <div className="px-4 md:px-8 2xl:px-12 flex items-center gap-x-4 flex-wrap">
          <span className="bg-white rounded-lg px-2 py-1 my-2 shrink-0">
            <img src="/logo.png" alt={perfil?.empresas?.nome ?? 'Logo da empresa'} width={116} height={36} className="h-9 w-auto" />
          </span>
          <strong className="text-lg py-3">Controle de Pátio</strong>
          <span className="text-sm opacity-80">{perfil?.empresas?.nome}</span>
          <nav className="flex flex-wrap text-sm order-last w-full xl:order-none xl:w-auto">
            {MENU.map((m) => (
              <NavLink key={m.to} to={m.to} end
                className={({ isActive }) => `flex items-center min-h-12 px-4 border-b-4 ${isActive ? 'border-primary bg-white/15 font-semibold' : 'border-transparent hover:bg-white/10'}`}>
                {m.rotulo}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span>{perfil?.nome} · {perfil?.papel}</span>
            <button onClick={sair} className="underline min-h-12 px-2">Sair</button>
          </div>
        </div>
      </header>
      {/* do tablet para cima só o miolo rola; no celular rola a página toda (tela pequena) */}
      <main className="flex-1 px-4 py-4 md:px-8 md:py-6 2xl:px-12 md:min-h-0 md:overflow-y-auto print:overflow-visible"><Outlet /></main>
      <footer className="bg-slate-900 text-white/80 text-sm px-4 md:px-8 2xl:px-12 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span><strong className="text-white">Controle de Pátio</strong>{perfil?.empresas?.nome && ` · ${perfil.empresas.nome}`}</span>
        <span>© {ANO} RodriguesTech</span>
      </footer>
    </div>
  )
}
