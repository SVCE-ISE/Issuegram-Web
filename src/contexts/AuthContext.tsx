import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { deleteDoc, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, OWNER_ADMIN_PANEL_UID } from '../lib/firebase';
import { updateUserProfileFields } from '../lib/firestore';
import type { UserProfile } from '../types/models';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  canOpenAdminPanel: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  updateAvatar: (dataUri: string) => Promise<void>;
  deleteCurrentAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function syncUserDocument(fbUser: FirebaseUser): Promise<void> {
  const ref = doc(db, 'users', fbUser.uid);
  const existing = await getDoc(ref);
  const displayName = fbUser.displayName?.trim() || fbUser.email?.split('@')[0] || 'Citizen';
  const username =
    fbUser.email?.split('@')[0]?.replace(/[.-]/g, '_') || `user_${fbUser.uid.slice(0, 8)}`;

  const payload: Record<string, unknown> = {
    id: fbUser.uid,
    updatedAt: new Date().toISOString(),
  };

  if (!existing.exists() || !existing.data()?.displayName) {
    payload.displayName = displayName;
  }
  if (!existing.exists() || !existing.data()?.username) {
    payload.username = username;
  }
  if ((!existing.exists() || !('avatarUrl' in (existing.data() || {}))) && fbUser.photoURL) {
    payload.avatarUrl = fbUser.photoURL;
  }

  await setDoc(ref, payload, { merge: true });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      unsubProfile?.();
      unsubProfile = null;
      setFirebaseUser(fbUser);

      if (!fbUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      syncUserDocument(fbUser).catch(() => {});

      const fallbackProfile: UserProfile = {
        id: fbUser.uid,
        displayName: fbUser.displayName?.trim() || fbUser.email?.split('@')[0] || 'Citizen',
        username: fbUser.email?.split('@')[0] || `user_${fbUser.uid.slice(0, 8)}`,
        email: fbUser.email || '',
        avatarUrl: fbUser.photoURL,
        isAdmin: false,
      };

      // Wait for the initial users/{uid} snapshot before resolving loading so admins
      // never flash citizen UI or send replies with stale isAdmin: false.
      setLoading(true);

      unsubProfile = onSnapshot(
        doc(db, 'users', fbUser.uid),
        (snap) => {
          if (!snap.exists()) {
            setProfile(fallbackProfile);
            setLoading(false);
            return;
          }
          const data = snap.data();
          setProfile({
            id: fbUser.uid,
            displayName:
              typeof data.displayName === 'string' && data.displayName.trim()
                ? data.displayName.trim()
                : fallbackProfile.displayName,
            username:
              typeof data.username === 'string' && data.username.trim()
                ? data.username.trim()
                : fallbackProfile.username,
            email: fbUser.email || '',
            avatarUrl:
              'avatarUrl' in data
                ? typeof data.avatarUrl === 'string'
                  ? data.avatarUrl
                  : null
                : fbUser.photoURL,
            isAdmin: data.isAdmin === true,
          });
          setLoading(false);
        },
        () => {
          setProfile(fallbackProfile);
          setLoading(false);
        },
      );
    });

    return () => {
      unsubAuth();
      unsubProfile?.();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      loading,
      canOpenAdminPanel: (profile?.id || firebaseUser?.uid) === OWNER_ADMIN_PANEL_UID,
      signInWithGoogle: async () => {
        await signInWithPopup(auth, googleProvider);
      },
      signOut: async () => {
        await firebaseSignOut(auth);
      },
      updateDisplayName: async (name: string) => {
        if (!auth.currentUser) return;
        const clean = name.trim();
        await updateProfile(auth.currentUser, { displayName: clean });
        await updateUserProfileFields(auth.currentUser.uid, { displayName: clean });
      },
      updateAvatar: async (dataUri: string) => {
        if (!auth.currentUser) return;
        await updateUserProfileFields(auth.currentUser.uid, { avatarUrl: dataUri });
      },
      deleteCurrentAccount: async () => {
        const user = auth.currentUser;
        if (!user) return;
        const uid = user.uid;
        // Re-authenticate proactively before deleting Firestore users/{uid} so cancelling
        // or blocking the popup never wipes an admin's users/{uid} doc while still signed in.
        const lastSignInMs = user.metadata.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : 0;
        const needsFreshAuth = !lastSignInMs || Date.now() - lastSignInMs > 4 * 60 * 1000;
        if (needsFreshAuth) {
          await reauthenticateWithPopup(user, googleProvider);
        }
        try {
          await deleteDoc(doc(db, 'users', uid)).catch(() => {});
          await deleteUser(user);
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code || '';
          if (code === 'auth/requires-recent-login') {
            await reauthenticateWithPopup(user, googleProvider);
            await deleteDoc(doc(db, 'users', uid)).catch(() => {});
            await deleteUser(user);
            return;
          }
          throw err;
        }
      },
    }),
    [firebaseUser, profile, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
