import express from "express";
import cors from "cors";
import axios from "axios";
import nodemailer from "nodemailer";
import midtransClient from "midtrans-client";
import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Load Firebase Config safely
const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
console.log(`[FIREBASE-CONFIG] Loading from: ${configPath}`);
let firebaseConfig: any = {
  projectId: process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID,
  firestoreDatabaseId: process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || process.env.FIREBASE_DATABASE_ID,
  apiKey: process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.VITE_FIREBASE_APP_ID,
  measurementId: process.env.VITE_FIREBASE_MEASUREMENT_ID
};

if (fs.existsSync(configPath)) {
  try {
    const raw = fs.readFileSync(configPath, "utf8");
    const jsonConfig = JSON.parse(raw);
    firebaseConfig = { ...firebaseConfig, ...jsonConfig };
    console.log(`[FIREBASE-CONFIG] Loaded Project from JSON: ${firebaseConfig.projectId}`);
  } catch (err) {
    console.error("Failed to parse firebase-applet-config.json:", err);
  }
} else {
  console.warn(`[FIREBASE-CONFIG] File NOT FOUND at ${configPath}. Using ambient environment: ${firebaseConfig.projectId}`);
}

// Initialize Firebase Admin with maximum resilience
let db: any = null;

let isAdminSdkAvailable: boolean | null = null;

function getAdminDB() {
  if (isAdminSdkAvailable === false) return null;
  if (db) return db;
  
  try {
    const apps = getApps();
    let adminApp: any = null;
    
    // EXPLICIT initialization with projectId is usually more predictable in multi-project environments
    const configProject = firebaseConfig.projectId;
    const targetDatabaseId = firebaseConfig.firestoreDatabaseId || "(default)";

    if (apps.length === 0) {
      if (configProject) {
        adminApp = initializeApp({
          projectId: configProject
        });
        console.log(`[FIREBASE-ADMIN] Initialized with config Project: ${configProject}`);
      } else {
        adminApp = initializeApp();
        console.log(`[FIREBASE-ADMIN] Initialized with ambient defaults.`);
      }
    } else {
      adminApp = apps[0];
    }
    
    try {
      if (targetDatabaseId === "(default)") {
        db = getFirestore(adminApp);
      } else {
        // v13+ supports passing databaseId as the second argument
        db = getFirestore(adminApp, targetDatabaseId);
      }
    } catch (dbErr: any) {
      console.warn(`[FIREBASE-ADMIN] Firestore specifically for ${targetDatabaseId} failed, trying default...`, dbErr.message);
      db = getFirestore(adminApp);
    }
    
    console.log(`[FIREBASE-ADMIN] Firestore initialized for DB: ${targetDatabaseId}`);
    return db;
  } catch (err: any) {
    console.error("[FIREBASE-ADMIN] Setup failed:", err.message);
    return null;
  }
}

// Initial attempt to warm up the DB connection and test permissions non-blockingly
getAdminDB();
setTimeout(async () => {
  if (db && isAdminSdkAvailable === null) {
    try {
      await db.collection('events').limit(1).get();
      isAdminSdkAvailable = true;
      console.log("[FIREBASE-ADMIN] Admin SDK credentials verified and operational.");
    } catch (err: any) {
      if (err.message && (err.message.includes("PERMISSION_DENIED") || err.message.includes("7 PERMISSION_DENIED"))) {
        isAdminSdkAvailable = false;
        console.log("[FIREBASE-ADMIN] Environment credentials lack Admin SDK IAM roles. Switched to high-performance direct Firestore REST engine.");
      }
    }
  }
}, 500);

// Transformation helper for Firestore REST API
function transformRestValue(value: any): any {
  if (!value || typeof value !== 'object') return value;
  if (value.nullValue !== undefined) return null;
  if (value.stringValue !== undefined) return value.stringValue;
  if (value.integerValue !== undefined) return parseInt(value.integerValue, 10);
  if (value.doubleValue !== undefined) return parseFloat(value.doubleValue);
  if (value.booleanValue !== undefined) return value.booleanValue;
  if (value.timestampValue !== undefined) return value.timestampValue;
  if (value.mapValue !== undefined) return transformRestFields(value.mapValue.fields);
  if (value.arrayValue !== undefined) {
    return (value.arrayValue.values || []).map((v: any) => transformRestValue(v));
  }
  return value;
}

function transformRestFields(fields: any) {
  const result: any = {};
  if (!fields) return result;

  for (const [key, val] of Object.entries(fields)) {
    result[key] = transformRestValue(val);
  }
  return result;
}

