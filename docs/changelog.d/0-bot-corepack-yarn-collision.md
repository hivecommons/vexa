- **The bot image publishes again after the Playwright 1.66.1 move.** The corepack install the
  meet-join env image added for the Node 26 tarball collided with the yarn the Playwright base
  ships for node.js-image parity — npm refuses to overwrite the existing yarn bin links — so no
  bot image could build or publish after the browser upgrade. Both the env image and the lite
  bot-builder now clear the base's yarn before installing corepack.
