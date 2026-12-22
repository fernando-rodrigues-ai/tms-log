# Análises fora do sistema (Streamlit, GoodData...) — acesso somente leitura

O sistema já tem a tela **Indicadores**. Este acesso é para quando você quiser montar análises próprias (ex.: um app Streamlit) com os dados do pátio.

O usuário de banco `bi_leitura` lê **apenas** duas views, já filtradas pela empresa liberada para ele:

| View | O que tem |
|---|---|
| `bi.tempos_patio` | 1 linha por agendamento: dia, transportadora, doca, status, horários de cada etapa e os tempos em minutos (`atraso_chegada_min`, `espera_portaria_min`, `tempo_doca_min`, `tempo_carga_min`, `tempo_total_min`) |
| `bi.canhotos` | 1 linha por nota: status do canhoto, data de envio, `dias_ate_envio` (da saída do veículo até a foto) |

Ele **não enxerga** as tabelas do sistema (nem CPF, nem fotos), não grava nada (`read_only`) e cada consulta para sozinha em 60 s.

## 1. Preparar no Supabase (uma vez)

1. Rodar `supabase/009_indicadores.sql` no **SQL Editor**.
2. Definir a senha no SQL Editor (troque pelo valor real; **não salve a senha em arquivo do projeto nem no Git**):
   ```sql
   alter role bi_leitura password 'uma-senha-forte-aqui';
   ```
3. Botão **Connect** (topo do projeto) → **Connection string** → **Session pooler**. Anote o **host** (ex.: `aws-0-sa-east-1.pooler.supabase.com`), a porta `5432` e o **ref** do projeto (o trecho depois do ponto em `postgres.abcdefghijk`).

> Use o **Session pooler**: a conexão direta (`db.xxx.supabase.co`) só funciona por IPv6.

Dados para qualquer ferramenta:

| Campo | Valor |
|---|---|
| Host | o do Session pooler |
| Porta | `5432` |
| Banco | `postgres` |
| Usuário | `bi_leitura.REF` (com o ponto e o ref) |
| Senha | a do passo 2 |
| SSL | obrigatório (`require`) |

## 2. Streamlit

```bash
pip install streamlit sqlalchemy psycopg2-binary pandas
```

`.streamlit/secrets.toml` (já fica fora do Git no padrão do Streamlit; confira o `.gitignore` do seu projeto):

```toml
[connections.patio]
dialect = "postgresql"
driver = "psycopg2"
host = "aws-0-sa-east-1.pooler.supabase.com"
port = 5432
database = "postgres"
username = "bi_leitura.SEU-REF"
password = "a-senha-definida"
query = { sslmode = "require" }
```

`app.py`:

```python
import datetime as dt
import streamlit as st

conn = st.connection("patio", type="sql")

desde = st.date_input("Desde", dt.date.today() - dt.timedelta(days=30))
df = conn.query(
    "select * from bi.tempos_patio where dia >= :desde",
    params={"desde": desde},
    ttl=600,  # guarda o resultado por 10 min
)

atendidos = df[df.status == "liberado"]
c1, c2, c3 = st.columns(3)
c1.metric("Atendidos", len(atendidos))
c2.metric("Espera média (min)", round(df.espera_portaria_min.mean() or 0))
c3.metric("Tempo total médio (min)", round(df.tempo_total_min.mean() or 0))

st.bar_chart(atendidos.groupby("dia").size(), y_label="Veículos atendidos")
st.dataframe(
    df.groupby("transportadora")[["espera_portaria_min", "tempo_total_min"]].mean().round(0)
)
```

Regras iguais às da tela Indicadores: **pontual** = `atraso_chegada_min <= 15`; **canhoto no prazo** = `dias_ate_envio <= N` (N escolhido por vocês).

## 3. GoodData (TOTVS)

Se um dia quiserem os indicadores do pátio no GoodData, a conexão é a mesma: fonte de dados **PostgreSQL** com os dados da tabela acima. Se a conexão de fontes externas é liberada no contrato de vocês, quem confirma é a TOTVS.

## Problemas comuns

| Mensagem | O que fazer |
|---|---|
| `password authentication failed` | Usuário **com o ref** (`bi_leitura.REF`) e a senha do passo 2 |
| Views vazias | Empresa não liberada: `insert into bi.acessos values ('bi_leitura', 'ID-DA-EMPRESA');` |
| `permission denied for schema public` | Esperado: esse usuário só lê o schema `bi` |

## Outra empresa no futuro

Cada empresa deve ter **seu próprio usuário**:

```sql
create role bi_empresa_x login noinherit;
alter role bi_empresa_x set default_transaction_read_only = on;
grant usage on schema bi to bi_empresa_x;
grant select on bi.tempos_patio, bi.canhotos to bi_empresa_x;
insert into bi.acessos values ('bi_empresa_x', 'ID-DA-EMPRESA-X');
alter role bi_empresa_x password '...';
```
