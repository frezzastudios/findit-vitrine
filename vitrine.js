/* Vitrine da Find It: lê produtos.json e monta a lista no navegador do visitante.
   Sem servidor e sem biblioteca de fora. Busca no modelo da Amazon (pedido do César
   em 13/11/2026): caixa "Todos" com as categorias ao lado do campo, filtros do lado
   (no celular, numa gaveta) e "Classificar por".
   A busca ignora acento e maiúscula, aceita um erro de digitação em palavras de
   4 letras ou mais, entende medida com ou sem espaço ("40 cm" = "40cm", "220 v" = "220v"),
   código de modelo ("vsp-40") e o nº da descoberta sozinho. */
(function () {
  "use strict";

  var ORDENS = [
    { id: "recentes", nome: "Mais recentes" },
    { id: "avaliados", nome: "Avaliação média", precisa: "avaliacao" },
    { id: "avaliacoes", nome: "Mais avaliados", precisa: "avaliacao" },
    { id: "menor-preco", nome: "Preço: do menor para o maior", precisa: "preco" },
    { id: "maior-preco", nome: "Preço: do maior para o menor", precisa: "preco" }
  ];
  var CHAVE_DESEJOS = "findit-desejos";

  var dados = null;
  var estado = { q: "", cat: "", sub: "", ordem: "recentes", nota: 0, desejos: false, f: {}, pmin: null, pmax: null };

  var el = {
    campo: document.getElementById("campo-busca"),
    form: document.getElementById("busca"),
    buscaCat: document.getElementById("busca-cat"),
    ordem: document.getElementById("filtro-ordem"),
    cats: document.getElementById("pilulas-categoria"),
    subs: document.getElementById("pilulas-sub"),
    facetas: document.getElementById("facetas"),
    painel: document.getElementById("painel-filtros"),
    resumoFiltros: document.querySelector("#painel-filtros summary"),
    aplicados: document.getElementById("aplicados"),
    contagem: document.getElementById("contagem"),
    grade: document.getElementById("grade"),
    vazio: document.getElementById("vazio"),
    caixa: document.getElementById("caixa-produtos"),
    rola: document.getElementById("rola-produtos")
  };

  function lerDesejos() {
    try { return JSON.parse(localStorage.getItem(CHAVE_DESEJOS) || "[]"); } catch (e) { return []; }
  }

  function normalizar(texto) {
    return String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/(\d),(\d)/g, "$1.$2")
      // junta número e unidade: "40 cm" vira "40cm", "220 v" vira "220v"
      .replace(/(\d)\s+(cm|mm|m|v|w|kg|g|l|ml|pol|polegadas|a|kwh)\b/g, "$1$2");
  }

  function palavrasDe(texto) { return normalizar(texto).split(/[^a-z0-9.]+/).filter(Boolean); }

  function numeroComZeros(n) { return String(n).padStart(3, "0"); }
  function enderecoDoProduto(p) { return "p/" + numeroComZeros(p.numero) + "-" + p.slug + "/"; }

  function dataBR(iso) {
    if (!iso) return "";
    var partes = iso.slice(0, 10).split("-");
    return partes[2] + "/" + partes[1] + "/" + partes[0];
  }
  function reais(valor) { return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
  function numeroBR(v, casas) { return v.toLocaleString("pt-BR", { minimumFractionDigits: casas || 0, maximumFractionDigits: casas || 0 }); }

  /* Distância de edição limitada a 1: basta saber se cabe um erro. */
  function umErro(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, erros = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++erros > 1) return false;
      if (a.length > b.length) i++;
      else if (a.length < b.length) j++;
      else { i++; j++; }
    }
    return erros + (a.length - i) + (b.length - j) <= 1;
  }

  /* Tudo o que a busca enxerga: nome, marca, modelo, resumo, categoria, recursos,
     especificações e variações. */
  /* Departamento principal e os extras em que o produto também se encaixa
     (pedido do César em 21/11/2026: aspirador também aparece em Limpeza). */
  function paresDe(p) {
    return [[p.categoria, p.subcategoria]].concat(p.outras_categorias || []);
  }
  function unicos(lista) {
    return lista.filter(function (v, i) { return lista.indexOf(v) === i; });
  }
  function catsDe(p) { return unicos(paresDe(p).map(function (x) { return x[0]; })); }
  function subsDe(p, cat) {
    return unicos(paresDe(p).filter(function (x) { return !cat || x[0] === cat; })
      .map(function (x) { return cat ? x[1] : x[0] + "/" + x[1]; }));
  }
  function estaEm(p, cat, sub) {
    return paresDe(p).some(function (x) { return x[0] === cat && (!sub || x[1] === sub); });
  }

  function palavrasDo(p) {
    if (p._palavras) return p._palavras;
    var partes = [p.nome, p.marca, p.modelo, (p.modelo || "").replace(/[^A-Za-z0-9]/g, ""), p.resumo,
      (p.recursos || []).join(" ")];
    paresDe(p).forEach(function (x) {
      var cat = dados.categorias[x[0]] || { nome: "", sub: {} };
      partes.push(cat.nome, cat.sub[x[1]] || "");
    });
    (p.especificacoes || []).forEach(function (par) { partes.push(par[0], par[1]); });
    (p.variacoes || []).forEach(function (v) { partes.push(v[0], v[1].join(" ")); });
    p._palavras = palavrasDe(partes.join(" "));
    return p._palavras;
  }

  function casaTermo(t, palavras) {
    return palavras.some(function (w) {
      if (w.indexOf(t) === 0) return true;
      if (/\d/.test(t)) return false;           // número e medida têm de bater certo
      return t.length >= 4 && (umErro(t, w) || umErro(t, w.slice(0, t.length + 1)));
    });
  }

  /* Plural simples: "ventiladores" acha "ventilador", "pás" acha "pá". */
  function variantes(t) {
    var v = [t];
    if (/[a-z]{4,}es$/.test(t)) v.push(t.slice(0, -2));
    if (/[a-z]{3,}s$/.test(t)) v.push(t.slice(0, -1));
    return v;
  }

  function casaBusca(p, termos) {
    var palavras = palavrasDo(p);
    return termos.every(function (t) {
      return variantes(t).some(function (x) { return casaTermo(x, palavras); });
    });
  }

  function valoresDaFaceta(p, nome) {
    if (nome === "Loja") return [dados.lojas[p.loja].rotulo];
    return (p.facetas && p.facetas[nome]) || [];
  }

  /* A busca digitada vale para tudo. O nº da descoberta sozinho acha só ela. */
  function casaQ(p) {
    var q = estado.q.trim();
    if (!q) return true;
    if (/^\d+$/.test(q)) {
      var n = parseInt(q, 10);
      if (dados.produtos.some(function (o) { return o.numero === n; })) return p.numero === n;
      return casaBusca(p, [q]);
    }
    return casaBusca(p, palavrasDe(q));
  }

  /* Cada filtro é testado à parte. "sem" solta um grupo, para que esse grupo conte
     os produtos como se ele não estivesse marcado, como no Mercado Livre e na Magalu. */
  var desejosAgora = [];
  function passa(p, sem) {
    if (!casaQ(p)) return false;
    if (sem !== "cat" && estado.cat && !estaEm(p, estado.cat, sem === "sub" ? "" : estado.sub)) return false;
    if (sem !== "preco" && (estado.pmin !== null || estado.pmax !== null)) {
      if (!p.preco) return false;
      if (estado.pmin !== null && p.preco.valor < estado.pmin) return false;
      if (estado.pmax !== null && p.preco.valor > estado.pmax) return false;
    }
    if (sem !== "nota" && estado.nota && !(p.avaliacao && p.avaliacao.nota >= estado.nota)) return false;
    if (sem !== "desejos" && estado.desejos && desejosAgora.indexOf(p.numero) === -1) return false;
    return Object.keys(estado.f).every(function (nome) {
      if (nome === sem || !estado.f[nome].length) return true;
      var v = valoresDaFaceta(p, nome);
      return estado.f[nome].some(function (x) { return v.indexOf(x) !== -1; });
    });
  }

  function filtrar(sem) {
    desejosAgora = lerDesejos();
    return dados.produtos.filter(function (p) { return passa(p, sem); });
  }

  function valorDaOrdem(p, ordem) {
    if (ordem === "menor-preco" || ordem === "maior-preco") return p.preco ? p.preco.valor : null;
    if (ordem === "avaliados") return p.avaliacao ? p.avaliacao.nota : null;
    if (ordem === "avaliacoes") return p.avaliacao ? p.avaliacao.total : null;
    return null;
  }

  function ordenar(lista) {
    var ordem = estado.ordem;
    return lista.sort(function (a, b) {
      if (ordem !== "recentes") {
        var va = valorDaOrdem(a, ordem), vb = valorDaOrdem(b, ordem);
        if (va === null && vb !== null) return 1;
        if (vb === null && va !== null) return -1;
        if (va !== null && vb !== null && va !== vb) return ordem === "menor-preco" ? va - vb : vb - va;
      }
      var ea = a.entrada || "", eb = b.entrada || "";
      if (ea !== eb) return ea < eb ? 1 : -1;
      return b.numero - a.numero;
    });
  }

  function opcao(valor, texto) {
    var o = document.createElement("option");
    o.value = valor;
    o.textContent = texto;
    return o;
  }

  function montarBuscaCat() {
    Object.keys(dados.categorias).forEach(function (id) {
      el.buscaCat.appendChild(opcao(id, dados.categorias[id].nome));
    });
    el.buscaCat.value = estado.cat;
  }

  function ordensDisponiveis() {
    return ORDENS.filter(function (o) {
      if (!o.precisa) return true;
      return dados.produtos.some(function (p) { return o.precisa === "preco" ? !!p.preco : !!p.avaliacao; });
    });
  }

  function montarOrdens() {
    var disponiveis = ordensDisponiveis();
    if (!disponiveis.some(function (o) { return o.id === estado.ordem; })) estado.ordem = "recentes";
    el.ordem.replaceChildren.apply(el.ordem, disponiveis.map(function (o) { return opcao(o.id, o.nome); }));
    el.ordem.value = estado.ordem;
  }

  function pilula(texto, ativa, aoClicar) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "pilula";
    b.textContent = texto;
    b.setAttribute("aria-pressed", ativa ? "true" : "false");
    b.addEventListener("click", aoClicar);
    return b;
  }

  // Ícones dos departamentos (pedido do César em 09/12/2026): vetores de traço, todos do mesmo
  // tamanho e da mesma grossura, na cor do texto do botão. [SUPERADO em 09/12/2026: eram os
  // emojis coloridos do campo "icone" de categorias.json, que agora só servem de reserva.]
  // Desenhos do Lucide 0.475.0 (https://lucide.dev), licença ISC:
  // Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
  // All other copyright (c) for Lucide are held by Lucide Contributors 2022.
  // Permission to use, copy, modify, and/or distribute this software for any purpose with or
  // without fee is hereby granted, provided that the above copyright notice and this permission
  // notice appear in all copies. THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL
  // WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
  // AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR
  // CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
  // WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN
  // CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
  // A chave é o id da categoria; "tudo" é o primeiro botão. O nome do desenho no Lucide vai ao lado.
  var ICONES = {
    "tudo": '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>', // layout-grid
    "ar-e-ventilacao": '<path d="M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618l1.45-5.412Z"/><path d="M12 12v.01"/>', // fan
    "eletronicos": '<rect width="20" height="15" x="2" y="7" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/>', // tv
    "celulares": '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>', // smartphone
    "informatica": '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>', // laptop
    "games": '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>', // gamepad-2
    "eletrodomesticos": '<path d="M3 6h3"/><path d="M17 6h.01"/><rect width="18" height="20" x="3" y="2" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5"/>', // washing-machine
    "casa-e-cozinha": '<path d="M2 12h20"/><path d="M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8"/><path d="m4 8 16-4"/><path d="m8.86 6.78-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.48a2 2 0 0 1 2.43 1.46l.45 1.8"/>', // cooking-pot
    "casa": '<path d="M8 2h8l4 10H4L8 2Z"/><path d="M12 12v6"/><path d="M8 22v-2c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v2H8Z"/>', // lamp
    "cama-mesa-banho": '<path d="M10 4 8 6"/><path d="M17 19v2"/><path d="M2 12h20"/><path d="M7 19v2"/><path d="M9 5 7.621 3.621A2.121 2.121 0 0 0 4 5v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>', // bath
    "moveis": '<path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3"/><path d="M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z"/><path d="M4 18v2"/><path d="M20 18v2"/><path d="M12 4v9"/>', // sofa
    "ferramentas": '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>', // wrench
    "beleza": '<path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/>', // brush
    "saude": '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>', // heart-pulse
    "esportes": '<path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z"/><path d="m21.5 21.5-1.4-1.4"/><path d="M3.9 3.9 2.5 2.5"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z"/>', // dumbbell
    "moda": '<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>', // shirt
    "relogios-joias": '<circle cx="12" cy="12" r="6"/><polyline points="12 10 12 12 13 13"/><path d="m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05"/><path d="m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05"/>', // watch
    "livros": '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>', // book-open
    "bebes": '<path d="M9 12h.01"/><path d="M15 12h.01"/><path d="M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5"/><path d="M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1"/>', // baby
    "brinquedos": '<rect width="18" height="12" x="3" y="8" rx="1"/><path d="M10 8V5c0-.6-.4-1-1-1H6a1 1 0 0 0-1 1v3"/><path d="M19 8V5c0-.6-.4-1-1-1h-3a1 1 0 0 0-1 1v3"/>', // toy-brick
    "pet": '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>', // paw-print
    "automotivo": '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>', // car
    "papelaria": '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>', // pencil
    "mercado": '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>', // shopping-cart
    "instrumentos": '<path d="m11.9 12.1 4.514-4.514"/><path d="M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4z"/><path d="m6 16 2 2"/><path d="M8.2 9.9C8.7 8.8 9.8 8 11 8c2.8 0 5 2.2 5 5 0 1.2-.8 2.3-1.9 2.8l-.9.4A2 2 0 0 0 12 18a4 4 0 0 1-4 4c-3.3 0-6-2.7-6-6a4 4 0 0 1 4-4 2 2 0 0 0 1.8-1.2z"/><circle cx="11.5" cy="12.5" r=".5" fill="currentColor"/>', // guitar
  };

  function departamento(id, icone, nome, n, ativa, aoClicar) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "departamento" + (n ? "" : " vazio");
    b.setAttribute("aria-pressed", ativa ? "true" : "false");
    b.setAttribute("aria-label", nome + (n ? " (" + n + ")" : " (em breve)"));
    var i = document.createElement("span"); i.className = "departamento-icone"; i.setAttribute("aria-hidden", "true");
    // Sem desenho no mapa, vale o emoji da categoria (categorias.json), para nunca ficar vazio.
    if (ICONES[id]) i.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="display:block">' + ICONES[id] + "</svg>";
    else i.textContent = icone || "•";
    var t = document.createElement("span"); t.className = "departamento-nome"; t.textContent = nome;
    b.append(i, t);
    b.addEventListener("click", aoClicar);
    return b;
  }

  // Setas nos cantos da faixa de departamentos (pedido do César em 21/11/2026):
  // cada clique anda quase uma tela para o lado; a seta some quando chega na ponta.
  var setas = (function () {
    var caixa = document.createElement("div");
    caixa.className = "departamentos-caixa";
    el.cats.parentNode.insertBefore(caixa, el.cats);
    caixa.appendChild(el.cats);
    function seta(lado, rotulo, simbolo) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "departamentos-seta " + lado;
      b.setAttribute("aria-label", rotulo);
      b.title = rotulo;
      b.textContent = simbolo;
      b.addEventListener("click", function () {
        var passo = Math.max(el.cats.clientWidth * 0.8, 120);
        el.cats.scrollBy({ left: lado === "esquerda" ? -passo : passo, behavior: "smooth" });
      });
      caixa.appendChild(b);
      return b;
    }
    var esq = seta("esquerda", "Ver departamentos anteriores", "‹");
    var dir = seta("direita", "Ver mais departamentos", "›");
    function atualizar() {
      var fim = el.cats.scrollWidth - el.cats.clientWidth;
      esq.hidden = el.cats.scrollLeft <= 2;
      dir.hidden = el.cats.scrollLeft >= fim - 2;
    }
    el.cats.addEventListener("scroll", atualizar, { passive: true });
    window.addEventListener("resize", atualizar);
    return atualizar;
  })();

  function looksDe(cat) {
    return (dados.looks || []).filter(function (l) { return l.categoria === cat; }).length;
  }

  function montarPilulas(porCategoria) {
    var nCat = contarPor(dados.produtos, catsDe);
    el.cats.replaceChildren(departamento("tudo", "✨", "Tudo", dados.produtos.length, !estado.cat, function () { mudar({ cat: "", sub: "" }); }));
    // Todos os departamentos aparecem, como na Amazon; os vazios ficam apagados até ganhar a primeira descoberta.
    Object.keys(dados.categorias).forEach(function (id) {
      var c = dados.categorias[id];
      el.cats.appendChild(departamento(id, c.icone, c.nome, (nCat[id] || 0) + looksDe(id), estado.cat === id,
        function () { mudar({ cat: id, sub: "" }); }));
    });
    setas();
    el.subs.replaceChildren();
    el.subs.hidden = !estado.cat;
    if (!estado.cat) return;
    var subs = dados.categorias[estado.cat].sub;
    var nSub = contarPor(porCategoria, function (p) { return subsDe(p, estado.cat); });
    el.subs.appendChild(pilula("Toda a categoria", !estado.sub, function () { mudar({ sub: "" }); }));
    Object.keys(subs).forEach(function (id) {
      if (!nSub[id]) return;
      el.subs.appendChild(pilula(subs[id] + " (" + nSub[id] + ")", estado.sub === id,
        function () { mudar({ sub: id }); }));
    });
  }

  function grupo(titulo) {
    var g = document.createElement("fieldset");
    g.className = "faceta";
    var l = document.createElement("legend");
    l.textContent = titulo;
    g.appendChild(l);
    return g;
  }

  function chip(texto, n, ativa, aoClicar) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.setAttribute("aria-pressed", ativa ? "true" : "false");
    b.textContent = texto;
    if (n !== null && n !== undefined) {
      var s = document.createElement("span");
      s.className = "chip-qtd";
      s.textContent = " (" + n + ")";
      b.appendChild(s);
    }
    b.addEventListener("click", aoClicar);
    return b;
  }

  /* Grupo de opções em botões, como na Magalu. Passou de 10, o resto fica atrás de
     "Mostrar todos". */
  var LIMITE = 10;
  function grupoDeChips(titulo, itens) {
    var g = grupo(titulo);
    var caixaChips = document.createElement("div");
    caixaChips.className = "chips";
    itens.forEach(function (it, i) {
      var c = chip(it.texto, it.n, it.ativa, it.clicar);
      if (i >= LIMITE && !it.ativa) c.hidden = true;
      caixaChips.appendChild(c);
    });
    g.appendChild(caixaChips);
    if (itens.length > LIMITE) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "ver-mais";
      b.textContent = "Mostrar todos ▾";
      b.addEventListener("click", function () {
        var abrir = b.textContent.indexOf("todos") !== -1;
        caixaChips.querySelectorAll(".chip").forEach(function (c, k) {
          if (k >= LIMITE && c.getAttribute("aria-pressed") !== "true") c.hidden = !abrir;
        });
        b.textContent = abrir ? "Mostrar menos ▴" : "Mostrar todos ▾";
      });
      g.appendChild(b);
    }
    return g;
  }

  function contarPor(lista, valoresDe) {
    var c = {};
    lista.forEach(function (p) { valoresDe(p).forEach(function (v) { c[v] = (c[v] || 0) + 1; }); });
    return c;
  }

  function precoCurto(v) { return "R$ " + numeroBR(v); }

  var FAIXAS = [[null, 100], [100, 200], [200, 500], [500, 1000], [1000, 3000], [3000, 5000], [5000, null]];
  function nomeDaFaixa(min, max) {
    if (min === null) return "Até " + precoCurto(max);
    if (max === null) return "Acima de " + precoCurto(min);
    return precoCurto(min) + " a " + precoCurto(max);
  }

  function lerValor(texto) {
    var limpo = String(texto || "").replace(/[^\d,]/g, "").replace(",", ".");
    return limpo ? parseFloat(limpo) : null;
  }

  function grupoDePreco() {
    var base = filtrar("preco").filter(function (p) { return p.preco; });
    var g = grupo("Preço");
    var caixaChips = document.createElement("div");
    caixaChips.className = "chips";
    FAIXAS.forEach(function (fx) {
      var n = base.filter(function (p) {
        var v = p.preco.valor;
        return (fx[0] === null || v >= fx[0]) && (fx[1] === null || v <= fx[1]);
      }).length;
      var ativa = estado.pmin === fx[0] && estado.pmax === fx[1];
      if (!n && !ativa) return;
      caixaChips.appendChild(chip(nomeDaFaixa(fx[0], fx[1]), n, ativa, function () {
        mudar(ativa ? { pmin: null, pmax: null } : { pmin: fx[0], pmax: fx[1] });
      }));
    });
    g.appendChild(caixaChips);

    var form = document.createElement("form");
    form.className = "preco-livre";
    var min = document.createElement("input");
    var max = document.createElement("input");
    [[min, "Valor mínimo", estado.pmin], [max, "Valor máximo", estado.pmax]].forEach(function (x) {
      x[0].type = "text";
      x[0].inputMode = "decimal";
      x[0].placeholder = x[1];
      x[0].setAttribute("aria-label", x[1] + " em reais");
      if (x[2] !== null) x[0].value = numeroBR(x[2]);
    });
    var ir = document.createElement("button");
    ir.type = "submit";
    ir.className = "chip";
    ir.textContent = "Aplicar";
    form.append(min, max, ir);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var a = lerValor(min.value), b = lerValor(max.value);
      if (a !== null && b !== null && a > b) { var t = a; a = b; b = t; }
      mudar({ pmin: a, pmax: b });
    });
    g.appendChild(form);
    return g;
  }

  /* Lista do que está marcado, com um "×" em cada, como em "Filtros aplicados"
     do Mercado Livre. */
  function filtrosAplicados() {
    var itens = [];
    if (estado.cat) itens.push({ texto: dados.categorias[estado.cat].nome, tirar: { cat: "", sub: "" } });
    if (estado.sub && estado.cat) itens.push({ texto: dados.categorias[estado.cat].sub[estado.sub], tirar: { sub: "" } });
    Object.keys(estado.f).forEach(function (nome) {
      estado.f[nome].forEach(function (v) {
        var f = Object.assign({}, estado.f);
        var resto = f[nome].filter(function (x) { return x !== v; });
        if (resto.length) f[nome] = resto; else delete f[nome];
        itens.push({ texto: v, tirar: { f: f } });
      });
    });
    if (estado.pmin !== null || estado.pmax !== null) {
      itens.push({ texto: nomeDaFaixa(estado.pmin, estado.pmax), tirar: { pmin: null, pmax: null } });
    }
    if (estado.nota) itens.push({ texto: estado.nota + " ★ ou mais", tirar: { nota: 0 } });
    if (estado.desejos) itens.push({ texto: "♥ Lista de desejos", tirar: { desejos: false } });
    return itens;
  }

  function desenharAplicados(destino, comTitulo) {
    var itens = filtrosAplicados();
    destino.replaceChildren();
    destino.hidden = !itens.length;
    if (!itens.length) return 0;
    if (comTitulo) {
      var t = document.createElement("p");
      t.className = "aplicados-titulo";
      t.textContent = "Filtros aplicados";
      destino.appendChild(t);
    }
    var caixaChips = document.createElement("div");
    caixaChips.className = "chips";
    itens.forEach(function (it) {
      var c = chip(it.texto + " ×", null, true, function () { mudar(it.tirar); });
      c.setAttribute("aria-label", "Tirar o filtro " + it.texto);
      caixaChips.appendChild(c);
    });
    var limpar = document.createElement("button");
    limpar.type = "button";
    limpar.className = "ver-mais";
    limpar.textContent = "Limpar filtros";
    limpar.addEventListener("click", function () {
      mudar({ cat: "", sub: "", f: {}, pmin: null, pmax: null, nota: 0, desejos: false });
    });
    caixaChips.appendChild(limpar);
    destino.appendChild(caixaChips);
    return itens.length;
  }

  /* Coluna de filtros no modelo da Magalu e do Mercado Livre: filtros aplicados,
     ordenar, categoria, tipo de produto, marca, preço, avaliação, loja e as
     características de cada produto. Cada opção mostra quantos produtos tem. */
  function montarFacetas() {
    el.facetas.replaceChildren();

    var topo = document.createElement("div");
    topo.className = "aplicados";
    var nAplicados = desenharAplicados(topo, true);
    if (nAplicados) el.facetas.appendChild(topo);
    desenharAplicados(el.aplicados, false);
    el.resumoFiltros.textContent = nAplicados ? "Buscar, categorias e filtros (" + nAplicados + ")" : "Buscar, categorias e filtros";

    el.facetas.appendChild(grupoDeChips("Ordenar", ordensDisponiveis().map(function (o) {
      return { texto: o.nome, ativa: estado.ordem === o.id, clicar: function () { mudar({ ordem: o.id }); } };
    })));

    var nCat = contarPor(filtrar("cat"), catsDe);
    var cats = Object.keys(dados.categorias).filter(function (id) { return nCat[id] || estado.cat === id; });
    if (cats.length) {
      el.facetas.appendChild(grupoDeChips("Categoria", cats.map(function (id) {
        var ativa = estado.cat === id;
        return { texto: dados.categorias[id].nome, n: nCat[id] || 0, ativa: ativa,
          clicar: function () { mudar({ cat: ativa ? "" : id, sub: "" }); } };
      })));
    }

    var nSub = contarPor(filtrar("sub"), function (p) {
      return subsDe(p, estado.cat).map(function (v) { return estado.cat ? estado.cat + "/" + v : v; });
    });
    var subs = Object.keys(nSub);
    if (subs.length) {
      el.facetas.appendChild(grupoDeChips("Tipo de produto", subs.map(function (chave) {
        var par = chave.split("/");
        var ativa = estado.cat === par[0] && estado.sub === par[1];
        return { texto: dados.categorias[par[0]].sub[par[1]] || par[1], n: nSub[chave], ativa: ativa,
          clicar: function () { mudar(ativa ? { sub: "" } : { cat: par[0], sub: par[1] }); } };
      }).sort(function (a, b) { return a.texto.localeCompare(b.texto, "pt-BR"); })));
    }

    var nomes = ["Marca"];
    dados.produtos.forEach(function (p) {
      Object.keys(p.facetas || {}).forEach(function (k) { if (nomes.indexOf(k) === -1) nomes.push(k); });
    });

    function grupoDaFaceta(nome) {
      var contagem = contarPor(filtrar(nome), function (p) { return valoresDaFaceta(p, nome); });
      var marcados = estado.f[nome] || [];
      marcados.forEach(function (v) { if (!(v in contagem)) contagem[v] = 0; });
      var valores = Object.keys(contagem).sort(function (a, b) { return a.localeCompare(b, "pt-BR", { numeric: true }); });
      if (!valores.length) return;
      el.facetas.appendChild(grupoDeChips(nome, valores.map(function (v) {
        var ativa = marcados.indexOf(v) !== -1;
        return { texto: v, n: contagem[v], ativa: ativa, clicar: function () {
          var lista = marcados.filter(function (x) { return x !== v; });
          if (!ativa) lista.push(v);
          var f = Object.assign({}, estado.f);
          if (lista.length) f[nome] = lista; else delete f[nome];
          mudar({ f: f });
        } };
      })));
    }

    grupoDaFaceta("Marca");
    if (dados.produtos.some(function (p) { return p.preco; })) el.facetas.appendChild(grupoDePreco());

    var baseNota = filtrar("nota");
    if (baseNota.some(function (p) { return p.avaliacao; })) {
      el.facetas.appendChild(grupoDeChips("Avaliação", [4, 3, 2, 1].map(function (n) {
        var ativa = estado.nota === n;
        return { texto: n + " ★ ou mais", n: baseNota.filter(function (p) { return p.avaliacao && p.avaliacao.nota >= n; }).length,
          ativa: ativa, clicar: function () { mudar({ nota: ativa ? 0 : n }); } };
      })));
    }

    grupoDaFaceta("Loja");
    nomes.slice(1).forEach(grupoDaFaceta);

    var desejos = lerDesejos();
    if (desejos.length) {
      el.facetas.appendChild(grupoDeChips("Sua lista", [{ texto: "♥ Só a lista de desejos", n: desejos.length,
        ativa: estado.desejos, clicar: function () { mudar({ desejos: !estado.desejos }); } }]));
    }
  }

  function estrelas(nota) {
    var s = document.createElement("span");
    s.className = "estrelas";
    s.setAttribute("role", "img");
    s.setAttribute("aria-label", numeroBR(nota, 1) + " de 5 estrelas");
    var dentro = document.createElement("span");
    dentro.style.width = Math.round(nota / 5 * 100) + "%";
    s.appendChild(dentro);
    return s;
  }

  /* Cartão do protótipo aprovado (20/12/2026): sem caixa, foto grande, selo
     "Escolha Find It" só com nota >= 4,8 e 10 mil+ avaliações, coração da lista
     de desejos, categoria, nome, avaliação, preço com data e botão "Ver preço".
     A descrição continua nos dados (e na busca), só não aparece no cartão. */
  function coracaoDoCartao(numero, nome) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "proto-coracao-card";
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';
    function pintar() {
      var dentro = lerDesejos().indexOf(numero) !== -1;
      b.setAttribute("aria-pressed", dentro ? "true" : "false");
      b.setAttribute("aria-label", (dentro ? "Remover dos favoritos: " : "Salvar nos favoritos: ") + nome);
    }
    b.addEventListener("click", function () {
      var lista = lerDesejos();
      var i = lista.indexOf(numero);
      if (i === -1) lista.push(numero); else lista.splice(i, 1);
      try { localStorage.setItem(CHAVE_DESEJOS, JSON.stringify(lista)); } catch (e) {}
      pintar();
    });
    pintar();
    return b;
  }

  function cartao(p) {
    var loja = dados.lojas[p.loja];
    var li = document.createElement("li");
    li.className = "cartao-produto";

    var linkFoto = document.createElement("a");
    linkFoto.href = enderecoDoProduto(p);
    linkFoto.className = "foto";
    linkFoto.tabIndex = -1;
    linkFoto.setAttribute("aria-hidden", "true");
    if (p.foto) {
      var img = document.createElement("img");
      img.src = p.foto;
      img.alt = "";
      img.loading = "lazy";
      img.width = 400;
      img.height = 400;
      linkFoto.appendChild(img);
    }
    li.appendChild(linkFoto);

    if (p.avaliacao && p.avaliacao.nota >= 4.8 && p.avaliacao.total >= 10000) {
      var selo = document.createElement("span");
      selo.className = "proto-selo";
      selo.textContent = "Escolha Find It";
      li.appendChild(selo);
    }
    li.appendChild(coracaoDoCartao(p.numero, p.nome));

    var corpo = document.createElement("div");
    corpo.className = "corpo";

    var categoria = dados.categorias[p.categoria];
    var eyebrow = document.createElement("p");
    eyebrow.className = "proto-eyebrow-card";
    eyebrow.textContent = (categoria ? categoria.nome : "") +
      " · nº " + numeroComZeros(p.numero);
    corpo.appendChild(eyebrow);

    var h2 = document.createElement("h2");
    var linkNome = document.createElement("a");
    linkNome.href = enderecoDoProduto(p);
    linkNome.textContent = p.nome;
    h2.appendChild(linkNome);
    corpo.appendChild(h2);

    if (p.avaliacao) {
      var nota = document.createElement("p");
      nota.className = "nota-linha";
      var estrela = document.createElement("span");
      estrela.className = "proto-estrela";
      estrela.setAttribute("aria-hidden", "true");
      estrela.textContent = "★";
      nota.appendChild(estrela);
      var forte = document.createElement("strong");
      forte.textContent = numeroBR(p.avaliacao.nota, 1);
      nota.appendChild(forte);
      var qtd = document.createElement("span");
      qtd.textContent = "(" + numeroBR(p.avaliacao.total) + " avaliações)";
      nota.appendChild(qtd);
      corpo.appendChild(nota);
    }

    if (p.preco) {
      var preco = document.createElement("p");
      preco.className = "preco-cartao";
      var valor = document.createElement("strong");
      var valorLink = document.createElement("a");
      valorLink.href = p.links[0].url;
      valorLink.target = "_blank";
      valorLink.rel = "sponsored noopener";
      valorLink.textContent = reais(p.preco.valor);
      valor.appendChild(valorLink);
      preco.appendChild(valor);
      var quando = document.createElement("span");
      quando.textContent = loja.rotulo + " · preço conferido em " + dataBR(p.preco.data);
      preco.appendChild(quando);
      corpo.appendChild(preco);
    } else {
      var info = document.createElement("p");
      info.className = "info";
      info.textContent = loja.rotulo;
      corpo.appendChild(info);
    }

    var botao = document.createElement("a");
    botao.className = "botao-loja";
    botao.href = p.links[0].url;
    botao.target = "_blank";
    botao.rel = "sponsored noopener";
    botao.textContent = p.preco ? "Ver preço" : "Ver na loja";
    botao.setAttribute("aria-label", botao.textContent + ": " + p.nome + " na " + loja.rotulo + " (abre outro site)");
    corpo.appendChild(botao);

    li.appendChild(corpo);
    return li;
  }

  // Cartão "Looks" dentro da categoria (César, 16/12/2026; substitui a pílula "Looks (N)" de 09/12):
  // aparece como o primeiro cartão da grade em "Toda a categoria", sem busca digitada; abre a lista em looks/.
  function cartaoPastaDeLooks(cat) {
    var looks = (dados.looks || []).filter(function (l) { return l.categoria === cat; });
    var li = document.createElement("li");
    li.className = "cartao-produto cartao-look cartao-pasta";
    var foto = looks[0] && looks[0].foto;
    if (foto) {
      var linkFoto = document.createElement("a");
      linkFoto.href = "looks/";
      linkFoto.className = "foto";
      linkFoto.tabIndex = -1;
      linkFoto.setAttribute("aria-hidden", "true");
      var img = document.createElement("img");
      img.src = foto;
      img.alt = "";
      img.loading = "lazy";
      img.width = 400;
      img.height = 533;
      linkFoto.appendChild(img);
      li.appendChild(linkFoto);
    }
    var corpo = document.createElement("div");
    corpo.className = "corpo";
    var eyebrow = document.createElement("p");
    eyebrow.className = "proto-eyebrow-card";
    eyebrow.textContent = "Moda · Curadoria Find It";
    corpo.appendChild(eyebrow);
    // Sem etiqueta "Pasta" e sem desenho de pasta (César, 16/12/2026): só o ícone de roupa de Moda e "Looks".
    var h2 = document.createElement("h2");
    var linkNome = document.createElement("a");
    linkNome.href = "looks/";
    linkNome.className = "titulo-com-icone";
    var icone = document.createElement("span");
    icone.setAttribute("aria-hidden", "true");
    icone.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="display:block">' + ICONES.moda + "</svg>";
    linkNome.appendChild(icone);
    linkNome.appendChild(document.createTextNode("Looks"));
    h2.appendChild(linkNome);
    corpo.appendChild(h2);
    var info = document.createElement("p");
    info.className = "info";
    info.textContent = (looks.length === 1 ? "1 look montado" : looks.length + " looks montados") + " com peças da C&A";
    corpo.appendChild(info);
    var botao = document.createElement("a");
    botao.className = "botao-loja";
    botao.href = "looks/";
    botao.textContent = "Ver os looks";
    corpo.appendChild(botao);
    li.appendChild(corpo);
    return li;
  }

  function desenhar() {
    /* Home limpa (protótipo): sem categoria/busca/filtro, a grade ocupa a
       largura toda e o painel de filtros some; filtrando, ele volta. */
    var limpa = !estado.q.trim() && !estado.cat && !estado.sub &&
      estado.ordem === "recentes" && !estado.nota && !estado.desejos &&
      estado.pmin === null && estado.pmax === null &&
      Object.keys(estado.f).every(function (k) { return !estado.f[k].length; });
    document.body.classList.toggle("proto-limpa", limpa);
    var soOrdem = !estado.q.trim() && !estado.cat && !estado.sub && !estado.nota && !estado.desejos && estado.pmin === null && estado.pmax === null && Object.keys(estado.f).every(function (k) { return !estado.f[k].length; });
    try { parent.postMessage({ protoFiltrando: !limpa && !soOrdem }, "*"); } catch (e) {}
    montarPilulas(dados.produtos.filter(function (p) { return estaEm(p, estado.cat, ""); }));
    montarOrdens();
    montarFacetas();
    var r = { lista: ordenar(filtrar()) };

    var total = r.lista.length;
    el.grade.replaceChildren.apply(el.grade, r.lista.map(cartao));
    var comPasta = !!(estado.cat && !estado.sub && !estado.q.trim() && !estado.desejos && looksDe(estado.cat));
    if (comPasta) el.grade.insertBefore(cartaoPastaDeLooks(estado.cat), el.grade.firstChild);
    var texto = total === 1 ? "1 resultado" : total + " resultados";
    if (estado.q.trim()) texto += " para “" + estado.q.trim() + "”";
    if (comPasta && !total) texto = looksDe(estado.cat) === 1 ? "1 look" : looksDe(estado.cat) + " looks";
    el.contagem.textContent = texto;
    el.vazio.hidden = total > 0 || comPasta;
    if (!total) el.vazio.textContent = (estado.cat && !estado.q.trim() && !contarPor(dados.produtos, catsDe)[estado.cat])
      ? "Ainda não temos descobertas em " + dados.categorias[estado.cat].nome + ". Em breve."
      : "Nenhuma descoberta com essa busca. Tente outra palavra ou digite o nº da descoberta que aparece no vídeo.";
    el._lista = r.lista;
  }

  function salvarNoEndereco() {
    var params = new URLSearchParams();
    ["q", "cat", "sub"].forEach(function (k) { if (estado[k]) params.set(k, estado[k]); });
    if (estado.ordem !== "recentes") params.set("ordem", estado.ordem);
    if (estado.nota) params.set("nota", estado.nota);
    if (estado.desejos) params.set("desejos", "1");
    if (estado.pmin !== null) params.set("pmin", estado.pmin);
    if (estado.pmax !== null) params.set("pmax", estado.pmax);
    Object.keys(estado.f).forEach(function (nome) { params.set("f." + nome, estado.f[nome].join("|")); });
    var busca = params.toString();
    history.replaceState(null, "", busca ? "?" + busca : location.pathname);
  }

  function mudar(novo) {
    Object.keys(novo).forEach(function (k) { estado[k] = novo[k]; });
    if ("cat" in novo) el.buscaCat.value = estado.cat;
    salvarNoEndereco();
    desenhar();
    irPara(0);
  }

  /* Rolagem própria dos produtos (31/12/2026, pedido do César). No computador, dentro da home, a roda
     do mouse em cima dos produtos move só os produtos, do primeiro ao último, com os filtros parados;
     depois do último (ou do primeiro) a página segue. A coluna de filtros pode ser bem mais alta que a
     tela, por isso os produtos deslizam dentro da altura dela e nunca deixam a parte visível em branco:
     "desloc" é quanto já subiram, sempre entre os limites da parte da coluna que está na tela.
     A página de cima entrega a roda do mouse por window.finditRola. */
  var desloc = 0, resto = 0, quadroAnim = 0, colunaAltura = 0, conteudoAltura = 0, rolagemLigada = false;
  var CHAVE_ROLAGEM = "findit-rolagem";
  var comMouse = window.matchMedia("(min-width: 900px) and (hover: hover) and (pointer: fine)");

  /* Parte da coluna que aparece na tela, em medidas do quadro. */
  function visivel() {
    var r = parent.document.getElementById("quadroLista").getBoundingClientRect();
    var k = window.innerWidth / (r.width || 1);
    var topo = r.top * k + el.caixa.getBoundingClientRect().top;
    return { topo: topo, tela: parent.innerHeight * k, k: k };
  }

  function encaixar(v, y) {
    var acima = Math.min(colunaAltura, Math.max(0, -v.topo));
    var abaixo = Math.max(0, Math.min(colunaAltura, v.tela - v.topo));
    var minimo = -Math.min(acima, Math.max(0, colunaAltura - Math.min(conteudoAltura, colunaAltura)));
    if (conteudoAltura >= colunaAltura) minimo = -acima;
    var maximo = Math.max(minimo, conteudoAltura - abaixo);
    return Math.max(minimo, Math.min(maximo, y));
  }

  function mover(y) {
    if (Math.abs(y - desloc) < 0.01) return;
    desloc = y;
    el.rola.style.transform = y ? "translateY(" + (-Math.round(y * 100) / 100) + "px)" : "";
    var c = el.caixa.getBoundingClientRect(), v = visivel();
    el.rola.querySelectorAll('img[loading="lazy"]').forEach(function (img) {
      var t = img.getBoundingClientRect().top - c.top + v.topo;
      if (t > -1500 && t < v.tela + 1500) img.loading = "eager";
    });
  }

  function irPara(y) {
    resto = 0;
    if (rolagemLigada) mover(encaixar(visivel(), y)); else mover(0);
  }

  function animar() {
    var passo = Math.abs(resto) < 2 ? resto : resto * 0.25;
    var v = visivel();
    /* Só entra nos produtos quando a caixa já ocupa a tela; antes disso, a página anda. */
    var falta = passo > 0 ? v.topo - v.tela * 0.3 : v.tela * 0.7 - (v.topo + colunaAltura);
    var usado = 0;
    if (falta <= 0) {
      var y = encaixar(v, desloc + passo);
      if (passo > 0 ? y > desloc : y < desloc) { usado = y - desloc; mover(y); }
    }
    var sobra = passo - usado;
    if (Math.abs(sobra) > 0.01) {
      var px = (sobra > 0 ? Math.ceil : Math.floor)(sobra / v.k);
      var antes = parent.scrollY;
      parent.scrollBy({ top: px, behavior: "instant" });
      mover(encaixar(visivel(), desloc));
      if (parent.scrollY === antes) { resto = 0; quadroAnim = 0; return; }
      passo = usado + px * v.k;
    }
    resto = Math.abs(passo) >= Math.abs(resto) ? 0 : resto - passo;
    quadroAnim = resto ? requestAnimationFrame(animar) : 0;
  }

  function ligarRolagem() {
    if (window.parent === window) return;
    function medir() {
      rolagemLigada = comMouse.matches;
      document.body.classList.toggle("produtos-rolam", rolagemLigada);
      if (!rolagemLigada) { el.caixa.style.height = ""; irPara(0); return; }
      conteudoAltura = el.rola.offsetHeight;
      colunaAltura = Math.max(el.painel.offsetHeight, Math.min(conteudoAltura, Math.max(600, Math.round(visivel().tela * 0.85))));
      el.caixa.style.height = colunaAltura + "px";
      mover(encaixar(visivel(), desloc));
    }
    function aoRolarPagina() { if (rolagemLigada && !quadroAnim) mover(encaixar(visivel(), desloc)); }
    medir();
    var olho = new ResizeObserver(medir);
    olho.observe(el.painel);
    olho.observe(el.rola);
    window.addEventListener("resize", medir);
    parent.addEventListener("resize", medir);
    parent.addEventListener("scroll", aoRolarPagina, { passive: true });
    window.addEventListener("pagehide", function () {
      try { sessionStorage.setItem(CHAVE_ROLAGEM, JSON.stringify({ busca: location.search, y: desloc })); } catch (e) {}
      cancelAnimationFrame(quadroAnim);
      parent.removeEventListener("resize", medir);
      parent.removeEventListener("scroll", aoRolarPagina);
    });

    /* Devolve true quando o mouse está nos produtos (a roda é tratada aqui); false deixa a página rolar. */
    window.finditRola = function (x, y, e) {
      if (!rolagemLigada || e.ctrlKey || e.shiftKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return false;
      var c = el.caixa.getBoundingClientRect();
      if (x < c.left || x > c.right || y < c.top || y > c.bottom) return false;
      var passo = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? parent.innerHeight : 1);
      if (resto * passo < 0) resto = 0;
      resto += passo;
      if (!quadroAnim) quadroAnim = requestAnimationFrame(animar);
      return true;
    };

    /* Teclado: o produto que recebe o foco vem para a parte visível. */
    el.rola.addEventListener("focusin", function (e) {
      if (!rolagemLigada || !e.target.matches(":focus-visible")) return;
      var v = visivel(), c = el.caixa.getBoundingClientRect(), r = e.target.getBoundingClientRect();
      var t = r.top - c.top + v.topo, b = r.bottom - c.top + v.topo;
      if (t < 80) irPara(desloc + t - 80);
      else if (b > v.tela - 40) irPara(desloc + b - v.tela + 40);
    });

    /* Voltar do produto ou trocar o tema devolve ao mesmo ponto; entrar numa categoria começa do topo. */
    try {
      var g = JSON.parse(sessionStorage.getItem(CHAVE_ROLAGEM) || "null");
      if (g && g.busca === location.search) irPara(g.y);
    } catch (e) {}
  }

  function lerDoEndereco() {
    var params = new URLSearchParams(location.search);
    ["q", "cat", "sub", "ordem"].forEach(function (k) { if (params.get(k)) estado[k] = params.get(k); });
    estado.nota = parseInt(params.get("nota"), 10) || 0;
    estado.desejos = params.get("desejos") === "1";
    ["pmin", "pmax"].forEach(function (k) {
      var v = parseFloat(params.get(k));
      estado[k] = isNaN(v) ? null : v;
    });
    params.forEach(function (v, k) { if (k.indexOf("f.") === 0 && v) estado.f[k.slice(2)] = v.split("|"); });
    // Endereço antigo com ?loja= continua funcionando como filtro de loja.
    var lojaAntiga = params.get("loja");
    if (lojaAntiga && dados.lojas[lojaAntiga]) estado.f.Loja = [dados.lojas[lojaAntiga].rotulo];
    if (estado.cat && !dados.categorias[estado.cat]) { estado.cat = ""; estado.sub = ""; }
    el.campo.value = estado.q;
  }

  function ligarEventos() {
    el.campo.addEventListener("input", function () { mudar({ q: el.campo.value }); });
    el.buscaCat.addEventListener("change", function () { mudar({ cat: el.buscaCat.value, sub: "" }); });
    el.form.addEventListener("submit", function (e) {
      e.preventDefault();
      var lista = el._lista || [];
      if (/^\d+$/.test(estado.q.trim()) && lista.length === 1 && lista[0].numero === parseInt(estado.q, 10)) {
        location.href = enderecoDoProduto(lista[0]);
      }
    });
    el.ordem.addEventListener("change", function () { mudar({ ordem: el.ordem.value }); });
    // Filtros abertos no computador; no celular ficam fechados na gaveta.
    // Quando a janela passa para tamanho de computador, abre de novo: no computador o
    // título "Filtros" fica escondido e o painel fechado sumiria (visto em 20/11/2026).
    var telaGrande = window.matchMedia("(min-width: 900px)");
    if (telaGrande.matches) el.painel.open = true;
    var aoMudarTela = function (ev) { if (ev.matches) el.painel.open = true; };
    if (telaGrande.addEventListener) telaGrande.addEventListener("change", aoMudarTela);
    else if (telaGrande.addListener) telaGrande.addListener(aoMudarTela);
  }

  fetch("produtos.json")
    .then(function (r) { return r.json(); })
    .then(function (json) {
      dados = json;
      lerDoEndereco();
      montarBuscaCat();
      ligarEventos();
      desenhar();
      ligarRolagem();
    })
    .catch(function () {
      el.contagem.textContent = "Não foi possível carregar as descobertas. Recarregue a página.";
    });
})();
