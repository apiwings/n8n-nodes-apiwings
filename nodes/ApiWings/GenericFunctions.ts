import { createHmac, timingSafeEqual } from "node:crypto";
import { NodeOperationError } from "n8n-workflow";
import type {
  IDataObject,
  INode,
  IExecuteFunctions,
  IHookFunctions,
  IHttpRequestMethods,
  ILoadOptionsFunctions,
  INodePropertyOptions,
  IWebhookFunctions,
} from "n8n-workflow";

export const PLATFORMS: INodePropertyOptions[] = [
  { name: "Bluesky", value: "bluesky" },
  { name: "Facebook", value: "facebook" },
  { name: "Instagram", value: "instagram" },
  { name: "LinkedIn", value: "linkedin" },
  { name: "Pinterest", value: "pinterest" },
  { name: "Threads", value: "threads" },
  { name: "TikTok", value: "tiktok" },
  { name: "X", value: "x" },
  { name: "YouTube", value: "youtube" },
];

type Ctx = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions | IWebhookFunctions;

/** A call to the APIWings API with the node's credential. Errors keep APIWings' {code, error} message. */
export async function apiRequest(this: Ctx, method: IHttpRequestMethods, path: string, body?: IDataObject, qs?: IDataObject): Promise<any> {
  const creds = await this.getCredentials("apiWingsApi");
  const baseUrl = String(creds.baseUrl || "https://api.apiwings.com").replace(/\/+$/, "");
  return this.helpers.httpRequestWithAuthentication.call(this, "apiWingsApi", {
    method,
    url: `${baseUrl}${path}`,
    body,
    qs,
    json: true,
  });
}

/** Comma or newline separated values, without blanks */
export const splitList = (v: unknown): string[] =>
  String(v ?? "").split(/[\n,]/).map((s) => s.trim()).filter(Boolean);

export interface PostInput {
  profileId: string;
  content: string;
  targets: { platform: string; accountId?: string; options?: string | IDataObject }[];
  mediaUrls?: string;
  mediaIds?: string;
  scheduledAt?: string;
  idempotencyKey: string;
}

/** The body of POST /v1/posts (and /v1/posts/validate) from the node's fields */
export function buildPostBody(node: INode, i: PostInput): IDataObject {
  if (!i.targets.length) throw new NodeOperationError(node, "Add at least one network under Networks");
  const platforms = i.targets.map((t) => {
    let options: IDataObject | undefined;
    if (typeof t.options === "string" && t.options.trim()) {
      try {
        options = JSON.parse(t.options) as IDataObject;
      } catch {
        throw new NodeOperationError(node, `The options of ${t.platform} are not valid JSON`);
      }
    } else if (t.options && typeof t.options === "object") {
      options = t.options;
    }
    return {
      platform: t.platform,
      ...(t.accountId ? { account_id: t.accountId } : {}),
      ...(options && Object.keys(options).length ? { options } : {}),
    };
  });
  const media = splitList(i.mediaIds);
  const mediaUrls = splitList(i.mediaUrls);
  return {
    profile_id: i.profileId,
    content: i.content,
    platforms,
    idempotency_key: i.idempotencyKey,
    ...(media.length ? { media } : {}),
    ...(mediaUrls.length ? { media_urls: mediaUrls } : {}),
    ...(i.scheduledAt ? { scheduled_at: new Date(i.scheduledAt).toISOString() } : {}),
  };
}

/**
 * X-APIWings-Signature: t=<ms>,v1=HMAC_SHA256(secret, `${t}.${body}`). Rejects deliveries older than 5 minutes
 * (a replayed request), unless `now` is far off.
 */
export function verifySignature(secret: string, header: string | undefined, rawBody: string, now = Date.now(), toleranceMs = 5 * 60_000): boolean {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!parts.v1 || !Number.isFinite(t) || Math.abs(now - t) > toleranceMs) return false;
  const expected = createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Profiles for the "Profile" dropdown */
export async function getProfiles(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
  const r = await apiRequest.call(this, "GET", "/v1/profiles", undefined, { limit: 100 });
  return ((r?.data ?? []) as IDataObject[]).map((p) => ({ name: String(p.name ?? p.external_id ?? p.id), value: String(p.id) }));
}

/** Connected accounts of the chosen profile, for the "Account" dropdowns */
export async function getAccounts(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
  const profileId = this.getCurrentNodeParameter("profileId") as string;
  if (!profileId) return [];
  const r = await apiRequest.call(this, "GET", `/v1/profiles/${encodeURIComponent(profileId)}/accounts`);
  return ((r?.data ?? []) as IDataObject[])
    .filter((a) => a.status !== "disconnected")
    .map((a) => ({ name: `${a.display_name ?? a.id} (${a.platform})`, value: String(a.id), description: String(a.status ?? "") }));
}
