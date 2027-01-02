#!/usr/bin/env bash
# Introlee on localhost: Postgres + Redis (inroad-sourcing's compose containers,
# loopback only), inroad-sourcing API + its local worker, inroad-intelligence
# API + worker (opportunity alerts), inroad-api with the sourcing research
# backend, and inroad-web.
#
#   local/introlee-local.sh up [dev|acceptance|validation|signals] [--mock-olostep] [--gemini|--fixture-extraction]
#   local/introlee-local.sh eval run [--profiles a,b] | eval report <run dir>
#   local/introlee-local.sh up validation --fresh --headless --cassette record|replay|extend
#     (the matching eval stack: sourcing API + both workers only, on its own
#     ports, so it runs next to dev; Olostep recorded to or replayed from
#     ~/.inroad-local/validation/olostep-cassette.json)
#   local/introlee-local.sh down [dev|acceptance]
#   local/introlee-local.sh status [dev|acceptance]
#   local/introlee-local.sh restart|stop|start <api|api-worker|web|sourcing-api|sourcing-worker|intel-api|intel-worker> [dev|acceptance]
#   local/introlee-local.sh up acceptance --fresh   (recreates ONLY the acceptance
#     profile's own databases and Redis DBs, so a test run starts clean)
#   local/introlee-local.sh up signals [--seed-from-dev]
#     (the job seeker's evidence stack, on ports 3200/8200-8202: every free
#     collector, the opportunity index, live Olostep discovery under a daily
#     cap. --seed-from-dev first copies dev's sourcing data into it, reading
#     dev only.)
#   local/introlee-local.sh coverage [signals|dev] [--project] [--out DIR]
#     (opportunity index coverage report for that profile's sourcing DB)
#
# Each profile has its own databases, Redis DBs and queues, created on first
# use; nothing else is touched. Extraction is stubbed (no LLM calls) unless
# --gemini (real, budgeted calls) or --fixture-extraction is given. Olostep
# is used only if OLOSTEP_COLLECTION_ENABLED=true in introlee-sourcing/.env, or
# mocked with --mock-olostep. Secrets stay in the repos' .env files: URLs are
# derived from them and exported, never printed or passed on a command line.
# INROAD_API_APP=module:app starts the API from another ASGI app (an
# acceptance fixture that stubs the model); PYTHONPATH must reach it.
# Service-token trust for inroad-intelligence is set up once with
# local/link-intelligence.py (see its docstring).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
API="$ROOT/introlee-api"
SRC="$ROOT/introlee-sourcing"
INTEL="$ROOT/introlee-intelligence"
WEB="$ROOT/introlee-web"
CMD="${1:-}"
SERVICE=""
if [[ "$CMD" =~ ^(restart|stop|start)$ ]]; then SERVICE="${2:-}"; shift || true; fi
PROFILE="${2:-dev}"
[[ "$PROFILE" == --* ]] && PROFILE=dev
# eval always targets the validation profile; everything after it goes to
# inroad-api's evals/matching/run.py.
EVAL_ARGS=()
if [[ "$CMD" == eval ]]; then EVAL_ARGS=("${@:2}"); PROFILE=validation; set -- "$CMD"; fi
MOCK_OLOSTEP=0
FRESH=0
GEMINI=0
FIXTURE=0
HEADLESS=0
SEED_FROM_DEV=0
CASSETTE=""
prev=""
for arg in "$@"; do
  [[ "$prev" == "--cassette" ]] && CASSETTE="$arg"
  prev="$arg"
  [[ "$arg" == "--headless" ]] && HEADLESS=1
  [[ "$arg" == "--fixture-extraction" ]] && FIXTURE=1
  [[ "$arg" == "--mock-olostep" ]] && MOCK_OLOSTEP=1
  [[ "$arg" == "--fresh" ]] && FRESH=1
  [[ "$arg" == "--gemini" ]] && GEMINI=1
  [[ "$arg" == "--seed-from-dev" ]] && SEED_FROM_DEV=1
done
# coverage passes everything after the profile to the report script.
COVERAGE_ARGS=()
if [[ "$CMD" == coverage ]]; then
  PROFILE="${2:-signals}"; [[ "$PROFILE" == --* ]] && PROFILE=signals
  for arg in "${@:2}"; do [[ "$arg" == "$PROFILE" ]] || COVERAGE_ARGS+=("$arg"); done
