# Deploy em produção — AI Agent (Langfuse Tracing)

Pacote pronto: `n8n-nodes-ai-agent-langfuse-local-0.1.0.tgz` (nesta mesma pasta).

Testado e validado no ambiente de dev nesta versão, sem logs de debug, com:
- Tools via **MCP Server** funcionando corretamente (schema e argumentos
  chegam certos pro modelo).
- Tracing completo confirmado chegando no Langfuse (agent, tool calls,
  gerações do LLM).

## Pré-requisito confirmado

Produção roda n8n **na mesma versão da imagem usada em dev** (`n8nio/n8n`
na mesma tag). Isso é importante porque as dependências deste node
(`@langchain/classic`, `@langchain/core`, `zod`) foram fixadas pra bater
com as versões que essa versão específica do n8n usa internamente. **Se a
imagem de produção mudar de versão no futuro, este pacote precisa ser
recompilado/revalidado antes** — misturar versões pode reintroduzir bugs
de schema/serialização já vistos e resolvidos em dev.

## Passo a passo

1. **Fazer backup do volume `n8n_data` de produção** antes de continuar
   (copiar a pasta é suficiente). Serve como ponto de rollback.

2. **Copiar o `.tgz`** para o host de produção (scp, repositório interno,
   como for o processo de vocês).

3. **Instalar dentro da pasta de custom nodes montada no container**
   (a mesma que a env var `N8N_CUSTOM_EXTENSIONS` aponta no
   `docker-compose.yml` de produção — se essa variável ainda não existe
   lá, precisa ser adicionada e o container recriado):

   ```bash
   cd <pasta_custom_extensions_da_producao>
   rm -rf node_modules package.json package-lock.json
   npm init -y
   npm install /caminho/para/n8n-nodes-ai-agent-langfuse-local-0.1.0.tgz \
     --legacy-peer-deps --ignore-scripts
   ```

4. **Reiniciar o container do n8n em produção**:

   ```bash
   docker compose restart n8n
   ```

   Isso derruba por alguns segundos **todos** os workflows ativos na
   instância — combine uma janela com o time antes de rodar.

5. **Criar a credential "Langfuse API"** direto no n8n de produção
   (Settings → Credentials → nova credential do tipo Langfuse API), com
   `baseUrl` / `publicKey` / `secretKey` de um projeto Langfuse acessível
   a partir do servidor de produção. Credenciais não vêm junto com o
   pacote — precisam ser recriadas manualmente.

6. **Validar**: rodar um workflow de teste simples com o node
   "AI Agent (Langfuse Tracing)" + um Chat Model + uma tool exposta via
   **MCP Server**, e conferir:
   - `docker compose logs --tail=100 n8n` sem erro no carregamento do node.
   - A execução responde corretamente.
   - Um trace novo aparece no dashboard do Langfuse.

## Limitação conhecida (não é bug deste node)

**Não conectar uma HTTP Request Tool diretamente no Agent** (sem passar
por um MCP Server). Esse caminho tem um bug confirmado do próprio n8n —
reproduzido até no AI Agent nativo, sem nenhum código customizado — onde o
schema de parâmetros da tool chega vazio pro modelo. O caminho validado e
funcional é: expor a tool HTTP através de um **MCP Server** (`mcpTrigger`)
e consumi-la via **MCP Client Tool** conectado no Agent.

## Rollback

Se algo der errado: remover o `.tgz`/`node_modules` da pasta de custom
extensions (ou restaurar o backup do passo 1) e reiniciar o container —
volta a ser o n8n padrão, sem o node customizado.
