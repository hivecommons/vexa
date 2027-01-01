- **The dashboard's webhook-deliveries list now logs why it comes back empty (#133).** When the
  gateway or admin API was down or rejected the request, the page showed no deliveries with nothing
  in the log, so an outage read as a quiet account. Each failure now logs one warning line with the
  status code or the error; the response the page sees is unchanged.
