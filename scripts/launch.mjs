import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

function powershell(command) {
  return execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference='Stop'; " + command,
    ],
    { encoding: "utf8", windowsHide: true },
  ).trim();
}

const status = () =>
  powershell("(Get-Service JellyfinServer).Status.ToString()");

async function startJellyfin() {
  const initial = status();
  if (initial === "Running") {
    console.log(
      "Jellyfin is already running. It will stay running after VEIL exits.",
    );
    return;
  }
  if (initial !== "Stopped")
    throw new Error("Jellyfin is " + initial + ". Retry once it settles.");

  // A separate elevated process survives console closure. Only service control
  // runs elevated. The VEIL web server retains the user's normal privileges.
  const watcher = `
    $ErrorActionPreference = 'Stop'
    $owner = Get-Process -Id ${process.pid}
    $service = Get-Service JellyfinServer
    if ($owner.HasExited -or $service.Status -ne 'Stopped') { exit 1 }
    $service.Start()
    try {
      $service.WaitForStatus('Running', [TimeSpan]::FromSeconds(60))
      $owner.WaitForExit()
    } finally {
      $service.Refresh()
      if ($service.Status -in 'Running','StartPending') {
        if ($service.Status -eq 'StartPending') {
          $service.WaitForStatus('Running', [TimeSpan]::FromSeconds(60))
        }
        $service.Stop()
      }
    }
  `;
  const encoded = Buffer.from(watcher, "utf16le").toString("base64");
  console.log(
    "Approve the Windows prompt to start Jellyfin and stop it when VEIL exits.",
  );
  const pid = powershell(
    `(Start-Process "$PSHOME\\powershell.exe" -Verb RunAs -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile -NonInteractive -EncodedCommand ${encoded}').Id`,
  );
  for (let attempt = 0; attempt < 60; attempt++) {
    await delay(1000);
    if (status() === "Running") return;
    if (
      !powershell(
        `Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id`,
      )
    )
      break;
  }
  throw new Error(
    "Jellyfin did not start. Check JellyfinServer in Windows Services.",
  );
}

try {
  await startJellyfin();
  await import("../server/server.mjs");
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
