// 기기에 남는 개인 기록 (localStorage)
const P = 'vc:';
export const store = {
  get(key, def) {
    try { const v = localStorage.getItem(P + key); return v == null ? def : JSON.parse(v); } catch { return def; }
  },
  set(key, val) {
    try { localStorage.setItem(P + key, JSON.stringify(val)); } catch { /* 저장 공간 없음: 무시 */ }
  },
};

export function deviceId() {
  let id = store.get('device');
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
    store.set('device', id);
  }
  return id;
}
