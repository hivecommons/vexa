- **A repository import that fails unexpectedly now says why in the service log (#134).** The import
  job was only marked failed with a fixed message, so an operator could not tell what went wrong. It
  now also logs the operation id and the exception's class name — never the message or traceback,
  which can carry credentials.