// Convert JavaScript objects into Firestore REST field format
function convertToRestFields(data: any): any {
  if (data === null || data === undefined) return { nullValue: null };
  if (typeof data === 'string') return { stringValue: data };
  if (typeof data === 'number') {
    if (Number.isInteger(data)) return { integerValue: String(data) };
    return { doubleValue: data };
  }
  if (typeof data === 'boolean') return { booleanValue: data };
  if (data instanceof Date) return { timestampValue: data.toISOString() };
  if (Array.isArray(data)) {
    return {
      arrayValue: {
        values: data.map(item => convertToRestFields(item))
      }
    };
  }
  if (typeof data === 'object') {
    const fields: any = {};
    for (const [key, val] of Object.entries(data)) {
      if (val !== undefined) {
        fields[key] = convertToRestFields(val);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(data) };
}

// REST helper to fetch a document
async function restGetDoc(collectionPath: string, docId: string, authHeader?: string) {
  const pid = firebaseConfig.projectId || process.env.VITE_FIREBASE_PROJECT_ID;
  const dbId = firebaseConfig.firestoreDatabaseId || process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || "(default)";
  const apiKey = firebaseConfig.apiKey || process.env.VITE_FIREBASE_API_KEY;
  if (!pid || !apiKey) return null;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${pid}/databases/${dbId}/documents/${collectionPath}/${docId}?key=${apiKey}`;
    const res = await axios.get(url, {
      timeout: 6000,
      headers: authHeader ? { Authorization: authHeader } : undefined
    });
    if (res.data && res.data.fields) {
      return transformRestFields(res.data.fields);
    }
  } catch (err: any) {
    const status = err.response?.status;
    if (status !== 404 && status !== 403 && status !== 401) {
      console.warn(`[REST-API] Get ${collectionPath}/${docId} failed:`, err.message);
    }
  }
  return null;
}

// REST helper to write/merge a document
async function restWriteDoc(collectionPath: string, docId: string, data: any, useUpdateMask: boolean = true, authHeader?: string) {
  const pid = firebaseConfig.projectId || process.env.VITE_FIREBASE_PROJECT_ID;
  const dbId = firebaseConfig.firestoreDatabaseId || process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || "(default)";
  const apiKey = firebaseConfig.apiKey || process.env.VITE_FIREBASE_API_KEY;
  if (!pid || !apiKey) return false;

  try {
    const converted = convertToRestFields(data);
    const fields = converted.mapValue?.fields || {};
    const keys = Object.keys(data);
    let url = `https://firestore.googleapis.com/v1/projects/${pid}/databases/${dbId}/documents/${collectionPath}/${docId}?key=${apiKey}`;
    if (useUpdateMask && keys.length > 0) {
      const maskParams = keys.map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
      url += `&${maskParams}`;
    }
    await axios.patch(
      url,
      { fields },
      {
        timeout: 8000,
        headers: authHeader ? { Authorization: authHeader } : undefined
      }
    );
    return true;
  } catch (err: any) {
    console.error(`[REST-API] Write ${collectionPath}/${docId} failed:`, err.response?.data || err.message);
    return false;
  }
}

// REST helper to list documents in a collection without noisy 401/403 console errors
async function restListDocsSafe(
  collectionPath: string,
  pageSize: number = 300,
  authHeader?: string
): Promise<{ docs: any[]; forbidden: boolean; failed: boolean }> {
  const pid = firebaseConfig.projectId || process.env.VITE_FIREBASE_PROJECT_ID;
  const dbId = firebaseConfig.firestoreDatabaseId || process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || "(default)";
  const apiKey = firebaseConfig.apiKey || process.env.VITE_FIREBASE_API_KEY;
  if (!pid || !apiKey) return { docs: [], forbidden: false, failed: true };

  const docs: any[] = [];
  let pageToken: string | undefined = undefined;
  let safetyCount = 0;

  try {
    do {
      let url = `https://firestore.googleapis.com/v1/projects/${pid}/databases/${dbId}/documents/${collectionPath}?key=${apiKey}&pageSize=${pageSize}`;
      if (pageToken) {
        url += `&pageToken=${encodeURIComponent(pageToken)}`;
      }
      const res = await axios.get(url, {
        timeout: 6000,
        headers: authHeader ? { Authorization: authHeader } : undefined
      });
      if (res.data && Array.isArray(res.data.documents)) {
        res.data.documents.forEach((doc: any) => {
          const transformed = transformRestFields(doc.fields);
          const docId = doc.name ? doc.name.split('/').pop() : undefined;
          docs.push(docId ? { ...transformed, id: transformed.id || docId } : transformed);
        });
      }
      pageToken = res.data?.nextPageToken;
      safetyCount++;
    } while (pageToken && safetyCount < 10);
    return { docs, forbidden: false, failed: false };
  } catch (err: any) {
    const status = err.response?.status;
    if (status === 403 || status === 401) {
      return { docs, forbidden: true, failed: false };
    }
    if (status !== 404) {
      console.warn(`[REST-API] List ${collectionPath} failed:`, err.message);
    }
    return { docs, forbidden: false, failed: true };
  }
}

async function restListDocs(collectionPath: string, pageSize: number = 300, authHeader?: string) {
  const result = await restListDocsSafe(collectionPath, pageSize, authHeader);
  return result.docs;
}

// Hard Fallback Data removed to ensure only real user data is shown.
const HARD_FALLBACK_API_RESPONSE: any[] = [];

// Internal Caching for Global Settings
let cachedGlobalSettings: any = null;
let lastGlobalSettingsUpdate = 0;
const SETTINGS_CACHE_TTL = 60 * 1000; // 60 seconds

// Helper to get global settings from Firestore
const getGlobalSettings = async () => {
  const now = Date.now();
  if (cachedGlobalSettings && (now - lastGlobalSettingsUpdate < SETTINGS_CACHE_TTL)) {
    return cachedGlobalSettings;
  }

  let settings = null;

  // 1. Try fetching via REST API first (fast & reliable with API Key)
  const pid = firebaseConfig.projectId || process.env.VITE_FIREBASE_PROJECT_ID;
  const dbId = firebaseConfig.firestoreDatabaseId || process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || "(default)";
  const apiKey = firebaseConfig.apiKey || process.env.VITE_FIREBASE_API_KEY;
  
  if (pid && apiKey) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${pid}/databases/${dbId}/documents/systemConfigs/global?key=${apiKey}`;
      const response = await axios.get(url, { timeout: 3500 });
      if (response.data && response.data.fields) {
        const transformed = transformRestFields(response.data.fields);
        settings = transformed.data || transformed;
      }
    } catch (restErr: any) {
      // continue to SDK check
    }
  }

  // 2. Fallback to Admin SDK if REST returned nothing
  if (!settings) {
    const currentDb = getAdminDB();
    if (currentDb) {
      try {
        const docRef = currentDb.collection('systemConfigs').doc('global');
        const docSnap = await docRef.get();
        if (docSnap.exists) {
          const data = docSnap.data();
          settings = data?.data || data;
        }
      } catch (sdkErr: any) {
        // SDK silently handled
      }
    }
  }

  if (settings) {
    cachedGlobalSettings = settings;
    lastGlobalSettingsUpdate = now;
    return settings;
  }

  return cachedGlobalSettings || null;
};

// Initialize Midtrans Snap with dynamic keys
const getSnapInstance = async () => {
  const settings = await getGlobalSettings();
  if (settings?.paymentGatewayEnabled === false) {
    console.log("[MIDTRANS-RESOLVE] Payment gateway is disabled globally by Superadmin.");
    return null;
  }
  const provider = settings?.paymentGatewayProvider || process.env.PAYMENT_GATEWAY_PROVIDER;
  if (provider === 'NONE') {
    return null;
  }
  
  let serverKey = (settings?.paymentGatewayServerKey || process.env.MIDTRANS_SERVER_KEY || "").trim();
  let clientKey = (settings?.paymentGatewayClientKey || process.env.MIDTRANS_CLIENT_KEY || "").trim();
  let isProduction = settings?.paymentGatewayIsProduction === true || settings?.paymentGatewayIsProduction === "true" || process.env.MIDTRANS_IS_PRODUCTION === "true";

  // Check if key is empty or dummy placeholder
  if (!serverKey || serverKey === "YOUR_MIDTRANS_SERVER_KEY" || serverKey.startsWith("Mid-server-7mVgq0") || serverKey.length < 10) {
    return null;
  }

  // Auto-detect Sandbox from Key prefix (Midtrans Sandbox keys start with SB-)
  if (serverKey.startsWith("SB-") || clientKey.startsWith("SB-")) {
    isProduction = false;
  }

  console.log(`[MIDTRANS-RESOLVE] ServerKey: ${serverKey ? serverKey.slice(0, 8) + "..." : "empty"}, ClientKey: ${clientKey ? clientKey.slice(0, 8) + "..." : "empty"}, IsProduction: ${isProduction}`);

  try {
    return new midtransClient.Snap({
      isProduction,
      serverKey,
      clientKey
    });
  } catch (err) {
    console.error("Failed to initialize Midtrans Snap:", err);
    return null;
  }
};

// API Route for sending Email OTP via Nodemailer
// Cache the transporter outside the request handler for serverless efficiency
let cachedTransporter: any = null;

// Reusable System Email Sender (Resend API -> SMTP / Gmail -> Simulation fallback)
interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

const sendSystemEmail = async ({ to, subject, html, text }: SendEmailParams) => {
  const rawList = Array.isArray(to) ? to : [to];
  const recipients = rawList
    .flatMap(r => (typeof r === 'string' ? r.split(',') : []))
    .map(r => r.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    return { success: false, message: "Email penerima (to) kosong atau tidak valid." };
  }

  const resendApiKey = (process.env.RESEND_API_KEY || "").trim();
  const startTime = Date.now();

  // 1. If Resend API Key is set, prefer sending via Resend REST API (highly reliable, no port blocks)
  if (resendApiKey) {
    try {
      console.log(`[RESEND-EMAIL] Sending to ${recipients.join(', ')} with subject: "${subject}"...`);
      let resendFrom = (process.env.RESEND_FROM || "").trim();
      if (!resendFrom || !resendFrom.includes("@")) {
        const displayName = resendFrom || "ARCUS Archery System";
        resendFrom = `${displayName} <onboarding@resend.dev>`;
      }

      const response = await axios.post(
        "https://api.resend.com/emails",
        {
          from: resendFrom,
          to: recipients,
          subject,
          html,
          text: text || html.replace(/<[^>]*>?/gm, '')
        },
        {
          headers: {
            "Authorization": `Bearer ${resendApiKey}`,
            "Content-Type": "application/json"
          },
          timeout: 10000
        }
      );

      const duration = Date.now() - startTime;
      console.log(`[RESEND SUCCESS] Sent to ${recipients.join(', ')} (ID: ${response.data.id}) in ${duration}ms`);
      return { 
        success: true, 
        method: "RESEND", 
        id: response.data.id, 
        duration, 
        recipients 
      };
    } catch (resendError: any) {
      console.error("[RESEND ERROR] Failed to send email via Resend API:", resendError.response?.data || resendError.message);
      console.log("[RESEND FALLBACK] Falling back to SMTP...");
    }
  }

  // 2. SMTP Flow
  const smtpHost = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const smtpUser = (process.env.SMTP_USER || "").trim().replace(/\s/g, "");
  const smtpPass = (process.env.SMTP_PASS || "").trim().replace(/\s/g, "");
  const smtpPortStr = process.env.SMTP_PORT || "587";
  const smtpPort = parseInt(smtpPortStr);

  const missingVars = [];
  if (!smtpUser) missingVars.push("SMTP_USER");
  if (!smtpPass) missingVars.push("SMTP_PASS");

  if (missingVars.length > 0) {
    console.log(`[SIMULATION EMAIL] To: ${recipients.join(', ')} | Subject: ${subject} (Credentials ${missingVars.join(', ')} not configured)`);
    return {
      success: true,
      method: "SIMULATION",
      isSimulated: true,
      message: `Email tercatat dalam log server (Mode Simulasi - ${missingVars.join(', ')} belum diisi di environment)`,
      recipients
    };
  }

  const isGmail = smtpHost.includes("gmail.com");
  const cleanPass = smtpPass.replace(/\s/g, "");

  try {
    let transporter = cachedTransporter;
    if (!transporter) {
      if (isGmail) {
        const cleanUser = smtpUser.trim().toLowerCase();
        transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: cleanUser,
            pass: cleanPass,
          },
          connectionTimeout: 15000,
          greetingTimeout: 15000,
        });
      } else {
        let smtpSecure = process.env.SMTP_SECURE === "true";
        if (!process.env.SMTP_SECURE) {
          smtpSecure = smtpPort === 465;
        }

        transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpSecure,
          auth: {
            user: smtpUser,
            pass: cleanPass,
          },
          tls: {
            rejectUnauthorized: false
          }
        });
      }
      cachedTransporter = transporter;
    }

    await transporter.sendMail({
      from: `"ARCUS Archery System" <${smtpUser}>`,
      to: recipients.join(', '),
      subject,
      text: text || html.replace(/<[^>]*>?/gm, ''),
      html
    });

    const duration = Date.now() - startTime;
    console.log(`[EMAIL SUCCESS] Sent to ${recipients.join(', ')} in ${duration}ms`);
    return { success: true, method: "SMTP", duration, recipients };
  } catch (error: any) {
    cachedTransporter = null; // Clear cache on failure
    const duration = Date.now() - startTime;
    let errorMessage = error.message;

    if (errorMessage.includes("535") || errorMessage.includes("authentication failed") || error.code === "EAUTH") {
      if (isGmail) {
        errorMessage = `Autentikasi Gmail Gagal. Password terbaca sebagai ${cleanPass.length} karakter. Gunakan Google App Password (16 digit) tanpa spasi.`;
      }
    }

    console.error(`[EMAIL ERROR] Details:`, {
      code: error.code,
      message: error.message,
      user: smtpUser,
      passLen: cleanPass.length
    });

    return {
      success: false,
      error: error.message,
      message: errorMessage || "Gagal mengirim email via SMTP.",
      duration
    };
  }
};

app.post("/api/send-email-otp", async (req, res) => {
  const { email, message, subject } = req.body;

  if (!email || !message) {
    return res.status(400).json({ success: false, message: "Email dan pesan OTP wajib diisi." });
  }

  const html = `
    <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; background-color: #f8fafc; color: #1e293b;">
      <div style="background-color: #0f172a; padding: 20px; border-radius: 20px 20px 0 0; text-align: center; border-bottom: 3px solid #dc2626;">
        <h1 style="color: white; margin: 0; font-style: italic; letter-spacing: -0.05em;">ARCUS DIGITAL</h1>
      </div>
      <div style="background-color: white; padding: 40px; border-radius: 0 0 20px 20px; border: 1px solid #e2e8f0; border-top: none;">
        <h2 style="color: #0f172a; margin-top: 0;">Verifikasi Akun</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #475569;">${message.replace(/\n/g, '<br>')}</p>
        <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #f1f5f9; font-size: 12px; color: #94a3b8; text-align: center;">
          &copy; ${new Date().getFullYear()} Arcus Digital Archery System. Pesan ini dikirim secara otomatis ke <b>${email}</b>.
        </div>
      </div>
    </div>
  `;

  const delivery = await sendSystemEmail({
    to: email,
    subject: subject || "Kode OTP Anda",
    html,
    text: message
  });

  if (delivery.success) {
    return res.json({ 
      success: true, 
      message: delivery.isSimulated ? delivery.message : "OTP berhasil dikirim ke email", 
      delivery,
      otp: delivery.isSimulated ? message.match(/\d{4}/)?.[0] : undefined
    });
  } else {
    return res.status(500).json({ 
      success: false, 
      error: delivery.error, 
      message: delivery.message 
    });
  }
});

// API Route: Send Email Notification to Superadmin when a tournament is created
app.post("/api/notify-tournament-created", async (req, res) => {
  try {
    const { 
      tournamentId, 
      tournamentName, 
      organizerName, 
      organizerEmail, 
      organizerPhone,
      location, 
      eventDate, 
      isFreeEvent,
      description,
      appUrl,
      isTest
    } = req.body || {};

    // 1. Fetch Global Settings to check recipient and notification toggle
    const settings = await getGlobalSettings();

    if (!isTest && settings?.notifyOnTournamentCreated === false) {
      console.log("[NOTIF-TOURNAMENT] Notification skipped because notifyOnTournamentCreated is set to false.");
      return res.json({ 
        success: true, 
        skipped: true, 
        message: "Notifikasi email dinonaktifkan di Pengaturan Global." 
      });
    }

    // 2. Resolve Superadmin email recipient(s)
    let recipientEmail = (settings?.superAdminEmail || process.env.SUPERADMIN_EMAIL || "poedji.sugianto@gmail.com").trim();
    if (!recipientEmail) {
      recipientEmail = "poedji.sugianto@gmail.com";
    }

    const cleanName = tournamentName || (isTest ? "Turnamen Uji Coba (Test Notification)" : "Turnamen Panahan Baru");
    const cleanOrganizer = organizerName || organizerEmail || "Pengguna Terdaftar";
    const cleanDate = eventDate 
      ? new Date(eventDate).toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
      : (isTest ? "Contoh: Minggu, 20 Oktober 2026" : "Belum ditentukan");
    const cleanLocation = location || (isTest ? "Lapangan Panahan Utama" : "Belum diisi");
    const eventType = isFreeEvent ? "Gratis (Free Event)" : "Turnamen Berbayar (Platform Fee)";
    
    // Determine link to tournament
    const baseUrl = settings?.productionUrl || appUrl || process.env.APP_URL || "https://arcus-archery.id";
    const manageUrl = tournamentId ? `${baseUrl}?event=${tournamentId}&view=EVENT_ADMIN` : baseUrl;
    const currentYear = new Date().getFullYear();
    const formattedTimestamp = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + " WIB";

    const subject = isTest 
      ? `🧪 [TEST NOTIFIKASI] Turnamen Baru Dibuat - ${cleanName}`
      : `🏹 [Turnamen Baru Dibuat] ${cleanName}`;

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${subject}</title>
      </head>
      <body style="margin:0; padding:20px; background-color:#f1f5f9; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#1e293b;">
        <div style="max-width: 620px; margin: 0 auto; background-color: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.05), 0 8px 10px -6px rgba(0,0,0,0.01); border: 1px solid #e2e8f0;">
          
          <!-- Header Banner -->
          <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 32px 28px; text-align: center; border-bottom: 4px solid #dc2626;">
            <div style="display: inline-block; padding: 5px 14px; background-color: rgba(220, 38, 38, 0.2); border: 1px solid rgba(220, 38, 38, 0.4); border-radius: 9999px; margin-bottom: 12px;">
              <span style="color: #fca5a5; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.12em;">
                ${isTest ? '🧪 UJI COBA SISTEM' : '🔔 PEMBERITAHUAN SUPERADMIN'}
              </span>
            </div>
            <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: -0.03em;">ARCUS ARCHERY SYSTEM</h1>
            <p style="color: #94a3b8; margin: 6px 0 0 0; font-size: 13px; font-weight: 500;">Notifikasi Pembuatan Turnamen Baru</p>
          </div>

          <!-- Main Content -->
          <div style="padding: 32px 28px;">
            <p style="font-size: 15px; line-height: 1.6; color: #334155; margin-top: 0;">
              Halo <strong>Superadmin</strong>,<br>
              ${isTest 
                ? 'Ini adalah email uji coba untuk memverifikasi bahwa pengiriman notifikasi pembuatan turnamen ke superadmin berjalan dengan normal.' 
                : 'Pemberitahuan bahwa ada pengguna yang baru saja membuat turnamen baru di platform <strong>ARCUS Digital Archery</strong>.'}
            </p>

            <!-- Event Card Summary -->
            <div style="background-color: #f8fafc; border-radius: 14px; padding: 22px; margin: 24px 0; border: 1px solid #e2e8f0;">
              <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
                <tr>
                  <td style="padding: 9px 0; color: #64748b; width: 38%; font-weight: 600; border-bottom: 1px solid #edf2f7;">Nama Turnamen:</td>
                  <td style="padding: 9px 0; color: #0f172a; font-weight: 800; font-size: 15px; border-bottom: 1px solid #edf2f7;">${cleanName}</td>
                </tr>
                <tr>
                  <td style="padding: 9px 0; color: #64748b; font-weight: 600; border-bottom: 1px solid #edf2f7;">Penyelenggara:</td>
                  <td style="padding: 9px 0; color: #0f172a; font-weight: 700; border-bottom: 1px solid #edf2f7;">
                    ${cleanOrganizer} ${organizerEmail ? `<span style="color:#64748b; font-weight:normal;">(${organizerEmail})</span>` : ''}
                  </td>
                </tr>
                ${organizerPhone ? `
                <tr>
                  <td style="padding: 9px 0; color: #64748b; font-weight: 600; border-bottom: 1px solid #edf2f7;">WhatsApp Penyelenggara:</td>
                  <td style="padding: 9px 0; color: #0f172a; font-weight: 700; border-bottom: 1px solid #edf2f7;">${organizerPhone}</td>
                </tr>` : ''}
                <tr>
                  <td style="padding: 9px 0; color: #64748b; font-weight: 600; border-bottom: 1px solid #edf2f7;">Tanggal Kegiatan:</td>
                  <td style="padding: 9px 0; color: #0f172a; font-weight: 600; border-bottom: 1px solid #edf2f7;">${cleanDate}</td>
                </tr>
                <tr>
                  <td style="padding: 9px 0; color: #64748b; font-weight: 600; border-bottom: 1px solid #edf2f7;">Lokasi Turnamen:</td>
                  <td style="padding: 9px 0; color: #0f172a; font-weight: 600; border-bottom: 1px solid #edf2f7;">${cleanLocation}</td>
                </tr>
                <tr>
                  <td style="padding: 9px 0; color: #64748b; font-weight: 600; border-bottom: 1px solid #edf2f7;">Kategori Pembayaran:</td>
                  <td style="padding: 9px 0; color: #0f172a; font-weight: 600; border-bottom: 1px solid #edf2f7;">
                    <span style="display: inline-block; padding: 3px 10px; border-radius: 6px; font-size: 11.5px; font-weight: 700; ${isFreeEvent ? 'background-color: #dbeafe; color: #1e40af;' : 'background-color: #dcfce7; color: #166534;'}">
                      ${eventType}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 9px 0; color: #64748b; font-weight: 600; border-bottom: 1px solid #edf2f7;">Waktu Dibuat:</td>
                  <td style="padding: 9px 0; color: #0f172a; font-weight: 600; border-bottom: 1px solid #edf2f7;">${formattedTimestamp}</td>
                </tr>
                <tr>
                  <td style="padding: 9px 0; color: #64748b; font-weight: 600; ${description ? 'border-bottom: 1px solid #edf2f7;' : ''}">ID Turnamen:</td>
                  <td style="padding: 9px 0; font-family: monospace; font-size: 12px; color: #475569; ${description ? 'border-bottom: 1px solid #edf2f7;' : ''}">${tournamentId || 'evt_test_mode'}</td>
                </tr>
                ${description ? `
                <tr>
                  <td style="padding: 9px 0; color: #64748b; font-weight: 600; vertical-align: top;">Deskripsi:</td>
                  <td style="padding: 9px 0; color: #334155; font-size: 13px; line-height: 1.5;">${description.replace(/\n/g, '<br>')}</td>
                </tr>` : ''}
              </table>
            </div>

            <!-- Action Button -->
            <div style="text-align: center; margin: 32px 0 16px 0;">
              <a href="${manageUrl}" style="display: inline-block; background-color: #dc2626; color: #ffffff; text-decoration: none; padding: 14px 28px; border-radius: 12px; font-weight: 800; font-size: 13px; letter-spacing: 0.05em; text-transform: uppercase; box-shadow: 0 4px 10px rgba(220, 38, 38, 0.3);">
                Kelola Turnamen di ARCUS &rarr;
              </a>
            </div>
            
            <p style="text-align: center; font-size: 11.5px; color: #94a3b8; margin: 12px 0 0 0;">
              Superadmin dapat memantau pendaftaran peserta, mengaktifkan lisensi, dan mengelola tagihan platform melalui Superadmin Panel.
            </p>
          </div>

          <!-- Footer -->
          <div style="background-color: #f8fafc; padding: 22px 28px; border-top: 1px solid #e2e8f0; font-size: 11.5px; color: #64748b; text-align: center; line-height: 1.6;">
            Pemberitahuan otomatis dari <strong>ARCUS Digital Archery Platform</strong>.<br>
            Terkirim ke email Superadmin: <strong style="color: #334155;">${recipientEmail}</strong>.<br>
            Untuk mengatur alamat email penerima notifikasi, kunjungi <em>Superadmin Panel &gt; Settings &gt; Notifikasi Email Superadmin</em>.
          </div>

        </div>
      </body>
      </html>
    `;

    const delivery = await sendSystemEmail({
      to: recipientEmail,
      subject,
      html
    });

    return res.json({
      success: true,
      message: delivery.isSimulated 
        ? "Simulasi notifikasi turnamen berhasil dicatat di log server" 
        : `Email notifikasi turnamen berhasil dikirim ke ${recipientEmail}`,
      recipient: recipientEmail,
      delivery
    });
  } catch (err: any) {
    console.error("[NOTIFY-TOURNAMENT-CREATED ERROR]:", err);
    return res.status(500).json({ 
      success: false, 
      error: err.message,
      message: "Gagal mengirim notifikasi turnamen ke superadmin" 
    });
  }
});

