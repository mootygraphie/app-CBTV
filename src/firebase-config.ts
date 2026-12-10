// Configuration web de Firebase (publique, pas un secret).
// Sur app-cbtv.web.app, la connexion passe par le même domaine (plus fiable sur Safari et iPhone).
const host = typeof location !== 'undefined' ? location.hostname : ''
export const firebaseConfig = {
  apiKey: 'AIzaSyDNtydTu0G6IcsJ2ef13kfQQ7s32YBBiKQ',
  authDomain: host.endsWith('.web.app') ? host : 'app-cbtv.firebaseapp.com',
  projectId: 'app-cbtv',
  storageBucket: 'app-cbtv.firebasestorage.app',
  messagingSenderId: '892069446193',
  appId: '1:892069446193:web:138fee63b049dcbf340b10',
}
