/** Reduz a foto (máx. 1600 px, JPEG) para enviar rápido mesmo com sinal fraco. */
export async function reduzirFoto(arquivo: File, maxLado = 1600, qualidade = 0.75): Promise<Blob> {
  try {
    const img = await createImageBitmap(arquivo) // já respeita a rotação da câmera
    const escala = Math.min(1, maxLado / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * escala)
    canvas.height = Math.round(img.height * escala)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    img.close()
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', qualidade))
    return blob ?? arquivo
  } catch {
    return arquivo // navegador antigo: manda a original
  }
}
