- **A page's job-done lines now keep press order under load (#160).** A job finishing on a page whose waiting
  queue was empty could be preempted between handing the page back and posting its done line; the next press
  then found the page free and posted its own done line first, so the chat read a press order it never made
  (seen as a swapped pair in the ten-act acceptance on a loaded runner). The done/failed line is now emitted
  inside the same scheduler-lock section that hands the page to the successor — the pattern `spawn` already
  uses for `job-queued` and `job-collapsed` — so the lines arrive in the order the presses were made.
