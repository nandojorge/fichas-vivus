/* Isolated browser-local data for the legacy Fichas export. No real API calls. */
(function () {
  "use strict";

  var origin = "https://fichas-vivus.invalid/api/";
  var storageKey = "fichas-vivus-mock-v3";
  var definitions = {
    marcacoes: "listaDeMarcacoes",
    avaliacoes: "fichasdeavaliacao",
    sessoes: "planeamentosessoes"
  };
  var seed = {
    marcacoes: [
      {
        id: 1,
        nome: "Pessoa de Teste A",
        dataSessao1: "2026-12-15 10:00",
        fisioterapeuta: "Ana Pereira",
        correspondencia: 0,
        "negócio": "Avaliação",
        "serviço": "Avaliação",
        "códigoS1": "TESTE-AV-001",
        "códigoNegócios": "TESTE-NEG-001",
        sessao: 1
      },
      {
        id: 2,
        nome: "Pessoa de Teste B",
        dataSessao1: "2026-12-15 11:00",
        fisioterapeuta: "Ana Pereira",
        correspondencia: 0,
        "negócio": "Sessão",
        "serviço": "Sessão individual",
        "códigoS1": "TESTE-SE-001",
        "códigoNegócios": "TESTE-NEG-002",
        sessao: 1
      }
    ],
    avaliacoes: [
      {
        id: 1,
        nome: "Pessoa de Teste A",
        data: "2026-12-15 10:00",
        negocio: "Avaliação",
        servico: "Avaliação",
        tipoDocumento: "Ficha de Avaliação",
        fisioterapeuta: "Ana Pereira",
        fechado: "",
        Fechado: ""
      }
    ],
    sessoes: [
      {
        id: 1,
        nome: "Pessoa de Teste B",
        data: "2026-12-15 11:00",
        negocio: "Sessão",
        servico: "Sessão individual",
        tipoDocumento: "Plano de Sessão",
        fisioterapeuta: "Ana Pereira",
        numerosessao: 1,
        fechado: ""
      }
    ]
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function read() {
    try {
      var value = JSON.parse(localStorage.getItem(storageKey));
      if (value && Object.keys(definitions).every(function (key) {
        return Array.isArray(value[key]);
      })) return value;
    } catch (error) { /* Start again with fictional data. */ }
    var initial = clone(seed);
    localStorage.setItem(storageKey, JSON.stringify(initial));
    return initial;
  }

  function answer(body, status) {
    return Promise.resolve(new Response(JSON.stringify(body), {
      status: status || 200,
      headers: { "Content-Type": "application/json" }
    }));
  }

  var nativeFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    var requestUrl = typeof input === "string" ? input : input.url;
    if (new URL(requestUrl, window.location.href).pathname.endsWith("/user-api/currentUser/")) {
      return answer({ id: "test-user", name: "Utilizador de teste" });
    }
    if (!requestUrl.startsWith(origin)) return nativeFetch(input, init);

    var url = new URL(requestUrl);
    var segments = url.pathname.replace(/^\/api\//, "").split("/");
    var resource = segments[0];
    var id = segments[1] ? Number(segments[1]) : null;
    var responseKey = definitions[resource];
    if (!responseKey) return answer({ error: "Unknown test resource" }, 404);

    var method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
    var data = read();
    var rows = data[resource];
    if (method === "GET") {
      if (id === null) return answer({ [responseKey]: rows });
      var found = rows.find(function (row) { return row.id === id; });
      return found ? answer({ [responseKey.slice(0, -1)]: found }) : answer({ error: "Not found" }, 404);
    }

    var rawBody = init && init.body !== undefined ? init.body :
      (input instanceof Request ? await input.clone().text() : "{}");
    var submitted;
    try {
      var parsed = JSON.parse(rawBody || "{}");
      submitted = parsed[responseKey] || parsed[responseKey.slice(0, -1)] || parsed;
    } catch (error) {
      return answer({ error: "Invalid JSON" }, 400);
    }

    if (method === "POST") {
      var created = Object.assign({}, submitted, {
        id: Math.max(0, ...rows.map(function (row) { return Number(row.id) || 0; })) + 1
      });
      rows.push(created);
      localStorage.setItem(storageKey, JSON.stringify(data));
      return answer({ [responseKey.slice(0, -1)]: created }, 201);
    }
    if (method === "PUT" || method === "PATCH") {
      var index = rows.findIndex(function (row) { return row.id === id; });
      if (index < 0) return answer({ error: "Not found" }, 404);
      rows[index] = Object.assign({}, rows[index], submitted, { id: id });
      localStorage.setItem(storageKey, JSON.stringify(data));
      return answer({ [responseKey.slice(0, -1)]: rows[index] });
    }
    if (method === "DELETE") {
      data[resource] = rows.filter(function (row) { return row.id !== id; });
      localStorage.setItem(storageKey, JSON.stringify(data));
      return answer({});
    }
    return answer({ error: "Unsupported method" }, 405);
  };

  window.FICHAS_TEST_DATA = {
    reset: function () { localStorage.removeItem(storageKey); },
    snapshot: function () { return clone(read()); }
  };
}());
