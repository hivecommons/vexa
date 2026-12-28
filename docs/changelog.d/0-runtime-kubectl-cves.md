- **Runtime image: the bundled `kubectl` is now 1.38.0.** It is built with a Go release that carries
  the current security fixes, and clears most of the high-severity findings on the 1.35.12 binary.
  `kubectl` is supported within one minor version of the API server, so 1.38 covers API servers
  1.37 to 1.39. The Kubernetes backend only creates, gets and deletes pods, which older clusters
  also serve, but check it on a cluster older than 1.37 before upgrading.
