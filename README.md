# status.rising.sh

An alert service and a [status page](https://status.rising.sh) in one Cloudflare
Worker. Services report what is wrong with them. The Worker groups the problems
by cause, sends one mail per outage, not one per symptom, and shows the public
which sites work.

```sh
bun install
bun run dev
```

Define a service, then report its problems. A report is the full list, so an
empty one says that all works:

```sh
curl -X PUT https://status.rising.sh/v1/services/shop \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title": "Shop", "host": "basement", "reportsEvery": 60}'

curl -X PUT https://status.rising.sh/v1/services/shop/report \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"problems": [{"id": "queue", "title": "Orders are not leaving"}]}'
```

- One incident per cause. When a computer goes down, its services share a mail.
- A mail when something stays broken for five minutes, and a reply in the same
  conversation when it works again.
- A service that stops reporting is a problem too.
- Addresses are checked each minute from outside.
- A problem that returns within six hours continues its incident.
- Notes, such as counts of log errors, go in one daily summary.
- Hosts and services can be muted during planned work.
- The public page shows only the sites that were given a listing, and their last
  90 days.

The [manual](docs/README.md) has the rest.
