import {
  NodeConnectionTypes,
  NodeOperationError,
  type IDataObject,
  type IExecuteFunctions,
  type INodeExecutionData,
  type INodeProperties,
  type INodeType,
  type INodeTypeDescription,
} from "n8n-workflow";
import { PLATFORMS, apiRequest, buildPostBody, getAccounts, getProfiles } from "./GenericFunctions";

const profileField = (resource: string[], operation: string[], required = true): INodeProperties => ({
  displayName: "Profile Name or ID",
  name: "profileId",
  type: "options",
  typeOptions: { loadOptionsMethod: "getProfiles" },
  default: "",
  required,
  description: 'The profile (one of your customers or brands) to work with. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
  displayOptions: { show: { resource, operation } },
});

const idField = (name: string, displayName: string, resource: string, operation: string[]): INodeProperties => ({
  displayName, name, type: "string", default: "", required: true,
  displayOptions: { show: { resource: [resource], operation } },
});

const listFields = (resource: string): INodeProperties[] => [
  {
    displayName: "Return All", name: "returnAll", type: "boolean", default: false,
    description: "Whether to return all results or only up to a given limit",
    displayOptions: { show: { resource: [resource], operation: ["getAll"] } },
  },
  {
    displayName: "Limit", name: "limit", type: "number", typeOptions: { minValue: 1, maxValue: 100 }, default: 50,
    description: "Max number of results to return",
    displayOptions: { show: { resource: [resource], operation: ["getAll"], returnAll: [false] } },
  },
];

/**
 * APIWings: one request publishes or schedules a post on several social networks. Mirrors the public API
 * (https://apiwings.com/docs): posts, accounts, profiles, connect links, media and webhooks.
 */
