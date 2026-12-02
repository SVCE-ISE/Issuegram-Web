import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const OWNER_ADMIN_PANEL_UID = '2Ww4B6wIbcW3642LjCwJ9S27Z7I3';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDAsM-DW41UIjLSHR0adf9NzNbMhV3AC0I',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'issuegram-app.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'issuegram-app',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'issuegram-app.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '15715924611',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:15715924611:web:1969774b95f41c4eac39b6',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
