- **Runtime: a failed search for running bots after a restart is now logged.** When the runtime
  could not list its containers or pods, it could start as though none were running, with no log
  line. It now writes a warning saying why.
