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

`GET /health` answers 503 when no pass ran for 5 minutes or mail has failed
for 15. Watch it from somewhere else.
