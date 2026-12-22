import type { ReactNode } from 'react'

/** Contato do encarregado de dados (DPO). Público: vai para o navegador. */
const CONTATO = (import.meta.env.VITE_CONTATO_PRIVACIDADE as string | undefined)?.trim()

/** Política de privacidade do app do motorista. Pública, sem login. */
export default function Privacidade() {
  return (
    <div className="min-h-screen bg-slate-100 p-4">
      <article className="max-w-2xl mx-auto bg-white rounded-2xl p-6 space-y-5 text-slate-800 leading-relaxed">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold">Política de privacidade — app do motorista</h1>
          <p className="text-sm text-slate-500">Como tratamos seus dados, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>
        </header>

        <Secao titulo="Quem trata os dados">
          A empresa que agendou a sua carga ou descarga (o nome dela aparece no topo do seu link) é a responsável
          pelos dados. Ela usa este sistema para organizar o pátio e comprovar as entregas.
        </Secao>

        <Secao titulo="Quais dados e para quê">
          <ul className="list-disc pl-5 space-y-1">
            <li><b>Placa, horário e status do agendamento</b>: para organizar a fila e chamar você para a doca.</li>
            <li><b>Foto do canhoto</b>, <b>nome de quem recebeu</b> e <b>data e hora</b>: para comprovar que a mercadoria foi entregue.</li>
            <li><b>Localização</b> (só se você marcar a opção, no momento do envio): para confirmar o local da entrega. É opcional, e o canhoto é aceito sem ela.</li>
          </ul>
          <p className="mt-2">Não usamos esses dados para propaganda nem os vendemos.</p>
        </Secao>

        <Secao titulo="Quem tem acesso">
          Só a equipe da empresa que precisa deles: expedição, conferência de canhotos e administração. A portaria
          não vê as fotos dos canhotos. Os dados ficam em servidores de nuvem contratados pela empresa, com acesso
          protegido por senha e separado por empresa.
        </Secao>

        <Secao titulo="Por quanto tempo">
          Pelo tempo necessário para comprovar a entrega e cumprir obrigações legais e fiscais. O link do
          motorista expira sozinho e deixa de funcionar depois da data indicada nele.
        </Secao>

        <Secao titulo="No seu celular">
          Para funcionar sem internet, o app guarda no próprio celular a última informação do agendamento e os
          canhotos que ainda não foram enviados. Depois do envio, a foto sai do celular.
        </Secao>

        <Secao titulo="Seus direitos">
          Você pode pedir para confirmar quais dados temos, corrigir, ou saber com quem foram compartilhados.
          {CONTATO
            ? <> Fale com o encarregado de dados: <b>{CONTATO}</b>.</>
            : <> Fale com a expedição da empresa que agendou a sua carga.</>}
        </Secao>
      </article>
    </div>
  )
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h2 className="text-lg font-semibold">{titulo}</h2>
      <div>{children}</div>
    </section>
  )
}
