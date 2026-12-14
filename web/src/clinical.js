import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase.js";
import vivusMark from "./assets/logo-vivus.png";
import "./vivus-design.css";
import "./clinical.css";

const BASE = "/fichas-vivus/";
const root = document.querySelector("#app");
const demo = import.meta.env.DEV && new URLSearchParams(location.search).has("demo");
const statusNames = { aberta: "Aberta", em_edicao: "Em edição", fechada: "Fechada", terminada: "Terminada", arquivada: "Arquivada" };
const appointmentNames = { agendada: "Agendada", confirmada: "Confirmada", remarcada: "Remarcada", cancelada: "Cancelada", realizada: "Realizada" };
const typeNames = { avaliacao: "Ficha de Avaliação", sessao: "Plano de Sessão" };
const tabNames = { aberta: "Abertas", em_edicao: "Em edição", fechada: "Fechadas", terminada: "Terminadas", historico: "Histórico", arquivada: "Arquivo", todos: "Todos" };
const tabDescriptions = {
  aberta: "Avaliações para assumir em casa da paciente e planos de sessão por preparar antes da visita.",
  em_edicao: "Avaliações em preenchimento no domicílio e planos de sessão em preparação.",
  fechada: "Planos prontos para consultar na visita e avaliações fechadas.",
  terminada: "Avaliações e sessões já realizadas.",
  historico: "Documentos terminados e arquivados.",
  arquivada: "Documentos preservados para consulta.",
  todos: "Todos os documentos e estados desta demonstração."
};
const iconPaths = {
  clipboard: ["M9 2h6v4H9z", "M5 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-1", "M8 11h8", "M8 16h8"],
  calendar: ["M8 2v4", "M16 2v4", "M3 9h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
  eyeOff: ["M3 3l18 18", "M10.6 10.6a2 2 0 0 0 2.8 2.8", "M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-4 5.1", "M6.6 6.6A13 13 0 0 0 2 12c1 2.5 5 7 10 7a10 10 0 0 0 4.2-.9"],
  logout: ["M10 17l5-5-5-5", "M15 12H3", "M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"],
  sliders: ["M4 7h9", "M17 7h3", "M4 17h3", "M11 17h9", "M13 4v6", "M7 14v6"],
  hand: ["M8 13V6a1.5 1.5 0 0 1 3 0v5", "M11 11V4a1.5 1.5 0 0 1 3 0v7", "M14 11V6a1.5 1.5 0 0 1 3 0v6", "M17 12a1.5 1.5 0 0 1 3 0v4c0 3-2.5 6-6 6h-3c-2.3 0-4.1-1.1-5.3-2.8L3 15a1.6 1.6 0 0 1 2.5-2l2.5 2"],
  plus: ["M12 5v14", "M5 12h14"],
  stethoscope: ["M6 3v6a4 4 0 0 0 8 0V3", "M4 3h4", "M12 3h4", "M10 13v2a5 5 0 0 0 10 0v-2", "M20 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"],
  layers: ["M12 2 2 7l10 5 10-5-10-5z", "M2 12l10 5 10-5", "M2 17l10 5 10-5"]
};
const state = { user: null, profile: null, area: "documentos", status: "aberta", search: "", typeFilter: "todos", therapistFilter: "todos", dateFrom: "", dateTo: "", groupByPhysio: false, filtersOpen: false, selected: null, privacy: false, modal: null, documents: [] };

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
function icon(name, size = 18) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of iconPaths[name] || []) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}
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
  const base = { therapistUid: uid, therapistName: therapist, ownerUid: null, ownerName: null, appointmentStatus: "agendada", audit: [{ action: "Criação", detail: "Documento fictício criado para demonstrar o fluxo.", at: new Date().toISOString() }] };
  return [
    { ...base, id: "demo-av-1", code: "DEMO-AV-001", type: "avaliacao", status: "aberta", patient: "Pessoa de Teste A", service: "Avaliação domiciliária", scheduledAt: future(1, 10), evaluation: { birthDate: "", profession: "", phone: "", address: "", symptoms: "", situation: "", history: "", posture: "", palpation: "", tests: ["", "", ""], exercises: ["", "", ""] }, plan: null },
    { ...base, id: "demo-se-1", code: "DEMO-SE-001", type: "sessao", status: "em_edicao", ownerUid: uid, ownerName: therapist, patient: "Pessoa de Teste B", service: "Fisioterapia músculo-esquelética", sessionNumber: 2, scheduledAt: future(2, 11), plan: { symptoms: "Menos rigidez desde a última sessão.", homework: "Repetir os exercícios combinados.", steps: ["Mobilidade articular", "Fortalecimento progressivo", "Treino funcional", "Equilíbrio", "Alongamentos", "Retorno à calma"] }, evaluation: null },
    { ...base, id: "demo-se-2", code: "DEMO-SE-002", type: "sessao", status: "fechada", ownerUid: uid, ownerName: therapist, patient: "Pessoa de Teste C", service: "Reabilitação geriátrica", sessionNumber: 3, scheduledAt: future(3, 15), plan: { symptoms: "Sem intercorrências.", homework: "Marcha assistida diária.", steps: ["Aquecimento", "Mobilidade", "Fortalecimento", "Transferências", "Marcha", "Respiração"] }, evaluation: null },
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
  const mark = el("span", "clinical-brand-mark");
  const image = el("img", "");
  image.src = vivusMark;
  image.alt = "";
  mark.append(image);
  brand.append(mark, el("span", "", "VivusFisio"));
  const actions = el("div", "clinical-header-actions");
  const hide = button("", "clinical-quiet", () => { state.privacy = true; render(); });
  hide.append(icon("eyeOff", 16), el("span", "", "Ocultar"));
  hide.setAttribute("aria-label", "Ocultar dados clínicos");
  const logout = button("", "clinical-quiet", async () => { await signOut(auth); location.replace(`${BASE}entrar/`); });
  logout.append(icon("logout", 16), el("span", "", "Sair"));
  logout.setAttribute("aria-label", "Terminar sessão");
  actions.append(hide, logout);
  inner.append(brand, nav(), actions);
  head.append(inner);
  const strip = el("div", "clinical-user-strip");
  const account = el("div", "clinical-account");
  account.append(el("strong", "", state.profile.displayName || state.user.email || "Utilizador"), el("span", "", "·"), el("span", "", state.profile.role === "admin" ? "Admin" : "Fisioterapeuta"));
  strip.append(account, el("span", "clinical-demo-label", "Demonstração · Dados fictícios"));
  head.append(strip);
  return head;
}
function nav() {
  const items = [{ key: "documentos", label: "Documentos", icon: "clipboard" }, { key: "agenda", label: "Agenda", icon: "calendar" }];
  const bar = el("nav", "clinical-nav");
  bar.setAttribute("aria-label", "Navegação principal");
  for (const item of items) {
    const control = button("", state.area === item.key ? "is-active" : "", () => { state.area = item.key; state.selected = null; state.search = ""; state.filtersOpen = false; render(); });
    control.append(icon(item.icon, 19), el("span", "", item.label));
    control.setAttribute("aria-current", state.area === item.key ? "page" : "false");
    bar.append(control);
  }
  return bar;
}
function intro(title, subtitle) {
  const box = el("div", "clinical-intro");
  box.append(el("h1", "", title), paragraph("", subtitle));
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
    const states = ["aberta", "em_edicao", "fechada", "terminada", "historico", "arquivada", "todos"];
    const countFor = (status) => status === "todos" ? rows.length : rows.filter((item) => status === "historico" ? ["terminada", "arquivada"].includes(item.status) : item.status === status).length;
    const selectLabel = el("label", "clinical-state-label", "Estado");
    const select = el("select", "clinical-select");
    select.setAttribute("aria-label", "Estado dos documentos");
    for (const status of states) {
      const option = el("option", "", `${tabNames[status]} (${countFor(status)})`);
      option.value = status;
      option.selected = state.status === status;
      select.append(option);
    }
    select.addEventListener("change", () => { state.status = select.value; render(); });
    selectLabel.append(select);
    wrap.append(selectLabel);
    const segments = el("div", "clinical-segments");
    segments.setAttribute("role", "tablist");
    segments.setAttribute("aria-label", "Estados dos documentos");
    for (const status of states) {
      const item = button("", state.status === status ? "is-active" : "", () => { state.status = status; render(); });
      item.append(el("span", "", tabNames[status]), el("span", "clinical-tab-count", countFor(status)));
      item.setAttribute("role", "tab");
      item.setAttribute("aria-selected", state.status === status ? "true" : "false");
      segments.append(item);
    }
    wrap.append(segments);
  }
  const toolbar = el("div", "clinical-toolbar");
  const searchButton = button("", "clinical-filter-toggle", () => { state.filtersOpen = !state.filtersOpen; render(); });
  searchButton.append(icon("sliders", 17), el("span", "", "Pesquisar e filtrar"));
  searchButton.setAttribute("aria-expanded", String(state.filtersOpen));
  toolbar.append(searchButton);
  if (state.profile.role === "admin" && state.area === "documentos") {
    const group = button("", `clinical-filter-toggle ${state.groupByPhysio ? "is-active" : ""}`, () => { state.groupByPhysio = !state.groupByPhysio; render(); });
    group.append(icon("layers", 17), el("span", "", "Agrupar por fisioterapeuta"));
    group.setAttribute("aria-pressed", String(state.groupByPhysio));
    toolbar.append(group);
  }
  wrap.append(toolbar);
  if (state.filtersOpen) {
    const panel = el("div", "clinical-search-panel");
    const search = el("input", "clinical-search");
    search.type = "search";
    search.placeholder = "Pesquisar por paciente, código, serviço ou fisioterapeuta…";
    search.setAttribute("aria-label", "Pesquisar documentos");
    search.value = state.search;
    search.addEventListener("input", () => {
      state.search = search.value;
      const list = document.querySelector(".clinical-list");
      if (list) renderList(list);
    });
    panel.append(search);
    const filters = el("div", "clinical-filter-grid");
    const addSelect = (label, value, options, onChange) => {
      const field = el("label", "clinical-filter-field");
      field.append(el("span", "", label));
      const control = el("select", "clinical-select");
      for (const [optionValue, optionLabel] of options) {
        const option = el("option", "", optionLabel);
        option.value = optionValue;
        option.selected = value === optionValue;
        control.append(option);
      }
      control.addEventListener("change", () => { onChange(control.value); render(); });
      field.append(control);
      filters.append(field);
    };
    addSelect("Tipo de documento", state.typeFilter, [["todos", "Todos os tipos"], ["avaliacao", "Ficha de Avaliação"], ["sessao", "Plano de Sessão"]], (value) => { state.typeFilter = value; });
    if (state.profile.role === "admin") {
      const physios = [...new Map(rows.map((item) => [item.therapistUid, item.therapistName])).entries()];
      addSelect("Fisioterapeuta", state.therapistFilter, [["todos", "Todas as fisioterapeutas"], ...physios], (value) => { state.therapistFilter = value; });
    }
    for (const [label, key] of [["Data de", "dateFrom"], ["Data até", "dateTo"]]) {
      const field = el("label", "clinical-filter-field");
      field.append(el("span", "", label));
      const input = el("input", "clinical-select");
      input.type = "date";
      input.value = state[key];
      input.addEventListener("change", () => { state[key] = input.value; render(); });
      field.append(input);
      filters.append(field);
    }
    panel.append(filters);
    if (state.search || state.typeFilter !== "todos" || state.therapistFilter !== "todos" || state.dateFrom || state.dateTo) {
      panel.append(button("Limpar pesquisa e filtros", "clinical-clear", () => { state.search = ""; state.typeFilter = "todos"; state.therapistFilter = "todos"; state.dateFrom = ""; state.dateTo = ""; render(); }));
    }
    wrap.append(panel);
  }
  return wrap;
}
function card(item) {
  if (state.area === "agenda") return appointmentCard(item);
  const article = el("article", "clinical-card");
  const top = el("div", "clinical-card-top");
  const identity = el("div", "clinical-card-identity");
  const typeRow = el("div", `clinical-type-row ${item.type}`);
  typeRow.append(icon(item.type === "avaliacao" ? "stethoscope" : "clipboard", 15), el("strong", "", typeNames[item.type]));
  if (item.type === "sessao" && item.sessionNumber) typeRow.append(el("span", "", "·"), el("span", "", `Sessão #${item.sessionNumber}`));
  typeRow.append(el("span", "", "·"), el("span", "clinical-moment", item.type === "avaliacao" ? "Preenchida no domicílio" : "Preparada antes da sessão"), el("span", "", "·"), el("span", "clinical-code", item.code));
  identity.append(typeRow, el("h2", "", item.patient), paragraph("clinical-service", item.service));
  const description = item.type === "avaliacao"
    ? item.status === "aberta" ? "Anamnese, postura, palpação, testes e exercícios a preencher em casa da paciente." : "Avaliação clínica registada no domicílio."
    : item.status === "aberta" ? "Sintomas da última semana, TPC e roteiro de exercícios/técnicas por preparar antes da sessão." : `Roteiro: ${item.plan.steps.filter(Boolean).length} etapas planeadas${item.plan.homework ? " · TPC definido" : ""}.`;
  identity.append(paragraph("clinical-card-description", description));
  const tags = el("div", "clinical-card-tags");
  tags.append(badge(statusNames[item.status], `status-${item.status}`), badge(`Agenda: ${appointmentNames[item.appointmentStatus] || "Agendada"}`, `appointment-${item.appointmentStatus}`));
  top.append(identity, tags);
  article.append(top);
  const meta = el("div", "clinical-meta");
  for (const [label, value] of [["Data e hora da visita", dateLabel(item.scheduledAt)], ["Fisioterapeuta agendada", item.therapistName], ["Responsável pelo documento", item.ownerName || "Sem responsável"]]) {
    const block = el("div", "clinical-meta-item");
    block.append(el("span", "", label), el("strong", "", value));
    meta.append(block);
  }
  article.append(meta);
  const actions = el("div", "clinical-card-actions");
  const actionLabel = item.status === "aberta" ? (item.type === "avaliacao" ? "Assumir avaliação" : "Assumir plano")
    : item.status === "em_edicao" ? (item.type === "avaliacao" ? "Preencher avaliação" : "Preparar plano")
      : item.status === "fechada" && item.type === "sessao" ? "Roteiro da visita"
        : item.type === "avaliacao" ? "Consultar avaliação" : "Consultar plano";
  const primary = button("", `clinical-primary ${item.type}`, () => {
    if (item.status === "aberta") {
      item.status = "em_edicao";
      item.ownerUid = state.user.uid;
      item.ownerName = state.profile.displayName || state.user.email || "Utilizador";
      log(item, "Assunção", "Documento assumido para edição.");
    }
    state.selected = item.id;
    render();
  });
  primary.append(icon(item.status === "aberta" ? "hand" : "clipboard", 16), el("span", "", actionLabel));
  actions.append(primary);
  if (state.profile.role === "admin") actions.append(button("Atribuir", "clinical-secondary clinical-assign", () => { state.modal = { kind: "reassign", id: item.id }; render(); }));
  article.append(actions);
  return article;
}
function appointmentCard(item) {
  const article = el("article", "clinical-appointment-card");
  article.append(el("time", "clinical-appointment-date", dateLabel(item.scheduledAt)), el("h2", "", item.patient));
  const identity = el("div", `clinical-appointment-identity ${item.type}`);
  identity.append(el("span", "clinical-code", item.code), el("span", "", "·"), icon(item.type === "avaliacao" ? "stethoscope" : "clipboard", 14), el("strong", "", typeNames[item.type]));
  if (item.type === "sessao" && item.sessionNumber) identity.append(el("span", "", "·"), el("span", "", `Sessão #${item.sessionNumber}`));
  article.append(identity, paragraph("clinical-appointment-service", item.service));
  const tags = el("div", "clinical-appointment-tags");
  tags.append(badge(`Agenda: ${appointmentNames[item.appointmentStatus] || "Agendada"}`, `appointment-${item.appointmentStatus}`), badge(statusNames[item.status], `status-${item.status}`));
  article.append(tags);
  const meta = el("div", "clinical-appointment-meta");
  for (const [label, value] of [["Agenda", item.therapistName], ["Responsável ficha", item.ownerName || "Por assumir"]]) {
    const block = el("div", "clinical-meta-item");
    block.append(el("span", "", label), el("strong", "", value));
    meta.append(block);
  }
  article.append(meta);
  const actions = el("div", "clinical-appointment-actions");
  actions.append(button(item.type === "avaliacao" ? "Abrir avaliação" : "Abrir plano", `clinical-primary ${item.type}`, () => { state.selected = item.id; render(); }));
  if (state.profile.role === "admin") actions.append(button("Agenda", "clinical-secondary", () => { state.modal = { kind: "editAppointment", id: item.id }; render(); }));
  article.append(actions);
  return article;
}
function renderList(list) {
  list.replaceChildren();
  let rows = visibleDocuments();
  if (state.area === "documentos" && state.status !== "todos") rows = rows.filter((item) => state.status === "historico" ? ["terminada", "arquivada"].includes(item.status) : item.status === state.status);
  if (state.typeFilter !== "todos") rows = rows.filter((item) => item.type === state.typeFilter);
  if (state.profile.role === "admin" && state.therapistFilter !== "todos") rows = rows.filter((item) => item.therapistUid === state.therapistFilter);
  if (state.dateFrom || state.dateTo) rows = rows.filter((item) => {
    const key = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(item.scheduledAt));
    return (!state.dateFrom || key >= state.dateFrom) && (!state.dateTo || key <= state.dateTo);
  });
  if (state.search.trim()) {
    const term = state.search.trim().toLocaleLowerCase("pt-PT");
    rows = rows.filter((item) => [item.patient, item.code, item.service, item.therapistName].some((value) => value.toLocaleLowerCase("pt-PT").includes(term)));
  }
  if (!rows.length) { list.append(feedback("Nenhum documento encontrado nesta vista. Ajuste os filtros ou selecione outro estado.")); return; }
  rows.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  if (state.area === "documentos" && state.groupByPhysio && state.profile.role === "admin") {
    for (const therapist of [...new Set(rows.map((item) => item.therapistName))]) {
      const group = el("section", "clinical-group");
      group.append(el("h2", "", therapist));
      const cards = el("div", "clinical-group-cards");
      rows.filter((item) => item.therapistName === therapist).forEach((item) => cards.append(card(item)));
      group.append(cards);
      list.append(group);
    }
  } else rows.forEach((item) => list.append(card(item)));
}
function overview(main) {
  const rows = visibleDocuments();
  const title = state.area === "documentos" ? tabNames[state.status] : "Agenda de Marcações";
  const subtitle = state.area === "documentos" ? tabDescriptions[state.status] : "O estado da marcação é independente do estado da ficha clínica. Cancelar ou remarcar não termina automaticamente o documento.";
  const heading = el("div", "clinical-overview-heading");
  heading.append(intro(title, subtitle));
  if (state.profile.role === "admin") {
    const create = button("", "clinical-primary clinical-new", () => { state.modal = { kind: "new" }; render(); });
    create.append(icon("plus", 18), el("span", "", "Nova marcação"));
    heading.append(create);
  }
  main.append(heading, controls(rows));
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
  const readOnly = item.status !== "em_edicao";
  const toolbar = el("div", "clinical-detail-toolbar");
  toolbar.append(button("← Voltar à lista", "clinical-back", () => { state.selected = null; render(); }));
  const status = el("div", "clinical-form-status");
  status.append(badge(statusNames[item.status], `status-${item.status}`), badge(`Agenda: ${appointmentNames[item.appointmentStatus] || "Agendada"}`, `appointment-${item.appointmentStatus}`));
  if (state.profile.role === "admin") status.append(button("Atribuir", "clinical-secondary", () => { state.modal = { kind: "reassign", id: item.id }; render(); }));
  toolbar.append(status);
  main.append(toolbar);
  const context = el("div", `clinical-context-banner ${item.type}`);
  const contextIcon = el("div", "clinical-context-icon");
  contextIcon.append(icon(item.type === "avaliacao" ? "stethoscope" : "clipboard", 19));
  const contextCopy = el("div", "clinical-context-copy");
  contextCopy.append(el("strong", "", item.type === "avaliacao" ? "Ficha de Avaliação" : `Plano de Sessão · Sessão #${item.sessionNumber || 1}`));
  contextCopy.append(el("span", "clinical-context-moment", item.type === "avaliacao" ? "Preenchida na casa da paciente" : "Preparado antes da visita"));
  contextCopy.append(paragraph("", item.type === "avaliacao" ? "Registo clínico recolhido durante a avaliação domiciliária: dados pessoais, anamnese, postura, palpação, testes e exercícios iniciais." : "Estruture os sintomas da última semana, TPC e seis etapas de exercícios ou técnicas para consultar na visita."));
  context.append(contextIcon, contextCopy);
  main.append(context);
  if (item.status === "aberta") {
    const assume = el("div", "clinical-assume-banner");
    const copy = el("div", "");
    copy.append(el("strong", "", item.type === "avaliacao" ? "Avaliação por assumir" : "Plano por preparar"), paragraph("", item.type === "avaliacao" ? "Assuma a ficha na visita para desbloquear os campos clínicos." : "Assuma o plano antes da visita para preparar o roteiro."));
    const action = button("", `clinical-primary ${item.type}`, () => {
      item.status = "em_edicao";
      item.ownerUid = state.user.uid;
      item.ownerName = state.profile.displayName || state.user.email || "Utilizador";
      log(item, "Assunção", "Documento assumido para edição.");
      render();
    });
    action.append(icon("hand", 16), el("span", "", item.type === "avaliacao" ? "Assumir avaliação" : "Assumir plano"));
    assume.append(copy, action);
    main.append(assume);
  }
  const form = el("form", "clinical-form");
  const identity = el("section", "clinical-form-section clinical-identity-section");
  const identityHead = el("div", "clinical-identity-head");
  const identityCopy = el("div", "");
  identityCopy.append(paragraph("clinical-identity-kicker", item.type === "avaliacao" ? "Ficha de Avaliação · Registo no domicílio" : `Plano de Sessão · Sessão #${item.sessionNumber || 1}`), el("h1", "", item.patient), paragraph("clinical-identity-code", `${item.code} · ${item.service}`));
  const identityMeta = el("div", "clinical-identity-meta");
  for (const [label, value] of [["Visita", dateLabel(item.scheduledAt)], ["Agendada", item.therapistName], ["Responsável", item.ownerName || "Sem responsável"]]) {
    const row = el("div", "");
    row.append(el("span", "", `${label}: `), el("strong", "", value));
    identityMeta.append(row);
  }
  identityHead.append(identityCopy, identityMeta);
  identity.append(identityHead);
  if (item.type === "avaliacao") {
    const personal = el("div", "clinical-personal-grid");
    personal.append(field("Data de nascimento", item.evaluation.birthDate, { name: "birthDate", type: "date", disabled: readOnly }), field("Profissão", item.evaluation.profession, { name: "profession", disabled: readOnly }), field("Telefone", item.evaluation.phone, { name: "phone", type: "tel", disabled: readOnly }), field("Morada do domicílio", item.evaluation.address, { name: "address", disabled: readOnly }));
    identity.append(personal);
    form.append(identity);
    const clinical = el("section", "clinical-form-section");
    clinical.append(el("h2", "", "Anamnese e Avaliação Clínica"));
    const first = el("div", "clinical-field-grid");
    first.append(field("Sintomas", item.evaluation.symptoms, { name: "symptoms", multiline: true, rows: 3, disabled: readOnly, placeholder: "Localização, intensidade e fatores agravantes…" }), field("Situação atual", item.evaluation.situation, { name: "situation", multiline: true, rows: 3, disabled: readOnly, placeholder: "Autonomia, limitações e evolução…" }));
    clinical.append(first, field("Historial médico", item.evaluation.history, { name: "history", multiline: true, rows: 3, disabled: readOnly, placeholder: "Antecedentes, cirurgias e medicação…" }));
    const second = el("div", "clinical-field-grid");
    second.append(field("Avaliação postural", item.evaluation.posture, { name: "posture", multiline: true, rows: 3, disabled: readOnly }), field("Palpação", item.evaluation.palpation, { name: "palpation", multiline: true, rows: 3, disabled: readOnly }));
    clinical.append(second);
    form.append(clinical);
    const tests = el("section", "clinical-form-section");
    tests.append(el("h2", "", "Testes de avaliação"));
    item.evaluation.tests.forEach((value, index) => tests.append(field(`Teste ${index + 1}`, value, { name: `test-${index}`, multiline: true, rows: 2, disabled: readOnly })));
    form.append(tests);
    const exercises = el("section", "clinical-form-section");
    exercises.append(el("h2", "", "Exercícios iniciais"));
    item.evaluation.exercises.forEach((value, index) => exercises.append(field(`Exercício ${index + 1}`, value, { name: `exercise-${index}`, multiline: true, rows: 2, disabled: readOnly })));
    form.append(exercises);
  } else {
    form.append(identity);
    const preparation = el("section", "clinical-form-section");
    preparation.append(el("h2", "", "Preparação da sessão"));
    const row = el("div", "clinical-field-grid");
    row.append(field("Sintomas da última semana", item.plan.symptoms, { name: "symptoms", multiline: true, rows: 3, disabled: readOnly }), field("TPC / Trabalho para casa", item.plan.homework, { name: "homework", multiline: true, rows: 3, disabled: readOnly }));
    preparation.append(row);
    form.append(preparation);
    const route = el("section", "clinical-form-section");
    route.append(el("h2", "", "Roteiro de exercícios e técnicas"), paragraph("clinical-hint", "Seis etapas ordenadas. Preencha todas antes de fechar a preparação."));
    item.plan.steps.forEach((value, index) => route.append(field(`Etapa ${String(index + 1).padStart(2, "0")}`, value, { name: `step-${index}`, multiline: true, rows: 2, disabled: readOnly })));
    form.append(route);
  }
  const actions = el("div", "clinical-form-actions");
  const formMessage = feedback("");
  formMessage.hidden = true;
  function collect() {
    const data = new FormData(form);
    if (item.type === "avaliacao") {
      for (const name of ["birthDate", "profession", "phone", "address", "symptoms", "situation", "history", "posture", "palpation"]) item.evaluation[name] = String(data.get(name) || "").trim();
      item.evaluation.tests = item.evaluation.tests.map((_, index) => String(data.get(`test-${index}`) || "").trim());
      item.evaluation.exercises = item.evaluation.exercises.map((_, index) => String(data.get(`exercise-${index}`) || "").trim());
    } else {
      item.plan.symptoms = String(data.get("symptoms") || "").trim();
      item.plan.homework = String(data.get("homework") || "").trim();
      item.plan.steps = item.plan.steps.map((_, index) => String(data.get(`step-${index}`) || "").trim());
    }
  }
  if (!readOnly) {
    actions.append(button("Guardar", "clinical-secondary", () => { collect(); log(item, "Rascunho guardado", "Alterações fictícias guardadas nesta sessão do navegador."); formMessage.textContent = "Rascunho guardado nesta pré-visualização."; formMessage.hidden = false; }));
    actions.append(button(item.type === "avaliacao" ? "Fechar ficha" : "Fechar preparação", `clinical-primary ${item.type}`, () => {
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
  if (actions.childElementCount) form.append(actions);
  form.append(formMessage);
  form.addEventListener("submit", (event) => event.preventDefault());
  main.append(form, audit(item));
}
function newAppointmentModal() {
  const backdrop = el("div", "clinical-modal-backdrop");
  const dialog = el("section", "clinical-modal");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.append(el("h2", "", "Nova marcação de teste"), paragraph("", "A marcação e a ficha fictícias desaparecem ao recarregar a página."));
  const form = el("form", "clinical-modal-form");
  form.append(field("Nome da paciente", "", { name: "patient", placeholder: "Pessoa de Teste E" }));
  form.append(field("Serviço", "", { name: "service", placeholder: "Fisioterapia domiciliária" }));
  form.append(field("Data e hora", dateInputValue(new Date(Date.now() + 86400000)), { name: "scheduledAt", type: "datetime-local" }));
  const typeLabel = el("label", "clinical-field");
  typeLabel.append(el("span", "", "Tipo de documento"));
  const typeSelect = el("select", "clinical-select");
  typeSelect.name = "type";
  for (const [value, label] of [["avaliacao", "Ficha de Avaliação"], ["sessao", "Plano de Sessão"]]) {
    const option = el("option", "", label);
    option.value = value;
    typeSelect.append(option);
  }
  typeLabel.append(typeSelect);
  form.append(typeLabel);
  const physioLabel = el("label", "clinical-field");
  physioLabel.append(el("span", "", "Fisioterapeuta"));
  const physioSelect = el("select", "clinical-select");
  physioSelect.name = "therapistUid";
  for (const [uid, name] of new Map(state.documents.map((item) => [item.therapistUid, item.therapistName]))) {
    const option = el("option", "", name);
    option.value = uid;
    physioSelect.append(option);
  }
  physioLabel.append(physioSelect);
  form.append(physioLabel);
  const actions = el("div", "clinical-modal-actions");
  actions.append(button("Cancelar", "clinical-secondary", () => { state.modal = null; render(); }));
  const submit = el("button", "clinical-primary", "Criar marcação");
  submit.type = "submit";
  actions.append(submit);
  form.append(actions);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const patient = String(data.get("patient") || "").trim();
    const service = String(data.get("service") || "").trim();
    const scheduledAt = String(data.get("scheduledAt") || "");
    if (!patient || !service || !scheduledAt) { [...form.querySelectorAll("input")].find((input) => !input.value.trim())?.focus(); return; }
    const type = String(data.get("type"));
    const therapistUid = String(data.get("therapistUid"));
    const therapistName = physioSelect.selectedOptions[0]?.textContent || "Fisioterapeuta";
    const code = `DEMO-${type === "avaliacao" ? "AV" : "SE"}-${String(Date.now()).slice(-6)}`;
    state.documents.push({
      id: crypto.randomUUID(), code, type, status: "aberta", patient, service,
      therapistUid, therapistName, ownerUid: null, ownerName: null, appointmentStatus: "agendada",
      scheduledAt: new Date(scheduledAt).toISOString(), sessionNumber: type === "sessao" ? 1 : undefined,
      evaluation: type === "avaliacao" ? { birthDate: "", profession: "", phone: "", address: "", symptoms: "", situation: "", history: "", posture: "", palpation: "", tests: ["", "", ""], exercises: ["", "", ""] } : null,
      plan: type === "sessao" ? { symptoms: "", homework: "", steps: ["", "", "", "", "", ""] } : null,
      audit: [{ action: "Criação", detail: "Marcação fictícia criada nesta sessão do navegador.", at: new Date().toISOString() }]
    });
    state.modal = null;
    state.area = "documentos";
    state.status = "aberta";
    render();
  });
  dialog.append(form);
  backdrop.append(dialog);
  backdrop.addEventListener("click", (event) => { if (event.target === backdrop) { state.modal = null; render(); } });
  return backdrop;
}
function reassignModal(item) {
  const backdrop = el("div", "clinical-modal-backdrop");
  const dialog = el("section", "clinical-modal");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.append(el("h2", "", "Atribuir fisioterapeuta"), paragraph("", `${item.patient} · ${item.code}`));
  const label = el("label", "clinical-field");
  label.append(el("span", "", "Fisioterapeuta agendada"));
  const select = el("select", "clinical-select");
  for (const [uid, name] of new Map(state.documents.map((entry) => [entry.therapistUid, entry.therapistName]))) {
    const option = el("option", "", name);
    option.value = uid;
    option.selected = item.therapistUid === uid;
    select.append(option);
  }
  label.append(select);
  dialog.append(label);
  const actions = el("div", "clinical-modal-actions");
  actions.append(button("Cancelar", "clinical-secondary", () => { state.modal = null; render(); }));
  actions.append(button("Guardar atribuição", "clinical-primary", () => {
    item.therapistUid = select.value;
    item.therapistName = select.selectedOptions[0]?.textContent || "Fisioterapeuta";
    log(item, "Atribuição", `Fisioterapeuta agendada: ${item.therapistName}.`);
    state.modal = null;
    render();
  }));
  dialog.append(actions);
  backdrop.append(dialog);
  backdrop.addEventListener("click", (event) => { if (event.target === backdrop) { state.modal = null; render(); } });
  return backdrop;
}
function editAppointmentModal(item) {
  const backdrop = el("div", "clinical-modal-backdrop");
  const dialog = el("section", "clinical-modal");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.append(el("h2", "", "Editar marcação de teste"), paragraph("", `${item.patient} · ${item.code}`));
  const form = el("form", "clinical-modal-form");
  form.append(field("Data e hora", dateInputValue(new Date(item.scheduledAt)), { name: "scheduledAt", type: "datetime-local" }));
  const label = el("label", "clinical-field");
  label.append(el("span", "", "Estado da marcação"));
  const select = el("select", "clinical-select");
  select.name = "appointmentStatus";
  for (const [value, name] of Object.entries(appointmentNames)) {
    const option = el("option", "", name);
    option.value = value;
    option.selected = item.appointmentStatus === value;
    select.append(option);
  }
  label.append(select);
  form.append(label);
  const actions = el("div", "clinical-modal-actions");
  actions.append(button("Cancelar", "clinical-secondary", () => { state.modal = null; render(); }));
  const submit = el("button", "clinical-primary", "Guardar marcação");
  submit.type = "submit";
  actions.append(submit);
  form.append(actions);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const scheduledAt = String(data.get("scheduledAt") || "");
    if (!scheduledAt) { form.querySelector("input")?.focus(); return; }
    item.scheduledAt = new Date(scheduledAt).toISOString();
    item.appointmentStatus = String(data.get("appointmentStatus") || "agendada");
    log(item, "Marcação alterada", `Data: ${dateLabel(item.scheduledAt)} · Estado: ${appointmentNames[item.appointmentStatus]}.`);
    state.modal = null;
    render();
  });
  dialog.append(form);
  backdrop.append(dialog);
  backdrop.addEventListener("click", (event) => { if (event.target === backdrop) { state.modal = null; render(); } });
  return backdrop;
}
function modalView() {
  if (!state.modal) return null;
  if (state.modal.kind === "new") return newAppointmentModal();
  const item = state.documents.find((entry) => entry.id === state.modal.id);
  if (!item) return null;
  if (state.modal.kind === "reassign") return reassignModal(item);
  if (state.modal.kind === "editAppointment") return editAppointmentModal(item);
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
  const selected = state.documents.find((item) => item.id === state.selected);
  if (selected) layout.classList.add("is-detail");
  if (selected && (state.profile.role === "admin" || selected.therapistUid === state.user.uid)) formView(main, selected);
  else overview(main);
  main.append(paragraph("clinical-data-note", "Dados fictícios nesta área. As alterações desaparecem ao recarregar a página."));
  layout.append(main);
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
