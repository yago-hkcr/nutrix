# NUTRIX — Plataforma Inteligente de Nutrição Esportiva

> **"Your body. Your performance."**
> Sistema full-stack real de nutrição esportiva: Next.js 15 + TypeScript + Tailwind CSS, banco SQL relacional persistente, autenticação segura, motor matemático independente de IA, banco mundial de alimentos (TACO, TBCA via CSV oficial, USDA e Open Food Facts), Scanner de refeições por visão computacional, Assistente Nutricional contextual, gerador de dietas, substituições equivalentes, lista de compras, dashboard de performance e painel administrativo.

---

## 1. Custo Total: R$ 0 (Sem cartão de crédito e sem APIs pagas)

Esta arquitetura foi projetada para funcionar **integralmente sem custo**:

- **Framework e servidor:** Next.js (open source MIT) — frontend e 42 rotas REST (67 handlers HTTP) de backend na mesma aplicação.
- **Banco de dados:** SQLite relacional persistente (`data/nutrix.db`) executado nativamente via `node:sqlite` do Node 22 — com 28 tabelas, chaves estrangeiras, transações `BEGIN IMMEDIATE`, índices e `PRAGMA foreign_keys = ON`.
  - *Por que SQLite em vez de Supabase na nuvem?* O pool do ambiente em nuvem integrado do WorkBuddy estava temporariamente esgotado no momento da ativação e criar um projeto Supabase externo exigiria cadastro, chaves e configuração manual. O backend SQL local roda imediatamente, tem custo zero e não exige conta externa. Todas as consultas são isoladas por usuário no servidor (`WHERE owner_id = ?` / `user_id = ?`) com controle de papel `admin`/`user`.
  - **Migração futura opcional para Supabase Free:** incluímos `supabase/schema.sql` com todas as tabelas em sintaxe PostgreSQL e políticas RLS reais (`auth.uid()`), caso você opte por migrar depois.
- **Alimentos brasileiros:** TACO (seed embutido + importação de CSV oficial), TBCA (importação de planilha oficial CSV), **rótulos de fabricantes** (seed curado com 238 industrializados e fast food populares no Brasil: energéticos, refrigerantes, salgadinhos, biscoitos, chocolates, sorvetes, pizzas, embutidos, molhos, suplementos e bebidas alcoólicas), Open Food Facts (API aberta gratuita, sem chave) e USDA (com `DEMO_KEY` embutida ou chave gratuita).

---

## 2. Como executar localmente (Windows / macOS / Linux)

Requisito: **Node.js 22+** (recomendado v22.23+ pelo uso do módulo nativo `node:sqlite`).

```bash
# 1. Instalar dependências
npm install

# 2. Modo desenvolvimento (http://localhost:3000)
npm run dev

# OU modo produção:
npm run build
npm start
```

Sem variáveis do Turso, o banco local `data/nutrix.db` é criado e populado automaticamente no primeiro acesso (tabelas, fontes e catálogo verificado TACO/USDA/rótulos). Em produção, o NUTRIX usa o Turso/libSQL quando `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN` estão definidos (seção 8.1). Nenhum dado fictício de usuário é pré-inserido.

### Primeiro acesso e papel de Administrador

1. Abra `http://localhost:3000` e clique em **Criar conta**.
2. Informe nome, e-mail, senha (mín. 8 caracteres) e aceite os Termos LGPD.
3. **O primeiro usuário cadastrado recebe automaticamente o papel `admin`**, permitindo acessar o **Painel Admin**.
4. Para garantir que um e-mail específico seja sempre administrador, defina em `.env.local`:
   ```env
   ADMIN_EMAILS=seuemail@exemplo.com
   ```
5. Complete o Onboarding em 6 etapas para calcular suas metas científicas.

---

## 3. Configuração das Integrações e Credenciais (100% Gratuitas)

Crie o arquivo `.env.local` na raiz copiando `.env.example`. **Todas as chaves privadas ficam exclusivamente no servidor** (`process.env`) — nenhuma variável usa prefixo `NEXT_PUBLIC_`.

```bash
# Windows (PowerShell)
Copy-Item .env.example .env.local
# Linux / macOS
cp .env.example .env.local
```

Após editar `.env.local`, **reinicie o servidor** (`Ctrl+C` e `npm run dev` ou `npm start`).

### 3.1 Open Food Facts — Grátis e sem chave (já funciona)

- **Função:** busca textual de produtos industrializados de todo o mundo e consulta por código de barras EAN/UPC.
- **URL oficial:** `https://world.openfoodfacts.org/api/v2/...`
- **Autenticação:** nenhuma. Enviamos o cabeçalho `User-Agent` identificando a aplicação conforme diretrizes oficiais.
- **Precisão:** apenas `nutriments` declarados são usados (ignoramos `nutriments_estimated` calculados pela plataforma). Sódio convertido de `g` para `mg` e sal convertido em equivalente de sódio (×400). Produtos sem calorias declaradas não poluem o gerador de dietas.
- **Licença:** Open Database License (ODbL), atribuição preservada em `reference_label`.

