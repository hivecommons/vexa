- **A failed gateway webhook sync on config save is now logged (#131).** Saving the webhook config
  mirrors it to the gateway; when that failed the save still reported success and the gateway kept
  the old webhook URL, with no hint why webhooks then went to the wrong place. A rejected or failed
  sync now logs a warning with the status code or the error. The save's response to the user is
  unchanged.