export class ApiWings implements INodeType {
  description: INodeTypeDescription = {
    displayName: "APIWings",
    name: "apiWings",
    icon: { light: "file:apiwings.svg", dark: "file:apiwings.svg" },
    group: ["output"],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: "Publish and schedule posts on Instagram, Facebook, Threads, TikTok, YouTube, LinkedIn, X, Bluesky and Pinterest",
    defaults: { name: "APIWings" },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    usableAsTool: true,
    credentials: [{ name: "apiWingsApi", required: true }],
    properties: [
      {
        displayName: "Resource", name: "resource", type: "options", noDataExpression: true, default: "post",
        options: [
          { name: "Account", value: "account" },
          { name: "Connect Link", value: "connect" },
          { name: "Media", value: "media" },
          { name: "Post", value: "post" },
          { name: "Profile", value: "profile" },
          { name: "Webhook", value: "webhook" },
        ],
      },

      // ---- Post
      {
        displayName: "Operation", name: "operation", type: "options", noDataExpression: true, default: "create",
        displayOptions: { show: { resource: ["post"] } },
        options: [
          { name: "Cancel", value: "cancel", action: "Cancel a scheduled post", description: "Cancel a scheduled post that has not started publishing" },
          { name: "Create", value: "create", action: "Publish or schedule a post", description: "Publish now, or at a date, on one or more networks" },
          { name: "Get", value: "get", action: "Get a post", description: "A post with each network's result (status, URL, visibility, error)" },
          { name: "Get Many", value: "getAll", action: "Get many posts", description: "Posts, newest first" },
          { name: "Validate", value: "validate", action: "Validate a post", description: "Check a post against each network's rules without publishing it" },
        ],
      },
      profileField(["post"], ["create", "validate"]),
      {
        displayName: "Text", name: "content", type: "string", typeOptions: { rows: 4 }, default: "", required: true,
        description: "The text of the post. Each network's limits are checked before publishing.",
        displayOptions: { show: { resource: ["post"], operation: ["create", "validate"] } },
      },
      {
        displayName: "Networks", name: "targets", type: "fixedCollection", typeOptions: { multipleValues: true }, default: {}, required: true,
        placeholder: "Add Network",
        displayOptions: { show: { resource: ["post"], operation: ["create", "validate"] } },
        options: [{
          displayName: "Network", name: "target",
          values: [
            { displayName: "Network", name: "platform", type: "options", options: PLATFORMS, default: "instagram" },
            {
              displayName: "Account Name or ID", name: "accountId", type: "options", default: "",
              typeOptions: { loadOptionsMethod: "getAccounts", loadOptionsDependsOn: ["profileId"] },
              description: 'Optional when the profile has one account of this network. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
            },
            {
              displayName: "Options (JSON)", name: "options", type: "json", default: "{}",
              description: 'Network options, e.g. {"privacy_level": "SELF_ONLY"} for TikTok or {"board_id": "…"} for Pinterest. See apiwings.com/docs.',
            },
          ],
        }],
      },
      {
        displayName: "Additional Fields", name: "postFields", type: "collection", placeholder: "Add Field", default: {},
        displayOptions: { show: { resource: ["post"], operation: ["create", "validate"] } },
        options: [
          { displayName: "Media URLs", name: "mediaUrls", type: "string", default: "", description: "Public HTTPS URLs of images or videos, separated by commas or new lines" },
          { displayName: "Media IDs", name: "mediaIds", type: "string", default: "", description: "IDs from Media → Upload, separated by commas" },
          { displayName: "Schedule For", name: "scheduledAt", type: "dateTime", default: "", description: "Publish at this date and time. Empty: publish now." },
          { displayName: "Idempotency Key", name: "idempotencyKey", type: "string", default: "", description: "Repeating a request with the same key never publishes twice. Empty: one per execution and item, so retries are safe." },
        ],
      },
      idField("postId", "Post ID", "post", ["get", "cancel"]),
      { ...profileField(["post"], ["getAll"], false), description: "Only the posts of this profile (optional)" },
      ...listFields("post"),

      // ---- Account
      {
        displayName: "Operation", name: "operation", type: "options", noDataExpression: true, default: "getAll",
        displayOptions: { show: { resource: ["account"] } },
        options: [
          { name: "Disconnect", value: "disconnect", action: "Disconnect an account", description: "Destroy its tokens; sends account.disconnected" },
          { name: "Get Limits", value: "getLimits", action: "Get the posting limits of an account", description: "How many posts it can still publish today" },
          { name: "Get Many", value: "getAll", action: "Get many accounts", description: "The accounts connected to a profile" },
          { name: "Get Publish Options", value: "getPublishOptions", action: "Get the publish options of an account", description: "What the posting screen must show (TikTok privacy levels, Pinterest boards)" },
        ],
      },
      profileField(["account"], ["getAll"]),
      idField("accountId", "Account ID", "account", ["disconnect", "getLimits", "getPublishOptions"]),

      // ---- Profile
      {
        displayName: "Operation", name: "operation", type: "options", noDataExpression: true, default: "getAll",
        displayOptions: { show: { resource: ["profile"] } },
        options: [
          { name: "Create", value: "create", action: "Create a profile", description: "One profile per customer or brand" },
          { name: "Delete", value: "delete", action: "Delete a profile", description: "Its accounts and data are erased within 24 hours" },
          { name: "Get", value: "get", action: "Get a profile" },
          { name: "Get Many", value: "getAll", action: "Get many profiles" },
        ],
      },
      {
        displayName: "Name", name: "name", type: "string", default: "", required: true,
        displayOptions: { show: { resource: ["profile"], operation: ["create"] } },
      },
      {
        displayName: "Additional Fields", name: "profileFields", type: "collection", placeholder: "Add Field", default: {},
        displayOptions: { show: { resource: ["profile"], operation: ["create"] } },
        options: [
          { displayName: "External ID", name: "externalId", type: "string", default: "", description: "Your own ID for this customer, to find the profile later" },
        ],
      },
      idField("profileIdValue", "Profile ID", "profile", ["get", "delete"]),
      ...listFields("profile"),

      // ---- Connect link
      {
        displayName: "Operation", name: "operation", type: "options", noDataExpression: true, default: "create",
        displayOptions: { show: { resource: ["connect"] } },
        options: [{ name: "Create", value: "create", action: "Create a connect link", description: "A hosted page where your customer connects their account (no app of your own needed)" }],
      },
      profileField(["connect"], ["create"]),
      {
        displayName: "Network", name: "platform", type: "options", options: PLATFORMS, default: "instagram", required: true,
        displayOptions: { show: { resource: ["connect"], operation: ["create"] } },
      },
      {
        displayName: "Additional Fields", name: "connectFields", type: "collection", placeholder: "Add Field", default: {},
        displayOptions: { show: { resource: ["connect"], operation: ["create"] } },
        options: [
          { displayName: "Redirect URL", name: "redirectUrl", type: "string", default: "", description: "Where the page sends the person when they finish" },
        ],
      },

      // ---- Media
      {
        displayName: "Operation", name: "operation", type: "options", noDataExpression: true, default: "upload",
        displayOptions: { show: { resource: ["media"] } },
        options: [{ name: "Upload", value: "upload", action: "Upload a file", description: "Upload an image or video from a binary property; use its ID in Post → Create" }],
      },
      {
        displayName: "Input Binary Field", name: "binaryPropertyName", type: "string", default: "data", required: true,
        hint: "The name of the input binary field with the file (JPEG, PNG, WebP, GIF, MP4 or MOV)",
        displayOptions: { show: { resource: ["media"], operation: ["upload"] } },
      },

      // ---- Webhook
      {
        displayName: "Operation", name: "operation", type: "options", noDataExpression: true, default: "getAll",
        displayOptions: { show: { resource: ["webhook"] } },
        options: [
          { name: "Create", value: "create", action: "Create a webhook", description: "The secret to check signatures is shown only in this response" },
          { name: "Delete", value: "delete", action: "Delete a webhook" },
          { name: "Get Many", value: "getAll", action: "Get many webhooks" },
        ],
      },
      {
        displayName: "URL", name: "url", type: "string", default: "", required: true, placeholder: "https://example.com/apiwings",
        displayOptions: { show: { resource: ["webhook"], operation: ["create"] } },
      },
      {
        displayName: "Events", name: "events", type: "multiOptions", required: true, default: ["post.published", "post.failed"],
        options: [
          { name: "Account Disconnected", value: "account.disconnected" },
          { name: "Account Expiring", value: "account.expiring" },
          { name: "Post Failed", value: "post.failed" },
          { name: "Post Published", value: "post.published" },
        ],
        displayOptions: { show: { resource: ["webhook"], operation: ["create"] } },
      },
      idField("webhookId", "Webhook ID", "webhook", ["delete"]),
    ],
  };

