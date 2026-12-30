/**
 * video-mux-cleanup — a mux that succeeds but cannot remove the video-only original
 * must say so in the log, not leave an orphan in /tmp with no trace.
 *
 * The original path is made a directory so unlink fails whatever user runs the test;
 * a stub ffmpeg on PATH writes the muxed output (its last argument) and exits 0.
 * No assert lib — same tsx + exit-code shape as the sibling *.test.ts.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { setLoggers } from './log';
import { VideoRecordingService } from './video-recording';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vmux-'));
  const stub = path.join(dir, 'ffmpeg');
  fs.writeFileSync(stub, '#!/bin/sh\nfor a; do last="$a"; done\necho muxed > "$last"\n', { mode: 0o755 });
  process.env.PATH = `${dir}${path.delimiter}${process.env.PATH}`;

  const lines: string[] = [];
  setLoggers({ log: (m) => lines.push(m) });

  const svc = new VideoRecordingService(987654, 'mux-cleanup-test');
  const original = svc.getFilePath();
  const muxed = original.replace('.webm', '_muxed.webm');
  const audio = path.join(dir, 'a.wav');
  fs.writeFileSync(audio, 'x');
  fs.mkdirSync(original, { recursive: true });

  let failed = 0;
  try {
    await svc.muxAudio(audio, 0);
    const logged = lines.some((l) => l.includes('Could not remove video-only file') && l.includes(original));
    console.log(`  ${logged ? '✅' : '❌'} failed unlink of the original is logged`);
    if (!logged) failed++;
  } finally {
    fs.rmSync(original, { recursive: true, force: true });
    fs.rmSync(muxed, { force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(failed ? 1 : 0);
})();
