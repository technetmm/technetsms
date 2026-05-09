import * as admin from "firebase-admin";

const firebaseAdminConfig = {
  projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
  clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
};

export function getFirebaseAdmin() {
  if (!admin.apps.length) {
    if (!firebaseAdminConfig.projectId || !firebaseAdminConfig.clientEmail || !firebaseAdminConfig.privateKey) {
      console.warn("Firebase Admin SDK not fully configured. Push notifications may fail.");
      return null;
    }

    try {
      admin.initializeApp({
        credential: admin.credential.cert(firebaseAdminConfig),
      });
    } catch (error) {
      console.error("Firebase Admin initialization failed:", error);
      return null;
    }
  }
  return admin.messaging();
}
