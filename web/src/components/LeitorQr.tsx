import { useEffect, useRef, useState } from 'react'

/** Lê QR pela câmera. A câmera só funciona em https ou em localhost. */
export default function LeitorQr({ onLido, onFechar }: { onLido: (texto: string) => void; onFechar: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [erro, setErro] = useState<string | null>(null)
  // guarda a função mais recente sem reabrir a câmera a cada render
  const aoLer = useRef(onLido)
  useEffect(() => { aoLer.current = onLido }, [onLido])

  useEffect(() => {
    let parar: (() => void) | null = null
    let ativo = true
    async function iniciar() {
      if (!window.isSecureContext) {
        setErro('A câmera só funciona com https (ou em localhost). Use o leitor USB ou digite o código.')
        return
      }
      // carrega a biblioteca só quando a câmera é aberta
      const { default: QrScanner } = await import('qr-scanner')
      if (!ativo || !video.current) return
      const scanner = new QrScanner(video.current, (r) => {
        scanner.stop()
        aoLer.current(r.data)
      }, { preferredCamera: 'environment', highlightScanRegion: true, returnDetailedScanResult: true })
      parar = () => scanner.destroy()
      try {
        await scanner.start()
      } catch {
        if (ativo) setErro('Não foi possível abrir a câmera. Verifique a permissão do navegador.')
      }
    }
    void iniciar()
    return () => { ativo = false; parar?.() }
  }, [])

  return (
    <div className="fixed inset-0 bg-black/80 flex flex-col items-center justify-center p-4 z-20 gap-4">
      {erro
        ? <p className="bg-white rounded-xl p-6 max-w-md text-center text-lg">{erro}</p>
        : <video ref={video} className="w-full max-w-lg rounded-xl bg-black" muted playsInline />}
      <button onClick={onFechar} className="rounded-xl bg-white px-10 min-h-16 text-xl font-semibold">Fechar</button>
    </div>
  )
}
