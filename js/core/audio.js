/* Plays Vietnamese: recorded audio first (data/audio.js, made by update.py), the browser's voice as the fallback. */
(function () {
  "use strict";
  const HT = window.HocTu, { esc, toast } = HT.dom, { settings } = HT;
  let viVoice = null, warnedVoice = false;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return;
    const vs = speechSynthesis.getVoices();
    viVoice = vs.find((v) => /^vi/i.test(v.lang)) || null;
  }
  if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  // Recorded audio comes first; the browser voice is the fallback.
  const RECORDED = (window.AUDIO && window.AUDIO.files) || {};
  const HAS_RECORDED = Object.keys(RECORDED).length > 0;
  const player = new Audio();
  function speak(text) {
    const file = RECORDED[text];
    if (file && settings.get("voice") !== "browser") {
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      player.pause();
      player.src = "audio/" + encodeURIComponent(file);
      player.currentTime = 0;
      player.volume = settings.get("volume");
      player.playbackRate = player.defaultPlaybackRate = settings.get("speed");
      player.play().catch(() => speakBrowser(text));
      return;
    }
    speakBrowser(text);
  }
  function speakBrowser(text) {
    player.pause();
    if (!("speechSynthesis" in window)) return toast("Speech isn't supported in this browser.");
    if (!viVoice && !warnedVoice) { warnedVoice = true; toast("No Vietnamese voice found — install one in your OS settings for proper pronunciation."); }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/\([^)]*\)/g, ""));
    u.lang = "vi-VN"; if (viVoice) u.voice = viVoice;
    u.rate = 0.85 * settings.get("speed"); u.volume = settings.get("volume");
    speechSynthesis.speak(u);
  }
  const speakBtn = (text) => `<button class="speak" data-say="${esc(text)}" title="Listen (S)" aria-label="Listen">🔊</button>`;
  const sampleVoice = () => speak(Object.keys(RECORDED)[0] || "xin chào");

  HT.audio = { speak, speakBtn, sampleVoice, hasRecorded: HAS_RECORDED, recordedCount: Object.keys(RECORDED).length,
    recordedVoice: (window.AUDIO && window.AUDIO.voice) || "VieNeu" };
})();