// API Route for sending WhatsApp OTP via Fonnte
app.post("/api/send-otp", async (req, res) => {
  const { phone, message } = req.body;
  const token = process.env.FONNTE_TOKEN;

  if (!token) {
    return res.status(500).json({ success: false, message: "WhatsApp token missing." });
  }

  try {
    const response = await axios.post(
      "https://api.fonnte.com/send",
      { target: phone, message: message, countryCode: "62" },
      { headers: { Authorization: token } }
    );

    if (response.data.status) {
      res.json({ success: true, data: response.data });
    } else {
      res.status(400).json({ success: false, data: response.data });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Failed to send WhatsApp", error: error.message });
  }
});

// Payment Database (In-memory for simulation)
const simulatedPayments: Record<string, { status: string, amount: number }> = {};

// Test Midtrans Key Connection Endpoint
app.post("/api/admin/test-midtrans", async (req, res) => {
  const { serverKey, clientKey, isProduction } = req.body;
  const keyToTest = (serverKey || "").trim();

  if (!keyToTest) {
    return res.status(400).json({ success: false, message: "Server Key tidak boleh kosong" });
  }

  const modeIsProduction = isProduction === true || String(isProduction) === "true";

  const endpoint = modeIsProduction 
    ? "https://app.midtrans.com/snap/v1/transactions"
    : "https://app.sandbox.midtrans.com/snap/v1/transactions";

  try {
    const authHeader = "Basic " + Buffer.from(keyToTest + ":").toString("base64");
    const testOrderId = "PING-" + Date.now().toString().slice(-6);

    const response = await axios.post(endpoint, {
      transaction_details: {
        order_id: testOrderId,
        gross_amount: 10000
      },
      customer_details: {
        first_name: "Test Connection",
        email: "test@arcus.id"
      }
    }, {
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      timeout: 10000
    });

    if (response.data && (response.data.token || response.data.redirect_url)) {
      return res.json({ 
        success: true, 
        message: `Koneksi Midtrans Sandbox Berhasil Terhubung! Token Snap resmi berhasil dibuat.`,
        data: response.data 
      });
    }

    return res.json({ 
      success: true, 
      message: "Koneksi Midtrans Berhasil!",
      data: response.data 
    });
  } catch (err: any) {
    const statusCode = err.response?.status;
    const errorData = err.response?.data;
    const errorMsg = (errorData && (errorData.error_messages ? errorData.error_messages.join(', ') : errorData.status_message)) || err.message;
    
    if (statusCode === 401) {
      return res.status(401).json({
        success: false,
        message: `Autentikasi Gagal (401): Server Key tidak diakui oleh Midtrans (${modeIsProduction ? 'Production' : 'Sandbox'}). Pastikan Server Key disalin persis dari menu Settings > Access Keys di dashboard Midtrans Sandbox.`
      });
    }

    return res.status(400).json({
      success: false,
      message: `Uji coba Snap gagal (${statusCode || 'Network Error'}): ${errorMsg}`
    });
  }
});

// API Route for creating a payment transaction
app.post("/api/payment/create", async (req, res) => {
  const settings = await getGlobalSettings();
  const isEnabled = settings?.paymentGatewayEnabled !== false && settings?.paymentGatewayProvider !== 'NONE';

  if (!isEnabled) {
    return res.status(403).json({ 
      success: false, 
      message: "Payment Gateway sedang dinonaktifkan oleh Superadmin. Silakan lakukan pembayaran melalui Transfer Bank Manual." 
    });
  }

  const { amount, method, provider, customerDetails, itemDetails } = req.body;
  const cleanAmount = Math.round(Number(amount) || 0);
  const orderId = "ARCUS-" + Date.now().toString().slice(-8) + "-" + Math.random().toString(36).toUpperCase().substring(2, 6);
  
  console.log(`[PAYMENT] Initiating ${cleanAmount} via ${method} using provider: ${provider}`);

  if (!cleanAmount || cleanAmount <= 0) {
    return res.status(400).json({ success: false, message: "Nominal pembayaran harus lebih besar dari 0" });
  }

  const snap = await getSnapInstance();

  // If Midtrans is configured, use it
  if (snap) {
    try {
      // Build and sanitize item_details
      let sanitizedItems: any[] = [];
      if (Array.isArray(itemDetails) && itemDetails.length > 0) {
        sanitizedItems = itemDetails.map((it: any, idx: number) => ({
          id: String(it.id || `ITEM-${idx + 1}`).substring(0, 50),
          price: Math.round(Number(it.price) || 0),
          quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
          name: String(it.name || `Item ${idx + 1}`).replace(/[^\w\s\-\.\,\(\)]/gi, '').substring(0, 45) || `Biaya Pendaftaran ${idx + 1}`
        }));

        // Validate that items total matches gross_amount exactly
        const itemsTotal = sanitizedItems.reduce((s: number, i: any) => s + (i.price * i.quantity), 0);
        if (itemsTotal !== cleanAmount) {
          // If mismatch, simplify to single item to prevent Midtrans 400 rejection
          sanitizedItems = [{
            id: 'REG-TOTAL',
            price: cleanAmount,
            quantity: 1,
            name: 'Total Pendaftaran Turnamen'
          }];
        }
      } else {
        sanitizedItems = [{
          id: 'REG-TOTAL',
          price: cleanAmount,
          quantity: 1,
          name: 'Total Pendaftaran Turnamen'
        }];
      }

      // Sanitize customer details
      const sanitizedCustomer: any = {};
      if (customerDetails?.name) {
        sanitizedCustomer.first_name = String(customerDetails.name).replace(/[^\w\s]/gi, '').substring(0, 45) || 'Peserta';
      }
      if (customerDetails?.email && customerDetails.email.includes('@')) {
        sanitizedCustomer.email = String(customerDetails.email).trim().substring(0, 50);
      }
      if (customerDetails?.phone) {
        sanitizedCustomer.phone = String(customerDetails.phone).replace(/[^\d\+]/g, '').substring(0, 19);
      }

      const parameter = {
        transaction_details: {
          order_id: orderId,
          gross_amount: cleanAmount
        },
        credit_card: {
          secure: true
        },
        customer_details: sanitizedCustomer,
        item_details: sanitizedItems
      };

      console.log("[MIDTRANS] Creating transaction with parameters:", JSON.stringify(parameter));

      // @ts-ignore
      const transaction = await snap.createTransaction(parameter);
      
      // Store locally for status tracking if needed
      simulatedPayments[orderId] = { status: "PENDING", amount: cleanAmount };

      console.log("[MIDTRANS] Transaction created successfully:", {
        orderId,
        token: transaction.token ? transaction.token.substring(0, 10) + "..." : "none",
        redirectUrl: transaction.redirect_url
      });

      return res.json({ 
        success: true, 
        transactionId: orderId,
        token: transaction.token,
        redirectUrl: transaction.redirect_url,
        isReal: true
      });
    } catch (error: any) {
      console.warn("[MIDTRANS-FALLBACK] createTransaction failed with error, falling back to simulated session:", error.message || error);
      // Fallback to simulation smoothly so registration and testing is never blocked
    }
  }
  
  // Fallback to simulation (Fast, reliable, zero external dependency)
  simulatedPayments[orderId] = { status: "PENDING", amount: cleanAmount };
  
  // Simulate automatic success after 8 seconds in simulation mode
  setTimeout(() => {
    if (simulatedPayments[orderId]) {
      simulatedPayments[orderId].status = "PAID";
      console.log(`[SIMULATION] Webhook received for ${orderId}: Status updated to PAID`);
    }
  }, 8000);

  return res.json({ 
    success: true, 
    transactionId: orderId,
    qrData: "https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=" + orderId,
    message: "Transaksi simulasi dibuat. Status akan otomatis lunas dalam beberapa detik.",
    isReal: false
  });
});

// API Route for checking payment status (Polling)
app.get("/api/payment/status/:id", async (req, res) => {
  const orderId = req.params.id;
  
  const snap = await getSnapInstance() as any;
  const serverKey = snap?.apiConfig?.serverKey;

  // If Midtrans is configured, check real status
  if (serverKey) {
    try {
      const statusResponse = await snap.transaction.status(orderId);
      let status = "PENDING";
      
      if (statusResponse.transaction_status === 'settlement' || statusResponse.transaction_status === 'capture') {
        status = "PAID";
      } else if (statusResponse.transaction_status === 'deny' || statusResponse.transaction_status === 'cancel' || statusResponse.transaction_status === 'expire') {
        status = "FAILED";
      }

      return res.json({ success: true, status, midtransStatus: statusResponse.transaction_status });
    } catch (error: any) {
      // If not found in Midtrans, check simulation
      const payment = simulatedPayments[orderId];
      if (payment) {
        return res.json({ success: true, status: payment.status });
      }
      return res.status(404).json({ success: false, message: "Transaction not found" });
    }
  }

  const payment = simulatedPayments[orderId];
  if (!payment) {
    return res.status(404).json({ success: false, message: "Transaction not found" });
  }
  
  res.json({ success: true, status: payment.status });
});

// Webhook Endpoint for Midtrans
app.get("/api/payment/webhook", (req, res) => {
  res.send("Webhook Arcus aktif! Gunakan metode POST untuk mengirim notifikasi pembayaran.");
});

app.post("/api/payment/webhook", async (req, res) => {
  const notification = req.body;
  
  // Midtrans validation pings often don't contain order_id or use dummy data
  // We return 200 OK so Midtrans can verify the endpoint is reachable
  if (!notification || !notification.order_id) {
    console.log("[WEBHOOK] Received empty or invalid notification, acknowledging for validation.");
    return res.status(200).json({ success: true, message: "Endpoint reached" });
  }

  console.log(`[WEBHOOK] Received update for ${notification.order_id}: ${notification.transaction_status}`);
  
  const snap = await getSnapInstance() as any;
  const serverKey = snap.apiConfig.serverKey;

  if (!serverKey) {
    console.warn("[WEBHOOK] Midtrans Server Key not configured. Skipping verification.");
    return res.status(200).json({ success: true, message: "Simulated Webhook" });
  }

  try {
    const statusResponse = await snap.transaction.notification(notification);
    const orderId = statusResponse.order_id;
    const transactionStatus = statusResponse.transaction_status;
    const fraudStatus = statusResponse.fraud_status;

    if (transactionStatus == 'capture') {
      if (fraudStatus == 'challenge') {
        // TODO: handle fraud challenge
      } else if (fraudStatus == 'accept') {
        if (simulatedPayments[orderId]) simulatedPayments[orderId].status = "PAID";
      }
    } else if (transactionStatus == 'settlement') {
      if (simulatedPayments[orderId]) simulatedPayments[orderId].status = "PAID";
    } else if (transactionStatus == 'cancel' || transactionStatus == 'deny' || transactionStatus == 'expire') {
      if (simulatedPayments[orderId]) simulatedPayments[orderId].status = "FAILED";
    } else if (transactionStatus == 'pending') {
      if (simulatedPayments[orderId]) simulatedPayments[orderId].status = "PENDING";
    }

    res.json({ success: true });
  } catch (error) {
    console.error("[WEBHOOK ERROR] Critical error during processing:", error);
    // CRITICAL: Always return 200 to Midtrans even on error to stop retry-loop and pass validation
    res.status(200).json({ success: true, message: "Acknowledged with internal log" });
  }
});

app.get("/api/smtp-diagnostic", async (req, res) => {
  const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  const portStr = process.env.SMTP_PORT || "587";
  const port = parseInt(portStr);
  const isGmail = host.includes("gmail.com");
  const cleanPass = pass.replace(/\s/g, "");
  
  const diagnosticDetails: any = {
    host,
    user: user ? `${user.substring(0, 4)}***@${user.split('@')[1] || 'domain'}` : "NOT SET",
    port: portStr,
    portParsed: port,
    passStatus: pass ? `SET (${pass.length} chars)` : "NOT SET",
    isGmail,
    passLooksLikeAppPassword: isGmail ? cleanPass.length === 16 : null,
    cleanPassLength: cleanPass.length,
    envKeysPresent: Object.keys(process.env).filter(k => k.startsWith('SMTP_') || k === 'FONNTE_TOKEN'),
    whatsappTokenStatus: process.env.FONNTE_TOKEN ? `SET (${process.env.FONNTE_TOKEN.length} chars)` : "NOT SET"
  };

  try {
    let transporter;
    if (isGmail) {
      transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user, pass: cleanPass },
        connectionTimeout: 10000
      });
    } else {
      transporter = nodemailer.createTransport({
        host, port, secure: port === 465,
        auth: { user, pass: cleanPass },
        tls: { rejectUnauthorized: false }
      });
    }

    const verify = await transporter.verify();
    return res.json({
      success: true,
      message: "Koneksi SMTP BERHASIL! Konfigurasi Anda sudah benar.",
      diagnostic: diagnosticDetails,
      verify
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: "Koneksi SMTP GAGAL: " + err.message,
      diagnostic: diagnosticDetails,
      error: {
        code: err.code,
        command: err.command,
        response: err.response
      }
    });
  }
});