fi

# Company signals (company pages only: no GDELT, no unsafe discovery fallback)
# and people, for this profile's sourcing processes only - never in .env, so
# tests and other processes keep every collector off. inroad-api is the only
# caller. PEOPLE_SUPPRESSION_KEYS comes from introlee-sourcing/.env.
COLLECTORS=(
  ENV=development
  SIGNAL_COLLECTION_ENABLED=true SIGNAL_PROVIDER_FIRST_PARTY_ENABLED=true
  SIGNAL_PROVIDER_GDELT_ENABLED=false SIGNAL_DISCOVERY_FALLBACK_ENABLED=false
  'SIGNAL_COLLECT_CALLERS=["inroad-api"]' 'SIGNAL_READ_CALLERS=["inroad-api","inroad-intelligence"]'
  PEOPLE_COLLECTION_ENABLED=true PEOPLE_PROVIDER_FIRST_PARTY_ENABLED=true PEOPLE_READ_ENABLED=true
  'PEOPLE_COLLECT_CALLERS=["inroad-api"]' 'PEOPLE_READ_CALLERS=["inroad-api"]'
  PEOPLE_QUOTA_RUN_REQUESTS_PER_HOUR=60
  # Hacker News hiring intake: the worker's cron every 3 hours reads the
  # monthly thread and matches posts to company sites (real HN API and sites).
  HN_INTAKE_ENABLED=true
  # Hacker News job stories ("Acme (YC W25) Is Hiring ..."), same cadence.
  HN_JOB_INTAKE_ENABLED=true
  # Funding signals merged into rounds (GET /v1/funding-rounds), every 30 minutes.
  FUNDING_INDEX_ENABLED=true
  # Investors' own portfolio pages, weekly, and their companies' job boards.
  PORTFOLIO_INTAKE_ENABLED=true
  # On by default in sourcing, and the local worker refuses to start with them.
  LIVE_JOB_SEARCH_ENABLED=false HIMALAYAS_JOB_SEARCH_ENABLED=false
)

case "$PROFILE" in
  dev)
    API_DB=inroad_api_dev; API_REDIS=2; API_QUEUE=arq:queue-dev
    SRC_DB=inroad_sourcing_dev; SRC_REDIS=3; SRC_QUEUE=arq:sourcing-dev
    INTEL_DB=inroad_intel_dev; INTEL_REDIS=4; INTEL_QUEUE=arq:intelligence-dev ;;
  acceptance)
    API_DB=inroad_api_acceptance; API_REDIS=12; API_QUEUE=arq:queue-acceptance
    SRC_DB=inroad_sourcing_acceptance; SRC_REDIS=13; SRC_QUEUE=arq:sourcing-acceptance
    INTEL_DB=inroad_intel_acceptance; INTEL_REDIS=14; INTEL_QUEUE=arq:intelligence-acceptance ;;
  validation)
    API_DB=inroad_api_validation; API_REDIS=10; API_QUEUE=arq:queue-validation
    SRC_DB=inroad_sourcing_validation; SRC_REDIS=11; SRC_QUEUE=arq:sourcing-validation
    INTEL_DB=inroad_intel_validation; INTEL_REDIS=15; INTEL_QUEUE=arq:intelligence-validation ;;
  signals)
    API_DB=inroad_api_signals; API_REDIS=5; API_QUEUE=arq:queue-signals
    SRC_DB=inroad_sourcing_signals; SRC_REDIS=6; SRC_QUEUE=arq:sourcing-signals
    INTEL_DB=inroad_intel_signals; INTEL_REDIS=8; INTEL_QUEUE=arq:intelligence-signals ;;
  *) echo "unknown profile: $PROFILE" >&2; exit 2 ;;
esac
# validation gets its own ports so the eval stack can run next to dev.
PORT_BASE=0
[[ "$PROFILE" == validation ]] && PORT_BASE=100
[[ "$PROFILE" == signals ]] && PORT_BASE=200
WEB_PORT=$((3000 + PORT_BASE)); API_PORT=$((8000 + PORT_BASE))
SRC_PORT=$((8001 + PORT_BASE)); INTEL_PORT=$((8002 + PORT_BASE))

STATE="$HOME/.inroad-local/$PROFILE"
mkdir -p "$STATE"
chmod 700 "$HOME/.inroad-local" "$STATE"

