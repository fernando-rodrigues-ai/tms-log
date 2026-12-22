import { useState } from 'react'
import TabelaCadastro, { type ConfigCadastro, type Registro } from '../components/TabelaCadastro'
import { formatarCnpj, formatarPlaca, formatarTelefone } from '../lib/formatos'
import { useAuth } from '../lib/auth'
import Usuarios from '../components/Usuarios'
import Configuracoes from '../components/Configuracoes'

const nomeTransp = (r: Registro) => (r.transportadoras as { nome: string } | null)?.nome ?? 'Sem transportadora'

const CONFIGS: { chave: string; rotulo: string; config: ConfigCadastro }[] = [
  {
    chave: 'transportadoras', rotulo: 'Transportadoras',
    config: {
      tabela: 'transportadoras', singular: 'Transportadora', ordem: 'nome', campoAtivo: 'ativo',
      colunas: 'id, nome, cnpj, frota_propria, ativo',
      duplicado: 'Já existe uma transportadora com esse CNPJ.',
      campos: [
        { nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true },
        { nome: 'cnpj', rotulo: 'CNPJ', tipo: 'cnpj', dica: '00.000.000/0000-00' },
        { nome: 'frota_propria', rotulo: 'É a frota própria da empresa', tipo: 'checkbox' },
      ],
      linha: (r) => ({
        titulo: String(r.nome),
        detalhes: [formatarCnpj(r.cnpj as string | null), r.frota_propria ? 'Frota própria' : 'Terceira'],
      }),
    },
  },
  {
    chave: 'motoristas', rotulo: 'Motoristas',
    config: {
      tabela: 'motoristas', singular: 'Motorista', ordem: 'nome', campoAtivo: 'ativo',
      // sem "cpf": o banco só libera a versão mascarada (LGPD)
      colunas: 'id, nome, cpf_mascara, telefone, transportadora_id, ativo, transportadoras(nome)',
      duplicado: 'Já existe um motorista com esse CPF.',
      campos: [
        { nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true },
        { nome: 'cpf', rotulo: 'CPF', tipo: 'cpf', dica: '000.000.000-00' },
        { nome: 'telefone', rotulo: 'Celular (WhatsApp)', tipo: 'telefone', dica: '(00) 00000-0000' },
        { nome: 'transportadora_id', rotulo: 'Transportadora', tipo: 'transportadora' },
      ],
      linha: (r) => ({
        titulo: String(r.nome),
        detalhes: [nomeTransp(r), (r.cpf_mascara as string | null) ?? '', formatarTelefone(r.telefone as string | null)],
      }),
    },
  },
  {
    chave: 'veiculos', rotulo: 'Veículos',
    config: {
      tabela: 'veiculos', singular: 'Veículo', ordem: 'placa', campoAtivo: 'ativo',
      colunas: 'id, placa, tipo, transportadora_id, ativo, transportadoras(nome)',
      duplicado: 'Já existe um veículo com essa placa.',
      campos: [
        { nome: 'placa', rotulo: 'Placa', tipo: 'placa', obrigatorio: true, dica: 'ABC1D23' },
        { nome: 'tipo', rotulo: 'Tipo', tipo: 'texto', dica: 'Truck, carreta, VUC, toco...' },
        { nome: 'transportadora_id', rotulo: 'Transportadora', tipo: 'transportadora' },
      ],
      linha: (r) => ({
        titulo: formatarPlaca(r.placa as string),
        detalhes: [(r.tipo as string | null) ?? '', nomeTransp(r)],
      }),
    },
  },
  {
    chave: 'docas', rotulo: 'Docas',
    config: {
      tabela: 'docas', singular: 'Doca', ordem: 'nome', campoAtivo: 'ativa',
      colunas: 'id, nome, ativa',
      duplicado: 'Já existe uma doca com esse nome.',
      campos: [{ nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, dica: 'Doca 3' }],
      linha: (r) => ({ titulo: String(r.nome), detalhes: [] }),
    },
  },
]

export default function Cadastros() {
  const { perfil } = useAuth()
  const [aba, setAba] = useState(CONFIGS[0].chave)
  const atual = CONFIGS.find((c) => c.chave === aba)
  // Aba "Usuários" só para o admin
  const abas = [...CONFIGS.map((c) => ({ chave: c.chave, rotulo: c.rotulo })),
    ...(perfil?.papel === 'admin'
      ? [{ chave: 'usuarios', rotulo: 'Usuários' }, { chave: 'configuracoes', rotulo: 'Configurações' }]
      : [])]
  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-xl font-bold">Cadastros</h1>
      <div className="flex gap-1 border-b border-slate-300">
        {abas.map((c) => (
          <button key={c.chave} onClick={() => setAba(c.chave)}
            className={`px-4 py-2 text-sm -mb-px border-b-2 ${aba === c.chave ? 'border-primary font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
            {c.rotulo}
          </button>
        ))}
      </div>
      {/* key: ao trocar de aba o componente recomeça do zero */}
      {aba === 'usuarios' && perfil?.papel === 'admin' ? <Usuarios />
        : aba === 'configuracoes' && perfil?.papel === 'admin' ? <Configuracoes />
        : atual && <TabelaCadastro key={atual.chave} config={atual.config} />}
    </div>
  )
}
