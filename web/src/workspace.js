import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp,
  startAfter, updateDoc, where, writeBatch
} from "firebase/firestore";
import { app, auth, db } from "./firebase.js";
import { getFunctions, httpsCallable } from "firebase/functions";
import vivusMark from "./assets/logo-vivus.png";
import "./vivus-design.css";
import "./workspace.css";

const BASE = "/fichas-vivus/";
const PAGE_SIZE = 50;
const root = document.querySelector("#app");
const demo = import.meta.env.DEV && new URLSearchParams(location.search).has("demo");
const kindNames = { avaliacao: "Ficha de Avaliação", sessao: "Plano de Sessão" };
const fields = {
  avaliacao: [
    ["birthDate", "Data de nascimento", "date"], ["profession", "Profissão"],
    ["symptoms", "Sintomas", "textarea"], ["situation", "Situação atual", "textarea"],
    ["history", "Historial médico", "textarea"], ["posture", "Avaliação postural", "textarea"],
    ["tests", "Testes", "textarea"], ["testObservations", "Observações dos testes", "textarea"],
    ["exercises", "Exercícios", "textarea"], ["exerciseObservations", "Observações dos exercícios", "textarea"],
    ["palpation", "Palpação", "textarea"]
  ],
  sessao: [
    ["homework", "TPC", "textarea"], ["symptoms", "Sintomas da última semana", "textarea"],
    ["techniques", "Exercícios e técnicas", "textarea"], ["observations", "Observações", "textarea"]
  ]
};
const state = {
  user: null, profile: null, view: location.pathname.includes("/clinica/") ? "documentos" : "agenda",
  sessions: [], forms: [], cursor: null, formCursor: null, more: false, formsMore: false, loading: false, error: "",
  syncText: "", editor: null, hidden: false
};

function el(tag, className = "", value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = String(value);
  return node;
}
function button(label, className, action) {
  const node = el("button", className, label);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}