### 3.2 USDA FoodData Central — Grátis (`DEMO_KEY` embutida)

- **Função:** alimentos genéricos (`Foundation` e `SR Legacy`) com micronutrientes (cálcio, ferro, vitamina C etc.) e tradução automática de termos PT-BR → EN.
- **Sem configuração extra:** usa a chave pública oficial `DEMO_KEY` (`30 req/hora por IP`). Por isso o app faz **cache persistente em banco** (`api_cache`) e retry com backoff em `429`, nunca quebrando a experiência quando a cota pública se esgota.
- **Para mais cota gratuita (~1.000 req/hora, sem cartão):**
  1. Gere sua chave grátis em **https://fdc.nal.usda.gov/api-key-signup.html** (leva 1 minuto).
  2. Coloque em `.env.local`:
     ```env
     USDA_API_KEY=sua_chave_gratuita_aqui
     ```
  3. Reinicie o servidor.
- **Licença:** domínio público do governo dos EUA (U.S. Public Domain).

### 3.3 TACO (NEPA/UNICAMP), rótulos de fabricantes, genéricos PT-BR e TBCA (USP)

- **Catálogo 100% em português (`src/lib/db/seed-br-generic.ts` + `food-search.ts`):** peixes e cortes genéricos com valores USDA SR Legacy traduzidos (sardinha em conserva, bacalhau, truta, linguado, arenque, pescada…). A busca entende termos genéricos por categoria/tag — `peixe`, `carne`, `frango`, `fruta`, `verdura`, `salada`, `doce`, `biscoito`, `refrigerante`, `energetico`, `cerveja`, `lanche`, `pizza`, `queijo`, `suco`, `whey` etc. — devolvendo todos os alimentos correspondentes. Resultados externos da Open Food Facts são filtrados para o mercado brasileiro (`countries=Brazil&lc=pt`) e os da USDA têm o nome traduzido para PT-BR (nome original mantido em `international_name`).

- **Rótulos de fabricantes (`src/lib/db/seed-branded.ts`, fonte `LABEL`):** catálogo curado com informação nutricional por 100 g/ml transcrita dos rótulos oficiais — energéticos (Red Bull, Monster, TNT, Baly, Fusion, Adrenaline, Burn, Vibe), refrigerantes (Coca-Cola, Pepsi, Guaraná Antarctica, Fanta, Sprite, Schweppes, Dolly…), salgadinhos (Doritos, Ruffles, Cheetos, Fandangos, Pringles, Lay\x27s, Baconzitos…), biscoitos, chocolates, fast food (Big Mac, Whopper, McNuggets, pizzas, coxinha, pastel, pão de queijo), laticínios industrializados, embutidos, molhos, suplementos, cervejas e sorvetes. Itens levam a tag `industrializado`: aparecem na busca, no diário e no scanner, mas ficam **fora do gerador automático de dietas** (o plano usa apenas alimentos naturais).

- **TACO:** 23 alimentos brasileiros verificados já vêm no seed com `prep_state` exato (ex: arroz branco **cozido** 128 kcal/100g, arroz branco cru 365 kcal/100g USDA). Para importar milhares de linhas adicionais, baixe a tabela em **https://www.nepa.unicamp.br/taco/**, exporte como CSV e use **Painel Admin → APIs & Sincronização → Importar CSV**.
- **TBCA:** **A TBCA não oferece API REST pública oficial gratuita.** Não simulamos essa API nem inventamos valores atribuídos à TBCA. Em vez disso, integramos via **importador real de CSV** das planilhas oficiais baixadas em **https://www.tbca.net.br/**:
  1. Acesse o portal TBCA oficial e baixe a planilha desejada.
  2. Salve/exporte como CSV (separador `,` ou `;`, decimal com vírgula ou ponto).
  3. No NUTRIX, vá em **Admin → APIs & Sincronização**, selecione fonte `TBCA` e envie o arquivo `.csv`.
  4. O sistema detecta automaticamente colunas (Nome, Energia kcal, Proteína, Carboidrato, Gordura/Lipídios, Fibra, Sódio) e identifica `Cru` / `Cozido` / `Assado` / `Frito`.

### 3.4 Inteligência Artificial (Scanner Visual + Assistente) — 3 opções 100% gratuitas

Sem nenhuma chave configurada, **tudo funciona exceto o Scanner por foto e o Assistente de chat**, que exibem honestamente o status "IA não configurada" (HTTP 503) com instruções passo a passo — **nunca simulamos resultados de IA**.

Escolha **UMA** das três opções gratuitas abaixo:

