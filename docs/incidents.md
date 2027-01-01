# Incidents

An incident is one cause and all that fails because of it. The cause is a host
or a service. The times below are constants in
[incidents.ts](../src/incidents/incidents.ts).

## What opens one

A service has a problem when it reports one, when a probe fails, or when it goes
silent: two missed reports and one more minute. A reported problem stands until
the next report is due, or until the next report when the service has no
`reportsEvery`.

A host is down when at least two of its services are silent and none of the
others reported after them. Everything that fails on it then belongs to the
host's incident. Otherwise each service has its own incident.

The first mail goes out once a problem has lasted 5 minutes, or has failed in 15
of the passes of the last hour. The mail then says that it comes and goes.

## What adds to one

A problem that begins within 30 minutes of an open incident of its service joins
it. Once it has lasted 5 minutes, a reply in the same conversation names it. The
reply waits until 10 minutes after the last mail, so that several share it.

A host's incident sends no such reply: what fails on it is an effect of the
outage.

## What closes one

When nothing has failed for 10 minutes, a reply in the same conversation says so
and tells how long it was broken.

After a host returns, its services get 30 minutes to catch up. What still fails
then is listed in that reply as still broken, and becomes the incident of its
own service.

## What stays quiet

- A problem that ends within 5 minutes and does not keep coming back.
- A cause that returns within 6 hours. It continues its last incident. A reply
  says that it is broken again only when that lasts 30 minutes.

## The daily summary

It goes out at 8:00 in Lima with the notes of each service, the incidents that
have lasted 12 hours, the ones that came back in the last day, and the new
errors in the code of the Workers. When there is nothing to say, no mail goes
out.

An error is told once, and again only when it returns after someone resolved it
in Cloudflare. One that is resolved before 8:00 is left out, and so is a scanner
that looks for secret files.
