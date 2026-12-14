import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where
} from "firebase/firestore";
import { auth, db } from "./firebase.js";
import "./style.css";

const root = document.querySelector("#app");
const PAGE_SIZE = 50;
const demo = import.meta.env.DEV && new URLSearchParams(location.search).has("demo");

let currentUser = null;
let profile = null;
let lastDocument = null;
let loading = false;
let finished = false;

const demoSessions = [
  { code: "TESTE-AV-001", patientName: "Pessoa de Teste A", service: "Avaliação", sessionNumber: 1, therapistName: "Ana Pereira", therapistUid: "demo-ana", startsAtLocal: "2027-01-15T10:00", status: "agendada" },
  { code: "TESTE-SE-002", patientName: "Pessoa de Teste B", service: "Sessão individual", sessionNumber: 2, therapistName: "Sonia Oliveira", therapistUid: "demo-sonia", startsAtLocal: "2027-01-15T11:30", status: "agendada" },
  { code: "TESTE-SE-003", patientName: "Pessoa de Teste C", service: "Sessão individual", sessionNumber: 3, therapistName: "Ana Pereira", therapistUid: "demo-ana", startsAtLocal: "2027-01-16T09:00", status: "cancelada" }
];

function todayLisbon() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = String(value);
  return node;
}
function activityIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "19");
  svg.setAttribute("height", "19");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M22 12h-4l-3 9L9 3l-3 9H2");
  svg.append(path);
  return svg;
}
function navIcon(paths) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

function clear() {
  root.replaceChildren();
}

function shell(title, description) {
  clear();
  const page = element("main", "page");
  const brand = element("header", "brand");
  const mark = element("span", "brand-mark");
  mark.append(activityIcon());
  brand.append(mark, element("span", "brand-name", "VivusFisio"));
  const panel = element("section", "panel");
  panel.append(element("h1", "title", title), element("p", "description", description));
  page.append(brand, panel);
  root.append(page);
  return { page, panel, brand };
}

function showMessage(title, description, buttonLabel, onClick) {
  const { panel } = shell(title, description);
  if (buttonLabel) {
    const button = element("button", "primary-button", buttonLabel);
    button.addEventListener("click", onClick);
    panel.append(button);
  }
}

function showLogin() {
  showMessage("Entrar", "Inicie sessão para consultar as marcações atribuídas a si.", "Entrar com Google", async () => {
    const button = document.querySelector(".primary-button");
    button.disabled = true;
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error) {
      button.disabled = false;
      const notice = document.querySelector(".notice") ?? element("p", "notice");
      const messages = {
        "auth/popup-closed-by-user": "A entrada foi cancelada.",
        "auth/popup-blocked": "O navegador bloqueou a janela de entrada. Autorize janelas deste site e volte a tentar.",
        "auth/unauthorized-domain": "Este endereço ainda não está autorizado no Firebase Authentication.",
        "auth/operation-not-allowed": "A entrada com Google ainda não está ativa neste projeto."
      };
      notice.textContent = messages[error?.code] ?? `Não foi possível iniciar sessão (${error?.code ?? "erro desconhecido"}).`;
      button.after(notice);
    }
  });
}

function showPending() {
  const { panel } = shell("Acesso pendente", "A sua conta entrou, mas ainda não foi associada a uma função nesta app. Nenhuma sessão foi disponibilizada.");
  panel.append(element("p", "account-line", currentUser.email ?? "Conta sem email"));
  panel.append(element("p", "technical-id", `ID da conta: ${currentUser.uid}`));
  const button = element("button", "secondary-button", "Sair");
  button.addEventListener("click", () => signOut(auth));
  panel.append(button);
}

function dateLabel(localValue) {
  const [day, time = ""] = String(localValue ?? "").split("T");
  const [year, month, date] = day.split("-");
  return year && month && date ? `${date}/${month}/${year} · ${time}` : "Data indisponível";
}

function statusLabel(status) {
  return ({ agendada: "Agendada", cancelada: "Cancelada", fechada: "Fechada", caducada: "Caducada", removida: "Removida" })[status] ?? "Por confirmar";
}

function sessionCard(session) {
  const card = element("article", "session-card");
  const top = element("div", "session-top");
  top.append(element("time", "session-date", dateLabel(session.startsAtLocal)));
  card.append(top, element("h2", "patient-name", session.patientName || "Pessoa sem nome"));
  card.append(element("p", "session-code", session.code || "Sessão"));
  const details = [session.service || session.businessType || "Sessão"];
  if (session.sessionNumber) details.push(`Sessão ${session.sessionNumber}`);
  card.append(element("p", "session-description", details.join(" · ")));
  const tags = element("div", "session-tags");
  tags.append(element("span", `status status-${session.status ?? "unknown"}`, `Agenda: ${statusLabel(session.status)}`));
  card.append(tags);
  const footer = element("div", "session-footer");
  const assigned = element("div", "session-meta");
  assigned.append(element("span", "", "Fisioterapeuta agendada"), element("strong", "", session.therapistName || "Sem fisioterapeuta"));
  footer.append(assigned);
  if (profile?.role === "admin" && !session.therapistUid) {
    footer.append(element("span", "unmapped", "Acesso por atribuir"));
  }
  card.append(footer);
  return card;
}

