import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { google } from "googleapis";
import { rowsToSessions, todayInLisbon } from "./sync-core.js";

initializeApp();

const SOURCE_RANGE = "sessoes!A2:P";
const SERVICE_ACCOUNT = "fichas-sync@fichas-vivus.iam.gserviceaccount.com";

async function sourceRows() {
  const spreadsheetId = process.env.SOURCE_SHEET_ID;
  if (!spreadsheetId || spreadsheetId.startsWith("replace-")) {
    throw new Error("SOURCE_SHEET_ID não configurado");
  }
  const auth = new google.auth.GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"]
  });
  const sheets = google.sheets({ version: "v4", auth });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: SOURCE_RANGE,
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "SERIAL_NUMBER"
  });
  return response.data.values ?? [];
}

async function sync() {
  const db = getFirestore();
  const today = todayInLisbon();
  const [rows, profilesSnapshot, oldSnapshot] = await Promise.all([
    sourceRows(),
    db.collection("users").get(),
    db.collection("sessions").get()
  ]);
  if (rows.length === 0) throw new Error("A folha de sessões está vazia; sincronização cancelada");
  const profiles = profilesSnapshot.docs.map((doc) => ({ uid: doc.id, ...doc.data() }));
  const { sessions, assignments, unmapped, invalidRows } = rowsToSessions(rows, profiles, today);
  if (invalidRows > Math.max(10, rows.length * 0.05)) {
    throw new Error("Demasiadas linhas inválidas; sincronização cancelada");
  }
  const oldIds = new Set(oldSnapshot.docs.map((doc) => doc.id));
  let changedSessions = 0;

  for (const [id, session] of sessions) {
    const updated = await db.runTransaction(async (transaction) => {
      const sessionRef = db.collection("sessions").doc(id);
      const formRef = db.collection("clinical_forms").doc(id);
      const [current, form] = await Promise.all([transaction.get(sessionRef), transaction.get(formRef)]);
      const previous = current.data();
      const data = { ...session, hasForm: form.exists || previous?.hasForm === true };
      const changed = !current.exists || Object.entries(data).some(([key, value]) => previous[key] !== value);
      if (changed) transaction.set(sessionRef, { ...data, sourceSyncedAt: FieldValue.serverTimestamp() });
      const formDetails = {
        sessionCode: session.code,
        therapistUid: session.therapistUid,
        therapistName: session.therapistName,
        patientName: session.patientName,
        service: session.service,
        startsAtLocal: session.startsAtLocal
      };
      if (form.exists && Object.entries(formDetails).some(([key, value]) => form.data()[key] !== value)) {
        transaction.set(formRef, {
          ...formDetails,
          sourceSyncedAt: FieldValue.serverTimestamp()
        }, { merge: true });
      }
      return changed;
    });
    if (updated) changedSessions++;
  }

  for (const id of oldIds) {
    if (sessions.has(id)) continue;
    const updated = await db.runTransaction(async (transaction) => {
      const sessionRef = db.collection("sessions").doc(id);
      const formRef = db.collection("clinical_forms").doc(id);
      const [current, form] = await Promise.all([transaction.get(sessionRef), transaction.get(formRef)]);
      if (!current.exists) return false;
      if (!form.exists) { transaction.delete(sessionRef); return true; }
      // Preserve the reference to a saved form, including after cancellation.
      const assignment = assignments.get(id);
      const previous = current.data();
      const changed = previous.eligible !== false || previous.hasForm !== true ||
        (assignment && (previous.therapistUid !== assignment.therapistUid || previous.therapistName !== assignment.therapistName));
      if (changed) transaction.set(sessionRef, {
        eligible: false, hasForm: true, ...(assignment ?? {}),
        sourceSyncedAt: FieldValue.serverTimestamp()
      }, { merge: true });
      if (assignment && (form.data().therapistUid !== assignment.therapistUid || form.data().therapistName !== assignment.therapistName)) {
        transaction.set(formRef, { ...assignment, sourceSyncedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      return changed;
    });
    if (updated) changedSessions++;
  }
  await db.doc("sync_state/current").set({
    status: "ok",
    finishedAt: FieldValue.serverTimestamp(),
    sourceRows: rows.length,
    upcomingSessions: sessions.size,
    changedSessions,
    unmappedTherapists: unmapped,
    invalidRows
  });
  logger.info("Hourly sessions sync completed", {
    sourceRows: rows.length,
    upcomingSessions: sessions.size,
    changedSessions,
    unmappedCount: unmapped.length,
    invalidRows
  });
}

export const syncSessionsHourly = onSchedule({
  schedule: "every 60 minutes",
  timeZone: "Europe/Lisbon",
  region: "europe-southwest1",
  serviceAccount: SERVICE_ACCOUNT,
  memory: "256MiB",
  timeoutSeconds: 540,
  maxInstances: 1
}, async () => {
  try {
    await sync();
  } catch (error) {
    logger.error("Hourly sessions sync failed", error);
    await getFirestore().doc("sync_state/current").set({
      status: "error",
      finishedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    throw error;
  }
});

export const syncSessionsNow = onCall({
  region: "europe-southwest1",
  serviceAccount: SERVICE_ACCOUNT,
  memory: "256MiB",
  timeoutSeconds: 540,
  maxInstances: 1
}, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Entre na app para sincronizar.");
  const profile = await getFirestore().doc(`users/${request.auth.uid}`).get();
  if (!profile.exists || profile.data().active !== true || profile.data().role !== "admin") {
    throw new HttpsError("permission-denied", "Só o admin pode sincronizar.");
  }
  try {
    await sync();
    const state = await getFirestore().doc("sync_state/current").get();
    return { upcomingSessions: state.data().upcomingSessions, unmappedTherapists: state.data().unmappedTherapists };
  } catch (error) {
    logger.error("Manual sessions sync failed", error);
    throw new HttpsError("internal", "A sincronização falhou. Consulte os registos da função.");
  }
});