app.post("/api/delete-participant", async (req, res) => {
  const { eventId, participantId, authEmail, authUid } = req.body;

  if (!eventId || !participantId) {
    return res.status(400).json({ error: "Missing eventId or participantId" });
  }

  const currentDb = getAdminDB();

  if (currentDb) {
    try {
      const eventRef = currentDb.collection("events").doc(eventId);
      const eventSnap = await eventRef.get();

      if (eventSnap.exists) {
        // Delete from submissions
        await eventRef.collection("submissions").doc(participantId).delete().catch(() => {});
        
        // 2. Fetch current event to filter main arrays
        const freshSnap = await eventRef.get();
        const freshData = freshSnap.data() || {};
        const hasDataWrapper = typeof freshData.data === 'object' && freshData.data !== null;
        
        const currentArchers = freshData.archers || freshData.data?.archers || [];
        const currentOfficials = freshData.officials || freshData.data?.officials || [];
        
        const filteredArchers = currentArchers.filter((a: any) => a.id !== participantId);
        const filteredOfficials = currentOfficials.filter((o: any) => o.id !== participantId);

        // Update registrationCount and main arrays
        const updatePayload: any = {
          registrationCount: FieldValue.increment(-1),
          archers: filteredArchers,
          officials: filteredOfficials
        };

        if (hasDataWrapper) {
          updatePayload["data.registrationCount"] = FieldValue.increment(-1);
          updatePayload["data.archers"] = filteredArchers;
          updatePayload["data.officials"] = filteredOfficials;
        }

        await eventRef.update(updatePayload);

        return res.json({ success: true, message: "Peserta berhasil dihapus." });
      }
    } catch (err: any) {
      console.warn("[DELETE-PARTICIPANT] SDK failed, trying REST fallback:", err.message);
    }
  }

  // REST Fallback
  try {
    const eventData = await restGetDoc('events', eventId);
    if (!eventData) return res.status(404).json({ error: "Event tidak ditemukan" });

    const currentArchers = eventData.archers || eventData.data?.archers || [];
    const currentOfficials = eventData.officials || eventData.data?.officials || [];
    const filteredArchers = currentArchers.filter((a: any) => a.id !== participantId);
    const filteredOfficials = currentOfficials.filter((o: any) => o.id !== participantId);

    await restWriteDoc('events', eventId, {
      archers: filteredArchers,
      officials: filteredOfficials,
      registrationCount: Math.max(0, (eventData.registrationCount || currentArchers.length) - 1),
      updatedAt: new Date().toISOString()
    });

    return res.json({ success: true, message: "Peserta berhasil dihapus (via REST)." });
  } catch (restErr: any) {
    console.error("Delete participant REST error:", restErr);
    return res.status(500).json({ error: restErr.message });
  }
});

app.post("/api/delete-event/:eventId", async (req, res) => {
  const { eventId } = req.params;
  const { authEmail, authUid } = req.body;

  const currentDb = getAdminDB();
  const pid = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";
  const apiKey = firebaseConfig.apiKey || process.env.VITE_FIREBASE_API_KEY;

  console.log(`[API/DELETE] Deletion request for ${eventId} from ${authEmail || authUid}`);

  try {
    // 1. Authorization Check (We still need to verify permissions)
    let isAuthorized = false;
    let ownerId = null;
    let organizerId = null;

    // Try to get data via SDK first
    if (currentDb) {
      try {
        const snap = await currentDb.collection('events').doc(eventId).get();
        if (snap.exists) {
          const data = snap.data() || {};
          ownerId = data.ownerId || data.data?.ownerId;
          organizerId = data.settings?.organizerId || data.data?.settings?.organizerId;
        }
      } catch (sdkErr: any) {
        console.warn(`[API/DELETE] SDK Auth check failed, trying REST...`, sdkErr.message);
      }
    }

    // Fallback to REST for data if SDK failed
    if (!ownerId && apiKey) {
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${pid}/databases/${dbId}/documents/events/${eventId}?key=${apiKey}`;
        const res = await axios.get(url, { timeout: 4000 });
        if (res.data && res.data.fields) {
          const transformed = transformRestFields(res.data.fields);
          ownerId = transformed.ownerId || transformed.data?.ownerId;
          organizerId = transformed.settings?.organizerId || transformed.data?.settings?.organizerId;
        }
      } catch (restErr: any) {
        console.warn(`[API/DELETE] REST Auth check also failed:`, restErr.message);
      }
    }

    // Check against authorized emails
    const cleanAuthEmail = (authEmail || "").toLowerCase();
    const superAdmins = [
      'poedji.sugianto@gmail.com', 
      'poedjisugianto@gmail.com',
      'admin@arcus.id', 
      'arcus.id@gmail.com',
      'user@arcus.id'
    ];
    
    if (superAdmins.includes(cleanAuthEmail)) isAuthorized = true;
    
    if (!isAuthorized) {
      const isOwner = (cleanAuthEmail && (cleanAuthEmail === (ownerId || "").toLowerCase() || cleanAuthEmail === (organizerId || "").toLowerCase()));
      if (isOwner) isAuthorized = true;
    }

    if (!isAuthorized) {
      return res.status(403).json({ error: "Akses ditolak. Anda tidak memiliki izin untuk menghapus event ini." });
    }

    // 2. Perform Deletion
    // If SDK is suffering from PERMISSION_DENIED (7), we'll try to delete the main doc via REST
    // and attempt subcollection cleanup via SDK if it works, or skip if it doesn't (main doc is primary).
    
    let deletionResults: any = { sdk: false, rest: false };

    // SDK attempt (includes subcollections)
    if (currentDb) {
      try {
        const eventRef = currentDb.collection('events').doc(eventId);
        
        // Try deleting subcollections first
        const submissionsSnap = await eventRef.collection('submissions').limit(500).get();
        const batch = currentDb.batch();
        submissionsSnap.docs.forEach(d => batch.delete(d.ref));
        await batch.commit();

        await eventRef.delete();
        deletionResults.sdk = true;
      } catch (sdkErr: any) {
        console.warn(`[API/DELETE] SDK deletion failed (Permission?): ${sdkErr.message}`);
        deletionResults.sdkError = sdkErr.message;
      }
    }

    // REST Fallback (Primary fallback for main document)
    if (!deletionResults.sdk && apiKey) {
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${pid}/databases/${dbId}/documents/events/${eventId}?key=${apiKey}`;
        await axios.delete(url);
        deletionResults.rest = true;
        console.log(`[API/DELETE] REST Deletion SUCCESS for ${eventId}`);
      } catch (restErr: any) {
        console.error(`[API/DELETE] REST Deletion also failed:`, restErr.message);
        deletionResults.restError = restErr.message;
      }
    }

    if (deletionResults.sdk || deletionResults.rest) {
      if (eventDetailsCache[eventId]) delete eventDetailsCache[eventId];
      return res.json({ 
        success: true, 
        message: "Turnamen berhasil dihapus.",
        method: deletionResults.sdk ? "SDK" : "REST Fallback"
      });
    }

    throw new Error(deletionResults.sdkError || deletionResults.restError || "Gagal menghapus dokumen dari cloud.");

  } catch (err: any) {
    console.error("Delete endpoint caught error:", err);
    res.status(500).json({ 
      error: err.message,
      diagnostic: {
        projectId: pid,
        databaseId: dbId
      }
    });
  }
});

