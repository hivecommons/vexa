- **Webhooks: a rejected retry is now recorded.** When a queued delivery was retried and your
  endpoint rejected it (for example `401` or `404`), it was discarded with no log line. It is now
  logged and kept in the dead-letter list.