function showAgenda() {
  const isAdmin = profile.role === "admin";
  const { panel, brand } = shell(
    "Agenda de Marcações",
    isAdmin ? "Marcações futuras de todas as fisioterapeutas." : "Marcações futuras associadas à sua conta."
  );
  const nav = element("nav", "agenda-nav");
  nav.setAttribute("aria-label", "Navegação principal");
  const documents = element("a", "");
  documents.href = demo ? `/clinical.html?demo=1&role=${isAdmin ? "admin" : "therapist"}` : "/fichas-vivus/clinica/";
  documents.append(navIcon(["M9 2h6v4H9z", "M5 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-1", "M8 11h8", "M8 16h8"]), element("span", "", "Documentos"));
  const agenda = element("span", "is-active");
  agenda.append(navIcon(["M8 2v4", "M16 2v4", "M3 9h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"]), element("span", "", "Agenda"));
  nav.append(documents, agenda);
  brand.append(nav);
  if (!demo) {
    const homeLink = element("a", "home-link", "Início");
    homeLink.href = "/fichas-vivus/inicio/";
    const signOutButton = element("button", "signout-button", "Sair");
    signOutButton.addEventListener("click", async () => {
      await signOut(auth);
      location.replace("/fichas-vivus/entrar/");
    });
    brand.append(homeLink, signOutButton);
  }

  const account = element("div", "account-strip");
  account.append(element("strong", "account-email", profile.displayName ?? currentUser.email ?? "Utilizador"), element("span", "account-dot", "·"), element("span", "role-badge", isAdmin ? "Admin" : "Fisioterapeuta"));
  brand.after(account);

  const sync = element("p", "sync-time", "A verificar a última sincronização…");
  const list = element("div", "session-list");
  const feedback = element("p", "feedback", "A carregar sessões…");
  const more = element("button", "secondary-button more-button", "Carregar mais sessões");
  more.hidden = true;
  more.addEventListener("click", () => loadSessions(false));
  panel.append(sync, list, feedback, more);
  showSyncTime(sync);
  loadSessions(true);
}

async function showSyncTime(target) {
  if (demo) {
    target.textContent = "Pré-visualização com dados fictícios";
    return;
  }
  try {
    const snapshot = await getDoc(doc(db, "sync_state", "current"));
    if (!snapshot.exists()) {
      target.textContent = "A agenda ainda não foi sincronizada.";
      return;
    }
    const state = snapshot.data();
    const when = state.finishedAt?.toDate?.();
    target.textContent = state.status === "ok" && when
      ? `Última atualização: ${new Intl.DateTimeFormat("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Lisbon" }).format(when)}`
      : "A última sincronização não foi concluída. A agenda pode estar desatualizada.";
  } catch {
    target.textContent = "Não foi possível consultar a hora da última atualização.";
  }
}

async function loadSessions(reset) {
  if (loading || (finished && !reset)) return;
  loading = true;
  const list = document.querySelector(".session-list");
  const feedback = document.querySelector(".feedback");
  const more = document.querySelector(".more-button");
  if (reset) {
    lastDocument = null;
    finished = false;
    list.replaceChildren();
  }
  feedback.textContent = "A carregar sessões…";
  more.hidden = true;

  try {
    let rows;
    if (demo) {
      rows = demoSessions.filter((session) => profile.role === "admin" || session.therapistUid === currentUser.uid);
      finished = true;
    } else {
      const conditions = profile.role === "admin" ? [] : [where("therapistUid", "==", currentUser.uid)];
      conditions.push(where("startsAtLocal", ">=", `${todayLisbon()}T00:00`));
      conditions.push(orderBy("startsAtLocal", "asc"));
      if (lastDocument) conditions.push(startAfter(lastDocument));
      conditions.push(limit(PAGE_SIZE));
      const snapshot = await getDocs(query(collection(db, "sessions"), ...conditions));
      rows = snapshot.docs.map((item) => item.data());
      lastDocument = snapshot.docs.at(-1) ?? null;
      finished = snapshot.docs.length < PAGE_SIZE;
    }
    for (const session of rows) list.append(sessionCard(session));
    feedback.textContent = list.children.length === 0 ? "Ainda não há sessões para mostrar." : "";
    more.hidden = finished;
  } catch (error) {
    feedback.textContent = error?.code === "permission-denied"
      ? "Sem permissão para consultar estas sessões."
      : "Não foi possível carregar a agenda. Volte a tentar.";
  } finally {
    loading = false;
  }
}

if (demo) {
  const selected = new URLSearchParams(location.search).get("role");
  currentUser = { uid: selected === "admin" ? "demo-admin" : "demo-ana", email: "utilizador@exemplo.invalid" };
  profile = { role: selected === "admin" ? "admin" : "therapist", displayName: "Utilizador de teste" };
  showAgenda();
} else {
  showMessage("A preparar a agenda", "A verificar a sua sessão…");
  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (!user) {
      profile = null;
      if (import.meta.env.DEV) showLogin();
      else {
        sessionStorage.setItem("fichas-vivus-return", location.pathname + location.search + location.hash);
        location.replace("/fichas-vivus/entrar/");
      }
      return;
    }
    try {
      const snapshot = await getDoc(doc(db, "users", user.uid));
      profile = snapshot.exists() ? snapshot.data() : null;
      if (!profile?.active || !["admin", "therapist"].includes(profile.role)) {
        if (import.meta.env.DEV) showPending();
        else location.replace("/fichas-vivus/entrar/");
      }
      else showAgenda();
    } catch {
      showMessage("Não foi possível validar o acesso", "A autorização não pôde ser consultada. Volte a carregar a página.");
    }
  });
}
