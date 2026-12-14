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
  setDoc,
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
        setDoc(doc(db, "sessions/s1"), { therapistUid: "ana", startsAtLocal: "2027-01-15T10:00", patientName: "Pessoa A" }),
        setDoc(doc(db, "sessions/s2"), { therapistUid: "sonia", startsAtLocal: "2027-01-15T11:00", patientName: "Pessoa B" }),
        setDoc(doc(db, "sessions/s3"), { therapistUid: null, startsAtLocal: "2027-01-16T09:00", patientName: "Pessoa C" }),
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
  } finally {
    await env.cleanup();
  }
});