app.post("/api/reset-event/:eventId", async (req, res) => {
  const { eventId } = req.params;
  const { authEmail } = req.body;

  const currentDb = getAdminDB();
  if (!currentDb) return res.status(500).json({ error: "DB not ready" });
  
  // Basic sanity check for admin identity
  const isAdmin = authEmail === 'poedji.sugianto@gmail.com' || authEmail === 'admin@arcus.id';
  if (!isAdmin) return res.status(403).json({ error: "Unauthorized" });

  try {
    const eventRef = currentDb.collection('events').doc(eventId);
    
    // 1. Delete all submissions
    const submissionsSnap = await eventRef.collection('submissions').get();
    const batch = currentDb.batch();
    submissionsSnap.forEach(doc => batch.delete(doc.ref));
    
    // 2. Reset counters
    batch.update(eventRef, {
      "registrationCount": 0,
      "data.registrationCount": 0,
      "archers": [],
      "officials": [],
      "registrations": [],
      "scores": [],
      "scoreLogs": [],
      "matches": {},
      "lastResetAt": new Date().toISOString()
    });

    await batch.commit();
    
    if (eventDetailsCache[eventId]) delete eventDetailsCache[eventId];

    res.json({ success: true, message: "Event data has been reset to fresh state." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/save-settings", async (req, res) => {
  const { settings, authEmail } = req.body;
  if (!settings) {
    return res.status(400).json({ error: "Missing settings payload" });
  }

  try {
    const currentDb = getAdminDB();
    if (currentDb) {
      const docRef = currentDb.collection('systemConfigs').doc('global');
      await docRef.set({
        id: 'global',
        data: settings,
        updatedAt: new Date()
      }, { merge: true });
    }

    // Also fallback / write via REST if SDK is not available
    const pid = firebaseConfig.projectId;
    const dbId = firebaseConfig.firestoreDatabaseId || "(default)";
    if (pid && firebaseConfig.apiKey) {
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${pid}/databases/${dbId}/documents/systemConfigs/global?key=${firebaseConfig.apiKey}`;
        const restFields: any = {
          id: { stringValue: 'global' },
          data: {
            mapValue: {
              fields: Object.entries(settings).reduce((acc: any, [k, v]) => {
                if (typeof v === 'number') acc[k] = { integerValue: v.toString() };
                else if (typeof v === 'boolean') acc[k] = { booleanValue: v };
                else acc[k] = { stringValue: String(v || '') };
                return acc;
              }, {})
            }
          }
        };
        await axios.patch(url, { fields: restFields }, { timeout: 4000 }).catch(() => {});
      } catch (restErr: any) {
        console.warn("[REST] Settings write error:", restErr.message);
      }
    }

    // Reset cached settings in server so Midtrans and other features pick it up immediately
    cachedGlobalSettings = settings;
    lastGlobalSettingsUpdate = Date.now();

    console.log("[SETTINGS] Global system settings saved successfully via API:", {
      feeAdult: settings.feeAdult,
      feeKids: settings.feeKids,
      paymentGatewayProvider: settings.paymentGatewayProvider
    });

    res.json({ success: true, settings });
  } catch (err: any) {
    console.error("[SETTINGS] Error saving global settings:", err);
    res.status(500).json({ error: err.message || "Failed to save settings to database" });
  }
});

app.post("/api/admin/nuke-database", async (req, res) => {
  const { authEmail } = req.body;
  const hardcodedAdmins = ['poedji.sugianto@gmail.com', 'admin@arcus.id', 'arcus.id@gmail.com', 'user@arcus.id'];
  
  if (!hardcodedAdmins.includes(authEmail)) {
    return res.status(403).json({ error: "Unauthorized: Hanya Master Admin yang boleh melakukan Reset Total." });
  }

  const currentDb = getAdminDB();
  if (!currentDb) return res.status(500).json({ error: "DB not ready" });

  try {
    const collections = ['events', 'profiles', 'systemConfigs', 'test'];
    for (const colName of collections) {
      const snapshot = await currentDb.collection(colName).get();
      const batch = currentDb.batch();
      snapshot.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
    }
    res.json({ success: true, message: "Database has been nuked (all major collections cleared)." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
// Health check and DB Diagnostics
app.get("/api/health", async (req, res) => {
  const currentDb = getAdminDB();
  const dbStatus = currentDb ? "connected" : "not initialized";
  res.json({ 
    status: "ok", 
    message: "ARCUS API is running",
    db: dbStatus,
    projectId: firebaseConfig.projectId,
    databaseId: firebaseConfig.firestoreDatabaseId || "(default)"
  });
});

app.get("/api/db-test", async (req, res) => {
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";
  const projectId = firebaseConfig.projectId;
  
  const currentDb = getAdminDB();
  const apps = getApps();
  const adminAppObj = apps.length > 0 ? apps[0] : null;
  
  const results: any = {
    config: { projectId, dbId },
    env: {
      GOOGLE_CLOUD_PROJECT: process.env.GOOGLE_CLOUD_PROJECT,
      GCLOUD_PROJECT: process.env.GCLOUD_PROJECT
    },
    adminApp: adminAppObj ? { name: adminAppObj.name, options: adminAppObj.options } : null,
    db: !!currentDb,
    diagnosis: []
  };

  if (!currentDb) {
    results.diagnosis.push("DB instance is NULL. Admin SDK failed to initialize.");
    return res.status(500).json(results);
  }

  try {
    results.diagnosis.push(`Attempting simple get from 'test/connection' on project ${projectId}, db ${dbId}`);
    const docRef = currentDb.collection('test').doc('connection');
    const docSnap = await docRef.get();
    results.testDoc = { exists: docSnap.exists, path: docRef.path };
    
    results.diagnosis.push("Attempting listCollections...");
    const collections = await currentDb.listCollections();
    results.collections = collections.map(c => c.id);
    
    results.success = true;
    return res.json(results);
  } catch (err: any) {
    console.error("[DB-TEST] Admin SDK Failure:", err);
    results.success = false;
    results.error = {
      message: err.message,
      code: err.code,
      details: err.details,
      stack: err.stack?.split('\n').slice(0, 3)
    };
    
    // Attempt REST fallback check to see if network/auth is the issue
    results.diagnosis.push("Admin SDK failed. Checking REST API connectivity as baseline...");
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/test/connection?key=${firebaseConfig.apiKey}`;
      const restRes = await axios.get(url, { timeout: 3000 });
      results.restBaseline = { success: true, status: restRes.status };
    } catch (restErr: any) {
      results.restBaseline = { success: false, error: restErr.message, status: restErr.response?.status };
    }
    
    return res.status(500).json(results);
  }
});

// --- PRODUCTION API FOR EVENT DISCOVERY ---
let publicEventsCache: { data: any, timestamp: number } | null = null;
const PUBLIC_EVENTS_CACHE_TTL = 5 * 1000; // 5 seconds Cache TTL to prevent stale overwrites after edits

app.post("/api/cache/invalidate", (req, res) => {
  const { eventId } = req.body || {};
  publicEventsCache = null;
  if (eventId && eventDetailsCache[eventId]) {
    delete eventDetailsCache[eventId];
  } else if (!eventId) {
    Object.keys(eventDetailsCache).forEach(k => delete eventDetailsCache[k]);
  }
  return res.json({ success: true });
});

app.get("/api/public-events", async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const now = Date.now();
  const bypassCache = req.query.bypassCache === 'true' || req.query.refresh === 'true';
  const authHeader = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
    ? req.headers.authorization
    : undefined;

  if (!bypassCache && !authHeader && publicEventsCache && (now - publicEventsCache.timestamp < PUBLIC_EVENTS_CACHE_TTL)) {
    return res.json({ ...publicEventsCache.data, source: 'memory-cache' });
  }

  const currentDb = getAdminDB();
  const pid = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";

  if (currentDb) {
    try {
      const snapshot = await currentDb.collection('events')
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get();
      const events: any[] = [];
      
      snapshot.forEach((d: any) => {
        const rawData = d.data();
        const eventData = rawData.data || rawData;
        
        const status = (rawData.status || eventData.status || 'DRAFT').toString().toUpperCase();
        
        // Deep merge settings from both sources (root settings wins over nested data.settings)
        const settings = {
          ...(eventData.settings || eventData || {}),
          ...(rawData.settings || {}),
          categoryConfigs:
            rawData.settings?.categoryConfigs !== undefined
              ? { ...(rawData.settings.categoryConfigs || {}) }
              : { ...((eventData.settings && eventData.settings.categoryConfigs) || {}) }
        };

        if (status !== 'DELETED') {
           events.push({
             ...eventData,
             ...rawData,
             id: d.id,
             status,
             settings,
             registrationCount: rawData.registrationCount ?? eventData.registrationCount ?? 0,
             createdAt: rawData.createdAt || eventData.createdAt || new Date().toISOString()
           });
         }
      });

      const result = { success: true, events, source: 'admin-sdk' };
      publicEventsCache = { data: result, timestamp: now };
      return res.json(result);
    } catch (err: any) {
      console.warn("[API/PUBLIC-EVENTS] Admin SDK failed, using REST fallback:", err.message);
    }
  }

  // 2. REST API Fallback (merges both nested data and top-level root fields properly)
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${pid}/databases/${dbId}/documents/events?key=${firebaseConfig.apiKey}&pageSize=100`;
    const response = await axios.get(url, {
      timeout: 5000,
      headers: authHeader ? { Authorization: authHeader } : undefined
    });
        
    if (response.data && response.data.documents) {
      const documents = response.data.documents || [];
      const fallbackEvents: any[] = [];
      
      documents.forEach((d: any) => {
        const transformed = transformRestFields(d.fields);
        const baseData = transformed.data || transformed;
        const status = (transformed.status || baseData.status || 'DRAFT').toString().toUpperCase();
        const docId = d.name.split('/').pop();
        const settings = {
          ...(baseData.settings || baseData || {}),
          ...(transformed.settings || {}),
          categoryConfigs:
            transformed.settings?.categoryConfigs !== undefined
              ? { ...(transformed.settings.categoryConfigs || {}) }
              : { ...((baseData.settings && baseData.settings.categoryConfigs) || {}) }
        };
        
        if (status !== 'DELETED') {
          fallbackEvents.push({
            ...baseData,
            ...transformed,
            id: docId,
            status,
            settings,
            registrationCount: transformed.registrationCount ?? baseData.registrationCount ?? 0,
            createdAt: transformed.createdAt || baseData.createdAt || new Date().toISOString()
          });
        }
      });

      const resultFallback = { success: true, events: fallbackEvents.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), source: `cloud-rest-fallback` };
      publicEventsCache = { data: resultFallback, timestamp: now };
      return res.json(resultFallback);
    }
    return res.json({ success: true, events: [], source: 'empty' });
  } catch (restErr: any) {
     // SILENT FAIL on public list - client will try direct SDK fetch
     return res.json({ success: true, events: [], source: 'error-silent' });
  }
});

// API Route for registering participants (Online Registration)
app.post("/api/register-participant", async (req, res) => {
  const { eventId, registrations, archers, officials = [] } = req.body;

  if (!eventId || !registrations || !archers || !Array.isArray(registrations) || !Array.isArray(archers)) {
    return res.status(400).json({ success: false, message: "Missing required registration data or invalid format" });
  }

  const isGiantData = (val: any) => typeof val === 'string' && (val.startsWith('data:') || val.length > 1000);
  const slimItem = (item: any) => {
    const c = { ...item };
    if (isGiantData(c.paymentProof)) delete c.paymentProof;
    if (isGiantData(c.paymentProofUrl)) delete c.paymentProofUrl;
    if (isGiantData(c.photoUrl)) delete c.photoUrl;
    return c;
  };

  const currentDb = getAdminDB();

  // Try Admin SDK first if available
  if (currentDb) {
    try {
      const eventRef = currentDb.collection('events').doc(eventId);
      const eventSnap = await eventRef.get();
      
      if (eventSnap.exists) {
        const eventData = eventSnap.data() || {};
        const hasDataWrapper = typeof eventData.data === 'object' && eventData.data !== null;
        const settings = eventData.settings || eventData.data?.settings || {};

        // 1. Validate Registration Deadline
        const deadline = settings?.registrationDeadline;
        if (deadline) {
          const deadlineDate = new Date(deadline);
          if (!isNaN(deadlineDate.getTime()) && new Date() > deadlineDate) {
            return res.status(400).json({ success: false, message: "Pendaftaran lomba telah ditutup karena melewati batas tanggal pendaftaran yang ditentukan panitia" });
          }
        }

        const batch = currentDb.batch();
        
        // 1. Write each registration and participant to the subcollection
        (registrations || []).forEach((reg: any, index: number) => {
          const archerData = (archers || []).find((a: any) => a.id === reg.id);
          const officialData = (officials || []).find((o: any) => o.id === reg.id);
          
          const subRef = eventRef.collection('submissions').doc(reg.id || `reg_${Date.now()}_${index}`);
          
          batch.set(subRef, {
            ...reg,
            ...(archerData || {}),
            ...(officialData || {}),
            id: reg.id,
            serverTimestamp: FieldValue.serverTimestamp(),
            updatedAt: new Date().toISOString()
          }, { merge: true });
        });

        // 2. Update the main event metadata (keep short Storage URLs, strip giant base64 strings)
        const newArchers = (archers || []).map(a => ({
          ...slimItem(a),
          status: a.status || "PENDING",
          timestamp: a.timestamp || Date.now(),
          registeredVia: 'ONLINE'
        }));

        const newOfficials = (officials || []).map(o => ({
          ...slimItem(o),
          status: o.status || "PENDING",
          timestamp: o.timestamp || Date.now(),
          registeredVia: 'ONLINE'
        }));

        const updatePayload: any = {
          "registrationCount": FieldValue.increment(registrations.length),
          "lastRegistrationAt": new Date().toISOString(),
          "updatedAt": FieldValue.serverTimestamp()
        };

        if (newArchers.length > 0) {
          updatePayload["archers"] = FieldValue.arrayUnion(...newArchers);
        }
        if (newOfficials.length > 0) {
          updatePayload["officials"] = FieldValue.arrayUnion(...newOfficials);
        }

        if (hasDataWrapper) {
          updatePayload["data.registrationCount"] = FieldValue.increment(registrations.length);
          updatePayload["data.lastRegistrationAt"] = new Date().toISOString();
          if (newArchers.length > 0) {
            updatePayload["data.archers"] = FieldValue.arrayUnion(...newArchers);
          }
          if (newOfficials.length > 0) {
            updatePayload["data.officials"] = FieldValue.arrayUnion(...newOfficials);
          }
        }

        try {
          batch.update(eventRef, updatePayload);
        } catch (updateErr: any) {
          batch.set(eventRef, updatePayload, { merge: true });
        }

        await batch.commit();

        if (eventDetailsCache[eventId]) {
          delete eventDetailsCache[eventId];
        }

        return res.json({ 
          success: true, 
          message: `${registrations.length} participant(s) registered successfully`,
          count: registrations.length
        });
      }
    } catch (sdkErr: any) {
      console.warn("[API/REGISTER] Admin SDK write failed, engaging REST API fallback...", sdkErr.message);
    }
  }

  // Fallback to REST API (Uses API Key, bypassing server ADC permission restrictions)
  try {
    const eventData = await restGetDoc('events', eventId);
    let subWriteSuccessCount = 0;

    // Write submissions via REST
    for (let index = 0; index < registrations.length; index++) {
      const reg = registrations[index];
      const archerData = (archers || []).find((a: any) => a.id === reg.id) || {};
      const officialData = (officials || []).find((o: any) => o.id === reg.id) || {};
      const regId = reg.id || `reg_${Date.now()}_${index}`;
      
      const ok = await restWriteDoc(`events/${eventId}/submissions`, regId, {
        ...reg,
        ...archerData,
        ...officialData,
        id: regId,
        updatedAt: new Date().toISOString()
      });
      if (ok) subWriteSuccessCount++;
    }

    // Update parent event document (keep short Storage URLs, strip giant base64 strings)
    const newArchers = (archers || []).map(a => ({
      ...slimItem(a),
      status: a.status || "PENDING",
      timestamp: a.timestamp || Date.now(),
      registeredVia: 'ONLINE'
    }));

    const newOfficials = (officials || []).map(o => ({
      ...slimItem(o),
      status: o.status || "PENDING",
      timestamp: o.timestamp || Date.now(),
      registeredVia: 'ONLINE'
    }));

    const existingArchers = eventData?.archers || [];
    const existingOfficials = eventData?.officials || [];
    const mergedArchers = [...existingArchers.filter((a: any) => !newArchers.some((na: any) => na.id === a.id)), ...newArchers];
    const mergedOfficials = [...existingOfficials.filter((o: any) => !newOfficials.some((no: any) => no.id === o.id)), ...newOfficials];

    const eventWriteOk = await restWriteDoc('events', eventId, {
      archers: mergedArchers,
      officials: mergedOfficials,
      registrationCount: ((eventData?.registrationCount || existingArchers.length) + registrations.length),
      lastRegistrationAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    if (registrations.length > 0 && subWriteSuccessCount === 0 && !eventWriteOk) {
      throw new Error("Firestore REST write rejected (no submissions or parent doc persisted).");
    }

    if (eventDetailsCache[eventId]) {
      delete eventDetailsCache[eventId];
    }

    return res.json({ 
      success: true, 
      message: `${registrations.length} participant(s) registered successfully (via REST Sync)`,
      count: registrations.length
    });
  } catch (restErr: any) {
    console.error("[API/REGISTER] REST Fallback failed:", restErr.message);
    return res.status(500).json({
      success: false,
      message: restErr?.message || "Gagal menyimpan pendaftaran ke cloud via API."
    });
  }
});

// Memory cache for individual event details to save quota on live views
const eventDetailsCache: Record<string, { data: any, timestamp: number }> = {};
const DETAIL_CACHE_TTL = 5 * 1000; // 5 detik agar perubahan terbaru tidak tertimpa cache lama

app.get("/api/event-details/:id", async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const eventId = req.params.id;
  const now = Date.now();
  const bypassCache = req.query.bypassCache === 'true' || req.query.refresh === 'true';
  const authHeader = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
    ? req.headers.authorization
    : undefined;

  if (!bypassCache && !authHeader && eventDetailsCache[eventId] && (now - eventDetailsCache[eventId].timestamp < DETAIL_CACHE_TTL)) {
    return res.json({ success: true, data: eventDetailsCache[eventId].data, source: 'cache' });
  }

  const buildRootFallbackRegistrations = (baseObj: any, rootObj: any) => {
    const rootArchers = Array.isArray(rootObj.archers) ? rootObj.archers : (Array.isArray(baseObj.archers) ? baseObj.archers : []);
    const rootOfficials = Array.isArray(rootObj.officials) ? rootObj.officials : (Array.isArray(baseObj.officials) ? baseObj.officials : []);
    return [
      ...rootArchers.map((a: any) => ({ ...a, regType: a.regType || 'ARCHER' })),
      ...rootOfficials.map((o: any) => ({ ...o, regType: 'OFFICIAL' }))
    ];
  };

  const currentDb = getAdminDB();
  const pid = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";

  if (currentDb) {
    console.log(`[API/EVENT-DETAILS] Fetching via Admin SDK for ${eventId} (PID: ${pid}, DB: ${dbId})...`);
    try {
      // 1. Fetch Event Document
      const eventRef = currentDb.collection('events').doc(eventId);
      const eventSnap = await eventRef.get();
      
      if (!eventSnap.exists) {
        return res.json({ success: false, notFound: true, message: "Event tidak ditemukan", data: null });
      }
      
      const data = eventSnap.data() || {};
      const base = data.data || data;
      const settings = {
        ...(base.settings || base || {}),
        ...(data.settings || {}),
        categoryConfigs:
          data.settings?.categoryConfigs !== undefined
            ? { ...(data.settings.categoryConfigs || {}) }
            : { ...((base.settings && base.settings.categoryConfigs) || {}) }
      };
      const status = (data.status || base.status || 'DRAFT').toString().toUpperCase();

      // 2. Fetch Submissions
      let submissions: any[] = [];
      let submissionsPartial = false;
      try {
        const submissionsSnap = await eventRef.collection('submissions').limit(5000).get();
        submissionsSnap.forEach((d: any) => submissions.push({ id: d.id, ...d.data() }));
      } catch (subErr: any) {
        const restSub = await restListDocsSafe(`events/${eventId}/submissions`, 500, authHeader);
        submissions = restSub.docs;
        if (restSub.forbidden || restSub.failed) {
          submissionsPartial = true;
          if (submissions.length === 0) {
            submissions = buildRootFallbackRegistrations(base, data);
          }
        }
      }

      // 3. Fetch Scores
      let scores: any[] = [];
      let scoresPartial = false;
      try {
        const scoresSnap = await eventRef.collection('scores').limit(5000).get();
        scoresSnap.forEach((d: any) => scores.push({ id: d.id, ...d.data() }));
      } catch (scoreErr: any) {
        const restScores = await restListDocsSafe(`events/${eventId}/scores`, 500, authHeader);
        scores = restScores.docs;
        if (restScores.forbidden || restScores.failed) {
          scoresPartial = true;
        }
      }

      // 4. Fetch ScoreLogs
      let scoreLogs: any[] = [];
      let scoreLogsPartial = false;
      try {
        const logsSnap = await eventRef.collection('scoreLogs').limit(2000).get();
        logsSnap.forEach((d: any) => scoreLogs.push({ id: d.id, ...d.data() }));
      } catch (logErr: any) {
        const restLogs = await restListDocsSafe(`events/${eventId}/scoreLogs`, 500, authHeader);
        scoreLogs = restLogs.docs;
        if (restLogs.forbidden || restLogs.failed) {
          scoreLogsPartial = true;
        }
      }

      // 5. Fetch Certificate Shard (if exists) so certificateConfig survives even if root doc was trimmed
      let shardCertConfig: any = null;
      try {
        const certShardSnap = await eventRef.collection('shards').doc('certificate').get();
        if (certShardSnap.exists) {
          const shardData = certShardSnap.data() || {};
          shardCertConfig = shardData.certificateConfig || shardData.data?.certificateConfig || null;
        }
      } catch {
        const restCertShard = await restGetDoc(`events/${eventId}/shards`, 'certificate', authHeader);
        if (restCertShard) {
          shardCertConfig = restCertShard.certificateConfig || restCertShard.data?.certificateConfig || null;
        }
      }

      if (shardCertConfig) {
        settings.certificateConfig = {
          ...(settings.certificateConfig || {}),
          ...shardCertConfig
        };
      }

      const isPartialFallback = submissionsPartial || scoresPartial || scoreLogsPartial;
      const responseData = {
        ...base,
        ...data,
        settings,
        status,
        registrations: submissions,
        scores,
        scoreLogs,
        id: eventId,
        isPartialFallback
      };

      if (!authHeader && !isPartialFallback) {
        eventDetailsCache[eventId] = { data: responseData, timestamp: now };
      }
      return res.json({ success: true, data: responseData, source: 'admin-sdk' });
    } catch (error: any) {
      console.warn(`[API/EVENT-DETAILS] Admin SDK failed for ${eventId}, trying full REST fallback:`, error.message);
    }
  }

  // Full REST API Fallback (fetches root event doc + submissions + scores + scoreLogs subcollections)
  if (pid && firebaseConfig.apiKey) {
    try {
      const docUrl = `https://firestore.googleapis.com/v1/projects/${pid}/databases/${dbId}/documents/events/${eventId}?key=${firebaseConfig.apiKey}`;
      const docRes = await axios.get(docUrl, {
        timeout: 5000,
        headers: authHeader ? { Authorization: authHeader } : undefined
      });

      if (docRes.data && docRes.data.fields) {
        const transformedData = transformRestFields(docRes.data.fields);
        const base = transformedData.data || transformedData;
        const settings = {
          ...(base.settings || base || {}),
          ...(transformedData.settings || {}),
          categoryConfigs:
            transformedData.settings?.categoryConfigs !== undefined
              ? { ...(transformedData.settings.categoryConfigs || {}) }
              : { ...((base.settings && base.settings.categoryConfigs) || {}) }
        };
        const status = (transformedData.status || base.status || 'DRAFT').toString().toUpperCase();

        const [subRes, scoresRes, logsRes, certShard] = await Promise.all([
          restListDocsSafe(`events/${eventId}/submissions`, 500, authHeader),
          restListDocsSafe(`events/${eventId}/scores`, 500, authHeader),
          restListDocsSafe(`events/${eventId}/scoreLogs`, 500, authHeader),
          restGetDoc(`events/${eventId}/shards`, 'certificate', authHeader)
        ]);

        const shardCertConfig = certShard?.certificateConfig || certShard?.data?.certificateConfig || null;
        if (shardCertConfig) {
          settings.certificateConfig = {
            ...(settings.certificateConfig || {}),
            ...shardCertConfig
          };
        }

        const submissionsPartial = subRes.forbidden || subRes.failed;
        const scoresPartial = scoresRes.forbidden || scoresRes.failed;
        const scoreLogsPartial = logsRes.forbidden || logsRes.failed;
        const isPartialFallback = submissionsPartial || scoresPartial || scoreLogsPartial;

        let submissions = subRes.docs;
        if (submissionsPartial && submissions.length === 0) {
          submissions = buildRootFallbackRegistrations(base, transformedData);
        }

        const responseData = {
          ...base,
          ...transformedData,
          id: eventId,
          status,
          settings,
          registrations: submissions,
          scores: scoresRes.docs,
          scoreLogs: logsRes.docs,
          isPartialFallback
        };

        if (!authHeader && !isPartialFallback) {
          eventDetailsCache[eventId] = { data: responseData, timestamp: now };
        }
        return res.json({
          success: true,
          data: responseData,
          source: 'cloud-rest-fallback'
        });
      }
    } catch (restErr: any) {
      const errStatus = restErr.response?.status;
      if (errStatus === 404) {
        return res.json({ success: false, notFound: true, message: "Event tidak ditemukan", data: null });
      }
      if (errStatus !== 401 && errStatus !== 403) {
        console.warn("[API/EVENT-DETAILS] REST Fallback:", restErr.message);
      }
    }
  }

  if (!authHeader && eventDetailsCache[eventId]) {
    return res.json({ success: true, data: eventDetailsCache[eventId].data, source: 'error-fallback' });
  }
  return res.json({ success: false, message: "Event detail tidak tersedia di cloud", data: null });
});