# Company discovery (job matching) only against the mocked Olostep: live
# discovery has not been approved. The dev worker refuses the flag otherwise.
if [[ -n "$CASSETTE" ]]; then
  [[ "$CASSETTE" =~ ^(record|replay|extend)$ ]] || { echo "--cassette takes record, replay or extend" >&2; exit 2; }
  [[ "$PROFILE" == validation ]] || { echo "--cassette is only for the validation profile" >&2; exit 2; }
  echo "$CASSETTE" >"$STATE/cassette"
fi
[[ "$CMD" == up && -z "$CASSETTE" ]] && rm -f "$STATE/cassette"
if [[ "$CMD" == up ]]; then
  if [[ "$HEADLESS" == 1 ]]; then touch "$STATE/headless"; else rm -f "$STATE/headless"; fi
fi
[[ -f "$STATE/headless" ]] && HEADLESS=1
CASSETTE_FILE="$STATE/olostep-cassette.json"
if [[ "$MOCK_OLOSTEP" == 1 || -f "$STATE/mock-olostep" || -f "$STATE/cassette" ]]; then
  COLLECTORS+=(COMPANY_DISCOVERY_ENABLED=true)
fi
# The signals profile: every keyless collector, the opportunity index and live
# Olostep (discovery and register lead names only; research gap-filling stays
# off). The daily cap is the hard stop on Olostep credits for the whole stack.
# Keyed sources (Companies House, GitHub orgs, INSEE) stay off until their keys
# are set, GDELT and the signal discovery fallback until their gates pass.
if [[ "$PROFILE" == signals ]]; then
  COLLECTORS+=(
    OPPORTUNITY_INDEX_ENABLED=true
    'RESEARCH_READ_CALLERS=["inroad-api"]' 'RESEARCH_COLLECT_CALLERS=["inroad-api"]'
    COMPANY_DISCOVERY_ENABLED=true RUNTIME_SEARCH_ENABLED=true
    COMPANY_DISCOVERY_OPEN_WEB_ENABLED="${INROAD_SIGNALS_OPEN_WEB:-false}"
    OLOSTEP_COLLECTION_ENABLED=false
    OLOSTEP_MAX_CALLS_PER_DAY="${INROAD_SIGNALS_OLOSTEP_PER_DAY:-150}"
    JOB_INGESTION_ENABLED=true JOB_INDEX_REFRESH_ENABLED=true ATS_REFRESH_ENABLED=true
    JOB_INDEX_REFRESH_BOARDS_PER_RUN="${INROAD_SIGNALS_BOARDS_PER_RUN:-100}"
    JOB_DESCRIPTION_RETENTION_ENABLED=true UK_SPONSOR_REGISTER_ENABLED=true
    REGISTER_PROCESSING_ENABLED=true
    BLUESKY_INTAKE_ENABLED=true SEC_EDGAR_INTAKE_ENABLED=true IRELAND_CRO_INTAKE_ENABLED=true
    SINGAPORE_ACRA_INTAKE_ENABLED=true CANADA_CORPORATIONS_INTAKE_ENABLED=true
    NL_IND_REGISTER_ENABLED=true SBIR_INTAKE_ENABLED=true YC_INTAKE_ENABLED=true
    BETALIST_INTAKE_ENABLED=true NORWAY_BRREG_INTAKE_ENABLED=true FINLAND_PRH_INTAKE_ENABLED=true
    CZECH_ARES_INTAKE_ENABLED=true ESTONIA_ARIREGISTER_INTAKE_ENABLED=true
    GLEIF_LEI_INTAKE_ENABLED=true EU_CORDIS_INTAKE_ENABLED=true US_USASPENDING_INTAKE_ENABLED=true
    EU_TED_INTAKE_ENABLED=true ISRAEL_COMPANIES_INTAKE_ENABLED=true
    EIC_ACCELERATOR_INTAKE_ENABLED=true ATS_BOARD_LIST_INTAKE_ENABLED=true
    NIH_REPORTER_INTAKE_ENABLED=true INNOVATE_UK_INTAKE_ENABLED=true
    WIKIDATA_FOUNDERS_INTAKE_ENABLED=true YC_FOUNDERS_ENABLED=true HN_HIRING_CONTACTS_ENABLED=true
    REMOTIVE_JOBS_INTAKE_ENABLED=true REMOTEOK_JOBS_INTAKE_ENABLED=true
    JOBBOARD_DEUTSCHLAND_INTAKE_ENABLED=true JOBTECH_SE_INTAKE_ENABLED=true
    WEWORKREMOTELY_INTAKE_ENABLED=true HIMALAYAS_INTAKE_ENABLED=true JOBICY_INTAKE_ENABLED=true
    WORKINGNOMADS_INTAKE_ENABLED=true MYJOBMAG_INTAKE_ENABLED=true NODESK_INTAKE_ENABLED=true
    LANDINGJOBS_INTAKE_ENABLED=true WORKINLUXEMBOURG_JOBS_ENABLED=true
  )
