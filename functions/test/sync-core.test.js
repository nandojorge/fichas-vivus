import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTherapistMap,
  rowsToSessions,
  sessionStatus,
  sheetDateTime,
  therapistKey
} from "../sync-core.js";

test("lê a data serial da folha como hora local", () => {
  assert.equal(sheetDateTime(46370.770833333336), "2026-12-14T18:30");
});

test("reconhece cancelamentos e nomes com espaços especiais", () => {
  assert.equal(sessionStatus("Cancelada", ""), "cancelada");
  assert.equal(therapistKey("Manuela\u00a0Morais"), "manuela morais");
});

test("associa só à fisioterapeuta autorizada e não copia o telefone", () => {
  const row = ["S-1", "N-1", "L-1", "C-1", "Pessoa de Teste", "Sessão individual", "Sessão", "", "912345678", 2, "", "Ana Pereira", "", "", 46370.770833333336, "Agendada"];
  const result = rowsToSessions([row], [{ uid: "uid-ana", role: "therapist", active: true, therapistName: "Ana Pereira" }], "2026-12-14");
  assert.equal(result.sessions.size, 1);
  const session = [...result.sessions.values()][0];
  assert.equal(session.therapistUid, "uid-ana");
  assert.equal(session.patientName, "Pessoa de Teste");
  assert.equal(JSON.stringify(session).includes("912345678"), false);
});

test("não atribui sessões a um nome sem perfil e recusa perfis ambíguos", () => {
  const row = ["S-2", "", "", "", "Pessoa de Teste", "", "", "", "", 1, "", "Outra Pessoa", "", "", 46370.770833333336, "Hoje"];
  const result = rowsToSessions([row], [], "2026-12-14");
  assert.equal([...result.sessions.values()][0].therapistUid, null);
  assert.deepEqual(result.unmapped, ["Outra Pessoa"]);
  assert.throws(() => buildTherapistMap([
    { uid: "a", role: "therapist", active: true, therapistName: "Ana Pereira" },
    { uid: "b", role: "therapist", active: true, therapistName: "Ana Pereira" }
  ]));
});

test("importa só sessões futuras não canceladas, mesmo quando o cancelamento não tem data", () => {
  const base = ["S-3", "", "", "", "Pessoa de Teste", "Fisioterapia", "Sessão", "", "", 1, "", "Ana Pereira", "", "", 46370.770833333336, "Agendada"];
  const cancelled = [...base];
  cancelled[0] = "S-4";
  cancelled[14] = "";
  cancelled[15] = "Cancelada";
  const old = [...base];
  old[0] = "S-5";
  old[14] = 46369.5;
  const result = rowsToSessions([base, cancelled, old], [], "2026-12-14");
  assert.equal(result.sessions.size, 1);
  assert.equal(result.invalidRows, 0);
  assert.equal([...result.sessions.values()][0].eligible, true);
  assert.equal(result.assignments.size, 3);
  assert.equal([...result.assignments.values()][1].therapistName, "Ana Pereira");
});