app.post("/api/events/:eventId/settings", async (req, res) => {
  const { eventId } = req.params;
  const { settings, scorerAccess, matches, authEmail, authUid } = req.body || {};
  const authHeader = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
    ? req.headers.authorization
    : undefined;

  const hasSettings = Boolean(settings && typeof settings === 'object');
  const hasScorerAccess = Array.isArray(scorerAccess);
  const hasMatches = Boolean(matches && typeof matches === 'object');

  if (!eventId || (!hasSettings && !hasScorerAccess && !hasMatches)) {
    return res.status(400).json({ success: false, message: "Missing eventId or settings payload" });
  }

  const cleanSettings = hasSettings ? JSON.parse(JSON.stringify(settings)) : null;
  const cleanScorerAccess = hasScorerAccess ? JSON.parse(JSON.stringify(scorerAccess)) : null;
  const cleanMatches = hasMatches ? JSON.parse(JSON.stringify(matches)) : null;
  const currentDb = getAdminDB();

  const superAdmins = [
    'poedji.sugianto@gmail.com',
    'poedjisugianto@gmail.com',
    'admin@arcus.id',
    'arcus.id@gmail.com',
    'user@arcus.id'
  ];

  const isCallerAuthorized = (docData: any) => {
    const ownerId = (docData?.ownerId || docData?.data?.ownerId || '').toString().toLowerCase();
    const organizerId = (docData?.settings?.organizerId || docData?.data?.settings?.organizerId || '').toString().toLowerCase();
    const cleanEmail = (authEmail || '').toString().toLowerCase();
    const cleanUid = (authUid || '').toString().toLowerCase();

    if (cleanEmail && superAdmins.includes(cleanEmail)) return true;
    if (cleanEmail && (cleanEmail === ownerId || cleanEmail === organizerId)) return true;
    if (cleanUid && (cleanUid === ownerId || cleanUid === organizerId)) return true;
    return false;
  };

  const mergeEventSettings = (baseObj: any, incomingObj: any) => {
    const mergedCategoryConfigs =
      incomingObj?.categoryConfigs !== undefined && incomingObj?.categoryConfigs !== null
        ? { ...(incomingObj.categoryConfigs || {}) }
        : { ...(baseObj?.categoryConfigs || {}) };
    const mergedCertificateConfig =
      baseObj?.certificateConfig || incomingObj?.certificateConfig
        ? {
            ...(baseObj?.certificateConfig || {}),
            ...(incomingObj?.certificateConfig || {})
          }
        : undefined;
    const out: any = {
      ...(baseObj || {}),
      ...(incomingObj || {}),
      categoryConfigs: mergedCategoryConfigs
    };
    if (mergedCertificateConfig !== undefined) {
      out.certificateConfig = mergedCertificateConfig;
    }
    return out;
  };

  if (currentDb) {
    try {
      const eventRef = currentDb.collection('events').doc(eventId);
      const snap = await eventRef.get();
      if (!snap.exists) {
        return res.status(404).json({ success: false, message: "Event tidak ditemukan" });
      }
      const existingData = snap.data() || {};
      if (!isCallerAuthorized(existingData) && !authHeader) {
        return res.status(403).json({ success: false, message: "Unauthorized settings update" });
      }

      const updatePayload: Record<string, any> = {
        "data.settings": FieldValue.delete(),
        "data.registrations": FieldValue.delete(),
        "data.scores": FieldValue.delete(),
        "data.scoreLogs": FieldValue.delete(),
        "data.archers": FieldValue.delete(),
        "data.officials": FieldValue.delete(),
        registrations: FieldValue.delete(),
        scores: FieldValue.delete(),
        scoreLogs: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp()
      };

      let mergedSettings: any = undefined;
      if (cleanSettings) {
        const existingBaseSettings = existingData.settings || existingData.data?.settings || {};
        mergedSettings = mergeEventSettings(existingBaseSettings, cleanSettings);
        updatePayload.settings = mergedSettings;

        if (mergedSettings.certificateConfig) {
          await eventRef.collection('shards').doc('certificate').set({
            certificateConfig: mergedSettings.certificateConfig,
            updatedAt: FieldValue.serverTimestamp()
          }, { merge: true }).catch(() => {});
        }
      }

      if (cleanScorerAccess !== null) {
        updatePayload.scorerAccess = cleanScorerAccess;
      }
      if (cleanMatches !== null) {
        updatePayload.matches = cleanMatches;
      }

      await eventRef.update(updatePayload);
      publicEventsCache = null;
      if (eventDetailsCache[eventId]) delete eventDetailsCache[eventId];
      return res.json({ success: true, ...(mergedSettings ? { settings: mergedSettings } : {}), source: 'admin-sdk' });
    } catch (sdkErr: any) {
      console.warn(`[API/EVENT-SETTINGS] Admin SDK failed for ${eventId}, trying REST fallback:`, sdkErr.message);
    }
  }

  try {
    const existingData = await restGetDoc('events', eventId, authHeader);
    if (!existingData) {
      return res.status(404).json({ success: false, message: "Event tidak ditemukan via REST" });
    }
    if (!isCallerAuthorized(existingData) && !authHeader) {
      return res.status(403).json({ success: false, message: "Unauthorized settings update" });
    }

    const restPayload: Record<string, any> = {
      updatedAt: new Date().toISOString()
    };

    let mergedSettings: any = undefined;
    if (cleanSettings) {
      const existingBaseSettings = existingData.settings || existingData.data?.settings || {};
      mergedSettings = mergeEventSettings(existingBaseSettings, cleanSettings);
      restPayload.settings = mergedSettings;

      if (mergedSettings.certificateConfig) {
        await restWriteDoc(
          `events/${eventId}/shards`,
          'certificate',
          {
            certificateConfig: mergedSettings.certificateConfig,
            updatedAt: new Date().toISOString()
          },
          true,
          authHeader
        ).catch(() => {});
      }
    }

    if (cleanScorerAccess !== null) {
      restPayload.scorerAccess = cleanScorerAccess;
    }
    if (cleanMatches !== null) {
      restPayload.matches = cleanMatches;
    }

    const ok = await restWriteDoc('events', eventId, restPayload, true, authHeader);
    if (!ok) {
      return res.status(500).json({ success: false, message: "Gagal menyimpan settings via REST fallback" });
    }
    publicEventsCache = null;
    if (eventDetailsCache[eventId]) delete eventDetailsCache[eventId];
    return res.json({ success: true, ...(mergedSettings ? { settings: mergedSettings } : {}), source: 'rest-fallback' });
  } catch (err: any) {
    console.error("[API/EVENT-SETTINGS] Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

let isStorageAdminAvailable: boolean | null = null;

function extractConciseErrorMessage(err: any): string {
  const raw = String(err?.response?.data?.error?.message || err?.message || err || 'Storage upload failed').trim();
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error?.message) {
        return String(parsed.error.message).replace(/\s+/g, ' ').trim();
      }
    } catch {}
  }
  return raw.replace(/\s+/g, ' ').slice(0, 240);
}

app.post("/api/storage/upload", async (req, res) => {
  const { path: storagePath, contentType, dataUrl, bucket: clientBucket } = req.body || {};
  if (!storagePath || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return res.status(400).json({ success: false, message: "Invalid storage upload payload" });
  }

  const projectId =
    firebaseConfig.projectId ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    "";

  const rawBuckets = [
    clientBucket,
    firebaseConfig.storageBucket,
    process.env.VITE_FIREBASE_STORAGE_BUCKET,
    projectId ? `${projectId}.firebasestorage.app` : "",
    projectId ? `${projectId}.appspot.com` : "",
  ]
    .map((b) => String(b || '').replace(/^gs:\/\//i, '').trim())
    .filter(Boolean);

  const candidateBuckets = Array.from(new Set(rawBuckets));

  if (candidateBuckets.length === 0) {
    return res.json({ success: false, storageUnavailable: true, message: "Storage bucket is not configured" });
  }

  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return res.status(400).json({ success: false, message: "Invalid dataUrl format" });
  }

  const base64Data = dataUrl.slice(commaIdx + 1);
  const buffer = Buffer.from(base64Data, 'base64');
  const cleanPath = String(storagePath).replace(/^\/+/, '');
  const candidatePaths = cleanPath.startsWith('registrations/')
    ? [cleanPath]
    : [cleanPath, `registrations/public_assets/${cleanPath}`];
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const resolvedContentType = contentType || 'image/jpeg';

  let lastConciseError = "Storage upload unavailable";

  // 1. Try Firebase Storage Upload REST API (works with client Firebase Auth token or public storage.rules, bypassing Admin IAM limits)
  for (const targetBucket of candidateBuckets) {
    for (const targetPath of candidatePaths) {
      try {
        const uploadUrl = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(targetBucket)}/o?uploadType=media&name=${encodeURIComponent(targetPath)}`;
        const headers: Record<string, string> = {
          'Content-Type': resolvedContentType,
        };
        if (authHeader) {
          headers['Authorization'] = authHeader;
        }
        const restRes = await axios.post(uploadUrl, buffer, {
          headers,
          timeout: 15000,
          maxBodyLength: Infinity,
        });
        const data = restRes.data || {};
        const resultBucket = data.bucket || targetBucket;
        const resultName = data.name || targetPath;
        const rawTokens = String(data.downloadTokens || data.metadata?.firebaseStorageDownloadTokens || '');
        const firstToken = rawTokens.split(',')[0]?.trim();
        const url = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(resultBucket)}/o/${encodeURIComponent(resultName)}?alt=media${firstToken ? `&token=${encodeURIComponent(firstToken)}` : ''}`;
        return res.json({ success: true, url, source: 'storage-rest' });
      } catch (restErr: any) {
        lastConciseError = extractConciseErrorMessage(restErr);
      }
    }
  }

  // 2. Try Admin Storage SDK only if IAM credentials are known/potentially available
  if (isAdminSdkAvailable !== false && isStorageAdminAvailable !== false) {
    try {
      getAdminDB();
      const apps = getApps();
      if (apps.length > 0) {
        const token = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        for (const targetBucket of candidateBuckets) {
          try {
            const bucket = getStorage(apps[0]).bucket(targetBucket);
            const file = bucket.file(cleanPath);
            await file.save(buffer, {
              metadata: {
                contentType: resolvedContentType,
                cacheControl: 'public,max-age=31536000',
                metadata: {
                  firebaseStorageDownloadTokens: token
                }
              }
            });
            isStorageAdminAvailable = true;
            const url = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(targetBucket)}/o/${encodeURIComponent(cleanPath)}?alt=media&token=${token}`;
            return res.json({ success: true, url, source: 'storage-admin' });
          } catch (sdkErr: any) {
            const msg = extractConciseErrorMessage(sdkErr);
            lastConciseError = msg;
            if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('forbidden') || msg.includes('403')) {
              isStorageAdminAvailable = false;
              break;
            }
          }
        }
      }
    } catch (outerErr: any) {
      lastConciseError = extractConciseErrorMessage(outerErr);
    }
  }

  console.info(`[API/STORAGE/UPLOAD] Falling back to compact client encoding (${lastConciseError})`);
  return res.json({
    success: false,
    storageUnavailable: true,
    message: lastConciseError,
  });
});

app.post("/api/optimize-event/:id", async (req, res) => {
  const eventId = req.params.id;
  const currentDb = getAdminDB();
  if (!currentDb) {
    return res.status(500).json({ success: false, message: "Admin DB not initialized" });
  }
  try {
    const eventRef = currentDb.collection('events').doc(eventId);
    await eventRef.update({
      registrations: FieldValue.delete(),
      "data.registrations": FieldValue.delete(),
      scores: FieldValue.delete(),
      scoreLogs: FieldValue.delete(),
      "data.scores": FieldValue.delete(),
      "data.scoreLogs": FieldValue.delete(),
      archers: FieldValue.delete(),
      "data.archers": FieldValue.delete(),
      officials: FieldValue.delete(),
      "data.officials": FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp()
    });
    console.log(`[API/OPTIMIZE-EVENT] Document ${eventId} purged of bloated subcollection duplicates successfully.`);
    return res.json({ success: true, message: "Dokumen event berhasil dioptimalkan dan dikurangi ukurannya." });
  } catch (err: any) {
    console.error("[API/OPTIMIZE-EVENT] Error:", err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Open Graph Image Endpoint for WhatsApp / Social Media Link Previews
app.get("/api/og-image", async (req, res) => {
  try {
    const eventId = req.query.event as string;
    let targetImageUrl = req.query.url as string;

    if (eventId) {
      const eventData = await fetchEventForMeta(eventId);
      if (eventData) {
        const base = eventData.data || eventData;
        const settings = base.settings || eventData.settings || {};
        targetImageUrl = settings.pamphletUrl || settings.logoUrl || targetImageUrl;
      }
    }

    if (targetImageUrl) {
      // 1. Handle base64 data URLs
      if (targetImageUrl.startsWith('data:image/')) {
        const matches = targetImageUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        if (matches) {
          res.setHeader('Content-Type', matches[1]);
          res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
          return res.send(Buffer.from(matches[2], 'base64'));
        }
      }

      // 2. Resolve Google Drive URLs to direct content links
      let fetchUrl = targetImageUrl.trim();
      const fileDMatch = fetchUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const idMatch = fetchUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
      const dPathMatch = fetchUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
      const fileId = fileDMatch?.[1] || idMatch?.[1] || ((fetchUrl.includes('drive.google.com') || fetchUrl.includes('docs.google.com')) ? dPathMatch?.[1] : null);

      if (fileId) {
        fetchUrl = `https://lh3.googleusercontent.com/d/${fileId}`;
      }

      try {
        const imageRes = await axios.get(fetchUrl, {
          responseType: 'arraybuffer',
          timeout: 6000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
          }
        });
        const contentType = imageRes.headers['content-type'] || 'image/jpeg';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
        return res.send(Buffer.from(imageRes.data));
      } catch (streamErr: any) {
        console.warn(`[OG-IMAGE] Proxy fetch failed from ${fetchUrl}:`, streamErr.message);
      }
    }

    // Fallback to default tournament banner
    const fallbackPath = path.resolve(process.cwd(), "public/og-banner.jpg");
    if (fs.existsSync(fallbackPath)) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(fallbackPath);
    }

    return res.status(404).send("Image not found");
  } catch (err: any) {
    console.error("[OG-IMAGE ERROR]:", err.message);
    const fallbackPath = path.resolve(process.cwd(), "public/og-banner.jpg");
    if (fs.existsSync(fallbackPath)) {
      res.setHeader('Content-Type', 'image/jpeg');
      return res.sendFile(fallbackPath);
    }
    return res.status(500).send("Error generating OG image");
  }
});

