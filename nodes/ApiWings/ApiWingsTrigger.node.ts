import {
  NodeApiError,
  NodeConnectionTypes,
  type JsonObject,
  type IDataObject,
  type IHookFunctions,
  type INodeType,
  type INodeTypeDescription,
  type IWebhookFunctions,
  type IWebhookResponseData,
} from "n8n-workflow";
import { apiRequest, verifySignature } from "./GenericFunctions";

/**
 * Starts the workflow on APIWings events. On activation it creates an APIWings webhook pointing at this
 * workflow (and deletes it on deactivation), keeps its secret, and rejects any delivery whose
 * X-APIWings-Signature doesn't match. APIWings retries failed deliveries for about 45 hours.
 */
export class ApiWingsTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: "APIWings Trigger",
    name: "apiWingsTrigger",
    icon: { light: "file:apiwings.svg", dark: "file:apiwings.svg" },
    group: ["trigger"],
    version: 1,
    subtitle: '={{$parameter["events"].join(", ")}}',
    description: "Starts the workflow when a post is published or fails, or an account is disconnected or about to expire",
    defaults: { name: "APIWings Trigger" },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: "apiWingsApi", required: true }],
    webhooks: [{ name: "default", httpMethod: "POST", responseMode: "onReceived", path: "webhook" }],
    properties: [
      {
        displayName: "Events", name: "events", type: "multiOptions", required: true, default: ["post.published", "post.failed"],
        options: [
          { name: "Account Disconnected", value: "account.disconnected", description: "An account was disconnected or its access was revoked" },
          { name: "Account Expiring", value: "account.expiring", description: "An account must be reconnected soon (e.g. LinkedIn every 60 days)" },
          { name: "Post Failed", value: "post.failed", description: "A network rejected the post; the error says why" },
          { name: "Post Published", value: "post.published", description: "A network published the post: URL and real visibility" },
        ],
      },
      {
        displayName: "APIWings must reach this workflow over public HTTPS: a localhost n8n won't receive events. Use n8n Cloud or a public URL.",
        name: "notice", type: "notice", default: "",
      },
    ],
  };

  webhookMethods = {
    default: {
      async checkExists(this: IHookFunctions): Promise<boolean> {
        const data = this.getWorkflowStaticData("node");
        if (!data.webhookId) return false;
        const hooks = ((await apiRequest.call(this, "GET", "/v1/webhooks"))?.data ?? []) as IDataObject[];
        const url = this.getNodeWebhookUrl("default");
        const events = [...(this.getNodeParameter("events") as string[])].sort().join(",");
        const found = hooks.find((h) => h.id === data.webhookId);
        // Same id, URL and events: keep it; otherwise it is created again
        if (found && found.url === url && [...((found.events as string[]) ?? [])].sort().join(",") === events) return true;
        if (found) await apiRequest.call(this, "DELETE", `/v1/webhooks/${encodeURIComponent(String(found.id))}`).catch(() => undefined);
        delete data.webhookId;
        delete data.secret;
        return false;
      },
      async create(this: IHookFunctions): Promise<boolean> {
        const created = await apiRequest.call(this, "POST", "/v1/webhooks", {
          url: this.getNodeWebhookUrl("default"),
          events: this.getNodeParameter("events") as string[],
        });
        const data = this.getWorkflowStaticData("node");
        data.webhookId = created.id;
        data.secret = created.secret;
        return true;
      },
      async delete(this: IHookFunctions): Promise<boolean> {
        const data = this.getWorkflowStaticData("node");
        if (data.webhookId) {
          try {
            await apiRequest.call(this, "DELETE", `/v1/webhooks/${encodeURIComponent(String(data.webhookId))}`);
          } catch (error) {
            // Already gone in APIWings (404): nothing left to delete. Anything else must surface.
            const e = error as { httpCode?: string | number; statusCode?: number; response?: { status?: number } };
            const status = String(e.httpCode ?? e.statusCode ?? e.response?.status ?? "");
            if (status !== "404") throw new NodeApiError(this.getNode(), error as JsonObject);
          }
        }
        delete data.webhookId;
        delete data.secret;
        return true;
      },
    },
  };

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const req = this.getRequestObject();
    const res = this.getResponseObject();
    const secret = String(this.getWorkflowStaticData("node").secret ?? "");
    const raw = (req as unknown as { rawBody?: Buffer }).rawBody?.toString("utf8") ?? JSON.stringify(req.body ?? {});
    if (!verifySignature(secret, req.headers["x-apiwings-signature"] as string | undefined, raw)) {
      res.status(401).json({ error: "invalid signature" });
      return { noWebhookResponse: true };
    }
    return { workflowData: [this.helpers.returnJsonArray(req.body as IDataObject)] };
  }
}
