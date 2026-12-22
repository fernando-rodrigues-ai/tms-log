/** Fila de canhotos no próprio celular (IndexedDB): funciona sem internet. */
import { SemConexao, enviarCanhoto, type Envio } from './motorista'

const BANCO = 'tms-motorista'
const LOJA = 'fila'

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const req = indexedDB.open(BANCO, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(LOJA, { keyPath: 'id' })
    req.onsuccess = () => ok(req.result)
    req.onerror = () => falha(req.error)
  })
}

async function operar<T>(modo: IDBTransactionMode, fn: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir()
  return new Promise((ok, falha) => {
    const tx = db.transaction(LOJA, modo)
    const req = fn(tx.objectStore(LOJA))
    tx.oncomplete = () => { db.close(); ok(req.result) }
    tx.onerror = () => { db.close(); falha(tx.error) }
  })
}

export const adicionar = (e: Envio) => operar('readwrite', (l) => l.put(e))
export const remover = (id: string) => operar('readwrite', (l) => l.delete(id))
export async function listar(token: string): Promise<Envio[]> {
  const todos = await operar<Envio[]>('readonly', (l) => l.getAll())
  return todos.filter((e) => e.token === token).sort((a, b) => a.criado_em.localeCompare(b.criado_em))
}

let enviando = false

/** Tenta mandar tudo que está na fila. Para no primeiro erro de conexão. */
export async function enviarPendentes(token: string): Promise<{ enviados: number }> {
  if (enviando) return { enviados: 0 }
  enviando = true
  let enviados = 0
  try {
    for (const e of await listar(token)) {
      if (e.erro) continue
      try {
        const r = await enviarCanhoto(e)
        if (r.ok) { await remover(e.id); enviados++ }
        else if (r.definitivo) await adicionar({ ...e, erro: r.erro })
        else break
      } catch (err) {
        if (err instanceof SemConexao) break
        throw err
      }
    }
  } finally {
    enviando = false
  }
  return { enviados }
}
