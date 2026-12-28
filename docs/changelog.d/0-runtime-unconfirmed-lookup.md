- **Runtime: a stop is no longer reported done when the runtime cannot look for the bot.** After a
  restart, if Docker or Kubernetes failed to answer, the runtime could report a workload stopped or
  destroyed while it was still running. The request now fails, so it can be retried.
