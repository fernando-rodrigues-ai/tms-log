import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import Login from './pages/Login'
import Layout from './components/Layout'
import Painel from './pages/Painel'
import Cadastros from './pages/Cadastros'
import Agenda from './pages/Agenda'
import Portaria from './pages/Portaria'
import Motorista from './pages/Motorista'
import Canhotos from './pages/Canhotos'
import Indicadores from './pages/Indicadores'
import DefinirSenha from './pages/DefinirSenha'
import Privacidade from './pages/Privacidade'

/** Sistema interno: exige login e perfil ligado a uma empresa. */
function Interno() {
  const { session, carregando, erroPerfil, sair } = useAuth()
  if (carregando) return <p className="p-8 text-slate-500">Carregando...</p>
  if (!session) return <Login />
  if (erroPerfil) return (
    <div className="p-8 space-y-3">
      <p className="bg-amber-100 text-amber-900 rounded p-3">{erroPerfil}</p>
      <button onClick={sair} className="underline">Sair</button>
    </div>
  )
  return (
    <Routes>
      {/* aberta pelo link de convite / nova senha (o link já faz o login) */}
      <Route path="definir-senha" element={<DefinirSenha />} />
      <Route element={<Layout />}>
        <Route index element={<Painel />} />
        <Route path="agenda" element={<Agenda />} />
        <Route path="portaria" element={<Portaria />} />
        <Route path="canhotos" element={<Canhotos />} />
        <Route path="cadastros" element={<Cadastros />} />
        <Route path="indicadores" element={<Indicadores />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* App do motorista: público, o token do link é a autorização */}
          <Route path="/m/:token" element={<Motorista />} />
          <Route path="/privacidade" element={<Privacidade />} />
          <Route path="/*" element={<Interno />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
