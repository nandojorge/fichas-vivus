import {
  GoogleAuthProvider,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signOut
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase.js";
import "./access.css";

const BASE = "/fichas-vivus/";
const LOGIN = `${BASE}entrar/`;
const PORTAL = `${BASE}inicio/`;
const EMAIL_KEY = "fichas-vivus-email-link";
const RETURN_KEY = "fichas-vivus-return";
const page = document.documentElement.dataset.accessPage || "guard";
const app = document.querySelector("#access-app");

function node(tag, className, value) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (value !== undefined) item.textContent = value;
  return item;
}

function getReturnPath() {
  const saved = sessionStorage.getItem(RETURN_KEY);
  if (!saved) return PORTAL;
  try {
    const target = new URL(saved, location.origin);
    if (target.origin !== location.origin || !target.pathname.startsWith(BASE) || target.pathname.startsWith(LOGIN)) return PORTAL;
    return target.pathname + target.search + target.hash;
  } catch {
    return PORTAL;
  }
}

function toLogin() {
  if (page === "guard") sessionStorage.setItem(RETURN_KEY, location.pathname + location.search + location.hash);
  location.replace(LOGIN);
}

function enterApp() {
  const destination = getReturnPath();
  sessionStorage.removeItem(RETURN_KEY);
  location.replace(destination);
}

async function profileFor(user) {
  const snapshot = await getDoc(doc(db, "users", user.uid));
  const profile = snapshot.exists() ? snapshot.data() : null;
  return profile?.active === true && ["admin", "therapist"].includes(profile.role) ? profile : null;
}

function shell(title, description) {
  app.replaceChildren();
  const layout = node("main", "access-layout");
  const header = node("header", "access-header");
  header.append(node("span", "access-mark", "ft"), node("span", "access-brand", "Fichas Vivus"));
  const panel = node("section", "access-panel");
  panel.append(node("p", "access-eyebrow", "Área reservada"), node("h1", "access-title", title), node("p", "access-description", description));
  layout.append(header, panel);
  app.append(layout);
  return panel;
}

function notice(panel, text, isError = false) {
  const message = panel.querySelector(".access-notice") ?? node("p", "access-notice");
  message.classList.toggle("access-error", isError);
  message.setAttribute("role", isError ? "alert" : "status");
  message.textContent = text;
  panel.append(message);
}

function button(text, className, action) {
  const item = node("button", className, text);
  item.type = "button";
  item.addEventListener("click", action);
  return item;
}

function showLogin() {
  const panel = shell("Entrar", "Aceda à sua agenda e às fichas com a conta autorizada pela Vivus.");
  const form = node("form", "access-form");
  const label = node("label", "access-label", "Email de trabalho");
  label.htmlFor = "access-email";
  const input = node("input", "access-input");
  input.id = "access-email";
  input.type = "email";
  input.name = "email";
  input.autocomplete = "email";
  input.inputMode = "email";
  input.required = true;
  input.placeholder = "nome@exemplo.pt";
  const send = node("button", "access-button access-primary", "Enviar link de acesso");
  send.type = "submit";
  form.append(label, input, send);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = input.value.trim();
    if (!email || !input.reportValidity()) return;
    send.disabled = true;
    try {
      await sendSignInLinkToEmail(auth, email, {
        url: `${location.origin}${LOGIN}`,
        handleCodeInApp: true
      });
      localStorage.setItem(EMAIL_KEY, email);
      notice(panel, "Enviámos um link para o seu email. Abra-o neste telemóvel para concluir a entrada.");
    } catch (error) {
      const message = error?.code === "auth/operation-not-allowed"
        ? "A entrada por email ainda não está ativa. Contacte o administrador."
        : "Não foi possível enviar o link. Confirme o endereço e tente novamente.";
      notice(panel, message, true);
    } finally {
      send.disabled = false;
    }
  });
  const divider = node("p", "access-divider", "ou");
  const google = button("Entrar com Google", "access-button access-secondary", async () => {
    google.disabled = true;
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error) {
      const message = error?.code === "auth/popup-closed-by-user"
        ? "A entrada foi cancelada."
        : error?.code === "auth/popup-blocked"
          ? "O navegador bloqueou a janela Google. Autorize janelas deste site e volte a tentar."
          : "Não foi possível entrar com Google. Tente novamente.";
      notice(panel, message, true);
      google.disabled = false;
    }
  });
  const help = node("p", "access-help", "O link por email funciona também com endereços que não sejam Gmail. A conta só abre a app depois de ser autorizada.");
  panel.append(form, divider, google, help);
}

