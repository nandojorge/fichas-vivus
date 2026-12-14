import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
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
  const { sessions, unmapped, invalidRows } = rowsToSessions(rows, profiles, today);
  if (invalidRows > Math.max(10, rows.length * 0.05)) {
    throw new Error("Demasiadas linhas inválidas; sincronização cancelada");
  }
  const old = new Map(oldSnapshot.docs.map((doc) => [doc.id, doc.data()]));
  const operations = [];

  for (const [id, session] of sessions) {
    const previous = old.get(id);
    const changed = !previous || Object.entries(session).some(([key, value]) => previous[key] !== value);
    if (changed) operations.push({ id, data: { ...session, sourceSyncedAt: FieldValue.serverTimestamp() } });
  }
  for (const id of old.keys()) {
    if (!sessions.has(id)) operations.push({ id, delete: true });
  }

  for (let offset = 0; offset < operations.length; offset += 400) {
    const batch = db.batch();
    for (const operation of operations.slice(offset, offset + 400)) {
      const target = db.collection("sessions").doc(operation.id);
      if (operation.delete) batch.delete(target);
      else batch.set(target, operation.data);
    }
    await batch.commit();
  }
  await db.doc("sync_state/current").set({
    status: "ok",
    finishedAt: FieldValue.serverTimestamp(),
    sourceRows: rows.length,
    upcomingSessions: sessions.size,
    changedSessions: operations.length,
    unmappedTherapists: unmapped,
    invalidRows
  });
  logger.info("Hourly sessions sync completed", {
    sourceRows: rows.length,
    upcomingSessions: sessions.size,
    changedSessions: operations.length,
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