fi
# Eval runs measure discovery and fit: research gap-filling would spend 1-2
# Olostep calls per company. INROAD_EVAL_RESEARCH_OLOSTEP=true keeps it.
if [[ -f "$STATE/cassette" ]]; then
  COLLECTORS+=(OLOSTEP_COLLECTION_ENABLED="${INROAD_EVAL_RESEARCH_OLOSTEP:-false}")
  # Discovery's open-web search spends Gemini calls: opt in per eval run.
  COLLECTORS+=(COMPANY_DISCOVERY_OPEN_WEB_ENABLED="${INROAD_EVAL_OPEN_WEB:-false}")
fi

db_url() {  # db_url <repo> <expected base db> <target db>
  (cd "$1" && .venv/bin/python -c "
from app.core.settings import settings as s
base, _, name = s.database_url.rpartition('/')
assert name == '$2', 'unexpected DATABASE_URL in .env'
print(f'{base}/$3')")
}

listening() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -1; }

wait_http() {  # wait_http <url> <seconds>
  for _ in $(seq 1 "$2"); do
    curl -fs -o /dev/null "$1" && return 0
    sleep 1
  done
  return 1
}

start() {  # start <name> <dir> <command...>  (env already exported)
  local name="$1" dir="$2"; shift 2
  # exec: the recorded pid is the service itself, and no wrapper shell keeps
  # this script's stdout open.
  (cd "$dir" && exec nohup "$@" >"$STATE/$name.log" 2>&1 </dev/null) &
  echo $! >"$STATE/$name.pid"
}

urls() {
  SRC_URL="$(db_url "$SRC" inroad "$SRC_DB")"
  API_URL="$(db_url "$API" inroad_api "$API_DB")"
  INTEL_URL="$(db_url "$INTEL" inroad_intel_dev "$INTEL_DB")"
}

