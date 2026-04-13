#!/usr/bin/env node

// CLI entry point. The actual commands get wired up in later commits;
// for now this just proves the build/run pipeline works end to end.
async function main(): Promise<void> {
  console.log("pagepulse");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