function todayLisbon() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
}
function dateLabel(value) {
  const [day, time = ""] = String(value || "").split("T");
  const [year, month, date] = day.split("-");
  return year && month && date ? `${date}/${month}/${year} · ${time}` : "Data por confirmar";
}
function formKind(session) {
  if (session.kind) return session.kind;
  const label = `${session.businessType || ""} ${session.service || ""}`.toLowerCase();
  return label.includes("avalia") ? "avaliacao" : "sessao";
}
function emptyContent(kind) {
  return Object.fromEntries(fields[kind].map(([key]) => [key, ""]));
}
function allowedSession(session) {
  return state.profile.role === "admin" || session.therapistUid === state.user.uid;
}
function route(view) {
  return `${BASE}${view === "agenda" ? "agenda" : "clinica"}/${demo ? `?demo=1&role=${state.profile.role}` : ""}`;
}
function setView(view) {
  if (state.editor && !leaveEditor()) return;
  state.view = view;
  history.replaceState(null, "", route(view));
  render();
  if (view === "agenda") loadAgenda(true);
  else loadForms(true);
}
function header() {
  const head = el("header", "workspace-header");
  const row = el("div", "workspace-header-row");
  const brand = el("a", "workspace-brand");
  brand.href = `${BASE}inicio/`;
  const logo = el("img");
  logo.src = vivusMark;
  logo.alt = "";
  brand.append(logo, el("span", "", "VivusFisio"));
  const account = el("span", "workspace-account", `${state.profile.displayName || state.user.email || "Utilizador"} · ${state.profile.role === "admin" ? "Admin" : "Fisioterapeuta"}`);
  const hide = button(state.hidden ? "Mostrar" : "Ocultar", "workspace-quiet", () => { state.hidden = !state.hidden; render(); });
  const logout = button("Sair", "workspace-quiet", async () => {
    if (state.editor?.dirty && !window.confirm("Tem alterações por guardar. Quer sair sem gravar?")) return;
    await signOut(auth);
    location.replace(`${BASE}entrar/`);
  });
  row.append(brand, account, hide, logout);
  const nav = el("nav", "workspace-nav");
  nav.setAttribute("aria-label", "Navegação principal");
  for (const [view, label] of [["agenda", "Agenda"], ["documentos", "Em edição"]]) {
    const item = button(label, state.view === view ? "is-active" : "", () => setView(view));
    if (state.view === view) item.setAttribute("aria-current", "page");
    nav.append(item);
  }
  head.append(row, nav);
  return head;
}
function card(item, isForm) {
  const card = el("article", "workspace-card");
  const top = el("div", "workspace-card-top");
  top.append(el("time", "workspace-date", dateLabel(item.startsAtLocal)),
    el("span", "workspace-badge", isForm ? "Em edição" : kindNames[formKind(item)]));
  card.append(top, el("h2", "", item.patientName || "Pessoa sem nome"));
  const description = isForm
    ? `${kindNames[item.type] || "Ficha"} · ${item.service || item.sessionCode}`
    : [item.service || item.businessType || "Sessão", item.sessionNumber ? `Sessão ${item.sessionNumber}` : ""].filter(Boolean).join(" · ");
  card.append(el("p", "workspace-card-meta", description));
  const foot = el("div", "workspace-card-foot");
  foot.append(el("span", "", item.therapistUid
    ? item.therapistName
    : `${item.therapistName || "Fisioterapeuta por associar"} · sem conta associada`));
  foot.append(button(isForm ? "Continuar edição" : "Abrir ficha", "workspace-primary",
    () => isForm ? openForm(item) : openSession(item)));
  card.append(foot);
  return card;
}
function overview(main) {
  const heading = el("div", "workspace-heading");
  heading.append(el("h1", "", state.view === "agenda" ? "Agenda" : "Fichas em edição"));
  heading.append(el("p", "", state.view === "agenda"
    ? "Sessões de hoje em diante, sem cancelamento e ainda sem ficha guardada."
    : "Fichas já guardadas para continuar a preencher."));
  main.append(heading);
  if (state.view === "agenda" && state.syncText) main.append(el("p", "workspace-sync", state.syncText));
  if (state.view === "agenda" && state.profile.role === "admin" && !demo)
    main.append(button("Sincronizar agora", "workspace-secondary workspace-refresh", syncNow));
  if (state.error) main.append(el("p", "workspace-error", state.error));
  if (state.loading) main.append(el("p", "workspace-feedback", "A carregar…"));
  const list = el("div", "workspace-list");
  const items = state.view === "agenda" ? state.sessions : state.forms;
  for (const item of items) list.append(card(item, state.view === "documentos"));
  main.append(list);
  if (!state.loading && !state.error && items.length === 0)
    main.append(el("p", "workspace-empty", state.view === "agenda" ? "Não há sessões por preencher." : "Ainda não há fichas em edição."));
  if (state.view === "agenda" && state.more)
    main.append(button("Carregar mais sessões", "workspace-secondary workspace-more", () => loadAgenda(false)));
  if (state.view === "documentos" && state.formsMore)
    main.append(button("Carregar mais fichas", "workspace-secondary workspace-more", () => loadForms(false)));
}
function markDirty() {
  state.editor.dirty = JSON.stringify(state.editor.content) !== JSON.stringify(state.editor.savedContent);
}
function leaveEditor() {
  if (!state.editor) return true;
  if (state.editor.dirty && !window.confirm("Tem alterações por guardar. Quer sair sem gravar?")) return false;
  state.editor = null;
  history.replaceState(null, "", route(state.view));
  render();
  return true;
}
function startEditor(session, form = null) {
  const kind = form?.type || formKind(session);
  const content = { ...emptyContent(kind), ...(form?.content || {}) };
  state.editor = { session, form, kind, content, savedContent: { ...content }, dirty: false, saving: false, error: "", notice: "" };
  history.pushState({ editor: true }, "", `${location.pathname}${location.search}#ficha=${encodeURIComponent(session.id)}`);
  render();
}
async function openSession(session) {
  if (!allowedSession(session)) { state.error = "Esta sessão já não está associada à sua conta."; render(); return; }
  if (demo) { startEditor(session); return; }
  try {
    const fresh = await getDoc(doc(db, "sessions", session.id));
    if (!fresh.exists() || !allowedSession(fresh.data()) || fresh.data().eligible !== true) {
      state.error = "A sessão mudou na origem. Atualize a agenda."; render(); return;
    }
    if (fresh.data().hasForm) {
      state.error = "Já existe uma ficha para esta sessão. Consulte Em edição."; render(); return;
    }
    startEditor({ id: fresh.id, ...fresh.data() });
  } catch { state.error = "Não foi possível abrir esta sessão."; render(); }
}
async function openForm(form) {
  if (demo) { startEditor(form, form); return; }
  try {
    const [fresh, source] = await Promise.all([
      getDoc(doc(db, "clinical_forms", form.id)), getDoc(doc(db, "sessions", form.id))
    ]);
    if (!fresh.exists()) { state.error = "Esta ficha já não está disponível."; render(); return; }
    const current = { id: fresh.id, ...fresh.data() };
    const session = source.exists() ? { id: source.id, ...source.data() } : {
      id: current.id, code: current.sessionCode, therapistUid: current.therapistUid,
      therapistName: current.therapistName, patientName: current.patientName,
      service: current.service, startsAtLocal: current.startsAtLocal
    };
    startEditor(session, current);
  } catch { state.error = "Não foi possível abrir esta ficha."; render(); }
}
function editorView(main) {
  const editor = state.editor;
  const panel = el("section", "workspace-editor");
  const head = el("div", "workspace-editor-head");
  head.append(button("← Voltar", "workspace-back", () => leaveEditor()));
  head.append(el("span", "workspace-badge", editor.form ? "Em edição" : "Por criar"));
  panel.append(head, el("h1", "", kindNames[editor.kind]),
    el("p", "workspace-editor-patient", editor.session.patientName || "Pessoa sem nome"));
  panel.append(el("p", "workspace-editor-context",
    `${dateLabel(editor.session.startsAtLocal)} · ${editor.session.service || "Sessão"} · ${editor.session.therapistName || "Fisioterapeuta por associar"}`));
  const form = el("form", "workspace-form");
  form.addEventListener("submit", (event) => { event.preventDefault(); saveEditor(); });
  for (const [key, label, type] of fields[editor.kind]) {
    const wrap = el("label", "workspace-field");
    wrap.append(el("span", "", label));
    const control = type === "textarea" ? el("textarea") : el("input");
    if (type !== "textarea") control.type = type || "text";
    else control.rows = 4;
    control.name = key;
    control.value = editor.content[key] || "";
    control.addEventListener("input", () => { editor.content[key] = control.value; markDirty(); });
    wrap.append(control);
    form.append(wrap);
  }
  if (editor.error) form.append(el("p", "workspace-error", editor.error));
  if (editor.notice) form.append(el("p", "workspace-success", editor.notice));
  const save = el("button", "workspace-primary workspace-save", editor.saving ? "A guardar…" : "Guardar ficha");
  save.type = "submit";
  save.disabled = editor.saving;
  form.append(save);
  panel.append(form);
  main.append(panel);
}
async function saveEditor() {
  const editor = state.editor;
  if (!editor || editor.saving) return;
  editor.saving = true;
  editor.error = "";
  editor.notice = "";
  render();
  const content = { ...editor.content };
  try {
    if (!editor.form) {
      const session = editor.session;
      const form = {
        sessionId: session.id, sessionCode: session.code,
        therapistUid: session.therapistUid ?? null, therapistName: session.therapistName || "",
        patientName: session.patientName || "", service: session.service || "",
        startsAtLocal: session.startsAtLocal, type: editor.kind,
        status: "em_edicao", content,
        createdAt: demo ? new Date() : serverTimestamp(),
        updatedAt: demo ? new Date() : serverTimestamp()
      };
      if (!demo) {
        const batch = writeBatch(db);
        batch.set(doc(db, "clinical_forms", session.id), form);
        batch.update(doc(db, "sessions", session.id), { hasForm: true });
        await batch.commit();
      } else session.hasForm = true;
      editor.form = { id: session.id, ...form };
      state.sessions = state.sessions.filter((item) => item.id !== session.id);
      state.forms.unshift(editor.form);
      state.view = "documentos";
      history.replaceState({ editor: true }, "", `${route("documentos")}#ficha=${encodeURIComponent(session.id)}`);
    } else {
      if (!demo) await updateDoc(doc(db, "clinical_forms", editor.form.id), { content, updatedAt: serverTimestamp() });
      editor.form.content = content;
    }
    editor.savedContent = { ...content };
    editor.dirty = false;
    editor.notice = "Ficha guardada. Pode continuar a edição.";
  } catch (error) {
    editor.error = error?.code === "permission-denied"
      ? "A sessão ou a fisioterapeuta mudou. Atualize a página antes de guardar."
      : "Não foi possível guardar. As alterações continuam neste ecrã.";
  } finally { editor.saving = false; render(); }
}
function render() {
  if (!state.user || !state.profile) { root.replaceChildren(el("main", "workspace-loading", "A verificar acesso…")); return; }
  if (state.hidden) {
    const hidden = el("main", "workspace-loading");
    hidden.append(el("h1", "", "Dados ocultos"),
      button("Mostrar e continuar", "workspace-primary", () => { state.hidden = false; render(); }));
    root.replaceChildren(hidden);
    return;
  }
  const shell = el("div", "workspace-shell");
  shell.append(header());
  const main = el("main", "workspace-main");
  if (state.editor) editorView(main);
  else overview(main);
  shell.append(main);
  root.replaceChildren(shell);
}
async function loadSyncTime() {
  if (demo) { state.syncText = "Pré-visualização com dados fictícios"; render(); return; }
  try {
    const result = await getDoc(doc(db, "sync_state", "current"));
    if (!result.exists()) state.syncText = "A agenda ainda não foi sincronizada.";
    else if (result.data().status !== "ok") state.syncText = "A última sincronização falhou. A agenda pode estar desatualizada.";
    else {
      const last = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short" }).format(result.data().finishedAt.toDate());
      const missing = state.profile.role === "admin" ? result.data().unmappedTherapists?.length || 0 : 0;
      state.syncText = `Última atualização: ${last}${missing ? ` · ${missing} fisioterapeutas sem conta associada` : ""}`;
    }
  } catch { state.syncText = "Não foi possível consultar a última atualização."; }
  render();
}
async function syncNow() {
  if (state.loading) return;
  state.loading = true;
  state.error = "";
  render();
  try {
    await httpsCallable(getFunctions(app, "europe-southwest1"), "syncSessionsNow")();
    state.loading = false;
    await Promise.all([loadSyncTime(), loadAgenda(true)]);
  } catch { state.error = "Não foi possível sincronizar. Verifique a configuração do serviço."; }
  finally { state.loading = false; render(); }
}
async function loadAgenda(reset) {
  if (state.loading) return;
  state.loading = true;
  state.error = "";
  if (reset) { state.sessions = []; state.cursor = null; state.more = false; }
  render();
  try {
    if (demo) {
      if (reset) state.sessions = demoSessions().filter((item) =>
        (state.profile.role === "admin" || item.therapistUid === state.user.uid) &&
        !state.forms.some((form) => form.id === item.id));
      state.more = false;
    } else {
      const conditions = state.profile.role === "admin" ? [] : [where("therapistUid", "==", state.user.uid)];
      conditions.push(where("eligible", "==", true), where("hasForm", "==", false),
        where("startsAtLocal", ">=", `${todayLisbon()}T00:00`), orderBy("startsAtLocal", "asc"));
      if (state.cursor) conditions.push(startAfter(state.cursor));
      conditions.push(limit(PAGE_SIZE));
      const result = await getDocs(query(collection(db, "sessions"), ...conditions));
      state.sessions.push(...result.docs.map((item) => ({ id: item.id, ...item.data() })));
      state.cursor = result.docs.at(-1) || null;
      state.more = result.docs.length === PAGE_SIZE;
    }
  } catch { state.error = "Não foi possível carregar a agenda. Verifique a ligação e volte a tentar."; }
  finally { state.loading = false; render(); }
}
async function loadForms(reset) {
  if (state.loading) return;
  state.loading = true;
  state.error = "";
  if (reset && !demo) { state.forms = []; state.formCursor = null; state.formsMore = false; }
  render();
  try {
    if (demo) state.forms = state.forms.filter((item) => state.profile.role === "admin" || item.therapistUid === state.user.uid);
    else {
      const conditions = state.profile.role === "admin" ? [] : [where("therapistUid", "==", state.user.uid)];
      if (state.formCursor) conditions.push(startAfter(state.formCursor));
      const result = await getDocs(query(collection(db, "clinical_forms"), ...conditions, limit(PAGE_SIZE)));
      state.forms.push(...result.docs.map((item) => ({ id: item.id, ...item.data() })));
      state.formCursor = result.docs.at(-1) || null;
      state.formsMore = result.docs.length === PAGE_SIZE;
      state.forms.sort((a, b) => String(b.startsAtLocal).localeCompare(String(a.startsAtLocal)));
    }
  } catch { state.error = "Não foi possível carregar as fichas. Verifique a ligação e volte a tentar."; }
  finally { state.loading = false; render(); }
}
function demoSessions() {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  return [
    { id: "demo-1", code: "TESTE-AV-001", patientName: "Pessoa de Teste A", service: "Avaliação", businessType: "Avaliação", therapistUid: "demo-fisio", therapistName: "Ana Pereira", startsAtLocal: `${tomorrow}T10:00`, eligible: true, hasForm: false },
    { id: "demo-2", code: "TESTE-SE-002", patientName: "Pessoa de Teste B", service: "Sessão individual", businessType: "Sessão", sessionNumber: 2, therapistUid: "demo-fisio", therapistName: "Ana Pereira", startsAtLocal: `${tomorrow}T11:00`, eligible: true, hasForm: false }
  ];
}
window.addEventListener("beforeunload", (event) => {
  if (state.editor?.dirty) { event.preventDefault(); event.returnValue = ""; }
});
window.addEventListener("popstate", () => {
  if (!state.editor) return;
  if (state.editor.dirty && !window.confirm("Tem alterações por guardar. Quer sair sem gravar?")) {
    history.pushState({ editor: true }, "", `${location.pathname}${location.search}#ficha=${encodeURIComponent(state.editor.session.id)}`);
    return;
  }
  state.editor = null;
  render();
});

render();
if (demo) {
  const admin = new URLSearchParams(location.search).get("role") === "admin";
  state.user = { uid: admin ? "demo-admin" : "demo-fisio", email: admin ? "admin@exemplo.pt" : "fisio@exemplo.pt" };
  state.profile = { role: admin ? "admin" : "therapist", active: true, displayName: admin ? "Admin de demonstração" : "Ana Pereira" };
  render();
  loadSyncTime();
  if (state.view === "agenda") loadAgenda(true);
  else loadForms(true);
} else onAuthStateChanged(auth, async (user) => {
  if (!user) { sessionStorage.setItem("fichas-vivus-return", location.pathname); location.replace(`${BASE}entrar/`); return; }
  try {
    const result = await getDoc(doc(db, "users", user.uid));
    const profile = result.exists() ? result.data() : null;
    if (!profile?.active || !["admin", "therapist"].includes(profile.role)) { location.replace(`${BASE}entrar/`); return; }
    state.user = user;
    state.profile = profile;
    render();
    if (state.view === "agenda") { loadSyncTime(); loadAgenda(true); }
    else loadForms(true);
  } catch { root.replaceChildren(el("main", "workspace-loading", "Não foi possível validar o acesso. Volte a carregar a página.")); }
});