# Explicit, never inherited from .env: sourcing for research and matching
# discovery, research completed by the API worker. Legacy is opt-in only.
API_FLAGS=(INROAD_RESEARCH_BACKEND=sourcing INROAD_MATCH_DISCOVERY_BACKEND=sourcing
  INROAD_RESEARCH_ORCHESTRATION=job INROAD_SOURCING_BASE_URL=http://127.0.0.1:$SRC_PORT)
[[ "$PORT_BASE" == 0 ]] || API_FLAGS+=(ALLOWED_ORIGIN=http://localhost:$WEB_PORT APP_URL=http://localhost:$WEB_PORT)
# Headless (the eval stack) runs no intelligence service: the API's
# opportunity sync is a no-op without a URL.
[[ "$HEADLESS" == 1 ]] || API_FLAGS+=(INROAD_INTELLIGENCE_BASE_URL=http://127.0.0.1:$INTEL_PORT)
# Repeated acceptance and eval runs sign up and match from one address far
# faster than a person; dev keeps the limits on so they can be seen working.
[[ "$PROFILE" == dev ]] || API_FLAGS+=(INROAD_RATE_LIMIT_ENABLED=false)
[[ "$PROFILE" == signals ]] && API_FLAGS+=(INROAD_JOB_SEEKER_READINESS_ENABLED=true INROAD_JOB_SEEKER_EVIDENCE_ENABLED=true)

# Opportunity matching: reads this profile's sourcing signal feed.
INTEL_FLAGS=(ENV=development OPPORTUNITY_MATCHING_ENABLED=true SOURCING_BASE_URL=http://127.0.0.1:$SRC_PORT)

start_service() {  # each service gets exactly its own environment
  case "$1" in
    sourcing-api)
      DATABASE_URL="$SRC_URL" REDIS_URL="redis://localhost:6379/$SRC_REDIS" ARQ_QUEUE_NAME="$SRC_QUEUE" \
        start sourcing-api "$SRC" env "${COLLECTORS[@]}" .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port "$SRC_PORT" \
          --timeout-graceful-shutdown 3 ;;
    sourcing-worker)
      local args=(--profile "$PROFILE")
      [[ "$MOCK_OLOSTEP" == 1 || -f "$STATE/mock-olostep" ]] && args+=(--mock-olostep)
      [[ "$MOCK_OLOSTEP" == 1 ]] && touch "$STATE/mock-olostep"
      [[ "$GEMINI" == 1 || -f "$STATE/gemini" ]] && args+=(--extraction llm --max-llm-calls "${INROAD_MAX_LLM_CALLS:-40}")
      [[ "$GEMINI" == 1 ]] && touch "$STATE/gemini"
      [[ "$FIXTURE" == 1 || -f "$STATE/fixture" ]] && args+=(--extraction fixture)
      [[ "$FIXTURE" == 1 ]] && touch "$STATE/fixture"
      [[ -f "$STATE/cassette" ]] && args+=(--olostep-cassette "$CASSETTE_FILE" --cassette-mode "$(cat "$STATE/cassette")"
        --max-live-calls "${INROAD_EVAL_MAX_LIVE_CALLS:-80}")
      (cd "$SRC" && DATABASE_URL="$SRC_URL" REDIS_URL="redis://localhost:6379/$SRC_REDIS" \
        ARQ_QUEUE_NAME="$SRC_QUEUE" env "${COLLECTORS[@]}" .venv/bin/python scripts/run_dev_worker.py "${args[@]}" --check)
      DATABASE_URL="$SRC_URL" REDIS_URL="redis://localhost:6379/$SRC_REDIS" ARQ_QUEUE_NAME="$SRC_QUEUE" \
        start sourcing-worker "$SRC" env "${COLLECTORS[@]}" .venv/bin/python -u scripts/run_dev_worker.py "${args[@]}" ;;
    api)
      DATABASE_URL="$API_URL" REDIS_URL="redis://localhost:6379/$API_REDIS" INROAD_ARQ_QUEUE_NAME="$API_QUEUE" \
        start api "$API" env "${API_FLAGS[@]}" .venv/bin/uvicorn "${INROAD_API_APP:-app.main:app}" --host 127.0.0.1 --port "$API_PORT" \
          --timeout-graceful-shutdown 3 ;;
    api-worker)
      # Research jobs (the streamed research route) and job matching.
      DATABASE_URL="$API_URL" REDIS_URL="redis://localhost:6379/$API_REDIS" INROAD_ARQ_QUEUE_NAME="$API_QUEUE" \
        start api-worker "$API" env "${API_FLAGS[@]}" .venv/bin/arq app.jobs.worker.WorkerSettings ;;
    intel-api)
      DATABASE_URL="$INTEL_URL" REDIS_URL="redis://localhost:6379/$INTEL_REDIS" ARQ_QUEUE_NAME="$INTEL_QUEUE" \
        start intel-api "$INTEL" env "${INTEL_FLAGS[@]}" .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port "$INTEL_PORT" \
          --timeout-graceful-shutdown 3 ;;
    intel-worker)
      DATABASE_URL="$INTEL_URL" REDIS_URL="redis://localhost:6379/$INTEL_REDIS" ARQ_QUEUE_NAME="$INTEL_QUEUE" \
        start intel-worker "$INTEL" env "${INTEL_FLAGS[@]}" .venv/bin/arq app.jobs.worker.WorkerSettings ;;
    web)
      NEXT_PUBLIC_API_URL="http://localhost:$API_PORT" \
        start web "$WEB" ./node_modules/.bin/next dev -H 127.0.0.1 -p "$WEB_PORT" ;;
    *) echo "unknown service: $1" >&2; exit 2 ;;
  esac
}

stop_service() {
  local pidfile="$STATE/$1.pid"
  [[ -f "$pidfile" ]] || return 0
  local pid
  pid=$(cat "$pidfile")
  if kill -0 "$pid" 2>/dev/null; then
    # uvicorn treats INT and TERM alike and waits for open streams (research
    # progress is one), so wait for a real exit and escalate.
    local signal
    for signal in INT TERM KILL; do
      kill -"$signal" "$pid" 2>/dev/null || true
      for _ in $(seq 1 8); do kill -0 "$pid" 2>/dev/null || break 2; sleep 1; done
    done
    kill -0 "$pid" 2>/dev/null && { echo "could not stop $1 (pid $pid)" >&2; return 1; }
    echo "stopped $1"
  fi
  rm -f "$pidfile"
}