#### Opção A — Google Gemini Free Tier (Recomendada, mais simples)
1. Acesse **https://aistudio.google.com/app/apikey** com sua conta Google.
2. Clique em **Create API key** e copie a chave. **É grátis e não pede cartão de crédito.**
3. Em `.env.local`:
   ```env
   GEMINI_API_KEY=sua_chave_do_google_ai_studio
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
   (Há fallback automático para `gemini-flash-lite-latest` e, se o Google aposentar um modelo — HTTP 404 —, o NUTRIX lê o substituto recomendado pela própria API e o adiciona à fila de tentativas.)
4. Reinicie o servidor. Em `Scanner` e `Assistente IA`, o indicador ficará verde com a mensagem **"Recursos de IA ativos."** — o provedor e o modelo não são expostos na interface.

#### Opção B — Groq Cloud Free Tier (Rápido, modelos Llama 4 Scout + Llama 3.3)
1. Acesse **https://console.groq.com/keys** e crie uma chave gratuita (sem cartão).
2. Em `.env.local`:
   ```env
   GROQ_API_KEY=sua_chave_groq_gsk_...
   GROQ_VISION_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
   GROQ_CHAT_MODEL=llama-3.3-70b-versatile
   ```
3. Reinicie o servidor.

#### Opção C — Ollama Local (100% ilimitado na sua máquina, sem chave)
1. Baixe e instale em **https://ollama.com/download**.
2. No terminal, baixe o modelo de visão: `ollama pull llama3.2-vision` e o de texto: `ollama pull llama3.2`.
3. Em `.env.local`:
   ```env
   OLLAMA_BASE_URL=http://localhost:11434
   OLLAMA_VISION_MODEL=llama3.2-vision
   OLLAMA_CHAT_MODEL=llama3.2
   ```
4. Reinicie o servidor (mantenha o Ollama aberto rodando).

---

## 4. Motor Nutricional Determinístico (`src/lib/nutrition/engine.ts`)

Independente de IA — possui fórmulas documentadas, validação de entrada, testes unitários e explicações ao usuário:

- **TMB:**
  - *Mifflin-St Jeor (1990):* homens `10P + 6,25A − 5I + 5`; mulheres `10P + 6,25A − 5I − 161`.
  - *Cunningham (1980):* `500 + 22 × MLG`, usada apenas quando há massa livre de gordura confiável (`body_fat_pct` informado ou massa magra informada) e o valor é fisiologicamente plausível (`0,7x` a `1,4x` Mifflin).
- **TDEE sem dupla contagem:** `TMB × PAL_estilo_de_vida (1,2–1,6) + Gasto_Exercício_LÍQUIDO`, onde o exercício usa equação MET do ACSM descontando 1 MET de repouso (evitando contar metabolismo basal durante o treino duas vezes).
- **8 objetivos com estratégias distintas:** Hipertrofia (+10%), Ganho de massa muscular (+12%), Emagrecimento (−16%), Definição (−14%), Manutenção (0%), Resistência (+5% e carboidratos ≥5 g/kg), Performance (+6%) e Recomposição (−5% e proteína 2,2 g/kg).
- **Proteções científicas e clínicas:**
  - Piso calórico seguro por sexo/basal; nunca aplica déficits extremos.
  - **Disponibilidade energética (EA):** quando massa magra é conhecida, calcula `(Meta_kcal − Exercício_kcal) / MLG` e corrige metas que levariam a EA `< 30 kcal/kg FFM/dia` (risco RED-S).
  - **Bloqueio clínico (`prescriptionAllowed = false`):** menor de 18 anos, gestação/amamentação e histórico de transtorno alimentar bloqueiam prescrição de déficit e geração automática de dieta, orientando avaliação profissional.
  - **Nenhum dado corporal inventado:** se `% gordura` é omitido, massa magra fica `null` e EA não é calculada (aparece como "Não informado").
- **Consistência matemática:** macros calculados com fatores 4/4/9 kcal, soma exata dos gramas por refeição igual ao total diário (método dos maiores restos) e percentuais somando 100%.

---

## 5. Segurança e LGPD

- **Senhas:** hash `crypto.scryptSync` com salt aleatório de 128 bits e comparação `timingSafeEqual`.
- **Sessões:** tokens de 256 bits; apenas o hash SHA-256 é salvo na tabela `auth_sessions`. Cookie `HttpOnly`, `SameSite=Lax`, `Secure` automático em HTTPS, expiração de 30 dias.
- **Proteção CSRF:** validação de cabeçalho `Origin` contra `Host` em todas as requisições mutantes (`POST`/`PUT`/`PATCH`/`DELETE`).
- **SQL Injection:** todas as queries usam prepared statements com placeholders `?` (`params()` normaliza `boolean → 1/0`, `undefined → null`).
- **Isolamento por usuário:** toda consulta e mutação em dados privados filtra pelo `owner_id`/`user_id` da sessão autenticada no servidor. Testado: usuário B recebe `404` ao tentar editar diário, itens ou acessar fotos de A.
- **RBAC Admin:** todas as rotas `/api/admin/*` chamam `requireAdmin` verificando `role === 'admin'` no banco (usuário comum recebe `403`).
- **Upload de imagens:** validação de tipo e assinatura binária real (magic bytes JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF...WEBP`), limite de tamanho e fotos salvas como BLOB privado acessível apenas pelo dono.
- **Rate limiting:** limites por IP e por usuário em login, registro, scanner, busca de códigos e chat de IA.
- **LGPD (Art. 18):** consentimento obrigatório no cadastro; exportação completa em JSON (`Perfil → Exportar dados`); exclusão permanente da conta e dados pessoais via cascata SQL (`Perfil → Excluir minha conta`, exigindo senha + digitar `EXCLUIR`).

---

## 6. Testes Automatizados

```bash
# 1. Testes unitários (Vitest) — 93 testes
npm test

# 2. Checagem estática TypeScript
npm run typecheck

# 3. Testes ponta a ponta contra o servidor em execução — 47 verificações
# (com o servidor rodando em localhost:3000 em outro terminal; quando a IA já está
# configurada, a verificação "503 sem chave" é pulada de propósito e o total exibido é 46 PASS + 1 SKIP)
npm run verify:e2e

# 4. Auditoria automatizada de enquadramento mobile — 31 verificações
# (Edge/Chrome headless via playwright-core em 390x844, 360x740 e 320x568; falha se
# qualquer elemento estourar a largura da tela ou se a barra inferior cobrir conteúdo)
npm run verify:mobile

# 5. Smoke test de interface no navegador — 15 verificações
# (landing → modal de cadastro → bloqueio sem LGPD → onboarding → dashboard → logout → login pelo modal → modal mobile)
npm run verify:ui

# 6. Regressão funcional no navegador — 28 verificações
# (diário com seletor de alimento aninhado em camadas corretas, gerar plano, receitas com ingredientes,
#  lista de compras, peso, água, treino, busca de alimentos com detalhes, calculadora nutricional e salvar perfil)
npm run verify:flows

# 7. Auditoria visual (capturas de tela de todas as páginas em desktop e mobile, com dados reais)
npm run audit:visual
```

### Identidade visual (Design System v2)

- **Marca:** símbolo monograma "N" em gradiente lima (`src/components/brand.tsx` → `NutrixMark` / `NutrixLogo`), ícones PWA regenerados a partir de `public/icons/icon.svg` (`npm run icons`).
- **Landing profissional:** navbar fixa em vidro, hero com prévia real do produto, faixa de fontes, bento de 7 recursos, como funciona em 3 passos, bloco de ciência, segurança/LGPD, FAQ expansível, CTA final, rodapé e **modal de autenticação** (cadastro/login) com foco em acessibilidade.
- **Tokens:** fundo `#060809` com halos radiais discretos, superfícies em camadas, bordas de 7% de branco, acento `#D6FF3F`, raio de cartão 18 px, sombras internas de 1 px, grade técnica no hero, grão sutil e respeito a `prefers-reduced-motion`.
- **Componentes:** `Button` (primário em gradiente com brilho), `Card` interativo, `Badge`, `Input`, `Modal` (folha no mobile, escala no desktop), `StatCard`, `EmptyState`, `Toast` com barra de acento e `RingProgress` (anel SVG do resumo diário).
- **Camadas de modal:** `Modal` é renderizado em portal no `body` e usa uma pilha global — cada modal aberto sobe uma camada acima do anterior, então seletores aninhados (ex.: "Buscar e adicionar alimento" dentro de "Registrar refeição", ou ingrediente dentro de "Criar receita") aparecem sempre na frente, e `Esc` fecha apenas o modal do topo.
- **App shell:** sidebar com indicador ativo luminoso e cartão de perfil, topbar em vidro com breadcrumb, barra inferior mobile com botão central de scanner em destaque.

Cobertura dos testes unitários: Mifflin-St Jeor, Cunningham, TDEE sem dupla contagem, 8 objetivos, pisos calóricos, proteção de menores/gestantes/TA, RED-S (baixa disponibilidade energética), hidratação contextual, distribuição por refeição, conversões de unidades, substituições com alérgenos, gerador vegano/semanal, cálculo de receitas, parser JSON do Scanner, matching com banco real, critério anti-falso-positivo no enriquecimento externo (Open Food Facts), itens TACO de pratos brasileiros (ovo frito, bife grelhado, chips, palito, azeitonas, rúcula, mozarela, couve refogada, milho verde), tolerância a erros e sinônimos (`aipim` → `mandioca`), separação cru/cozido, magic bytes de imagem e hash scrypt.

Cobertura do E2E (`scripts/e2e-verify.mjs`): sobe usuários reais via HTTP, testa bloqueio 401/403, onboarding e regras clínicas, privacidade entre contas, duplicidade de alimentos, cálculo server-side de calorias, plano semanal, substituição com recálculo, lista de compras persistente, aplicação no diário, **código de barras real na Open Food Facts** com cache local, busca OFF e USDA (com tratamento real de 429), água, treinos, receitas, segurança de fotos entre usuários, LGPD export/delete e métricas admin. Os usuários criados no E2E são excluídos ao final via endpoint LGPD.

Cobertura da auditoria mobile (`scripts/mobile-audit.mjs`): landing, onboarding e as 9 páginas autenticadas em três viewports (iPhone 14, Android compacto e tela de 320 px), verificando estouro horizontal por elemento (ignorando apenas contêineres com rolagem horizontal intencional como abas e tabelas), visibilidade da barra inferior e folga do conteúdo para não ficar encoberto por ela. Gera capturas de tela em `.tmp-work/mobile-audit/` e remove o usuário de teste via LGPD ao final.

### Enquadramento mobile (automático)

- `viewportFit: 'cover'` + utilitários de safe-area (`.pt-safe`, `.pb-safe`, `.pb-safe-nav`) para notch e barra de gestos.
- `min-h-screen`/`h-screen` passam a usar `100dvh` quando suportado (barra de endereço dinâmica do iOS/Android).
- `overflow-x: clip` em `html/body`, mídia com `max-width: 100%`, inputs com 16 px em telas touch (evita zoom automático do iOS) e `.break-anywhere` para e-mails/textos longos.
- Barra inferior fixa com alvos de toque de 48 px e `padding-bottom` do conteúdo calculado para nunca cobrir o fim da página.

---

## 8. Publicação na Render (plano gratuito, sem cartão)

**Instância publicada:** https://nutrix-osi7.onrender.com (Web Service , plano free, Oregon) · Repositório: https://github.com/yago-hkcr/nutrix

O projeto inclui `render.yaml` (Blueprint) e `.node-version` (Node 22) prontos. O `next start` lê automaticamente a porta `PORT` injetada pela Render.

1. Envie o repositório para o GitHub (branch `main`).
2. Na Render: **New → Blueprint** e selecione o repositório (ou acesse `https://render.com/deploy?repo=https://github.com/<usuario>/<repo>`).
3. A Render lê o `render.yaml` e cria o Web Service `nutrix` no plano **free** com:
   - Build: `npm ci && npm run build` · Start: `npm start` · Health check: `/api/health`
   - `NODE_VERSION=22`, `APP_TIMEZONE=America/Sao_Paulo`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `USDA_API_KEY=DEMO_KEY`, `SESSION_SECRET` gerada automaticamente.
4. Quando solicitado, preencha `GEMINI_API_KEY` com sua chave gratuita do Google AI Studio (fica só no painel da Render; `sync: false` no blueprint).
5. Após o deploy, o primeiro usuário cadastrado no site recebe o papel `admin` automaticamente.

**Limitação importante do plano free da Render:** o disco é efêmero. O banco SQLite (`data/nutrix.db`) é recriado do zero a cada deploy/restart e quando o serviço hiberna por inatividade (spin-down após ~15 min sem acesso; a primeira requisição seguinte pode levar ~1 min para acordar). Para dados persistentes **de graça**, use o banco Turso/libSQL descrito na seção 8.1. Para testar a auditoria mobile contra o site publicado: `E2E_BASE_URL=https://<seu-app>.onrender.com npm run verify:mobile`.

---

## 8.1 Banco de dados gratuito e persistente (Turso / libSQL)

O NUTRIX tem **dois drivers** na mesma camada de dados (`src/lib/db/driver.ts` + `client.ts`), com API assíncrona única usada por todas as rotas:

| Driver | Quando é usado | Onde os dados ficam |
|---|---|---|
| SQLite local (`node:sqlite`) | padrão (dev, testes, sem variáveis) | `data/nutrix.db` no disco da máquina/servidor |
| **Turso / libSQL remoto** (`@libsql/client`) | quando `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` estão definidos | nuvem do Turso (plano free, sem cartão) |

### Por que Turso
- **Grátis e sem cartão** (plano free com espaço generoso para este app).
- **Mesmo dialeto SQL** do SQLite: esquema, consultas, `INSERT OR IGNORE`, `ON CONFLICT`, `datetime('now')`, chaves estrangeiras em cascata — nada muda no restante do código.
- **Persistência real** entre deploys, reinícios e spin-downs da Render.

### Como ativar (5 minutos)
1. Crie uma conta gratuita em https://turso.tech (login com GitHub).
2. Crie um banco chamado `nutrix` no painel (ou `turso db create nutrix` pela CLI).
3. Copie a **Database URL** (`libsql://nutrix-<seu-usuario>.turso.io`) e gere um **token** de leitura/escrita (botão *Create Token* no painel ou `turso db tokens create nutrix`).
4. Defina as duas variáveis:
   - local: no `.env.local` (`TURSO_DATABASE_URL=...` e `TURSO_AUTH_TOKEN=...`)
   - Render: **Environment → Add Environment Variable** com os mesmos nomes (o `render.yaml` já as declara com `sync: false`).
5. Reinicie/deploy. No primeiro acesso ao banco vazio o NUTRIX cria sozinho as **28 tabelas**, as 6 fontes de dados e sincroniza o **catálogo verificado TACO/USDA/rótulos** em lote (idempotente). O `/api/health` continua respondendo `database: connected`.

> **Sem** as variáveis, o app continua funcionando normalmente com o SQLite local — só que na Render os dados continuam efêmeros. Em desenvolvimento local nada precisa mudar.

---

## 8.2 Banco local-first e sincronização (para não depender de um único banco central)

Nenhum banco centralizado é infinito: qualquer plano gratuito tem limite de armazenamento ou de operações. Para reduzir esse risco, o NUTRIX ganhou uma camada **local-first** (`src/lib/local-db/`) e uma API de sincronização (`/api/sync`, `src/lib/server/sync-service.ts`):

| Camada | Onde fica | Papel |
|---|---|---|
| Banco local (`LocalFirstDb`) | IndexedDB no navegador/WebView do aparelho; adaptador em memória nos testes | Fonte principal do dado do usuário: escrita e leitura imediatas, inclusive offline |
| Outbox local | Mesmo banco do aparelho | Fila de alterações pendentes com retry exponencial e agrupamento por registro |
| Sync Hub (`/api/sync`) | Servidor (SQLite local ou Turso) | Guarda apenas o estado atual versionado de cada documento (`sync_records`), com conflito por `baseVersion` e tombstones (`sync_devices` registra dispositivos) |
| Snapshot JSON | Exportação do próprio usuário | Backup portátil para restaurar em outro aparelho ou guardar onde quiser |

- **Escrita:** `put(collection, id, data)` e `delete(collection, id)` salvam no aparelho e enfileiram a alteração. `sync()` envia até 100 alterações por lote e depois baixa apenas o que mudou desde o cursor local.
- **Conflitos:** se outro dispositivo alterou o mesmo registro, o servidor devolve `conflict` com a versão atual; a edição local é preservada e `resolveConflict(..., 'server' | 'local')` decide qual versão vence.
- **Crescimento:** o servidor não guarda histórico completo de edições, apenas o estado atual de cada documento; o histórico e o volume principal ficam distribuídos nos dispositivos dos usuários. O modelo é adequado para migrar o diário, perfil, plano e fotos para o aparelho e manter o servidor apenas como sincronização/backup opcional.
- **Integrado no app (diário e hidratação):** `apiFetch` intercepta `/api/diary*` e `/api/water*` e atende pelo IndexedDB quando há usuário ativo; as telas existentes (diário, dashboard, scanner, plano) continuam iguais. Na primeira abertura, `/api/sync/bootstrap` hidrata os dados antigos como registros limpos; ao criar/editar/excluir, o dado é salvo no aparelho, entra na outbox e o badge no topo sincroniza automaticamente (inclusive ao voltar a rede). O Sync Hub espelha as alterações nas tabelas relacionais (`sync-mirror.ts`), então dashboard, IA e APIs antigas continuam enxergando tudo.
- **Ainda no servidor:** plano alimentar, scanner, assistente IA, evolução corporal/treinos, perfil/metas, admin e catálogo de alimentos continuam usando as rotas relacionais. Fotos ainda usam o fluxo antigo com BLOB no banco central.
- **Limite honesto:** “quase infinito” significa armazenamento distribuído no dispositivo dos usuários e crescimento central proporcional ao estado ativo, não espaço infinito gratuito em nuvem. Fotos e arquivos grandes devem ficar no aparelho ou em armazenamento de objetos, nunca como BLOB no banco central.

---

## 9. App Android instalável (APK) e PWA

O NUTRIX pode ser instalado no celular de duas formas, ambas gratuitas:

| Forma | Como instalar | Observação |
|---|---|---|
| **App Android (APK)** | Baixe em **https://github.com/yago-hkcr/nutrix/releases/latest/download/nutrix.apk** (Release `v1.5.0`), permita "instalar de fontes desconhecidas" e abra o arquivo | Android 7.0+ · ~11 MB · ícone adaptativo, splash e tema escuro nativos |
| **PWA** | No site, toque em **Instalar como app** (ou menu do navegador → "Instalar app" / "Adicionar à tela de início") | Funciona também no iPhone (Safari → Compartilhar → Adicionar à Tela de Início) |

**Como o APK funciona (Capacitor 8):** o app nativo (`com.nutrix.app`, projeto em `android/`, config em `capacitor.config.ts`) abre um WebView em tela cheia carregando o NUTRIX publicado em `https://nutrix-osi7.onrender.com` — portanto login, diário, planos e dados no Turso são os mesmos da web, sempre atualizados sem precisar reinstalar o APK. Recursos nativos: ícone adaptativo e splash da marca (`assets/` → `android/app/src/main/res`), splash mantido durante a abertura (cold start) e escondido quando o app monta, **câmera e galeria nativas** no Scanner via `@capacitor/camera` (sem mensagens de permissão de navegador), botão Voltar do Android tratado com `@capacitor/app` (fecha modal → volta no histórico → sai), tema escuro `#060809` com safe areas via `SystemBars` (edge-to-edge do Android 15+) e modo app sem seleção de texto, overscroll ou brilho de toque.

**Permissões e lembretes (app Android):** em **Perfil → Permissões do aplicativo** (cartão visível apenas no app) há o controle de **Câmera**, **Notificações** e **Lembretes diários**, com status ao vivo (Concedida / Negada / Não solicitada), botões *Permitir*, *Ajustes* e *Abrir configurações do app* (via `capacitor-native-settings`). Os lembretes são notificações locais (`@capacitor/local-notifications`, canal `nutrix-lembretes`, alarmes inexatos, funcionam offline): 08h café da manhã, 12h almoço, 16h lanche/água, 19h jantar e 21h fechamento do dia — ligar/desligar persiste em `localStorage`. No Scanner, "Tirar foto" verifica e solicita a permissão de câmera pelo diálogo nativo do Android e, se negada, mostra *Permitir câmera* e *Abrir ajustes do app*. Permissões no manifest: `INTERNET`, `CAMERA`, `POST_NOTIFICATIONS`, `VIBRATE` (+ `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED` e `WAKE_LOCK` mescladas pelo plugin de notificações).

**Catálogo ampliado (a partir da 1.4.0):** `src/lib/db/seed-expanded.ts` adiciona 343 alimentos com dados reais por 100 g (TACO 4ª ed. e USDA FoodData Central) cobrindo as categorias do Catálogo Alimentar de Nutrição Esportiva que ainda faltavam — vegetais (folhas, legumes, cogumelos), frutas (frescas e secas), peixes e frutos do mar, cortes bovinos/suínos/aves, leguminosas e opções veganas (tempeh, edamame, homus, falafel), cereais e farinhas, oleaginosas e sementes, óleos, açúcares e doces, bebidas (sucos, cafés, chás, bebidas vegetais), molhos/temperos e suplementos (caseína, albumina, colágeno, dextrose, creatina etc.). O banco passa a ter **697 alimentos** verificados (sincronizados de forma idempotente a cada boot).

**Calculadora nutricional (`/cadastrar`, a partir da 1.4.0):** página própria no menu (e botão "Cadastrar produto ou receita" em Alimentos) com dois modos: **Produto / rótulo** (informa os valores por 100 g, por porção ou pela embalagem inteira → converte para 100 g/ml, calcula kcal pelos macros 4/4/9 quando ausente, confere a coerência com o rótulo e mostra a tabela ao vivo por 100 g, por porção e % das kcal) e **Receita / ingredientes** (adiciona ingredientes com o seletor — por gramas ou por colher/fatia/unidade — e vê ao vivo o total, por 100 g do peso final e por porção; pode salvar também em Plano → Receitas). Tudo é salvo como alimento personalizado do usuário e já aparece na busca, no diário, no plano e no scanner. Na opção de salvar também em Plano → Receitas, o alimento personalizado e a receita são gravados na mesma transação no servidor: se uma parte falhar, ambas são revertidas. Lógica pura testada em `src/lib/nutrition/calculator.ts` + `tests/calculator.test.ts`.

**Porções caseiras (a partir da 1.3.1):** todo campo de quantidade usa o componente `PortionQuantity` (`src/components/portion-quantity.tsx`) com o módulo puro `src/lib/nutrition/portions.ts`: é possível informar o alimento por **gramas** ou por **medida caseira** (colher de sopa, colher de chá, fatia, unidade, copo, xícara, escumadeira, dose, punhado…). Rótulos como "1 colher de sopa cheia" (25 g) ou "3 biscoitos (30 g)" são interpretados em unidade + gramas por unidade (25 g e 10 g), então "2 colheres" = 50 g; quando o alimento não tem porções no banco, o app deduz do `serving_label` ou de medidas típicas da categoria. Medidas típicas inferidas (sem porção no banco nem no rótulo) são exibidas com **≈** e o aviso **"Medida típica estimada"**, para não serem confundidas com dados exatos. Aplicado no seletor de alimentos, edição inline do diário e do plano, ingredientes de receitas, componentes e código de barras do scanner e registro rápido de alimentos.

**Atualização automática (a partir da 1.2.2, silenciosa desde a 1.3.0):** o APK inclui o plugin nativo local `AppUpdater` (`android/app/src/main/java/com/nutrix/app/AppUpdaterPlugin.java`, registrado no `MainActivity`) e, no site, `src/lib/client/updater.ts` + `src/components/app-updater.tsx`. Ao abrir o app (e ao voltar para ele), o NUTRIX consulta `https://api.github.com/repos/yago-hkcr/nutrix/releases/latest` (cache de 3 h), compara a tag com a versão instalada, baixa o `nutrix.apk` para o cache e abre o instalador do Android via FileProvider (`ACTION_VIEW`). A partir da 1.3.0 o app baixa e abre o instalador sozinho, sem botão de "baixar versão nova" no app; o Android exibe apenas a confirmação "Atualizar" — o único toque possível, pois apps fora da Play Store não podem instalar silenciosamente; na primeira vez o sistema também pede para permitir "Instalar apps desconhecidos" para o NUTRIX (permissão `REQUEST_INSTALL_PACKAGES`). O cartão **Perfil → Atualizações do app** mostra a versão instalada, permite verificar na hora e ligar/desligar a atualização automática; o botão "Agora não" adia o aviso por 24 h.

**Como gerar uma nova versão do APK:**

```bash
# 1. (Opcional) regenerar ícone/splash nativos a partir da marca
npm run app:assets        # scripts/generate-app-assets.mjs + capacitor-assets (74 recursos)

# 2. Sincronizar o projeto Android (config + plugins + assets web)
npm run app:sync

# 3. Compilar localmente (requer JDK 21 + Android SDK com API 36)
npm run app:apk           # gera android/app/build/outputs/apk/debug/app-debug.apk
```

O repositório também tem o workflow **`.github/workflows/android-apk.yml`** (GitHub Actions): a cada push que altera `android/`, `capacitor.config.ts`, `package.json` ou `assets/` — ou manualmente em *Actions → Android APK → Run workflow* — ele roda `npm ci`, `npx cap sync android`, `./gradlew assembleRelease` (assinado) e publica o arquivo **`nutrix.apk`** na Release `v1.5.0` (além do artifact do run). O APK publicado na Release é **assinado com chave de release fixa** (guardada nos GitHub Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`; sem esses secrets o workflow cai automaticamente para um build debug). Por usar sempre a mesma chave, as próximas versões instalam por cima da anterior sem precisar desinstalar — o `npm run app:apk` local gera um APK debug (assinatura de depuração, só para testes). Para publicar na Play Store seria necessário gerar um Android App Bundle (.aab) e ter conta de desenvolvedor.

**Abertura rápida (1.5.0):** o APK entra por `/start`, que decide no servidor entre `/dashboard` (sessão válida) e `/` (landing), evitando carregar a landing inteira para quem já está logado. O service worker (`public/sw.js`, cache `nutrix-shell-v2`) guarda o shell das páginas principais e entrega o HTML em cache na hora, revalidando em segundo plano; a sessão também fica em cache local para abrir o app quando a Render está hibernando, com o diário/hidratação funcionando pelo banco local-first. O workflow **`.github/workflows/keepalive.yml`** faz ping em `/api/health` a cada 5 minutos para evitar a hibernação de 15 min do plano free da Render. A primeira abertura após instalar o APK ainda depende da rede; depois disso o shell em cache e o banco local tornam a abertura praticamente imediata.

---

## 7. Estrutura de Pastas

```
src/
  app/
    page.tsx                 # Landing editorial + Login/Cadastro
    onboarding/page.tsx      # Wizard em 6 etapas com prévia científica ao vivo
    (app)/                   # Área autenticada (layout protegido com sidebar e bottom-nav)
      dashboard/             # KPIs, gráficos Recharts, água rápida, regularidade
      diario/                # CRUD refeições/itens por data, porções, foto, gráficos
      plano/                 # Gerador diário/semanal, substituições, compras e receitas
      scanner/               # Câmera real, galeria múltipla, código de barras, busca manual
      alimentos/             # Banco mundial com filtros, OFF, USDA, cadastro e detalhes
      assistente/            # Chat IA com contexto real e histórico persistido
      evolucao/              # Medidas, curvas, metas/histórico, hidratação e treinos
      perfil/                # Configurações, metodologia e direitos LGPD
      cadastrar/             # Calculadora nutricional (produto/rótulo e receita/ingredientes)
      admin/                 # Painel protegido: métricas, APIs, CSV, usuários, IA e duplicados
    api/                     # 42 rotas REST server-side
  components/                # Design system dark premium (ui.tsx, brand.tsx, charts.tsx, shell.tsx, food-picker.tsx, portion-quantity.tsx, local-sync-badge.tsx)
  lib/
    db/                      # DDL de 28 tabelas, seeds TACO/USDA/rótulos (seed-branded.ts), driver duplo SQLite/Turso e repositório
    local-db/                # Banco local-first (IndexedDB/memória), outbox, conflitos, snapshot, roteador /api/diary e /api/water, hidratação e transporte /api/sync
    auth/                    # scrypt e gerenciamento de sessões
    nutrition/               # Motor matemático puro, planner, substituições, receitas, busca
    integrations/            # Clientes USDA, Open Food Facts, IA (Gemini/Groq/Ollama), CSV
    server/                  # Guards CSRF/Auth/RBAC, serviços de diário, perfil e imagem
public/                      # PWA manifest, service worker e ícones
scripts/                     # e2e-verify.mjs (HTTP), mobile-audit.mjs (responsividade real), ui-smoke.mjs (fluxo no navegador), ui-audit.mjs (capturas desktop/mobile), generate-icons.mjs
android/                     # Projeto Android nativo gerado pelo Capacitor (com.nutrix.app)
assets/                      # Ícone e splash de origem (1024/2732 px) usados por capacitor-assets
capacitor.config.ts          # Config do app Android (URL do app, splash, status bar)
.github/workflows/           # android-apk.yml (compila e publica o APK na Release v1.5.0) + keepalive.yml (ping na Render)
render.yaml                  # Blueprint Render (plano free) — Web Service Node + health check
.node-version                # Node 22 (exigido pelo node:sqlite)
supabase/schema.sql          # Script PostgreSQL + RLS opcional para migração futura
```
