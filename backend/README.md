# Backend services

Sibling packages. Python services have a `pyproject.toml`; identity has a TypeScript package. Each has a Docker image.
The system map is [Architecture](../docs/architecture.md).

| Path | Role | Port |
| --- | --- | --- |
| [`auth/`](auth/) | LaLiga pairing, vault and external JWT verification | 8000 |
| [`identity/`](identity/) | Better Auth login, recovery, sessions, JWTs | 8003 |
| [`api/`](api/) | Fantasy routes, favorites and scouting storage | 8001 |
| API image: `fantasy-scouting-worker` | Read-only background market/clause monitoring | None |
| API image: `fantasy-auto-market-worker` | Executes the market writes users armed in auto-market rules | None |
| [`scraping/`](scraping/) | Private FutbolFantasy scraper and profile parser | 8002 |
| [`observability/`](observability/) | Shared logging and tracing package (`fantasy_observability`) | None |

The Python services depend on [`observability/`](observability/) as an editable uv path
dependency. Their Docker builds need it as a named build context:
`docker buildx build --build-context observability=backend/observability backend/<service>`
(Compose passes it through `additional_contexts`).

Do not nest a second `.git` here. Feature routes:
[API docs](../docs/api/README.md).
