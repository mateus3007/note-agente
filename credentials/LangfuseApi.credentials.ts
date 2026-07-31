import type {
	ICredentialType,
	INodeProperties,
	ICredentialTestRequest,
} from 'n8n-workflow';

export class LangfuseApi implements ICredentialType {
	name = 'langfuseApi';

	displayName = 'Langfuse API';

	documentationUrl = 'https://docs.langfuse.com/get-started';

	properties: INodeProperties[] = [
		{
			displayName: 'Langfuse Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://cloud.langfuse.com',
			placeholder: 'http://localhost:3000',
			description: 'URL da sua instância do Langfuse (cloud ou self-hosted)',
		},
		{
			displayName: 'Public Key',
			name: 'publicKey',
			type: 'string',
			default: '',
			required: true,
		},
		{
			displayName: 'Secret Key',
			name: 'secretKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
		},
	];

	// Testa a credential batendo no endpoint de health do Langfuse
	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/api/public/health',
			method: 'GET',
		},
	};
}
