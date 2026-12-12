# Logging and tracing

Every Python process (auth, API, both workers, the CLIs, the radar job and scraping) logs and
traces through the shared [`fantasy_observability`](../../backend/observability/README.md)
package. This page says how to read the output, how to turn export on, and which code to
trace. The package README has the full API, settings and measured overhead.

## Reading a line

```text
{time} | {date} | {relative_file_path} | {method_or_function} | {log_level} | {log_message} | {latency}
12:03:41.512 | 2026-12-06 | backend.api.src.fantasy_api.clients.openweather.py | OpenWeatherClient.forecast(self, lat: float, lon) -> dict[str, object] | INFO | completed | 12.34 ms
```

- Time and date are UTC. The method field is the traced callable that is running.
- Messages are one line. An exception shows its type, never its text.
- Caps, in characters: path 60, method 60, message 200, whole line 400, span attribute
  values 256. `…` marks a cut.
- `LOG_FORMAT=json` writes the same fields, plus `trace_id`, `span_id` and `request_id`, as one
  JSON object per line.
- Each HTTP service writes one access line per request (none for health probes) and returns
  `X-Request-Id`. The caller's `traceparent` is joined, so one request has one trace across
  API, auth and scraping.
- CLIs log on stderr; stdout carries only their output.

A request, worker tick, job run or scrape writes at most about 10 INFO lines. Service,
repository and parser spans complete at DEBUG; routes, outbound clients, worker ticks and CLI
commands complete at INFO.

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_ENV` | `local` | `local`, `development` or `production` |
| `OTEL_ENABLED` | on only in `production` | OTLP export of spans and logs |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | unset | OTLP/HTTP base URL, such as `http://otel-collector:4318` |
| `OTEL_SERVICE_NAME` | `laliga-fantasy-builder-<service>` | `service.name` resource attribute |
| `OTEL_TRACES_SAMPLER`, `OTEL_TRACES_SAMPLER_ARG` | always on | Standard SDK sampler variables |
| `LOG_LEVEL` | `INFO` | Root level |
| `LOG_FORMAT` | `pipe` | `pipe` or `json` (`LOG_JSON=true` is the legacy spelling) |
| `TRACE_METHODS` | `true` | `false` makes every traced wrapper a pass-through |
| `LOG_MAX_*_CHARS`, `OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT` | see the caps above | Field caps |

## Locally

Nothing is exported by default. To see spans:

```bash
uv run poe up-otel
```

It starts the `apps` and `otel` Compose profiles with `OTEL_ENABLED=true` and the endpoint set
to the local collector, which prints what it receives with its `debug` exporter
(`docker compose logs -f otel-collector`). Set `LOG_FORMAT=json` in a service's `.env` to see
`trace_id` on every line. Nothing leaves the machine.

The Compose collector sits only on the internal network, so only containers reach it. To
trace services started with `uv run` on the host, run the same image with
`-p 127.0.0.1:4318:4318` and the same config, and set
`OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318`.

To check propagation, send one request through the API and search each service's JSON lines
for its `trace_id`: the API, auth and scraping lines of that request share it, and the
collector shows spans from all three `service.name`s with that trace id.

## In production

The VM runs an OpenTelemetry Collector that writes traces to Cloud Trace and logs, with their
trace ids, to Cloud Logging. Setup, credentials, rollout and rollback are in
[Tracing and logs](../../infra/gcp/README.md#tracing-and-logs). The free-tier estimate is in
the [cost architecture](google-cloud-cost-architecture.md#telemetry).

## Adding tracing

Tracing is opt-in, method by method:

```python
from fantasy_observability import TracedService, no_trace, traced


class MarketService(TracedService):
    __traced__ = ("create_bid",)  # opt in by name ...

    async def create_bid(self, ...) -> Bid: ...

    @traced(level="DEBUG")  # ... or with the decorator
    async def refresh(self) -> None: ...

    def _to_model(self, raw: dict) -> Bid: ...  # unmarked: never wrapped


@no_trace  # excluded even under a TracedAPIRouter
async def internal_probe() -> None: ...
```

Use the base that matches the layer: `TracedClient` for outbound HTTP (INFO, span kind client),
`TracedRepository` for storage and Fantasy writes, `TracedService` for use cases,
`TracedWorker` for ticks, `TracedAPIRouter` for routes, and `@traced` for functions. A CLI
`main` uses `cli_command` in `fantasy_api.observability`. Pydantic models, enums, exceptions and
`Protocol` ports keep their own metaclasses; trace their adapters.

### Which methods are important

Trace a method when it is one of these:

- An entry point: a route, a worker tick, a job run or a CLI command.
- A process boundary: an outbound HTTP call, a database or Redis operation that writes or that
  a request waits on.
- A state change, above all a Fantasy write: listing, offers, bids, clauses, shields and
  lineups.
- A use case a route or worker calls once, or a known expensive computation such as the lineup
  solver or a radar step.

Do not trace getters, mappers, validators, private helpers, per-row loops, model code, or parser
internals (`dom`, `normalise`, `markdown`, `models`). The parser traces only the page parse and
one span per extractor family. If a method runs hundreds of times per request, it is not
important.

### Conformance

Each service keeps the full list of traced classes, methods and functions in
`tests/tracing_manifest.json`. `tests/test_tracing_manifest.py` compares it with the code, and
CI runs it in the "Tracing conformance" step. It fails when a method is traced or untraced by
accident. After an intended change, regenerate the list from the service directory and commit
it with the change:

```bash
uv run python -m fantasy_observability.inventory fantasy_api > tests/tracing_manifest.json
```

Use `fantasy_auth` or `fantasy_scraping` from their own directories.

## Security rules

- Arguments and return values are never recorded, in spans or lines.
- Never log or annotate LaLiga bearers, `Authorization` headers, vault values, service tokens,
  cookies or raw upstream bodies. `RedactionFilter` masks bearer- and JWT-shaped strings, but it
  is a safety net, not a licence.
- Identify users only by the verified JWT `sub`, never by a caller-supplied id.
- `annotate()` takes safe metadata only: host, method, a URL template, status codes, rule ids
  and outcomes. Never raw URLs with ids, bodies, page content or player names.
- Instrumentation never changes behaviour. Exceptions propagate unchanged. Auto-market writes
  stay claimed first and are never retried; their outcome is audited after the write. Robots,
  rate limits and retries are untouched.
