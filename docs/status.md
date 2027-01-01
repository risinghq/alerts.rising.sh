# Status page

`https://status.rising.sh` shows anyone which sites work now, and which days of
the last 90 had an outage. The root of `alerts.rising.sh` is the same page.

## Add a site

Give its probe a `public` name in the [definition](api.md#define-a-service):

```json
{
  "id": "home",
  "title": "The shop does not open",
  "url": "https://shop.example.org/",
  "public": "Shop"
}
```

Probes that share a name share a row, and the row is broken while one of them
is. A new name starts a new history. Without the name, nothing of the probe is
shown.

## What it shows

- An outage shows after five minutes, by the same [rules](incidents.md) as the
  mails, and dates from its first failure. A muted service opens no incident, so
  the page shows no outage for it.
- A problem that comes and goes is one outage.
- A day is red when an outage touched it, however short. It is grey when the
  site was not watched yet.
- Only the public name and the times leave the Durable Object. Hosts, addresses,
  errors and services without a public name never do.
- When no pass ran for five minutes, the page says that the checks have stopped.

Visitors share a copy for 30 seconds, so a crowd does not reach the Durable
Object.

The page runs on Cloudflare like the sites it lists. When all of Cloudflare is
down, so is the page.