restart() {
  stop_service "$SERVICE"
  urls
  start_service "$SERVICE"
  case "$SERVICE" in
    api) wait_http "http://127.0.0.1:$API_PORT/health" 40 ;;
    sourcing-api) wait_http "http://127.0.0.1:$SRC_PORT/health" 40 ;;
    intel-api) wait_http "http://127.0.0.1:$INTEL_PORT/health" 40 ;;
    web) wait_http "http://127.0.0.1:$WEB_PORT/login" 90 ;;
  esac
  echo "restarted $SERVICE"
}

up() {
  for port in "$WEB_PORT" "$API_PORT" "$SRC_PORT" "$INTEL_PORT"; do
    if [[ -n "$(listening $port)" ]]; then
      echo "port $port is already in use; run '$0 down' or stop it first" >&2; exit 1
    fi
  done
  docker info >/dev/null 2>&1 || { echo "Docker is not running" >&2; exit 1; }
  docker start inroad-sourcing-postgres inroad-sourcing-redis >/dev/null
  for _ in $(seq 1 30); do
    docker exec inroad-sourcing-postgres pg_isready -U inroad -q && break; sleep 1
  done
  if [[ "$HEADLESS" == 0 ]]; then
    [[ -f "$WEB/.env.local" ]] || { echo "introlee-web/.env.local is missing" >&2; exit 1; }
    [[ -d "$WEB/node_modules" ]] || { echo "run: (cd introlee-web && pnpm install --frozen-lockfile --ignore-scripts)" >&2; exit 1; }
  fi

  if [[ "$SEED_FROM_DEV" == 1 ]]; then
    [[ "$PROFILE" == signals ]] || { echo "--seed-from-dev is only for the signals profile" >&2; exit 2; }
    exists=$(docker exec inroad-sourcing-postgres psql -U inroad -d postgres -Atc \
      "select 1 from pg_database where datname='$SRC_DB'")
    [[ "$exists" == 1 ]] && { echo "$SRC_DB already exists; seeding only fills a new database" >&2; exit 2; }
    docker exec inroad-sourcing-postgres createdb -U inroad -O inroad "$SRC_DB"
    # Schema and data of dev's sourcing schema only; dev is read, never changed.
    docker exec inroad-sourcing-postgres sh -c \
      "pg_dump -U inroad -d inroad_sourcing_dev -n sourcing --no-owner | psql -q -U inroad -d $SRC_DB -v ON_ERROR_STOP=1" \
      >"$STATE/seed.log" 2>&1 || { echo "seeding failed; see $STATE/seed.log" >&2; exit 1; }
    echo "$SRC_DB seeded from inroad_sourcing_dev"
  fi
  if [[ "$FRESH" == 1 ]]; then
    [[ "$PROFILE" =~ ^(acceptance|validation)$ ]] || { echo "--fresh is only for the acceptance and validation profiles" >&2; exit 2; }
    for db in "$API_DB" "$SRC_DB" "$INTEL_DB"; do
      docker exec inroad-sourcing-postgres dropdb -U inroad --if-exists "$db"
    done
    for r in "$API_REDIS" "$SRC_REDIS" "$INTEL_REDIS"; do
      docker exec inroad-sourcing-redis redis-cli -n "$r" flushdb >/dev/null
    done
    echo "$PROFILE databases and Redis DBs $API_REDIS/$SRC_REDIS/$INTEL_REDIS reset"
  fi
  for db in "$API_DB" "$SRC_DB" "$INTEL_DB"; do
    exists=$(docker exec inroad-sourcing-postgres psql -U inroad -d postgres -Atc \
      "select 1 from pg_database where datname='$db'")
    [[ "$exists" == 1 ]] || docker exec inroad-sourcing-postgres createdb -U inroad -O inroad "$db"
  done

  urls

  echo "migrating $SRC_DB, $INTEL_DB and $API_DB"
  (cd "$SRC" && DATABASE_URL="$SRC_URL" .venv/bin/alembic upgrade head >"$STATE/migrate-sourcing.log" 2>&1)
  (cd "$INTEL" && DATABASE_URL="$INTEL_URL" .venv/bin/alembic upgrade head >"$STATE/migrate-intel.log" 2>&1)
  (cd "$API" && DATABASE_URL="$API_URL" .venv/bin/alembic upgrade head >"$STATE/migrate-api.log" 2>&1)

  start_service sourcing-api
  start_service sourcing-worker
  start_service api-worker
  wait_http "http://127.0.0.1:$SRC_PORT/health" 40 || { echo "sourcing API did not start; see $STATE/sourcing-api.log" >&2; exit 1; }
  if [[ "$HEADLESS" == 1 ]]; then
    status
    echo "Logs: $STATE/*.log   Stop: $0 down $PROFILE"
    return
  fi
  start_service intel-api
  start_service intel-worker
  start_service api
  start_service web

  wait_http "http://127.0.0.1:$INTEL_PORT/health" 40 || { echo "intelligence API did not start; see $STATE/intel-api.log" >&2; exit 1; }
  wait_http "http://127.0.0.1:$API_PORT/health" 40 || { echo "inroad-api did not start; see $STATE/api.log" >&2; exit 1; }
  wait_http "http://127.0.0.1:$WEB_PORT/login" 90 || { echo "inroad-web did not start; see $STATE/web.log" >&2; exit 1; }
  status
  echo
  echo "Open http://localhost:$WEB_PORT  (use localhost, not 127.0.0.1: it is the API's CORS origin)"
  echo "Logs: $STATE/*.log   Stop: $0 down $PROFILE"
}

