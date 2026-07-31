# AI Agent com Langfuse Tracing (community node local)

Este pacote parte do mesmo padrão do **AI Agent** nativo do n8n (`n8n-nodes-langchain.agent`,
Tools Agent) e adiciona uma camada de observabilidade enviando os traces de execução
(reasoning, chamadas de tool, tokens, output final) para uma instância do **Langfuse**
(cloud ou self-hosted).

## O que você precisa ter instalado

- Node.js 18+ e npm
- n8n rodando localmente (você já tem isso)
- Uma instância do Langfuse acessível (self-hosted via Docker, ou Langfuse Cloud) com
  `publicKey` e `secretKey` de um projeto

> Se você ainda não tem o Langfuse rodando, o jeito mais rápido é:
> `git clone https://github.com/langfuse/langfuse.git && cd langfuse && docker compose up -d`
> (sobe em `http://localhost:3000`)

## 1. Instalar dependências e compilar

```bash
cd n8n-nodes-ai-agent-langfuse
npm install
npm run build
```

Isso gera a pasta `dist/` com o JS compilado, que é o que o n8n realmente carrega.

## 2. Instalar o node no seu n8n local

### Opção A — pasta de custom nodes (mais simples)

```bash
mkdir -p ~/.n8n/custom
cd ~/.n8n/custom
npm init -y   # só se essa pasta ainda não tiver package.json
npm install /caminho/absoluto/para/n8n-nodes-ai-agent-langfuse
```

Depois exporte a variável de ambiente (ou já deixe no seu `.env` / systemd unit):

```bash
export N8N_CUSTOM_EXTENSIONS="$HOME/.n8n/custom/node_modules"
```

### Opção B — npm link (bom para iterar/desenvolver)

```bash
cd n8n-nodes-ai-agent-langfuse
npm link

cd ~/.n8n/custom   # crie se não existir
npm link n8n-nodes-ai-agent-langfuse-local
```

## 3. Reiniciar o n8n

```bash
n8n start
```

Na paleta de nodes, procure por **"AI Agent (Langfuse Tracing)"**.

## 4. Configurar a credential

No node, crie uma credential **Langfuse API** com:

| Campo | Valor |
|---|---|
| Langfuse Base URL | `http://localhost:3000` (ou sua URL) |
| Public Key | `pk-lf-...` (Settings → API Keys no seu projeto Langfuse) |
| Secret Key | `sk-lf-...` |

## 5. Montar o workflow

Igual ao AI Agent nativo: conecte um **Chat Model** (OpenAI, Anthropic, Ollama etc.),
opcionalmente **Tools** e **Memory**, escreva o Prompt, e rode. Cada execução vai
aparecer como um trace no dashboard do Langfuse, com sessionId/userId/metadata se
você preencher em "Langfuse Options".

## Observações importantes

- **Versão do LangChain**: o n8n empacota uma versão específica de `langchain` /
  `@langchain/core` internamente. Este node declara essas libs como `peerDependencies`
  — se o build reclamar de incompatibilidade de tipos, rode
  `npm ls langchain @langchain/core` dentro da instalação do n8n para descobrir a
  versão exata e alinhe no seu `package.json`.
- **`flushAsync()`**: é a parte mais fácil de esquecer ao adaptar — sem isso os
  traces podem simplesmente não chegar no Langfuse em execuções curtas, porque o
  processo do node encerra antes do envio assíncrono terminar.
- **Streaming**: esta versão inicial não implementa streaming de resposta; se seu
  workflow depender disso, dá pra adicionar depois usando `executor.stream(...)`
  em vez de `.invoke(...)`, mantendo o mesmo `callbacks: [langfuseHandler]`.
- Este código é um ponto de partida funcional, não uma cópia do node
  `n8n-nodes-ai-agent-langfuse-rithikied` (não encontrei esse pacote específico
  publicado — pode ter sido removido/renomeado). A estrutura segue o mesmo padrão
  usado por outros nodes comunitários equivalentes (ex.: `n8n-nodes-ai-agent-langfuse`
  do rorubyy).
