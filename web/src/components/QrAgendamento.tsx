import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { horaLocal, obterLinkMotorista, type ItemAgenda } from '../lib/agenda'
import { formatarPlaca } from '../lib/formatos'
import { useAuth } from '../lib/auth'
import { podeAgendar } from '../lib/tipos'

/** QR do código (a portaria lê no check-in) + link do app do motorista. */
export default function QrAgendamento({ item, novo, onFechar }: { item: ItemAgenda; novo?: boolean; onFechar: () => void }) {
  const { perfil } = useAuth()
  const [copiado, setCopiado] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const d = new Date(item.previsto_para)
  const detalhes = [
    `Data: ${d.toLocaleDateString('pt-BR')} às ${horaLocal(d)}`,
    item.docas && `Doca: ${item.docas.nome}`,
    item.veiculos && `Placa: ${formatarPlaca(item.veiculos.placa)}`,
  ].filter(Boolean) as string[]
  const mensagem = [
    `Agendamento ${item.codigo}`,
    ...detalhes,
    'Apresente este código na portaria.',
    link && `\nAcompanhe o status e envie os canhotos por aqui:\n${link}`,
  ].filter(Boolean).join('\n')

  async function gerarLink() {
    if (!perfil) return
    setGerando(true); setErro(null)
    try { setLink(await obterLinkMotorista(item.id, perfil.empresa_id)); setCopiado(false) }
    catch (e) { setErro((e as Error).message) }
    setGerando(false)
  }

  async function copiar() {
    await navigator.clipboard.writeText(mensagem)
    setCopiado(true)
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-20" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-xl shadow-lg p-6 w-full max-w-sm text-center space-y-3">
        <h2 className="text-lg font-bold">{novo ? 'Agendamento criado' : 'Código do agendamento'}</h2>
        <div className="flex justify-center"><QRCodeSVG value={item.codigo} size={200} marginSize={2} /></div>
        <p className="text-3xl font-mono font-bold tracking-widest">{item.codigo}</p>
        <p className="text-sm text-slate-600 whitespace-pre-line">{detalhes.join('\n')}</p>

        {link
          ? <p className="text-xs bg-slate-100 rounded p-2 break-all text-left">Link do motorista: {link}</p>
          : perfil && podeAgendar(perfil.papel) && (
            <button onClick={gerarLink} disabled={gerando} className="w-full rounded-md border border-slate-300 py-2 text-sm disabled:opacity-50">
              {gerando ? 'Gerando...' : '🔗 Gerar link do motorista'}
            </button>
          )}
        {erro && <p className="bg-red-100 text-red-800 rounded p-2 text-sm">{erro}</p>}

        <div className="flex gap-2 pt-2">
          <button onClick={copiar} className="flex-1 rounded-md border border-slate-300 py-2 text-sm">
            {copiado ? 'Copiado ✓' : 'Copiar mensagem (WhatsApp)'}
          </button>
          <button onClick={onFechar} className="flex-1 rounded-md bg-navy text-white py-2 text-sm font-semibold">Fechar</button>
        </div>
      </div>
    </div>
  )
}
