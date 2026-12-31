import type { IAuthenticateGeneric, ICredentialTestRequest, ICredentialType, Icon, INodeProperties } from "n8n-workflow";

/** An APIWings API key (dashboard → API keys), sent as `Authorization: Bearer aw_live_…` */
export class ApiWingsApi implements ICredentialType {
  name = "apiWingsApi";
  displayName = "APIWings API";
  icon: Icon = { light: "file:../nodes/ApiWings/apiwings.svg", dark: "file:../nodes/ApiWings/apiwings.svg" };
  documentationUrl = "https://apiwings.com/docs/n8n";
  properties: INodeProperties[] = [
    {
      displayName: "API Key",
      name: "apiKey",
      type: "string",
      typeOptions: { password: true },
      default: "",
      required: true,
      description: "Create one in the APIWings dashboard, under API keys. It starts with aw_live_.",
    },
    {
      displayName: "Base URL",
      name: "baseUrl",
      type: "string",
      default: "https://api.apiwings.com",
      description: "Leave as it is unless APIWings support gives you another address",
    },
  ];
  authenticate: IAuthenticateGeneric = {
    type: "generic",
    properties: { headers: { Authorization: "=Bearer {{$credentials.apiKey}}" } },
  };
  test: ICredentialTestRequest = {
    request: { baseURL: "={{$credentials.baseUrl}}", url: "/v1/profiles", qs: { limit: 1 } },
  };
}
