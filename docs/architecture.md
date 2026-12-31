# Architecture

```
PUT report -> api.ts -> Watch.report -> service/NAME
                                             |
cron, each minute -> Watch.pass -> probes -> advance -> incident/ID -> mail
```

A report goes through [api.ts](../src/api.ts), which finds the owner of the
token ([owners.ts](../src/owners.ts)) and checks the body
([requests.ts](../src/requests.ts)). It ends in `Watch`
([watch.ts](../src/watch.ts)), the one Durable Object that holds all state.

Each minute the cron trigger in [index.ts](../src/index.ts) calls `Watch.pass`:

1. Ask every probed address ([probes.ts](../src/probes.ts)).
2. List what fails now, silence included ([services.ts](../src/services.ts)).
3. Move the incidents on ([incidents.ts](../src/incidents.ts)).
4. Send the mails that are due ([mails.ts](../src/mails.ts)), and at 8:00 the
   daily summary ([digest.ts](../src/digest.ts)).

Steps 2 and 3 are pure functions of the services, the incidents and the time.

## Who writes what

Requests write services and mutes. Only a pass writes incidents, and one pass
runs at a time. A report that arrives while a mail is on its way therefore
cannot undo what the pass decided.

## Mails

An incident stores the last thing the operator was told. A mail is due while
that differs from the state of the incident, and it is recorded once it has
left. A mail that fails to leave is due again in the next pass.

## Its own failures

A pass that comes more than 3 minutes after the last one restarts the clock for
silence, so an outage of this Worker is not blamed on the services.
