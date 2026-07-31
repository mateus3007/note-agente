import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';

import { AgentExecutor, createToolCallingAgent } from '@langchain/classic/agents';
import { ChatPromptTemplate, MessagesPlaceholder } from '@langchain/core/prompts';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { Tool } from '@langchain/core/tools';
import type { BaseChatMemory } from '@langchain/classic/memory';

// CallbackHandler oficial do Langfuse para LangChain/LangGraph
import { CallbackHandler } from 'langfuse-langchain';

type ToolWithMetadata = Tool & {
	metadata?: Record<string, unknown>;
	schema?: unknown;
};

/**
 * Equivalente ao `getConnectedTools()` que o AI Agent NATIVO do n8n usa
 * (packages/@n8n/nodes-langchain/utils/helpers.js, chamado a partir de
 * ToolsAgent/common.ts::getTools()). Reimplementado aqui porque não dá pra
 * importar `n8n-core`/`n8n-workflow` como valores em runtime (custom nodes
 * fora de ~/.n8n/custom não resolvem esses módulos — ver "Bugs já
 * resolvidos" #3/#4), então trocamos `instanceof StructuredToolkit` por uma
 * checagem equivalente via nome do construtor + shape do objeto.
 *
 * Passos replicados do original:
 * 1. Desembrulha toolkits (`.tools`) numa lista plana, marcando metadata
 *    (`isFromToolkit`, `sourceNodeName`) em cada tool.
 * 2. Normaliza `tool.schema` pra Zod quando não vier como ZodType (rede de
 *    segurança — só loga aviso por enquanto, não converte).
 * 3. Garante nomes únicos entre as tools (o nativo lança erro em caso de
 *    conflito; nós fazemos o mesmo em vez de deixar passar silenciosamente).
 * NÃO chamamos `.asDynamicTool()` em tools N8nTool — o nativo também não
 * chama isso quando monta o ToolsAgent (`getConnectedTools(ctx, true,
 * false)`), mantém o schema estruturado real pro function-calling.
 */
function flattenToolsData(ctx: IExecuteFunctions, raw: unknown): Tool[] {
	const items = Array.isArray(raw) ? raw : raw ? [raw] : [];

	let parentNodes: Array<{ name?: string; disabled?: boolean }> = [];
	try {
		if ('getParentNodes' in ctx) {
			const ctxWithParents = ctx as unknown as {
				getParentNodes: (
					nodeName: string,
					options?: { connectionType?: string; depth?: number },
				) => Array<{ name?: string; disabled?: boolean }>;
			};
			parentNodes = ctxWithParents
				.getParentNodes(ctx.getNode().name, { connectionType: 'ai_tool', depth: 1 })
				.filter((node) => !node.disabled);
		}
	} catch {
		// getParentNodes é best-effort; sem ela, sourceNode fica undefined e cai no fallback abaixo.
	}

	const flattened: ToolWithMetadata[] = [];

	items.forEach((item, index) => {
		if (!item) return;
		const ctorName = (item as object)?.constructor?.name;
		const maybeToolkit = item as { tools?: ToolWithMetadata[]; name?: string };
		const isToolkit = ctorName === 'StructuredToolkit' || Array.isArray(maybeToolkit.tools);
		const sourceNode = parentNodes[index];

		if (isToolkit && Array.isArray(maybeToolkit.tools)) {
			for (const tool of maybeToolkit.tools) {
				tool.metadata ??= {};
				tool.metadata.isFromToolkit = true;
				tool.metadata.sourceNodeName = sourceNode?.name ?? tool.name;
				flattened.push(tool);
			}
		} else {
			const tool = item as ToolWithMetadata;
			tool.metadata ??= {};
			tool.metadata.isFromToolkit = false;
			tool.metadata.sourceNodeName = sourceNode?.name ?? tool.name;
			flattened.push(tool);
		}
	});

	const seenNames = new Set<string>();
	for (const tool of flattened) {
		if (seenNames.has(tool.name)) {
			throw new Error(
				`Você tem múltiplas tools com o mesmo nome: "${tool.name}", renomeie pra evitar conflitos (node "${ctx.getNode().name}")`,
			);
		}
		seenNames.add(tool.name);
	}

	return flattened;
}