down() {
  for name in web api-worker api intel-worker intel-api sourcing-worker sourcing-api; do stop_service "$name"; done
  rm -f "$STATE/mock-olostep" "$STATE/gemini" "$STATE/fixture" "$STATE/cassette" "$STATE/headless"
  echo "Postgres and Redis containers left running (docker stop inroad-sourcing-postgres inroad-sourcing-redis to stop them)."
}

status() {
  echo "profile: $PROFILE  (api db $API_DB / redis $API_REDIS; sourcing db $SRC_DB / redis $SRC_REDIS / queue $SRC_QUEUE; intel db $INTEL_DB / redis $INTEL_REDIS)"
  for check in "web http://127.0.0.1:$WEB_PORT/login" "api http://127.0.0.1:$API_PORT/health" "sourcing-api http://127.0.0.1:$SRC_PORT/health" "intel-api http://127.0.0.1:$INTEL_PORT/health"; do
    set -- $check
    if curl -fs -o /dev/null "$2"; then echo "  $1: up"; else echo "  $1: DOWN"; fi
  done
  pidfile="$STATE/sourcing-worker.pid"
  if [[ -f "$pidfile" ]] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
    echo "  sourcing-worker: up ($(head -1 "$STATE/sourcing-worker.log" 2>/dev/null))"
  else
    echo "  sourcing-worker: DOWN"
  fi
  for worker in api-worker intel-worker; do
    pidfile="$STATE/$worker.pid"
    if [[ -f "$pidfile" ]] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
      echo "  $worker: up"
    else
      echo "  $worker: DOWN"
    fi
  done
}

case "$CMD" in
  up) up ;;
  down) down ;;
  status) status ;;
  restart) restart ;;
  stop) stop_service "$SERVICE" ;;
  start) urls; start_service "$SERVICE"; echo "started $SERVICE" ;;
  coverage)
    # The report reads the profile's sourcing database; --project runs one
    # projection pass first (writes only the opportunity index tables).
    urls
    (cd "$SRC" && DATABASE_URL="$SRC_URL" REDIS_URL="redis://localhost:6379/$SRC_REDIS" \
      .venv/bin/python scripts/opportunity_coverage.py ${COVERAGE_ARGS[@]+"${COVERAGE_ARGS[@]}"}) ;;
  eval)
    urls
    (cd "$API" && DATABASE_URL="$API_URL" REDIS_URL="redis://localhost:6379/$API_REDIS" \
      INROAD_ARQ_QUEUE_NAME="$API_QUEUE" env "${API_FLAGS[@]}" .venv/bin/python -m evals.matching.run ${EVAL_ARGS[@]+"${EVAL_ARGS[@]}"}) ;;
  *) echo "usage: $0 up|down|status [dev|acceptance|validation|signals] [--mock-olostep] | eval run|report | coverage [signals|dev]" >&2; exit 2 ;;
esac
