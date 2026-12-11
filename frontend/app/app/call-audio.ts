export function startCallRinging(mode: "incoming" | "outgoing" = "incoming") {
  if (typeof window === "undefined") return () => undefined;

  let context: AudioContext | null = null;
  let firstTone: OscillatorNode | null = null;
  let secondTone: OscillatorNode | null = null;
  let cadenceTimer = 0;
  let unlockTimer = 0;
  let stopped = false;

  if ("AudioContext" in window) {
    try {
      context = new AudioContext();
      const volume = context.createGain();
      volume.gain.value = 0;
      volume.connect(context.destination);
      firstTone = context.createOscillator();
      secondTone = context.createOscillator();
      firstTone.type = "sine";
      secondTone.type = "sine";
      firstTone.frequency.value = mode === "incoming" ? 440 : 400;
      secondTone.frequency.value = mode === "incoming" ? 480 : 400;
      firstTone.connect(volume);
      secondTone.connect(volume);
      firstTone.start();
      secondTone.start();

      const ring = () => {
        if (!context || stopped) return;
        const start = context.currentTime;
        volume.gain.cancelScheduledValues(start);
        volume.gain.setValueAtTime(0, start);
        const loudness = mode === "incoming" ? 0.045 : 0.035;
        volume.gain.linearRampToValueAtTime(loudness, start + 0.025);
        if (mode === "incoming") {
          volume.gain.setValueAtTime(loudness, start + 0.28);
          volume.gain.setValueAtTime(0, start + 0.32);
          volume.gain.setValueAtTime(0, start + 0.48);
          volume.gain.linearRampToValueAtTime(loudness, start + 0.505);
          volume.gain.setValueAtTime(loudness, start + 0.77);
          volume.gain.setValueAtTime(0, start + 0.81);
        } else {
          volume.gain.setValueAtTime(loudness, start + 0.95);
          volume.gain.setValueAtTime(0, start + 1.02);
        }
      };

      void context.resume().catch(() => undefined);
      ring();
      cadenceTimer = window.setInterval(ring, mode === "incoming" ? 3000 : 4300);
      const resume = () => { if (context?.state === "suspended") void context.resume().catch(() => undefined); };
      window.addEventListener("pointerdown", resume);
      window.addEventListener("keydown", resume);
      unlockTimer = window.setTimeout(() => {
        window.removeEventListener("pointerdown", resume);
        window.removeEventListener("keydown", resume);
      }, 20_000);
    } catch {
      context = null;
    }
  }

  const supportsVibration = typeof navigator !== "undefined" && "vibrate" in navigator;
  if (supportsVibration && mode === "incoming") {
    navigator.vibrate([350, 160, 350, 1300]);
    if (!cadenceTimer) cadenceTimer = window.setInterval(() => navigator.vibrate([350, 160, 350, 1300]), 3000);
  }

  return () => {
    stopped = true;
    if (cadenceTimer) window.clearInterval(cadenceTimer);
    if (unlockTimer) window.clearTimeout(unlockTimer);
    if (supportsVibration) navigator.vibrate(0);
    try { firstTone?.stop(); } catch { /* already stopped */ }
    try { secondTone?.stop(); } catch { /* already stopped */ }
    if (context && context.state !== "closed") void context.close().catch(() => undefined);
  };
}
