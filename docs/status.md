# Status page

`https://status.rising.sh` shows anyone which sites work now, and which days of
the last 90 had an outage.

## Add a site

Give its probe a `listing` in the [definition](api.md#define-a-service):

```json
{
  "id": "home",
  "title": "The shop does not open",
  "url": "https://shop.example.org/health",
  "listing": {
    "name": "Shop",
    "group": "Apps",
    "link": "https://shop.example.org/",
    "about": "Coffee and tea, sent to your door."
  }
}
```

Probes that share a name are one site, which is broken while one of them is. The
first listing describes it. A new name starts a new history. Without a listing,
nothing of the probe is shown.

Sites with the same `group` share a row that opens to show each of them. The
biggest group comes first.

## What it shows

- An outage shows after five minutes, by the same [rules](incidents.md) as the
  mails, and dates from its first failure. A muted service opens no incident, so
  the page shows no outage for it.
- A problem that comes and goes is one outage.
- A day is amber when the site was broken for less than an hour of it, and red
  from an hour on. It is grey when the site was not watched yet. Point at a day,
  or move to it with the arrow keys, to read what broke and for how long.
- A group's day is that of its worst site. Its uptime is the average of its
  sites. Uptime counts only the time in which a site was watched.
- Sites that broke at the same moment are one past outage.
- Only the listing and the times leave the Durable Object. Hosts, checked
  addresses, errors and probes without a listing never do.
- When no pass ran for five minutes, the page says that the checks have stopped.

An open page reads the status again each minute. Visitors share a copy for 30
seconds, so a crowd does not reach the Durable Object.

The page runs on Cloudflare like the sites it lists. When all of Cloudflare is
down, so is the page.
