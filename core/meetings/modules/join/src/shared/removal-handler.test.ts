/**
 * A removal monitor clears its own interval before calling onRemoval, so a
 * throwing handler is the only signal that the bot never shut down. It must be
 * logged, not swallowed.
 *
 * Run: npx tsx src/shared/removal-handler.test.ts
 */

import { startGoogleRemovalMonitor } from '../googlemeet/removal';
import { startTeamsRemovalMonitor } from '../msteams/removal';
import { googleRemovalIndicators } from '../googlemeet/selectors';
import { teamsRemovalIndicators } from '../msteams/selectors';

function mockPage(visible: string): any {
  return {
    locator: (sel: string) => ({
      first: () => ({ isVisible: async () => sel === visible }),
    }),
    evaluate: async () => undefined,
  };
}

let failed = 0;
function check(name: string, ok: boolean) {
  if (ok) console.log(`  PASS  ${name}`);
  else { console.log(`  FAIL  ${name}`); failed++; }
}

async function run(label: string, start: typeof startGoogleRemovalMonitor, indicator: string) {
  const lines: string[] = [];
  const realLog = console.log;
  console.log = (l: any) => { lines.push(String(l)); };
  let stop: () => void;
  try {
    stop = start(mockPage(indicator), async () => { throw new Error('handler boom'); });
    await new Promise((r) => setTimeout(r, 1800));
  } finally {
    console.log = realLog;
  }
  stop();
  check(`${label}: a throwing onRemoval is logged`, lines.some((l) => l.includes('removal handler') && l.includes('handler boom')));
}

(async () => {
  await run('google meet', startGoogleRemovalMonitor, googleRemovalIndicators[0]);
  await run('teams', startTeamsRemovalMonitor, teamsRemovalIndicators[0]);
  if (failed > 0) process.exit(1);
})();