  methods = { loadOptions: { getProfiles, getAccounts } };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const out: INodeExecutionData[] = [];
    for (let i = 0; i < items.length; i++) {
      try {
        const resource = this.getNodeParameter("resource", i) as string;
        const operation = this.getNodeParameter("operation", i) as string;
        const result = await run.call(this, resource, operation, i);
        for (const r of Array.isArray(result) ? result : [result]) out.push({ json: r as IDataObject, pairedItem: { item: i } });
      } catch (error) {
        if (this.continueOnFail()) {
          out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
          continue;
        }
        throw error instanceof NodeOperationError ? error : new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
      }
    }
    return [out];
  }
}

const enc = encodeURIComponent;

async function list(this: IExecuteFunctions, path: string, i: number, qs: IDataObject = {}): Promise<IDataObject[]> {
  const returnAll = this.getNodeParameter("returnAll", i, false) as boolean;
  const limit = returnAll ? Infinity : (this.getNodeParameter("limit", i, 50) as number);
  const rows: IDataObject[] = [];
  let before: string | undefined;
  do {
    const page = await apiRequest.call(this, "GET", path, undefined, { ...qs, limit: Math.min(100, limit - rows.length), ...(before ? { before } : {}) });
    rows.push(...((page?.data ?? []) as IDataObject[]));
    before = page?.next_before ?? undefined;
  } while (before && rows.length < limit);
  return rows.slice(0, limit === Infinity ? undefined : limit);
}

