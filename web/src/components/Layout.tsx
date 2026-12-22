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

export default function Layout() {
  const { perfil, sair } = useAuth()
  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-navy text-white">
        <div className="px-4 py-3 flex items-center gap-4 flex-wrap">
          <strong className="text-lg">Controle de Pátio</strong>
          <span className="text-sm opacity-80">{perfil?.empresas?.nome}</span>
          <nav className="flex gap-1 flex-wrap text-sm">
            {MENU.map((m) => (
              <NavLink key={m.to} to={m.to} end
                className={({ isActive }) => `px-3 py-1.5 rounded-md ${isActive ? 'bg-white text-navy font-semibold' : 'hover:bg-white/10'}`}>
                {m.rotulo}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span>{perfil?.nome} · {perfil?.papel}</span>
            <button onClick={sair} className="underline">Sair</button>
          </div>
        </div>
      </header>
      <main className="flex-1 p-4"><Outlet /></main>
    </div>
  )
}
