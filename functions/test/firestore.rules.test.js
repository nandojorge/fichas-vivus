import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  where
} from "firebase/firestore";

const rules = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");

test("regras de acesso à agenda", async (t) => {
  const env = await initializeTestEnvironment({
    projectId: "demo-fichas-vivus",
    firestore: { rules }
  });
  try {
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await Promise.all([
        setDoc(doc(db, "users/admin"), { role: "admin", active: true }),
        setDoc(doc(db, "users/ana"), { role: "therapist", active: true }),
        setDoc(doc(db, "users/sonia"), { role: "therapist", active: true }),
        setDoc(doc(db, "users/inativa"), { role: "therapist", active: false }),
        setDoc(doc(db, "sessions/s1"), { code: "S1", therapistUid: "ana", therapistName: "Ana", startsAtLocal: "2027-01-15T10:00", patientName: "Pessoa A", service: "Avaliação", kind: "avaliacao", eligible: true, hasForm: false }),
        setDoc(doc(db, "sessions/s2"), { code: "S2", therapistUid: "sonia", therapistName: "Sonia", startsAtLocal: "2027-01-15T11:00", patientName: "Pessoa B", service: "Sessão", kind: "sessao", eligible: true, hasForm: false }),
        setDoc(doc(db, "sessions/s3"), { code: "S3", therapistUid: null, therapistName: "", startsAtLocal: "2027-01-16T09:00", patientName: "Pessoa C", service: "Sessão", kind: "sessao", eligible: true, hasForm: false }),
        setDoc(doc(db, "sync_state/current"), { status: "ok" })
      ]);
    });

    const admin = env.authenticatedContext("admin").firestore();
    const ana = env.authenticatedContext("ana").firestore();
    const sonia = env.authenticatedContext("sonia").firestore();
    const inactive = env.authenticatedContext("inativa").firestore();
    const unlisted = env.authenticatedContext("desconhecida").firestore();
    const anonymous = env.unauthenticatedContext().firestore();

    await t.test("o admin lê todas as sessões", async () => {
      const list = await assertSucceeds(getDocs(query(
        collection(admin, "sessions"),
        where("eligible", "==", true), where("hasForm", "==", false),
        where("startsAtLocal", ">=", "2027-01-15T00:00"),
        orderBy("startsAtLocal", "asc")
      )));
      assert.equal(list.size, 3);
      await assertSucceeds(getDoc(doc(admin, "users/ana")));
    });

    await t.test("a fisioterapeuta lê só as sessões atribuídas", async () => {
      const list = await assertSucceeds(getDocs(query(
        collection(ana, "sessions"),
        where("therapistUid", "==", "ana"),
        where("eligible", "==", true), where("hasForm", "==", false),
        where("startsAtLocal", ">=", "2027-01-15T00:00"),
        orderBy("startsAtLocal", "asc")
      )));
      assert.equal(list.size, 1);
      await assertSucceeds(getDoc(doc(ana, "sessions/s1")));
      await assertFails(getDoc(doc(ana, "sessions/s2")));
      await assertFails(getDoc(doc(ana, "sessions/s3")));
      await assertFails(getDocs(collection(ana, "sessions")));
      await assertFails(getDocs(query(collection(sonia, "sessions"), where("therapistUid", "==", "ana"))));
    });

    await t.test("contas inativas, desconhecidas e anónimas não recebem dados", async () => {
      await assertSucceeds(getDoc(doc(unlisted, "users/desconhecida")));
      await assertFails(getDoc(doc(inactive, "sessions/s1")));
      await assertFails(getDoc(doc(unlisted, "sessions/s1")));
      await assertFails(getDoc(doc(anonymous, "sessions/s1")));
      await assertFails(getDoc(doc(anonymous, "users/admin")));
      await assertFails(getDoc(doc(ana, "users/sonia")));
      await assertFails(getDoc(doc(anonymous, "sync_state/current")));
    });

    await t.test("nenhum navegador pode criar perfis nem alterar sessões", async () => {
      await assertFails(setDoc(doc(admin, "users/novo"), { role: "admin", active: true }));
      await assertFails(setDoc(doc(admin, "sessions/s4"), { therapistUid: "admin" }));
      await assertFails(deleteDoc(doc(admin, "sessions/s1")));
      await assertFails(setDoc(doc(ana, "sessions/s1"), { therapistUid: "ana" }));
    });

    await t.test("a ficha nasce apenas com a sessão da fisioterapeuta numa escrita atómica", async () => {
      const bad = writeBatch(ana);
      bad.set(doc(ana, "clinical_forms/s2"), {
        sessionId: "s2", sessionCode: "S2", therapistUid: "ana", therapistName: "Sonia",
        patientName: "Pessoa B", service: "Sessão", startsAtLocal: "2027-01-15T11:00",
        type: "sessao", status: "em_edicao", content: {},
        createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
      bad.update(doc(ana, "sessions/s2"), { hasForm: true });
      await assertFails(bad.commit());

      const batch = writeBatch(ana);
      batch.set(doc(ana, "clinical_forms/s1"), {
        sessionId: "s1", sessionCode: "S1", therapistUid: "ana", therapistName: "Ana",
        patientName: "Pessoa A", service: "Avaliação", startsAtLocal: "2027-01-15T10:00",
        type: "avaliacao", status: "em_edicao", content: { symptoms: "Teste" },
        createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
      batch.update(doc(ana, "sessions/s1"), { hasForm: true });
      await assertSucceeds(batch.commit());
      assert.equal((await assertSucceeds(getDoc(doc(ana, "sessions/s1")))).data().hasForm, true);
      await assertFails(getDoc(doc(sonia, "clinical_forms/s1")));
      await assertFails(updateDoc(doc(sonia, "clinical_forms/s1"), { content: { symptoms: "Inválido" }, updatedAt: serverTimestamp() }));
      await assertSucceeds(updateDoc(doc(ana, "clinical_forms/s1"), { content: { symptoms: "Corrigido" }, updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(doc(ana, "clinical_forms/s1"), { therapistUid: "sonia", updatedAt: serverTimestamp() }));
    });

    await t.test("uma mudança na origem transfere a visibilidade da ficha", async () => {
      await env.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await updateDoc(doc(db, "sessions/s1"), { therapistUid: "sonia", therapistName: "Sonia", eligible: false });
        await updateDoc(doc(db, "clinical_forms/s1"), { therapistUid: "sonia", therapistName: "Sonia" });
      });
      await assertFails(getDoc(doc(ana, "clinical_forms/s1")));
      await assertSucceeds(getDoc(doc(sonia, "clinical_forms/s1")));
      await assertFails(updateDoc(doc(ana, "clinical_forms/s1"), { content: {}, updatedAt: serverTimestamp() }));
      await assertSucceeds(updateDoc(doc(sonia, "clinical_forms/s1"), { content: { symptoms: "Nova fisioterapeuta" }, updatedAt: serverTimestamp() }));
    });
  } finally {
    await env.cleanup();
  }
});
