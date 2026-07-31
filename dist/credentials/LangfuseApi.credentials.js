"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LangfuseApi = void 0;
class LangfuseApi {
    constructor() {
        this.name = 'langfuseApi';
        this.displayName = 'Langfuse API';
        this.documentationUrl = 'https://docs.langfuse.com/get-started';
        this.properties = [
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
        this.test = {
            request: {
                baseURL: '={{$credentials.baseUrl}}',
                url: '/api/public/health',
                method: 'GET',
            },
        };
    }
}
exports.LangfuseApi = LangfuseApi;