// Lossless Image Proxy for Client-side E-Certificate PDF Generation (prevents CORS canvas tainting)
app.get("/api/cert-image-proxy", async (req, res) => {
  try {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      return res.status(400).send("Missing url parameter");
    }

    if (rawUrl.startsWith('data:image/')) {
      const matches = rawUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches) {
        res.setHeader('Content-Type', matches[1]);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(Buffer.from(matches[2], 'base64'));
      }
    }

    const fileDMatch = rawUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const idMatch = rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    const lhMatch = rawUrl.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
    const dPathMatch = rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
    const driveId = fileDMatch?.[1] || idMatch?.[1] || lhMatch?.[1] || ((rawUrl.includes('drive.google.com') || rawUrl.includes('docs.google.com')) ? dPathMatch?.[1] : null);

    let candidateUrls: string[] = [];
    if (driveId) {
      candidateUrls = [
        `https://drive.google.com/thumbnail?id=${driveId}&sz=w3000`,
        `https://lh3.googleusercontent.com/d/${driveId}`,
        `https://drive.usercontent.google.com/download?id=${driveId}&export=view&authuser=0`,
        `https://drive.google.com/uc?export=view&id=${driveId}`
      ];
    } else if (rawUrl.includes('dropbox.com')) {
      candidateUrls = [rawUrl.replace(/([?&])dl=[01]\b/, '$1raw=1')];
    } else {
      candidateUrls = [rawUrl];
    }

    for (const candidate of candidateUrls) {
      try {
        const imgRes = await axios.get(candidate, {
          responseType: 'arraybuffer',
          timeout: 10000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'image/png,image/jpeg,image/webp,image/svg+xml,image/*,*/*;q=0.8'
          }
        });
        const contentType = String(imgRes.headers['content-type'] || '').toLowerCase();
        if (contentType.startsWith('image/') || contentType.includes('octet-stream')) {
          res.setHeader('Content-Type', contentType.startsWith('image/') ? contentType : 'image/png');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          return res.send(Buffer.from(imgRes.data));
        }
      } catch {
        // Try next candidate URL
      }
    }

    return res.status(404).send("Image could not be retrieved");
  } catch (err: any) {
    return res.status(500).send("Proxy error");
  }
});

// ==================== SUPABASE SERVER-SIDE BRIDGE ====================
let cachedSupabaseAdmin: SupabaseClient | null = null;
let cachedSupabaseKeySignature = "";

function isPostgresConnectionString(val: string): boolean {
  const lower = val.trim().toLowerCase();
  return lower.startsWith("postgresql://") || lower.startsWith("postgres://");
}

function isPublishableKey(val: string): boolean {
  return val.trim().toLowerCase().startsWith("sb_publishable_");
}

function getSupabaseAdmin(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceKey || isPostgresConnectionString(serviceKey) || isPublishableKey(serviceKey)) return null;

  const signature = `${url}::${serviceKey.slice(0, 12)}`;
  if (!cachedSupabaseAdmin || cachedSupabaseKeySignature !== signature) {
    cachedSupabaseAdmin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    cachedSupabaseKeySignature = signature;
  }
  return cachedSupabaseAdmin;
}

const SUPABASE_SUPER_ADMINS = new Set([
  "poedji.sugianto@gmail.com",
  "poedjisugianto@gmail.com",
  "admin@arcus.id",
  "arcus.id@gmail.com",
  "user@arcus.id"
]);

