import { createHash } from "node:crypto";

const SHEET_EPOCH_OFFSET = 25569;
const DAY_MS = 86400000;

export function therapistKey(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function sheetDateTime(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(Math.round((value - SHEET_EPOCH_OFFSET) * DAY_MS));
    if (!Number.isNaN(date.getTime())) return date.toISOString().slice(0, 16);
  }
  const text = String(value ?? "").trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}T${iso[4]}:${iso[5]}`;
  const pt = text.match(/^(\d{2})\/(\d{2})\/(\d{4})[ ,T]+(\d{2}):(\d{2})/);
  if (pt) return `${pt[3]}-${pt[2]}-${pt[1]}T${pt[4]}:${pt[5]}`;
  return null;
}

export function todayInLisbon(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Lisbon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
}

export function sessionStatus(sourceStatus, closedFlag) {
  const status = therapistKey(sourceStatus);
  const closed = therapistKey(closedFlag);
  if (status === "cancelada" || closed === "cancelada") return "cancelada";
  if (status === "fechada" || closed === "true") return "fechada";
  if (status === "caducada") return "caducada";
  if (["agendada", "hoje", "amanha"].includes(status)) return "agendada";
  return "desconhecida";
}

export function sessionKind(businessType, service) {
  return therapistKey(`${businessType ?? ""} ${service ?? ""}`).includes("avalia") ? "avaliacao" : "sessao";
}

export function buildTherapistMap(profiles) {
  const result = new Map();
  for (const profile of profiles) {
    if (profile.role !== "therapist" || profile.active !== true) continue;
    const key = therapistKey(profile.therapistName);
    if (!key || !profile.uid) throw new Error("Perfil de fisioterapeuta incompleto");
    if (result.has(key)) throw new Error(`Fisioterapeuta duplicada: ${key}`);
    result.set(key, profile.uid);
  }
  return result;
}

export function sessionDocumentId(code) {
  return createHash("sha256").update(String(code)).digest("hex");
}

export function rowsToSessions(rows, profiles, today = todayInLisbon()) {
  const people = buildTherapistMap(profiles);
  const sessions = new Map();
  const assignments = new Map();
  const unmapped = new Set();
  let invalidRows = 0;

  for (const row of rows) {
    const code = String(row[0] ?? "").trim();
    if (!code) continue;
    const id = sessionDocumentId(code);
    const therapistName = String(row[11] ?? "").trim().replace(/\u00a0/g, " ");
    const therapistUid = people.get(therapistKey(therapistName)) ?? null;
    assignments.set(id, { therapistName, therapistUid });
    const status = sessionStatus(row[15], row[10]);
    // Cancelled rows in VivusApp often have no date. They are valid removals,
    // not malformed appointments, and must never enter the agenda.
    if (status === "cancelada") continue;
    const startsAtLocal = sheetDateTime(row[14]);
    if (!code || !startsAtLocal) {
      invalidRows++;
      continue;
    }
    if (startsAtLocal.slice(0, 10) < today) continue;
    if (sessions.has(id)) throw new Error(`Código de sessão duplicado: ${code}`);
    if (!therapistUid) unmapped.add(therapistName || "(sem fisioterapeuta)");
    sessions.set(id, {
      code,
      businessCode: String(row[1] ?? "").trim(),
      contactCode: String(row[3] ?? "").trim(),
      patientName: String(row[4] ?? "").trim(),
      service: String(row[5] ?? "").trim(),
      businessType: String(row[6] ?? "").trim(),
      kind: sessionKind(row[6], row[5]),
      sessionNumber: Number(row[9]) || null,
      therapistName,
      therapistUid,
      startsAtLocal,
      status,
      eligible: true
    });
  }
  return { sessions, assignments, unmapped: [...unmapped].sort(), invalidRows };
}