async function run(this: IExecuteFunctions, resource: string, operation: string, i: number): Promise<IDataObject | IDataObject[]> {
  const p = (name: string, fallback?: unknown) => this.getNodeParameter(name, i, fallback);
  if (resource === "post") {
    if (operation === "create" || operation === "validate") {
      const fields = p("postFields", {}) as IDataObject;
      const targets = ((p("targets", {}) as IDataObject).target ?? []) as { platform: string; accountId?: string; options?: string }[];
      const body = buildPostBody(this.getNode(), {
        profileId: p("profileId") as string,
        content: p("content") as string,
        targets,
        mediaUrls: fields.mediaUrls as string | undefined,
        mediaIds: fields.mediaIds as string | undefined,
        scheduledAt: (fields.scheduledAt as string) || undefined,
        idempotencyKey: (fields.idempotencyKey as string) || `n8n-${this.getExecutionId()}-${this.getNode().id}-${i}`,
      });
      return apiRequest.call(this, "POST", operation === "create" ? "/v1/posts" : "/v1/posts/validate", body);
    }
    if (operation === "get") return apiRequest.call(this, "GET", `/v1/posts/${enc(p("postId") as string)}`);
    if (operation === "cancel") return apiRequest.call(this, "DELETE", `/v1/posts/${enc(p("postId") as string)}`) ?? { cancelled: true };
    if (operation === "getAll") {
      const profileId = p("profileId", "") as string;
      return list.call(this, "/v1/posts", i, profileId ? { profile_id: profileId } : {});
    }
  }
  if (resource === "account") {
    if (operation === "getAll") return ((await apiRequest.call(this, "GET", `/v1/profiles/${enc(p("profileId") as string)}/accounts`))?.data ?? []) as IDataObject[];
    const id = enc(p("accountId") as string);
    if (operation === "getPublishOptions") return apiRequest.call(this, "GET", `/v1/accounts/${id}/publish-options`);
    if (operation === "getLimits") return apiRequest.call(this, "GET", `/v1/accounts/${id}/limits`);
    if (operation === "disconnect") return (await apiRequest.call(this, "DELETE", `/v1/accounts/${id}`)) ?? { disconnected: true };
  }
  if (resource === "profile") {
    if (operation === "create") {
      const externalId = ((p("profileFields", {}) as IDataObject).externalId as string) || "";
      return apiRequest.call(this, "POST", "/v1/profiles", { name: p("name"), ...(externalId ? { external_id: externalId } : {}) } as IDataObject);
    }
    if (operation === "get") return apiRequest.call(this, "GET", `/v1/profiles/${enc(p("profileIdValue") as string)}`);
    if (operation === "delete") return (await apiRequest.call(this, "DELETE", `/v1/profiles/${enc(p("profileIdValue") as string)}`)) ?? { deleted: true };
    if (operation === "getAll") return list.call(this, "/v1/profiles", i);
  }
  if (resource === "connect" && operation === "create") {
    const redirectUrl = ((p("connectFields", {}) as IDataObject).redirectUrl as string) || "";
    return apiRequest.call(this, "POST", `/v1/profiles/${enc(p("profileId") as string)}/connect/${enc(p("platform") as string)}`, redirectUrl ? { redirect_url: redirectUrl } : {});
  }
  if (resource === "media" && operation === "upload") {
    const field = p("binaryPropertyName", "data") as string;
    const binary = this.helpers.assertBinaryData(i, field);
    const buffer = await this.helpers.getBinaryDataBuffer(i, field);
    const mime = binary.mimeType;
    const slot = await apiRequest.call(this, "POST", "/v1/media", { mime, bytes: buffer.length });
    // The presigned URL carries its own signature: no API key on this request
    await this.helpers.httpRequest({ method: slot.upload_method ?? "PUT", url: slot.upload_url, body: buffer, headers: { "content-type": mime }, json: false });
    return { id: slot.id, mime, bytes: buffer.length, file_name: binary.fileName ?? null };
  }
  if (resource === "webhook") {
    if (operation === "getAll") return ((await apiRequest.call(this, "GET", "/v1/webhooks"))?.data ?? []) as IDataObject[];
    if (operation === "create") return apiRequest.call(this, "POST", "/v1/webhooks", { url: p("url"), events: p("events") } as IDataObject);
    if (operation === "delete") return (await apiRequest.call(this, "DELETE", `/v1/webhooks/${enc(p("webhookId") as string)}`)) ?? { deleted: true };
  }
  throw new NodeOperationError(this.getNode(), `Unknown operation ${operation} of ${resource}`, { itemIndex: i });
}
