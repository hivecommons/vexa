- **Compose's `llm-shim` moves to LiteLLM 1.116.0 and now needs a key (hivecommons/hive#28807).** Before you restart it, run
  `make up` or `deploy/compose/mint-dev-env.sh` to mint `LLM_SHIM_MASTER_KEY` into `.env`, and give the agent the same value
  as `ANTHROPIC_AUTH_TOKEN`. The shim refuses to start on an empty or well-known key. No database is needed. A mounted
  config file must now be readable by uid 65532, because the container no longer runs as root.