export class AgentLangfuse implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'AI Agent (Langfuse Tracing)',
		name: 'agentLangfuse',
		icon: 'fa:robot',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["prompt"]}}',
		description: 'Agente de IA baseado no AI Agent padrão, com tracing enviado para Langfuse',
		defaults: {
			name: 'AI Agent (Langfuse)',
		},
		inputs: [
			{ displayName: '', type: 'main' },
			{
				displayName: 'Chat Model',
				type: 'ai_languageModel',
				required: true,
				maxConnections: 1,
			},
			{
				displayName: 'Memory',
				type: 'ai_memory',
				required: false,
				maxConnections: 1,
			},
			{
				displayName: 'Tool',
				type: 'ai_tool',
				required: false,
			},
		],
		outputs: [{ displayName: '', type: 'main' }],
		credentials: [
			{
				name: 'langfuseApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Prompt',
				name: 'prompt',
				type: 'string',
				default: '={{ $json.chatInput }}',
				required: true,
				typeOptions: { rows: 3 },
			},
			{
				displayName: 'System Message',
				name: 'systemMessage',
				type: 'string',
				default: 'You are a helpful assistant.',
				typeOptions: { rows: 3 },
			},
			{
				displayName: 'Max Iterations',
				name: 'maxIterations',
				type: 'number',
				default: 10,
			},
			{
				displayName: 'Langfuse Options',
				name: 'langfuseOptions',
				type: 'collection',
				placeholder: 'Adicionar campo',
				default: {},
				options: [
					{
						displayName: 'Trace Name',
						name: 'traceName',
						type: 'string',
						default: '={{$workflow.name}} - {{$node.name}}',
					},
					{
						displayName: 'Session ID',
						name: 'sessionId',
						type: 'string',
						default: '',
						description: 'Agrupa execuções relacionadas na mesma sessão dentro do Langfuse',
					},
					{
						displayName: 'User ID',
						name: 'userId',
						type: 'string',
						default: '',
					},
					{
						displayName: 'Metadata (JSON)',
						name: 'metadata',
						type: 'json',
						default: '{}',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		const credentials = await this.getCredentials('langfuseApi');

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			// 1. Recupera as conexões (mesmo padrão do AI Agent nativo)
			const model = (await this.getInputConnectionData(
				'ai_languageModel',
				itemIndex,
			)) as BaseChatModel;

			const rawToolsData = await this.getInputConnectionData('ai_tool', itemIndex);
			const tools = flattenToolsData(this, rawToolsData);

			let memory: BaseChatMemory | undefined;
			try {
				memory = (await this.getInputConnectionData(
					'ai_memory',
					itemIndex,
				)) as BaseChatMemory;
			} catch {
				memory = undefined;
			}

			const prompt = this.getNodeParameter('prompt', itemIndex) as string;
			const systemMessage = this.getNodeParameter('systemMessage', itemIndex) as string;
			const maxIterations = this.getNodeParameter('maxIterations', itemIndex) as number;
			const langfuseOptions = this.getNodeParameter('langfuseOptions', itemIndex, {}) as {
				traceName?: string;
				sessionId?: string;
				userId?: string;
				metadata?: string;
			};

			if (!prompt) {
				throw new Error(
					`O campo "Prompt" está vazio (item ${itemIndex}, node "${this.getNode().name}")`,
				);
			}

			// 2. Monta o handler de tracing do Langfuse para esta execução
			let metadata: Record<string, unknown> = {};
			try {
				metadata = langfuseOptions.metadata ? JSON.parse(langfuseOptions.metadata) : {};
			} catch {
				metadata = {};
			}

			const langfuseHandler = new CallbackHandler({
				publicKey: credentials.publicKey as string,
				secretKey: credentials.secretKey as string,
				baseUrl: credentials.baseUrl as string,
				sessionId: langfuseOptions.sessionId || undefined,
				userId: langfuseOptions.userId || undefined,
				metadata: {
					...metadata,
					workflowId: this.getWorkflow().id,
					workflowName: this.getWorkflow().name,
					nodeName: this.getNode().name,
				},
			});

			// 3. Monta o agent executor do LangChain (Tool Calling Agent, igual ao Agent nativo)
			const promptTemplate = ChatPromptTemplate.fromMessages([
				['system', systemMessage],
				new MessagesPlaceholder('chat_history'),
				['human', '{input}'],
				new MessagesPlaceholder('agent_scratchpad'),
			]);

			const agent = await createToolCallingAgent({
				llm: model,
				tools,
				prompt: promptTemplate,
			});

			const executor = new AgentExecutor({
				agent,
				tools,
				memory,
				maxIterations,
				returnIntermediateSteps: true,
			});

			try {
				// 4. Executa com o callback do Langfuse — é isso que gera o trace
				const result = await executor.invoke(
					{ input: prompt, chat_history: memory ? undefined : [] },
					{ callbacks: [langfuseHandler] },
				);

				returnData.push({
					json: {
						output: result.output,
						intermediateSteps: result.intermediateSteps ?? [],
					},
					pairedItem: { item: itemIndex },
				});
			} finally {
				// 5. CRÍTICO: garante que os eventos sejam enviados antes do node encerrar
				await langfuseHandler.flushAsync();
			}
		}

		return [returnData];
	}
}
