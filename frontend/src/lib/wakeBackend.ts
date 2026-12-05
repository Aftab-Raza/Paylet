const BACKEND_URL = "https://paylet-backend.onrender.com";

let pendingWakeUp: Promise<boolean> | null = null;

export function wakeBackend(): Promise<boolean> {
  if (pendingWakeUp) return pendingWakeUp;

  pendingWakeUp = (async () => {
    const MAX_ATTEMPTS = 6;
    const RETRY_DELAY = 5000;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const response = await fetch(`${BACKEND_URL}/health`, {
          method: "GET",
          cache: "no-store",
          credentials: "omit",
          signal: AbortSignal.timeout(20000),
        });

        if (response.ok) {
          const data = await response.json();

          if (data.status === "ok") {
            console.log("Paylet backend is online.");
            return true;
          }
        }
      } catch {
        console.log(`Connecting to Paylet backend: ${attempt}`);
      }

      if (attempt < MAX_ATTEMPTS) {
        await new Promise((resolve) =>
          setTimeout(resolve, RETRY_DELAY)
        );
      }
    }

    console.warn("Paylet backend is temporarily unavailable.");
    return false;
  })().finally(() => {
    pendingWakeUp = null;
  });

  return pendingWakeUp;
}