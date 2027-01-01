- **A video-only file that could not be removed after muxing is now logged (#129).** After audio and
  video are muxed, the video-only original is deleted; when that failed the file stayed in the bot's
  temporary directory for the life of the container, making disk growth on long-lived bots hard to
  trace. The failure is now logged with the file's path and the error; the muxed recording is still
  used.
