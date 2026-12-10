# fantasy-observability

Shared logging and tracing for the Python services (`api` with its workers and CLIs, `auth`,
`scraping`). Import name `fantasy_observability`. Services consume it as a uv path dependency.

## Line format

Every console line has seven pipe-separated fields:

```text
{time} | {date} | {relative_file_path} | {method_or_function} | {log_level} | {log_message} | {latency}
12:03:41.512 | 2026-12-06 | backend.api.src.fantasy_api.clients.openweather.py | Weather.forecast(self, lat: float, lon) -> dict[str, object] | INFO | completed | 12.34 ms
```

- Time and date are UTC.
- The path is repo-relative and dotted. An over-long path is cut on the left, so the file name
  stays visible.
- The method field is the traced callable that is running (so a plain `logger.info()` inside a
  traced method shows that method), otherwise the record's function name. An over-long
  signature is cut on the right.
- Messages are single-lined: `|`, `\` and line breaks are escaped. A record with an exception
  shows only the exception type, never its text.
- Latency is `12.34 ms` on completion and access lines, `-` elsewhere.
- Caps (characters, `…` marks a cut): path 60, method 60, message 200, whole line 400 (applied
  last), span attribute values 256.

`LOG_FORMAT=json` writes the same fields, caps and trace ids as one JSON object per line.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_ENV` | `local` | `local`, `development` or `production` |
| `OTEL_ENABLED` | on only in `production` | OTLP export of spans and logs |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | unset | OTLP/HTTP base URL, e.g. `http://otel-collector:4318`; a legacy `/v1/traces` suffix is dropped |
| `OTEL_SERVICE_NAME` | the service name | `service.name` resource attribute |
| `LOG_LEVEL` | `INFO` | Root level |
| `LOG_FORMAT` | `pipe` | `pipe` or `json` |
| `TRACE_METHODS` | `true` | `false` turns every traced wrapper into a pass-through |
| `TRACE_SIGNATURES` | `true` | `false` shows `Class.method` instead of the full signature |
| `LOG_MAX_PATH_CHARS` | 60 | Path field cap |
| `LOG_MAX_METHOD_CHARS` | 60 | Method field cap |
| `LOG_MAX_MESSAGE_CHARS` | 200 | Message field cap |
| `LOG_MAX_LINE_CHARS` | 400 | Whole line cap |
| `OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT` | 256 | Span attribute value cap |

## Usage

```python
from fantasy_observability import ObservabilitySettings, TracedClient, configure_observability, traced

configure_observability("api", ObservabilitySettings(), app=app)  # once per process


class WeatherClient(TracedClient):
    __traced__ = ("forecast",)  # opt in by name ...

    async def forecast(self, lat: float, lon: float) -> dict[str, object]: ...

    @traced(level="DEBUG")  # ... or with the decorator
    async def refresh(self) -> None: ...

    def _map(self, raw: dict) -> dict: ...  # unmarked: never wrapped
```

Tracing is opt-in. Only methods decorated with `@traced` or named in `__traced__` are wrapped;
`TracedMeta` fails at import time when `__traced__` names a missing method, and leaves every
other method untouched. Trace a method when it is an entry point (route, worker tick or job, CLI
command), crosses a process boundary (HTTP, database, Redis), changes state or writes on Fantasy,
or is a known expensive computation. Never trace getters, mappers, validators, private helpers or
parser internals. `@no_trace` excludes a callable from routers and lists.

| Base | Completion level | Span kind | `layer` |
| --- | --- | --- | --- |
| `Traced` | DEBUG | internal | `app` |
| `TracedService` | DEBUG | internal | `service` |
| `TracedRepository` | DEBUG | internal | `repository` |
| `TracedClient` | INFO | client | `client` |
| `TracedWorker` | INFO | internal | `worker` |
| `TracedAPIRouter` routes | INFO | internal | `route` |

Pydantic models, Enums, exceptions and `typing.Protocol` ports keep their own metaclasses and are
never `Traced`; trace their adapters instead.

A traced call opens a span named `Class.method`, times it, and logs one completion line with
the latency. On an exception it records only the exception type, sets status ERROR, logs one
ERROR line without the exception message and re-raises the same exception. **Arguments and
return values are never recorded.** Sync, async, generator and async-generator callables, static
and class methods are supported; `inspect.signature` and `__wrapped__` are preserved, so FastAPI
dependency injection and CLIs keep working.

Inside a traced call, `annotate({"server.address": host, "http.response.status_code": 200})`
adds a few safe attributes to its span (strings are cut to the attribute cap). It does nothing
without an active span. Never pass arguments, bodies, raw URLs with ids, or tokens.

For outbound httpx calls, pass `httpx.AsyncClient(event_hooks=http_event_hooks())`. The span of
the traced method that sends a request then gets `server.address`, `http.request.method`,
`url.template` (segments with digits become `{id}`, `v4` stays; no query string) and
`http.response.status_code`. Headers and bodies are never read.

### FastAPI

```python
from fantasy_observability.asgi import RequestContextMiddleware, TracedAPIRouter, outbound_headers

router = TracedAPIRouter()  # every route endpoint traced at INFO, health paths excluded
# Health paths: /health, /health/live, /health/ready, /healthz, /ready, /readyz, /livez
app.add_middleware(RequestContextMiddleware)  # X-Request-Id in and out, one access line,
                                              # joins an incoming traceparent
httpx.get(url, headers=outbound_headers())  # forwards X-Request-Id and traceparent
```

### Export

With export on, `configure_observability` creates tracer and logger providers with OTLP/HTTP
exporters (`/v1/traces` and `/v1/logs` under the base endpoint), with `service.name`,
`service.version` and `deployment.environment` on the resource, and instruments FastAPI, httpx,
asyncpg and redis when their instrumentors are installed (`fantasy-observability[otlp,fastapi,httpx,asyncpg,redis]`).
Without export no provider or exporter is created and the console lines still print. Call
`flush()` before a short-lived process exits and `shutdown()` on service shutdown.

### Redaction

`RedactionFilter` masks `Bearer ...` values, JWT-shaped strings and `secret=value` pairs in every
message. It is a safety net, not the plan: never log tokens, vault values or `Authorization`
headers.

### Tests

```python
# conftest.py
pytest_plugins = ["fantasy_observability.testing"]


def test_forecast_logs_one_line(pipe_logs, span_exporter):
    ...
    assert len(pipe_logs.at("INFO")) == 1
    assert span_exporter.get_finished_spans()[0].name == "WeatherClient.forecast"
```

## Overhead

Measured with `uv run python scripts/benchmark.py` (Apple M-series, Python 3.14, export off,
best of five runs of 200 000 calls):

| Call | Per call |
| --- | --- |
| Plain method | 0.04 µs |
| Traced, completion line below the log level | 0.81 µs |
| Traced, completion line written | 11.16 µs |

## Wiring

`backend/api`, `backend/auth` and `backend/scraping` declare
`fantasy-observability = { path = "../observability", editable = true }` under
`[tool.uv.sources]`, so their `uv.lock` pins it and `uv sync --locked` works. The Dockerfiles copy
the named build context `observability` to `/observability` before `uv sync --locked`; Compose
sets it with `additional_contexts` and CI with `--build-context observability=backend/observability`.
`poe lint`, `poe format`, `poe test`, pre-commit and CI cover this package.

## Development

```bash
cd backend/observability && uv run pytest --cov=src --cov-report=term-missing --cov-fail-under=90
```
