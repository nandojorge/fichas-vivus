import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase.js";
import "./clinical.css";

const BASE = "/fichas-vivus/";
const root = document.querySelector("#app");
const demo = import.meta.env.DEV && new URLSearchParams(location.search).has("demo");
const statusNames = { aberta: "Aberta", em_edicao: "Em edição", fechada: "Fechada", terminada: "Terminada", arquivada: "Arquivada" };
const typeNames = { avaliacao: "Ficha de Avaliação", sessao: "Plano de Sessão" };
const state = { user: null, profile: null, area: "documentos", status: "aberta", search: "", filtersOpen: false, selected: null, privacy: false, modal: null, documents: [] };

function el(tag, className = "", value) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (value !== undefined) item.textContent = String(value);
  return item;
}
function button(label, className, action) {
  const item = el("button", className, label);
  item.type = "button";
  item.addEventListener("click", action);
  return item;
}
function paragraph(className, value) { return el("p", className, value); }
function dateLabel(value) {
  if (!value) return "Data por definir";
  return new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}
function dateInputValue(value = new Date()) {
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(value);
  const p = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function future(days, hour) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}
function fakeRecords(user, profile) {
  const therapist = profile.role === "therapist" ? (profile.therapistName || profile.displayName || "Fisioterapeuta") : "Ana Pereira";
  const uid = profile.role === "therapist" ? user.uid : "demo-ana";
  const base = { therapistUid: uid, therapistName: therapist, ownerUid: null, appointmentStatus: "agendada", audit: [{ action: "Criação", detail: "Documento fictício criado para demonstrar o fluxo.", at: new Date().toISOString() }] };
  return [
    { ...base, id: "demo-av-1", code: "DEMO-AV-001", type: "avaliacao", status: "aberta", patient: "Pessoa de Teste A", service: "Avaliação domiciliária", scheduledAt: future(1, 10), evaluation: { birthDate: "", profession: "", symptoms: "", situation: "", history: "", posture: "", palpation: "", tests: ["", "", ""], exercises: ["", "", ""] }, plan: null },
    { ...base, id: "demo-se-1", code: "DEMO-SE-001", type: "sessao", status: "em_edicao", ownerUid: uid, patient: "Pessoa de Teste B", service: "Fisioterapia músculo-esquelética", sessionNumber: 2, scheduledAt: future(2, 11), plan: { symptoms: "Menos rigidez desde a última sessão.", homework: "Repetir os exercícios combinados.", steps: ["Mobilidade articular", "Fortalecimento progressivo", "Treino funcional", "Equilíbrio", "Alongamentos", "Retorno à calma"] }, evaluation: null },
    { ...base, id: "demo-se-2", code: "DEMO-SE-002", type: "sessao", status: "fechada", ownerUid: uid, patient: "Pessoa de Teste C", service: "Reabilitação geriátrica", sessionNumber: 3, scheduledAt: future(3, 15), plan: { symptoms: "Sem intercorrências.", homework: "Marcha assistida diária.", steps: ["Aquecimento", "Mobilidade", "Fortalecimento", "Transferências", "Marcha", "Respiração"] }, evaluation: null },
    { ...base, id: "demo-se-3", code: "DEMO-SE-003", type: "sessao", status: "aberta", therapistUid: "demo-other", therapistName: "Sónia Oliveira", patient: "Pessoa de Teste D", service: "Fisioterapia respiratória", sessionNumber: 1, scheduledAt: future(4, 9), plan: { symptoms: "", homework: "", steps: ["", "", "", "", "", ""] }, evaluation: null }
  ];
}
function visibleDocuments() {
  return state.documents.filter((item) => state.profile.role === "admin" || item.therapistUid === state.user.uid);
}
function log(item, action, detail) {
  item.audit.unshift({ action, detail, at: new Date().toISOString() });
}
function change(item, next, action, detail) {
  item.status = next;
  log(item, action, detail);
  state.selected = null;
  state.status = next;
  render();
}
function badge(value, variant = "") { return el("span", `clinical-badge ${variant}`, value); }

