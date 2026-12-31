# Incidents

An incident is one cause and all that fails because of it. The cause is a host
or a service. The times below are constants in
[src/incidents.ts](../src/incidents.ts).

## What opens one

A service has a problem when it reports one, when a probe fails, or when it goes
silent: two missed reports and one more minute.

A host is down when at least two of its services are silent and none of the
others reported after them. Everything that fails on it then belongs to the
host's incident. Otherwise each service has its own incident.

The first mail goes out once a problem has lasted 5 minutes.

## What closes one

When nothing has failed for 10 minutes, a reply in the same conversation says so
and tells how long it was broken.

After a host returns, its services get 30 minutes to catch up. What still fails
then is listed in that reply as still broken, and becomes the incident of its
own service.

## What stays quiet

- A problem that ends within 5 minutes.
- A problem that begins within 30 minutes of an open incident of its service. It
  joins that incident.
- A cause that returns within 6 hours. It continues its last incident. A reply
  says that it is broken again only when that lasts 30 minutes.

## The daily summary

It goes out at 8:00 in Lima with the notes of each service, the incidents that
have lasted 12 hours, and the ones that came back in the last day. When there is
nothing to say, no mail goes out.
