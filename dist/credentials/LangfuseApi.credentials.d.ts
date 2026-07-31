import type { ICredentialType, INodeProperties, ICredentialTestRequest } from 'n8n-workflow';
export declare class LangfuseApi implements ICredentialType {
    name: string;
    displayName: string;
    documentationUrl: string;
    properties: INodeProperties[];
    test: ICredentialTestRequest;
}
