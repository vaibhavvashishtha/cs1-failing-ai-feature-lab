#!/usr/bin/env bash
# npm run doctor: is this Ubuntu machine ready for CS1? Shows only whether keys are set, never their values.
cd "$(dirname "$0")/.." || exit 1
fixes=()
ok()   { printf '  ✓ %s\n' "$1"; }
bad()  { printf '  ✗ %s\n' "$1"; fixes+=("$2"); }
info() { printf '  · %s\n' "$1"; }
echo "Doctor: cs1-failing-ai-feature-lab"
echo
echo "Toolchain"
if command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ]; then ok "node $(node -v)"; else bad "node 22 or later not found" "Install Node 22 LTS"; fi
if command -v git >/dev/null 2>&1; then ok "$(git --version)"; else bad "git not found" "sudo apt install -y git"; fi
if [ -n "$(git config user.email 2>/dev/null)" ]; then ok "git email set"; else bad "git email not set" "git config --global user.name \"Your Name\" && git config --global user.email \"you@example.com\""; fi
if [ -d node_modules/vitest ] && [ -d node_modules/fastify ]; then ok "node_modules installed"; else bad "node_modules missing" "npm ci"; fi
echo
echo "Infrastructure (optional: every lab runs in-memory without it)"
if [ -n "${REDIS_URL:-}" ]; then
  if node -e 'const R=require("ioredis");const r=new R(process.env.REDIS_URL,{maxRetriesPerRequest:1,connectTimeout:1500,lazyConnect:true});r.connect().then(()=>r.ping()).then(p=>{console.log(p);r.quit()}).catch(()=>process.exit(1))' >/dev/null 2>&1; then ok "Redis reachable at REDIS_URL"; else bad "REDIS_URL is set but Redis doesn't answer" "npm run infra:up (Docker) or sudo apt install -y redis-server, or unset REDIS_URL to stay in-memory"; fi
else
  info "REDIS_URL not set: in-memory cache and broker (fine for every lab)"
fi
if command -v docker >/dev/null 2>&1; then info "docker found: npm run infra:up starts Redis"; elif command -v redis-server >/dev/null 2>&1; then info "redis-server found: redis-server --daemonize yes, then export REDIS_URL=redis://localhost:6379"; else info "no docker or redis-server: optional (sudo apt install -y redis-server)"; fi
for port in 4201 4300 4301 4302 4400; do
  if (exec 3<>/dev/tcp/127.0.0.1/$port) 2>/dev/null; then info "port $port in use (npm run down frees it)"; else ok "port $port free"; fi
done
echo
echo "AI (only whether it's set, never the value)"
if [ -n "${OPENROUTER_API_KEY:-}" ]; then ok "OPENROUTER_API_KEY set: MODEL=openrouter npm run up uses a real model"
elif [[ "${ANTHROPIC_BASE_URL:-}" == *openrouter.ai* ]]; then ok "Claude Code is on OpenRouter"
else info "No OpenRouter key in this shell: the scripted model runs every lab"; fi
if command -v claude >/dev/null 2>&1; then ok "claude $(claude --version 2>/dev/null | head -n 1) (run claude, then /status)"; else info "claude not found: install Claude Code for the AI-assisted part of each lab"; fi
echo
if [ "${#fixes[@]}" -eq 0 ]; then echo "ALL GOOD"; else
  echo "Fix these, then run npm run doctor again:"; i=1; for f in "${fixes[@]}"; do echo "  $i. $f"; i=$((i + 1)); done; exit 1; fi