function header() {
  const head = el("header", "clinical-header");
  const inner = el("div", "clinical-header-inner");
  const brand = el("a", "clinical-brand");
  brand.href = `${BASE}inicio/`;
  brand.append(el("span", "clinical-brand-mark", "ft"), el("span", "", "Fichas Vivus"));
  const actions = el("div", "clinical-header-actions");
  actions.append(button("Ocultar", "clinical-quiet", () => { state.privacy = true; render(); }));
  actions.append(button("Sair", "clinical-quiet", async () => { await signOut(auth); location.replace(`${BASE}entrar/`); }));
  inner.append(brand, actions);
  head.append(inner);
  const strip = el("div", "clinical-user-strip");
  strip.append(el("span", "", state.profile.displayName || state.user.email || "Utilizador"), badge(state.profile.role === "admin" ? "Admin" : "Fisioterapeuta"));
  head.append(strip);
  return head;
}
function nav() {
  const items = [{ key: "documentos", label: "Documentos", icon: "▤" }, { key: "agenda", label: "Agenda", icon: "▦" }];
  const bar = el("nav", "clinical-nav");
  bar.setAttribute("aria-label", "Navegação principal");
  for (const item of items) {
    const control = button("", state.area === item.key ? "is-active" : "", () => { state.area = item.key; state.selected = null; state.search = ""; state.filtersOpen = false; render(); });
    control.append(el("span", "clinical-nav-icon", item.icon), el("span", "", item.label));
    control.setAttribute("aria-current", state.area === item.key ? "page" : "false");
    bar.append(control);
  }
  return bar;
}
function intro(title, subtitle) {
  const box = el("div", "clinical-intro");
  box.append(el("p", "clinical-eyebrow", "Espaço clínico · Demonstração"), el("h1", "", title), paragraph("", subtitle));
  return box;
}
function feedback(message) {
  const item = paragraph("clinical-feedback", message);
  item.setAttribute("role", "status");
  return item;
}
function controls(rows) {
  const wrap = el("div", "clinical-controls");
  if (state.area === "documentos") {
    const states = ["aberta", "em_edicao", "fechada", "terminada", "arquivada", "todos"];
    const selectLabel = el("label", "clinical-state-label", "Estado");
    const select = el("select", "clinical-select");
    select.setAttribute("aria-label", "Estado dos documentos");
    for (const status of states) {
      const count = status === "todos" ? rows.length : rows.filter((item) => item.status === status).length;
      const option = el("option", "", `${status === "todos" ? "Todos" : statusNames[status]} (${count})`);
      option.value = status;
      option.selected = state.status === status;
      select.append(option);
    }
    select.addEventListener("change", () => { state.status = select.value; render(); });
    selectLabel.append(select);
    wrap.append(selectLabel);
    const segments = el("div", "clinical-segments");
    segments.setAttribute("role", "tablist");
    for (const status of states) {
      const count = status === "todos" ? rows.length : rows.filter((item) => item.status === status).length;
      const item = button(`${status === "todos" ? "Todos" : statusNames[status]} ${count}`, state.status === status ? "is-active" : "", () => { state.status = status; render(); });
      item.setAttribute("role", "tab");
      item.setAttribute("aria-selected", state.status === status ? "true" : "false");
      segments.append(item);
    }
    wrap.append(segments);
  }
  const searchButton = button(state.filtersOpen ? "Fechar pesquisa" : "Pesquisar e filtrar", "clinical-filter-toggle", () => { state.filtersOpen = !state.filtersOpen; render(); });
  searchButton.setAttribute("aria-expanded", String(state.filtersOpen));
  wrap.append(searchButton);
  if (state.filtersOpen) {
    const search = el("input", "clinical-search");
    search.type = "search";
    search.placeholder = "Pesquisar por pessoa, código ou serviço";
    search.setAttribute("aria-label", "Pesquisar por pessoa, código ou serviço");
    search.value = state.search;
    search.addEventListener("input", () => {
      state.search = search.value;
      const list = document.querySelector(".clinical-list");
      if (list) renderList(list);
    });
    wrap.append(search);
  }
  return wrap;
}
function card(item) {
  const article = el("article", `clinical-card ${state.area === "agenda" ? "is-appointment" : ""}`);
  if (state.area === "agenda") {
    const appointment = el("div", "clinical-appointment-top");
    appointment.append(el("time", "", dateLabel(item.scheduledAt)), badge(item.appointmentStatus === "cancelada" ? "Cancelada" : "Agendada"));
    article.append(appointment);
  }
  const typeRow = el("div", "clinical-type-row");
  typeRow.append(badge(typeNames[item.type], item.type), el("span", "clinical-code", item.code));
  article.append(typeRow);
  const heading = el("h2", "", item.patient);
  article.append(heading, paragraph("clinical-service", item.service));
  const meta = el("dl", "clinical-meta");
  for (const [label, value] of [["Visita", dateLabel(item.scheduledAt)], ["Fisioterapeuta", item.therapistName], ["Documento", statusNames[item.status]], ["Marcação", item.appointmentStatus === "cancelada" ? "Cancelada" : "Agendada"]]) {
    meta.append(el("dt", "", label), el("dd", "", value));
  }
  if (state.area !== "agenda") article.append(meta);
  const actions = el("div", "clinical-card-actions");
  actions.append(button(item.status === "aberta" ? (item.type === "avaliacao" ? "Assumir avaliação" : "Assumir plano") : (item.type === "avaliacao" ? "Abrir avaliação" : "Abrir plano"), "clinical-primary", () => {
    if (item.status === "aberta") {
      item.status = "em_edicao";
      item.ownerUid = state.user.uid;
      log(item, "Assunção", "Documento assumido para edição.");
    }
    state.selected = item.id;
    render();
  }));
  article.append(actions);
  return article;
}
function renderList(list) {
  list.replaceChildren();
  let rows = visibleDocuments();
  if (state.area === "documentos" && state.status !== "todos") rows = rows.filter((item) => item.status === state.status);
  if (state.search.trim()) {
    const term = state.search.trim().toLocaleLowerCase("pt-PT");
    rows = rows.filter((item) => [item.patient, item.code, item.service, item.therapistName].some((value) => value.toLocaleLowerCase("pt-PT").includes(term)));
  }
  if (!rows.length) { list.append(feedback("Não há registos fictícios para estes filtros.")); return; }
  rows.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  for (const item of rows) list.append(card(item));
}
function overview(main) {
  const rows = visibleDocuments();
  const title = state.area === "documentos" ? "Documentos" : "Agenda";
  const subtitle = state.area === "documentos" ? "Avaliações recolhidas no domicílio e planos preparados antes da sessão." : "Marcações fictícias atribuídas à sua conta. A sincronização real ainda não está ativa.";
  main.append(intro(title, subtitle), controls(rows));
  const list = el("div", "clinical-list");
  renderList(list);
  main.append(list);
}
function field(label, value, options = {}) {
  const wrap = el("label", "clinical-field");
  wrap.append(el("span", "", label));
  const control = el(options.multiline ? "textarea" : "input", "");
  control.value = value || "";
  control.name = options.name || label;
  control.disabled = Boolean(options.disabled);
  if (!options.multiline) control.type = options.type || "text";
  if (options.placeholder) control.placeholder = options.placeholder;
  if (options.rows) control.rows = options.rows;
  wrap.append(control);
  return wrap;
}
function audit(item) {
  const section = el("section", "clinical-audit");
  section.append(el("h2", "", "Histórico de alterações"));
  for (const entry of item.audit) {
    const row = el("div", "clinical-audit-row");
    row.append(el("strong", "", entry.action), el("time", "", dateLabel(entry.at)), paragraph("", entry.detail));
    section.append(row);
  }
  return section;
}
function formView(main, item) {
  const readOnly = ["fechada", "terminada", "arquivada"].includes(item.status);
  main.append(button("← Voltar aos documentos", "clinical-back", () => { state.selected = null; render(); }));
  const head = intro(typeNames[item.type], item.type === "avaliacao" ? "Preenchida durante a visita ao domicílio." : "Preparado antes da sessão e consultado durante a visita.");
  head.append(el("div", "clinical-title-meta", `${item.patient} · ${item.code} · ${dateLabel(item.scheduledAt)}`));
  main.append(head);
  const form = el("form", "clinical-form");
  const status = el("div", "clinical-form-status");
  status.append(badge(statusNames[item.status]), badge(item.appointmentStatus === "cancelada" ? "Marcação cancelada" : "Marcação agendada"));
  form.append(status);
  if (item.type === "avaliacao") {
    form.append(el("h2", "", "Dados e avaliação"));
    const row = el("div", "clinical-field-grid");
    row.append(field("Data de nascimento", item.evaluation.birthDate, { name: "birthDate", type: "date", disabled: readOnly }), field("Profissão", item.evaluation.profession, { name: "profession", disabled: readOnly }));
    form.append(row);
    for (const [label, name] of [["Sintomas", "symptoms"], ["Situação atual", "situation"], ["Historial médico", "history"], ["Avaliação postural", "posture"], ["Palpação", "palpation"]]) form.append(field(label, item.evaluation[name], { name, multiline: true, rows: 3, disabled: readOnly }));
    form.append(el("h2", "", "Testes de avaliação"));
    item.evaluation.tests.forEach((value, index) => form.append(field(`Teste ${index + 1}`, value, { name: `test-${index}`, multiline: true, rows: 2, disabled: readOnly })));
    form.append(el("h2", "", "Exercícios iniciais"));
    item.evaluation.exercises.forEach((value, index) => form.append(field(`Exercício ${index + 1}`, value, { name: `exercise-${index}`, multiline: true, rows: 2, disabled: readOnly })));
  } else {
    form.append(el("h2", "", `Sessão ${item.sessionNumber} · Preparação`));
    form.append(field("Sintomas da última semana", item.plan.symptoms, { name: "symptoms", multiline: true, rows: 3, disabled: readOnly }));
    form.append(field("TPC / Trabalho para casa", item.plan.homework, { name: "homework", multiline: true, rows: 3, disabled: readOnly }));
    form.append(el("h2", "", "Roteiro de exercícios e técnicas"), paragraph("clinical-hint", "Seis etapas ordenadas. Preencha todas antes de fechar a preparação."));
    item.plan.steps.forEach((value, index) => form.append(field(`Etapa ${String(index + 1).padStart(2, "0")}`, value, { name: `step-${index}`, multiline: true, rows: 2, disabled: readOnly })));
  }
  const actions = el("div", "clinical-form-actions");
  const formMessage = feedback("");
  formMessage.hidden = true;
  function collect() {
    const data = new FormData(form);
    if (item.type === "avaliacao") {
      for (const name of ["birthDate", "profession", "symptoms", "situation", "history", "posture", "palpation"]) item.evaluation[name] = String(data.get(name) || "").trim();
      item.evaluation.tests = item.evaluation.tests.map((_, index) => String(data.get(`test-${index}`) || "").trim());
      item.evaluation.exercises = item.evaluation.exercises.map((_, index) => String(data.get(`exercise-${index}`) || "").trim());
    } else {
      item.plan.symptoms = String(data.get("symptoms") || "").trim();
      item.plan.homework = String(data.get("homework") || "").trim();
      item.plan.steps = item.plan.steps.map((_, index) => String(data.get(`step-${index}`) || "").trim());
    }
  }
  if (!readOnly) {
    actions.append(button("Guardar rascunho", "clinical-secondary", () => { collect(); log(item, "Rascunho guardado", "Alterações fictícias guardadas nesta sessão do navegador."); formMessage.textContent = "Rascunho guardado nesta pré-visualização."; formMessage.hidden = false; }));
    actions.append(button(item.type === "avaliacao" ? "Fechar avaliação" : "Fechar preparação", "clinical-primary", () => {
      collect();
      const complete = item.type === "avaliacao" ? Boolean(item.evaluation.symptoms && item.evaluation.tests.every(Boolean)) : item.plan.steps.every(Boolean);
      if (!complete) { formMessage.textContent = item.type === "avaliacao" ? "Preencha os sintomas e os três testes antes de fechar." : "Preencha as seis etapas antes de fechar."; formMessage.hidden = false; return; }
      change(item, "fechada", "Fecho", item.type === "avaliacao" ? "Avaliação fechada." : "Plano preparado para a visita.");
    }));
  } else if (item.status === "fechada") {
    actions.append(button("Reabrir com motivo", "clinical-secondary", () => { state.modal = { kind: "reopen", id: item.id }; render(); }));
    actions.append(button("Marcar como terminada", "clinical-primary", () => { state.modal = { kind: "complete", id: item.id }; render(); }));
  } else if (item.status === "terminada") {
    actions.append(button("Arquivar", "clinical-secondary", () => { state.modal = { kind: "archive", id: item.id }; render(); }));
  }
  form.append(actions, formMessage);
  form.addEventListener("submit", (event) => event.preventDefault());
  main.append(form, audit(item));
}
function modalView() {
  if (!state.modal) return null;
  const item = state.documents.find((entry) => entry.id === state.modal.id);
  if (!item) return null;
  const backdrop = el("div", "clinical-modal-backdrop");
  const dialog = el("section", "clinical-modal");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  const title = { reopen: "Reabrir documento", complete: "Concluir visita", archive: "Arquivar documento" }[state.modal.kind];
  dialog.append(el("h2", "", title), paragraph("", `${item.patient} · ${typeNames[item.type]}`));
  let input;
  if (state.modal.kind === "reopen") { input = field("Motivo da correção", "", { multiline: true, rows: 3 }); dialog.append(input); }
  if (state.modal.kind === "complete") { input = field("Data e hora efetivas", dateInputValue(), { type: "datetime-local" }); dialog.append(input); }
  const actions = el("div", "clinical-modal-actions");
  actions.append(button("Cancelar", "clinical-secondary", () => { state.modal = null; render(); }));
  actions.append(button("Confirmar", "clinical-primary", () => {
    const value = input?.querySelector("input, textarea")?.value?.trim();
    if (state.modal.kind === "reopen" && !value) { input.querySelector("textarea").focus(); return; }
    if (state.modal.kind === "complete" && !value) { input.querySelector("input").focus(); return; }
    const next = { reopen: "em_edicao", complete: "terminada", archive: "arquivada" }[state.modal.kind];
    const detail = state.modal.kind === "reopen" ? `Motivo: ${value}` : state.modal.kind === "complete" ? `Visita realizada em ${value}.` : "Documento arquivado.";
    const action = title;
    state.modal = null;
    change(item, next, action, detail);
  }));
  dialog.append(actions);
  backdrop.append(dialog);
  backdrop.addEventListener("click", (event) => { if (event.target === backdrop) { state.modal = null; render(); } });
  return backdrop;
}
function render() {
  if (!state.user || !state.profile) { root.replaceChildren(el("main", "clinical-loading", "A verificar acesso…")); return; }
  if (state.privacy) {
    const privacy = el("main", "clinical-privacy");
    privacy.append(el("span", "clinical-privacy-icon", "◉"), el("h1", "", "Dados ocultos"), paragraph("", "Ecrã de privacidade ativo nesta pré-visualização."), button("Mostrar e continuar", "clinical-primary", () => { state.privacy = false; render(); }));
    root.replaceChildren(privacy);
    return;
  }
  const layout = el("div", "clinical-shell");
  const main = el("main", "clinical-main");
  layout.append(header());
  const notice = el("div", "clinical-demo-notice");
  notice.append(el("strong", "", "Dados fictícios"), el("span", "", "As alterações nesta área desaparecem ao recarregar a página. Nenhuma ficha clínica real é guardada."));
  main.append(notice);
  const selected = state.documents.find((item) => item.id === state.selected);
  if (selected && (state.profile.role === "admin" || selected.therapistUid === state.user.uid)) formView(main, selected);
  else overview(main);
  layout.append(main, nav());
  const modal = modalView();
  if (modal) layout.append(modal);
  root.replaceChildren(layout);
}

render();
if (demo) {
  const isAdmin = new URLSearchParams(location.search).get("role") === "admin";
  state.user = { uid: isAdmin ? "demo-admin" : "demo-fisio", email: isAdmin ? "admin@exemplo.pt" : "fisio@exemplo.pt" };
  state.profile = { role: isAdmin ? "admin" : "therapist", active: true, displayName: isAdmin ? "Admin de demonstração" : "Ana Pereira", therapistName: "Ana Pereira" };
  state.documents = fakeRecords(state.user, state.profile);
  render();
} else onAuthStateChanged(auth, async (user) => {
  if (!user) { sessionStorage.setItem("fichas-vivus-return", location.pathname); location.replace(`${BASE}entrar/`); return; }
  try {
    const snapshot = await getDoc(doc(db, "users", user.uid));
    const profile = snapshot.exists() ? snapshot.data() : null;
    if (!profile?.active || !["admin", "therapist"].includes(profile.role)) { location.replace(`${BASE}entrar/`); return; }
    state.user = user;
    state.profile = profile;
    state.documents = fakeRecords(user, profile);
    render();
  } catch { root.replaceChildren(el("main", "clinical-loading", "Não foi possível validar o acesso. Volte a carregar a página.")); }
});
