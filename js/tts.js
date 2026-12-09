/**
 * Web Speech API TTS Wrapper (iOS Safari compatible)
 */

let cachedVoices = [];

function refreshVoices() {
  if (!('speechSynthesis' in window)) return;
  const list = window.speechSynthesis.getVoices();
  if (list && list.length > 0) {
    cachedVoices = list;
  }
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  if (typeof window.speechSynthesis.addEventListener === 'function') {
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
  }
}

export function isTTSSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

export function stopSpeaking() {
  if (isTTSSupported()) {
    window.speechSynthesis.cancel();
  }
}

export function speakText(text, { accent = 'en-US', rate = 1.0 } = {}) {
  if (!isTTSSupported() || !text) return false;

  refreshVoices();
  window.speechSynthesis.cancel();

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = accent;
  utter.rate = rate;

  if (cachedVoices.length > 0) {
    const exact = cachedVoices.find((v) => v.lang.toLowerCase() === accent.toLowerCase() && !v.localService)
      || cachedVoices.find((v) => v.lang.toLowerCase() === accent.toLowerCase())
      || cachedVoices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (exact) {
      utter.voice = exact;
    }
  }

  window.speechSynthesis.speak(utter);
  return true;
}