function showEmailConfirmation(email = "", errorText = "") {
  const panel = shell("Confirmar email", "Indique o endereço que recebeu o link de acesso.");
  const form = node("form", "access-form");
  const label = node("label", "access-label", "Email");
  label.htmlFor = "confirm-email";
  const input = node("input", "access-input");
  input.id = "confirm-email";
  input.type = "email";
  input.autocomplete = "email";
  input.inputMode = "email";
  input.required = true;
  input.value = email;
  const confirm = node("button", "access-button access-primary", "Confirmar entrada");
  confirm.type = "submit";
  form.append(label, input, confirm);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!input.reportValidity()) return;
    confirm.disabled = true;
    let result;
    try {
      result = await signInWithEmailLink(auth, input.value.trim(), location.href);
    } catch {
      notice(panel, "O link é inválido, expirou ou pertence a outro email. Peça um novo link.", true);
      confirm.disabled = false;
      return;
    }
    localStorage.removeItem(EMAIL_KEY);
    history.replaceState(null, "", LOGIN);
    try {
      const profile = await profileFor(result.user);
      if (profile) enterApp();
      else showPending(result.user);
    } catch {
      showError();
    }
  });
  panel.append(form);
  if (errorText) notice(panel, errorText, true);
  if (email) form.requestSubmit();
}

function showPending(user) {
  const panel = shell("Acesso por ativar", "A entrada foi confirmada, mas esta conta ainda não tem permissão para consultar sessões ou fichas.");
  panel.append(node("p", "access-account", user.email || "Conta sem email"));
  panel.append(node("p", "access-uid", `ID da conta: ${user.uid}`));
  panel.append(node("p", "access-help", "Envie este ID ao administrador para associar a sua conta à fisioterapeuta correta."));
  panel.append(button("Sair", "access-button access-secondary", async () => {
    await signOut(auth);
    showLogin();
  }));
}

function showError() {
  const panel = shell("Não foi possível validar o acesso", "A autorização não pôde ser consultada. Volte a carregar a página.");
  panel.append(button("Tentar novamente", "access-button access-primary", () => location.reload()));
}

function showPortal(user, profile) {
  const isAdmin = profile.role === "admin";
  const panel = shell("O seu espaço", "Aceda às marcações e experimente o novo espaço clínico com dados fictícios.");
  const account = node("div", "access-account-row");
  account.append(node("span", "access-account", user.email || profile.displayName || "Utilizador"), node("span", "access-role", isAdmin ? "Admin" : "Fisioterapeuta"));
  const links = node("div", "access-links");
  const agenda = node("a", "access-tile");
  agenda.href = `${BASE}agenda/`;
  agenda.append(node("strong", "", "Agenda de marcações"), node("span", "", isAdmin ? "Todas as sessões" : "As minhas sessões"));
  const fichas = node("a", "access-tile");
  fichas.href = `${BASE}clinica/`;
  fichas.append(node("strong", "", "Novo espaço clínico"), node("span", "", "Avaliações e planos de sessão · dados fictícios"));
  const legacy = node("a", "access-tile");
  legacy.href = BASE;
  legacy.append(node("strong", "", "Protótipo antigo"), node("span", "", "Exportação original com dados fictícios"));
  links.append(fichas, agenda, legacy);
  panel.append(account, links, button("Sair", "access-button access-secondary access-logout", async () => {
    await signOut(auth);
    location.replace(LOGIN);
  }));
}

if (page === "guard") {
  onAuthStateChanged(auth, async (user) => {
    if (!user) return toLogin();
    try {
      if (await profileFor(user)) document.documentElement.dataset.access = "granted";
      else toLogin();
    } catch {
      toLogin();
    }
  }, toLogin);
} else if (page === "login" && isSignInWithEmailLink(auth, location.href)) {
  showEmailConfirmation(localStorage.getItem(EMAIL_KEY) || "");
} else {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      if (page === "login") showLogin();
      else toLogin();
      return;
    }
    try {
      const profile = await profileFor(user);
      if (!profile) showPending(user);
      else if (page === "login") enterApp();
      else showPortal(user, profile);
    } catch {
      showError();
    }
  }, showError);
}
