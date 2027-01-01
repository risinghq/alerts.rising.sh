# Deploy

A push to `master` is checked and deployed by the workflow
[deploy.yml](../.github/workflows/deploy.yml). It needs the secrets
`CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`.

The Worker has two secrets of its own. The first deploy sends them from a file:

```sh
bun run build
bunx cf deploy --prebuilt --secrets-file .env
```

| Secret      | Holds                                                           |
| ----------- | --------------------------------------------------------------- |
| `RECIPIENT` | The address that gets each mail                                 |
| `TOKENS`    | JSON of owner to token, such as `{"ops": "...", "shop": "..."}` |

The sender is in [cloudflare.config.ts](../cloudflare.config.ts). Its domain
must be a sending domain of Cloudflare Email Service. Use one that sends nothing
else: a spam complaint blocks the recipient for the whole domain.

To hear of errors in the code of other Workers, add a token for the owner
`cloudflare`. In each Cloudflare account, create a webhook to `/issues` with
that token as its secret, and send it the notifications "Workers Observability
issue detected" and "issue status changed". Each Worker needs
`observability.issues.enabled` in its own config.

To let agents read what is broken, add a token for the owner `agents`. It opens
`GET /v1/open` and nothing else, so an agent that is misled cannot mute or
change anything.

`GET /health` answers 503 when no pass ran for 5 minutes or mail has failed
for 15. Watch it from somewhere else.
