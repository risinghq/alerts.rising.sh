# Architecture

```
PUT report -> api -> Watch.report -> service/NAME
                                         |
cron, each minute -> Watch.pass -> checks -> incidents -> mail
                                                 |
                                                 v
                                     visitor <- page <- status
```

| Folder in `src`               | Owns                                            |
| ----------------------------- | ----------------------------------------------- |
| [api](../src/api)             | The requests, and who may make them             |
| [checks](../src/checks)       | What a service is, and what fails now           |
| [incidents](../src/incidents) | When a failure is an incident, and when it ends |
| [issues](../src/issues)       | The errors in code that Cloudflare reports      |
| [mail](../src/mail)           | The texts, the daily summary and the sending    |
| [status](../src/status)       | What the public may know, and the outage log    |
| [page](../src/page)           | The status page, in Solid                       |

A report goes through [routes.ts](../src/api/routes.ts), which finds the owner
of the token ([owners.ts](../src/api/owners.ts)) and checks the body
([definition.ts](../src/checks/definition.ts)). It ends in `Watch`
([watch.ts](../src/watch.ts)), the one Durable Object that holds all state.

Each minute the cron trigger in [index.ts](../src/index.ts) calls `Watch.pass`:

1. Ask every probed address ([probes.ts](../src/checks/probes.ts)).
2. List what fails now, silence included
   ([services.ts](../src/checks/services.ts)).
3. Move the incidents on ([incidents.ts](../src/incidents/incidents.ts)).
4. Record the outages of listed sites ([outages.ts](../src/status/outages.ts)).
5. Send the mails that are due ([mails.ts](../src/mail/mails.ts)), and at 8:00
   the daily summary ([digest.ts](../src/mail/digest.ts)).

A pass writes a record only when it changed. The recent failures that have not
opened an incident are kept apart
([recurrence.ts](../src/incidents/recurrence.ts)), so a problem that comes and
goes is noticed.

Steps 2 and 3 are pure functions of the services, the incidents and the time.

## Three ways to notice a failure

- A probe asks from outside. It notices a page that is gone or has lost its
  content.
- A report comes from a service that knows its own work, such as a bot whose
  last answers all failed. A report that only says "I run" proves nothing.
- An issue comes from Cloudflare ([issues.ts](../src/issues/issues.ts)). It
  notices the errors that only some visitors met. Agents read it at once from
  `/v1/open`, and the operator reads it in the daily summary. It opens no
  incident, because Cloudflare never says that an error has ended. It is over
  when it is resolved, or not heard for 7 days.

There is no liveness or readiness address for each service. Nothing here
restarts a Worker or takes it out of a pool, so nobody would act on the answer.

## The page

The page knows only `status` and [time.ts](../src/time.ts). The Worker hands it
the public status, so nothing private can reach a visitor through it. Each
component has its styles beside it, and [styles.css](../src/page/styles.css)
holds only the font, the colors and the bare elements.

## Who writes what

Requests write services, issues and mutes. Only a pass writes incidents, and one
pass runs at a time. A report that arrives while a mail is on its way therefore
cannot undo what the pass decided.

## Mails

An incident stores the last thing the operator was told. A mail is due while
that differs from the state of the incident, and it is recorded once it has
left. A mail that fails to leave, or gets no answer within 30 seconds, is due
again in the next pass. Each mail that left is kept for 90 days in the `mails`
table.

## What comes from Prometheus

| Idea there                                    | Here                                               |
| --------------------------------------------- | -------------------------------------------------- |
| `for` and `keep_firing_for` on a rule         | 5 minutes to open, 10 quiet minutes to close       |
| `avg_over_time(up[1h])` instead of one sample | 15 failed passes in an hour open an incident       |
| Grouping and inhibition                       | One incident per service, or per host that is down |
| Notify again when the group holds a new alert | One reply that names what joined                   |
| The notification log                          | `isTold` on each problem, and the `mails` table    |
| A deadline on each notification               | 30 seconds for a mail                              |
| Blackbox exporter                             | Probes, with an expected status or text            |

It has no metrics, query language or rule files. Services decide what a problem
is and report it, which keeps this a Worker without a server.

## Its own failures

A mail that bounces after it was accepted is noticed one mail late. Cloudflare
then suppresses the recipient, so it refuses the next mail, and `/health`
answers 503 as for any mail that does not leave.

A pass that comes more than 3 minutes after the last one restarts the clock for
silence, so an outage of this Worker is not blamed on the services.
