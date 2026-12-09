// 발음 재생: 미리 만든 mp3(Microsoft 신경망 음성) → 실패하면 브라우저 베트남어 음성 → 그것도 없으면 조용히 무시
import { store } from './store.js';
let current = null;

function browserSpeak(text, slow) {
  return new Promise(resolve => {
    const ss = window.speechSynthesis;
    if (!ss || !text) return resolve(false);
    const voice = ss.getVoices().find(v => /^vi/i.test(v.lang));
    if (!voice) return resolve(false);
    ss.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.lang = voice.lang; u.rate = slow ? 0.65 : 0.95;
    u.onend = u.onerror = () => resolve(true);
    ss.speak(u);
  });
}

export function playFile(file, text, slow = false) {
  if (current) { current.pause(); current = null; }
  if (!file) return browserSpeak(text, slow);
  return new Promise(resolve => {
    const a = new Audio('audio/' + file);
    current = a;
    a.playbackRate = slow ? 0.7 : 1;
    a.onended = () => resolve(true);
    a.onerror = () => browserSpeak(text, slow).then(resolve);
    a.play().catch(() => browserSpeak(text, slow).then(resolve));
  });
}

// 지역(북부/남부)에 맞는 음성 선택. 남부 음성 파일(audioS·exAudioS)이 없으면 북부 음성으로 재생
// which: 'word' | 'ex'
export function speak(item, { which = 'word', slow = false } = {}) {
  const south = store.get('region', 'north') === 'south';
  if (which === 'ex') return playFile((south && item.exAudioS) || item.exAudio, item.ex, slow);
  return playFile((south && item.audioS) || item.audio, item.say || item.vi, slow);
}

if (window.speechSynthesis) window.speechSynthesis.getVoices(); // 목록 미리 불러오기