async function verifyFirebaseBearerToken(req: express.Request): Promise<{ uid: string; email: string } | null> {
  const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;

  try {
    getAdminDB();
    const apps = getApps();
    if (apps.length > 0) {
      const decoded = await getAuth(apps[0]).verifyIdToken(idToken);
      return {
        uid: String(decoded.uid || ""),
        email: String(decoded.email || "").toLowerCase().trim()
      };
    }
  } catch {
    // Fallback to Identity Toolkit token lookup if Admin SDK lacks IAM permissions
  }

  const apiKey = firebaseConfig.apiKey || process.env.VITE_FIREBASE_API_KEY;
  if (apiKey) {
    try {
      const lookupRes = await axios.post(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        { idToken },
        { timeout: 5000 }
      );
      const user = lookupRes.data?.users?.[0];
      if (user?.localId) {
        return {
          uid: String(user.localId),
          email: String(user.email || "").toLowerCase().trim()
        };
      }
    } catch {
      // Fallback to Supabase JWT verification below
    }
  }

  const supaUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const supaApiKey = (
    (process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !isPostgresConnectionString(process.env.SUPABASE_SERVICE_ROLE_KEY) &&
    !isPublishableKey(process.env.SUPABASE_SERVICE_ROLE_KEY)
      ? process.env.SUPABASE_SERVICE_ROLE_KEY
      : "") ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  if (supaUrl && supaApiKey) {
    try {
      const userRes = await axios.get(`${supaUrl}/auth/v1/user`, {
        headers: {
          apikey: supaApiKey,
          Authorization: `Bearer ${idToken}`
        },
        timeout: 5000
      });
      if (userRes.data?.id) {
        return {
          uid: String(userRes.data.id),
          email: String(userRes.data.email || "").toLowerCase().trim()
        };
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function loadEventSecurityRecord(eventId: string, authHeader?: string): Promise<any | null> {
  const currentDb = getAdminDB();
  if (currentDb) {
    try {
      const snap = await currentDb.collection("events").doc(eventId).get();
      if (snap.exists) {
        return snap.data() || null;
      }
    } catch {
      // Fallback to REST or Supabase
    }
  }

  const restDoc = await restGetDoc("events", eventId, authHeader);
  if (restDoc) return restDoc;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase
      .from("events")
      .select("id, owner_id, settings, scorer_access")
      .eq("id", eventId)
      .maybeSingle();
    if (data) {
      return {
        id: data.id,
        ownerId: data.owner_id,
        settings: data.settings || {},
        scorerAccess: Array.isArray(data.scorer_access) ? data.scorer_access : []
      };
    }
  }
  return null;
}

async function verifyEventWriteCaller(
  req: express.Request,
  eventId: string,
  options: { allowScorer?: boolean; scorerAccessCode?: string; candidateEvent?: any } = {}
): Promise<{ ok: boolean; status: number; role?: "admin" | "owner" | "scorer"; reason?: string }> {
  const verifiedUser = await verifyFirebaseBearerToken(req);
  const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization : undefined;
  const eventDoc = await loadEventSecurityRecord(eventId, authHeader);

  if (verifiedUser) {
    if (verifiedUser.email && SUPABASE_SUPER_ADMINS.has(verifiedUser.email)) {
      return { ok: true, status: 200, role: "admin" };
    }
    const targetDoc = eventDoc || options.candidateEvent;
    if (targetDoc) {
      const ownerId = String(targetDoc.ownerId || targetDoc.data?.ownerId || "").toLowerCase().trim();
      const organizerId = String(targetDoc.settings?.organizerId || targetDoc.data?.settings?.organizerId || "").toLowerCase().trim();
      if (
        (verifiedUser.uid && (verifiedUser.uid.toLowerCase() === ownerId || verifiedUser.uid.toLowerCase() === organizerId)) ||
        (verifiedUser.email && (verifiedUser.email === ownerId || verifiedUser.email === organizerId))
      ) {
        return { ok: true, status: 200, role: "owner" };
      }
    }
    return { ok: false, status: 403, reason: "forbidden_not_event_owner" };
  }

  if (options.allowScorer && options.scorerAccessCode && eventDoc) {
    const cleanCode = String(options.scorerAccessCode).trim();
    const scorerList: any[] = Array.isArray(eventDoc.scorerAccess)
      ? eventDoc.scorerAccess
      : Array.isArray(eventDoc.data?.scorerAccess)
      ? eventDoc.data.scorerAccess
      : [];
    const matched = scorerList.some((s: any) => String(s?.accessCode || "").trim() === cleanCode && cleanCode.length > 0);
    if (matched) {
      return { ok: true, status: 200, role: "scorer" };
    }
    return { ok: false, status: 403, reason: "invalid_scorer_code" };
  }

  return { ok: false, status: 401, reason: "authentication_required" };
}

app.get("/api/public-config", (_req, res) => {
  const projectId = String(firebaseConfig.projectId || process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || "").trim();
  const apiKey = String(firebaseConfig.apiKey || process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || "").trim();
  const authDomain = String(firebaseConfig.authDomain || process.env.VITE_FIREBASE_AUTH_DOMAIN || (projectId ? `${projectId}.firebaseapp.com` : "")).trim();
  const storageBucket = String(firebaseConfig.storageBucket || process.env.VITE_FIREBASE_STORAGE_BUCKET || (projectId ? `${projectId}.firebasestorage.app` : "")).trim();
  const messagingSenderId = String(firebaseConfig.messagingSenderId || process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "").trim();
  const appId = String(firebaseConfig.appId || process.env.VITE_FIREBASE_APP_ID || "").trim();
  const measurementId = String(firebaseConfig.measurementId || process.env.VITE_FIREBASE_MEASUREMENT_ID || "").trim();
  const firestoreDatabaseId = String(firebaseConfig.firestoreDatabaseId || process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || process.env.FIREBASE_DATABASE_ID || "").trim();

  const supabaseUrl = String(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "").trim();
  const supabaseAnonKey = String(process.env.VITE_SUPABASE_ANON_KEY || "").trim();

  return res.json({
    firebaseConfigured: Boolean(apiKey && projectId),
    firebaseConfig: apiKey && projectId ? {
      apiKey,
      authDomain,
      projectId,
      storageBucket,
      messagingSenderId,
      appId,
      measurementId,
      firestoreDatabaseId
    } : null,
    supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
    supabaseConfig: supabaseUrl && supabaseAnonKey ? {
      url: supabaseUrl,
      anonKey: supabaseAnonKey
    } : null
  });
});

app.get("/api/supabase/health", async (_req, res) => {
  const rawServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (rawServiceKey && isPostgresConnectionString(rawServiceKey)) {
    return res.json({
      configured: false,
      connected: false,
      invalidServiceKey: true,
      message: "SUPABASE_SERVICE_ROLE_KEY berisi connection string postgresql://. Ganti dengan Secret / service_role API key dari Supabase Project Settings -> API Keys."
    });
  }
  if (rawServiceKey && isPublishableKey(rawServiceKey)) {
    return res.json({
      configured: false,
      connected: false,
      invalidServiceKey: true,
      message: "SUPABASE_SERVICE_ROLE_KEY saat ini berisi Publishable key (sb_publishable_...). Ganti dengan Secret key (sb_secret_...) atau service_role JWT dari Supabase Project Settings -> API Keys."
    });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return res.json({
      configured: false,
      connected: false,
      message: "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server."
    });
  }

  const requiredTables = [
    "profiles",
    "events",
    "category_configs",
    "archers",
    "end_scores",
    "h2h_matches",
    "submissions",
    "audit_logs",
    "system_configs"
  ];
  const missingTables: string[] = [];
  let queryErrorMsg = "";

  try {
    for (const tbl of requiredTables) {
      const { error } = await supabase.from(tbl).select("id", { head: true, count: "exact" }).limit(1);
      if (error) {
        if (error.code === "42P01" || String(error.message || "").includes("does not exist")) {
          missingTables.push(tbl);
        } else {
          queryErrorMsg = error.message || error.code || "Supabase query error";
        }
      }
    }
    return res.json({
      configured: true,
      connected: missingTables.length === 0 && !queryErrorMsg,
      missingTables,
      ...(queryErrorMsg ? { message: queryErrorMsg } : {})
    });
  } catch (err: any) {
    return res.status(500).json({
      configured: true,
      connected: false,
      message: err?.message || "Supabase connection failed"
    });
  }
});

app.post("/api/supabase/sync-scores", async (req, res) => {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return res.json({ synced: false, reason: "supabase_not_configured" });
  }

  const { eventId, rows, scorerAccessCode } = req.body || {};
  if (!eventId || typeof eventId !== "string" || !Array.isArray(rows)) {
    return res.status(400).json({ synced: false, reason: "invalid_payload" });
  }

  const authCheck = await verifyEventWriteCaller(req, eventId, {
    allowScorer: true,
    scorerAccessCode: typeof scorerAccessCode === "string" ? scorerAccessCode : undefined
  });
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ synced: false, reason: authCheck.reason });
  }

  const sanitizedRows = rows
    .filter((r: any) => r && typeof r.archer_id === "string" && r.archer_id.trim())
    .slice(0, 500)
    .map((r: any) => {
      const sessionId = String(r.session_id || "QUAL");
      const endIndex = Number(r.end_index ?? 0);
      const archerId = String(r.archer_id).trim();
      return {
        id: `${eventId}__${archerId}__${sessionId}__${endIndex}`,
        event_id: eventId,
        archer_id: archerId,
        session_id: sessionId,
        end_index: endIndex,
        arrows: Array.isArray(r.arrows) ? r.arrows : [],
        total: Number(r.total || 0),
        x_count: Number(r.x_count || 0),
        ten_count: Number(r.ten_count || 0),
        updated_by: typeof r.updated_by === "string" ? r.updated_by.slice(0, 120) : "scorer",
        updated_at: new Date().toISOString()
      };
    });

  if (sanitizedRows.length === 0) {
    return res.json({ synced: false, reason: "no_valid_rows" });
  }

  try {
    const { error } = await supabase
      .from("end_scores")
      .upsert(sanitizedRows, { onConflict: "event_id,archer_id,session_id,end_index" });
    if (error) {
      return res.status(500).json({ synced: false, reason: error.message });
    }
    return res.json({ synced: true, count: sanitizedRows.length });
  } catch (err: any) {
    return res.status(500).json({ synced: false, reason: err?.message || "upsert_failed" });
  }
});

app.post("/api/supabase/sync-logs", async (req, res) => {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return res.json({ synced: false, reason: "supabase_not_configured" });
  }

  const { eventId, rows, scorerAccessCode } = req.body || {};
  if (!eventId || typeof eventId !== "string" || !Array.isArray(rows)) {
    return res.status(400).json({ synced: false, reason: "invalid_payload" });
  }

  const authCheck = await verifyEventWriteCaller(req, eventId, {
    allowScorer: true,
    scorerAccessCode: typeof scorerAccessCode === "string" ? scorerAccessCode : undefined
  });
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ synced: false, reason: authCheck.reason });
  }

  const sanitizedRows = rows
    .filter((r: any) => r && typeof r.id === "string" && r.id.trim())
    .slice(0, 500)
    .map((r: any) => ({
      id: String(r.id).trim(),
      event_id: eventId,
      archer_id: typeof r.archer_id === "string" ? r.archer_id : null,
      actor_name: typeof r.actor_name === "string" ? r.actor_name.slice(0, 120) : "Scorer",
      actor_role: typeof r.actor_role === "string" ? r.actor_role.slice(0, 40) : "SCORER",
      action: typeof r.action === "string" ? r.action.slice(0, 60) : "SCORE_EDIT",
      reason: typeof r.reason === "string" ? r.reason.slice(0, 300) : "",
      payload: r.payload && typeof r.payload === "object" ? r.payload : {},
      created_at: r.created_at || new Date().toISOString()
    }));

  if (sanitizedRows.length === 0) {
    return res.json({ synced: false, reason: "no_valid_rows" });
  }

  try {
    const { error } = await supabase
      .from("audit_logs")
      .upsert(sanitizedRows, { onConflict: "id" });
    if (error) {
      return res.status(500).json({ synced: false, reason: error.message });
    }
    return res.json({ synced: true, count: sanitizedRows.length });
  } catch (err: any) {
    return res.status(500).json({ synced: false, reason: err?.message || "upsert_failed" });
  }
});

app.post("/api/supabase/sync-event", async (req, res) => {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return res.json({ synced: false, reason: "supabase_not_configured" });
  }

  const { event } = req.body || {};
  if (!event || typeof event.id !== "string" || !event.id.trim()) {
    return res.status(400).json({ synced: false, reason: "missing_event_id" });
  }

  const eventId = event.id.trim();
  const authCheck = await verifyEventWriteCaller(req, eventId, {
    allowScorer: false,
    candidateEvent: event
  });
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ synced: false, reason: authCheck.reason });
  }

  try {
    const settings = event.settings && typeof event.settings === "object" ? event.settings : {};
    const statusRaw = String(event.status || settings.status || "ACTIVE").toUpperCase();
    const ownerId = String(event.ownerId || settings.organizerId || "");

    const eventRow = {
      id: eventId,
      owner_id: ownerId,
      status: statusRaw,
      tournament_name: String(settings.tournamentName || "Turnamen Tanpa Nama"),
      location: settings.location ? String(settings.location) : null,
      event_date: settings.eventDate ? String(settings.eventDate) : null,
      archery_type: settings.archeryType ? String(settings.archeryType) : "MODERN",
      settings,
      scorer_access: Array.isArray(event.scorerAccess) ? event.scorerAccess : [],
      matches: event.matches && typeof event.matches === "object" ? event.matches : {},
      updated_at: new Date().toISOString()
    };

    const { error: eventErr } = await supabase
      .from("events")
      .upsert(eventRow, { onConflict: "id" });
    if (eventErr) {
      return res.status(500).json({ synced: false, reason: eventErr.message });
    }

    const catConfigsObj = settings.categoryConfigs && typeof settings.categoryConfigs === "object" ? settings.categoryConfigs : {};
    const catRows = Object.entries(catConfigsObj).map(([catKey, cfg]: [string, any]) => ({
      id: `${eventId}__${catKey}`,
      event_id: eventId,
      category_key: catKey,
      custom_name: cfg?.customName || cfg?.label || catKey,
      distance: cfg?.distance ? String(cfg.distance) : null,
      arrows: Number(cfg?.arrows || cfg?.arrowsPerEnd || 6),
      ends: Number(cfg?.ends || 6),
      target_type: cfg?.targetType ? String(cfg.targetType) : "STANDARD",
      config: cfg && typeof cfg === "object" ? cfg : {},
      updated_at: new Date().toISOString()
    }));

    if (catRows.length > 0) {
      await supabase.from("category_configs").upsert(catRows, { onConflict: "event_id,category_key" });
    }

    if (Array.isArray(event.archers) && event.archers.length > 0) {
      const archerRows = event.archers
        .filter((a: any) => a && a.id)
        .map((a: any) => ({
          id: String(a.id),
          event_id: eventId,
          profile_id: a.profileId ? String(a.profileId) : null,
          name: String(a.name || "Peserta"),
          club: a.club ? String(a.club) : null,
          category: String(a.category || "GENERAL"),
          reg_type: a.regType ? String(a.regType) : "ARCHER",
          status: a.status ? String(a.status) : "APPROVED",
          target_number: a.targetNo ? Number(a.targetNo) : null,
          target_wave: a.wave ? Number(a.wave) : 1,
          position: a.position ? String(a.position) : null,
          pin_code: a.pinCode ? String(a.pinCode) : null,
          checked_in: Boolean(a.checkedIn),
          photo_url: a.photoUrl ? String(a.photoUrl) : null,
          metadata: a,
          updated_at: new Date().toISOString()
        }));

      for (let i = 0; i < archerRows.length; i += 200) {
        const chunk = archerRows.slice(i, i + 200);
        await supabase.from("archers").upsert(chunk, { onConflict: "id" });
      }
    }

    return res.json({ synced: true });
  } catch (err: any) {
    return res.status(500).json({ synced: false, reason: err?.message || "sync_event_failed" });
  }
});

export async function fetchEventForMeta(eventId: string): Promise<any> {
  if (!eventId) return null;
  const currentDb = getAdminDB();
  if (currentDb) {
    try {
      const doc = await currentDb.collection('events').doc(eventId).get();
      if (doc.exists) return doc.data();
    } catch (e: any) {
      console.warn(`[FETCH-META] Admin SDK error for ${eventId}:`, e.message);
    }
  }
  return await restGetDoc('events', eventId);
}

// Global JSON error handler to prevent HTML responses
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error("[GLOBAL-ERROR]", err);
  res.status(err.status || 500).json({
    error: "Internal Server Error",
    message: err.message,
    code: err.code
  });
});

export default app;
