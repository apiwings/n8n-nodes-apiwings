# n8n-nodes-apiwings

[n8n](https://n8n.io) nodes for [APIWings](https://apiwings.com): publish and schedule posts on Instagram, Facebook, Threads, TikTok, YouTube, LinkedIn, X, Bluesky and Pinterest with one request. APIWings registers with every network and passes their reviews, so you don't need a developer app of your own.

## Install

- **n8n Cloud and self-hosted:** Settings → Community nodes → Install → `n8n-nodes-apiwings`.
- Then add an **APIWings API** credential with an API key from the APIWings dashboard (API keys). The free plan includes 2 connected accounts.

## Nodes

**APIWings**

| Resource | Operations |
|---|---|
| Post | Create (publish now or schedule), Validate (check without publishing), Get, Get Many, Cancel |
| Account | Get Many (of a profile), Get Publish Options (TikTok privacy levels, Pinterest boards), Get Limits, Disconnect |
| Profile | Create, Get, Get Many, Delete |
| Connect Link | Create: a hosted page where your customer connects their account |
| Media | Upload: an image or video from a binary field; use its ID in Post → Create |
| Webhook | Create, Get Many, Delete |

Every post needs an idempotency key: the node makes one per execution and item, so n8n's retries never publish twice. Set your own under Additional Fields if you need to.

**APIWings Trigger** starts a workflow when a post is published or fails, or an account is disconnected or about to expire. It creates the APIWings webhook when the workflow is activated and deletes it when it is deactivated, and it rejects deliveries whose signature doesn't match. APIWings must reach n8n over public HTTPS (n8n Cloud, or a self-hosted n8n with a public URL).

The node can also be used as a tool by n8n's AI Agent.

## Links

- Docs: https://apiwings.com/docs/n8n
- API reference: https://apiwings.com/docs
- Support: support@apiwings.com

## License

MIT
