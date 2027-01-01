/* Find It — ajustes do protótipo aprovado (20/12/2026).
   Roda em todas as páginas depois dos scripts originais e só muda apresentação:
   marca serifada, faixa fina, nomes das lojas como manda o LEIA-ME da vitrine, rodapé em colunas a partir dos
   links que já existiam, título dinâmico da grade na home, caixa "Por que
   escolhemos", barra de compra no celular e coração/selo nos cartões estáticos.
   Nenhum href de afiliado é alterado. */
(function () {
  "use strict";
  var CHAVE_DESEJOS = "findit-desejos";
  var FAIXA = 'Curadoria conferida à mão · preço verificado na loja parceira · ' +
    '<span class="proto-faixa-fim">você compra no site oficial da loja</span>';
  var LOGO = '<span class="proto-logo"><span class="proto-logo-nome">Find<em>It</em></span>' +
    '</span>';
  var CORACAO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';

  function textoDaLoja(a) {
    return /(^|\.)cea\.com\.br$/.test(a.hostname) ? "Ver na C&A" : "Ver na loja parceira";
  }
  function lerDesejos() {
    try { return JSON.parse(localStorage.getItem(CHAVE_DESEJOS) || "[]"); } catch (e) { return []; }
  }
  function gravarDesejos(lista) {
    try { localStorage.setItem(CHAVE_DESEJOS, JSON.stringify(lista)); } catch (e) {}
  }
  var emIframe = false;
  /* A home pode estar ela mesma dentro de um quadro (previa do claude.ai): ela nunca conta como "dentro". */
  try { emIframe = window.parent !== window && !document.getElementById("quadroLista"); } catch (e) { emIframe = true; }
  if (emIframe) document.body.classList.add("proto-em-iframe");

  /* Links externos (loja, fabricante, redes): link normal com target="_blank",
     igual ao site original, tambem dentro do quadro da lista (sem ponte). */

  /* Tema escuro das páginas internas: o tema-claro.css desligado. */
  function sincronizarTema() {
    var l = document.getElementById("tema-claro");
    if (l) document.documentElement.classList.toggle("proto-escuro", !!l.disabled);
  }
  sincronizarTema();
  var botaoTema = document.getElementById("botao-tema");
  if (botaoTema) botaoTema.addEventListener("click", function () { setTimeout(sincronizarTema, 0); });

  /* Faixa fina e marca serifada (na home já vêm no HTML; aqui é idempotente). */
  document.querySelectorAll(".faixa, .faixa-aviso").forEach(function (f) { f.innerHTML = FAIXA; });
  document.querySelectorAll(".marca").forEach(function (m) {
    if (!m.querySelector(".proto-logo")) m.innerHTML = LOGO;
  });
  /* Botão da busca com a palavra "Buscar". */
  document.querySelectorAll(".busca button").forEach(function (b) {
    if (b.textContent.trim() !== "Buscar") b.textContent = "Buscar";
  });
  if (window.innerWidth <= 640) {
    document.querySelectorAll(".busca input").forEach(function (i) {
      i.placeholder = "Buscar na Find It";
    });
  }

  /* Nomes visíveis das lojas, sem tocar nos hrefs. */
  function nomeDaLoja(href) {
    if (!href) return null;
    if (href.indexOf("magazinevoce.com.br") !== -1) return "Loja parceira 1";
    if (href.indexOf("cea.com.br") !== -1) return "C&A";
    if (href.indexOf("temu.to") !== -1 || href.indexOf("temu.com") !== -1) return "Temu";
    if (href.indexOf("s.shopee.com.br") !== -1) return "Loja parceira 2";
    return null;
  }
  document.querySelectorAll(".loja-topo").forEach(function (a) {
    var nome = nomeDaLoja(a.getAttribute("href"));
    if (nome) a.textContent = nome + " ↗";
  });

  /* Prefixo até a raiz do site, a partir do link da marca. */
  var marca = document.querySelector(".marca");
  var prefixo = marca ? (marca.getAttribute("href") || "./") : "./";

  /* Rodapé marinho em colunas, reaproveitando os links existentes. */
  function montarRodape() {
    var rodape = document.querySelector(".rodape");
    if (!rodape || rodape.classList.contains("proto-rodape")) return;
    var links = {};
    rodape.querySelectorAll("a[href]").forEach(function (a) {
      var href = a.getAttribute("href");
      var nome = nomeDaLoja(href);
      if (nome && !links[nome + "|" + href]) links[nome + "|" + href] = href;
      if (/instagram\.com/.test(href) && !links.Instagram) links.Instagram = href;
      if (/youtube\.com/.test(href) && !links.YouTube) links.YouTube = href;
      if (/tiktok\.com/.test(href) && !links.TikTok) links.TikTok = href;
      if (/facebook\.com/.test(href) && !links.Facebook) links.Facebook = href;
      if (/threads\.com/.test(href) && !links.Threads) links.Threads = href;
      if (/pinterest\.com/.test(href) && !links.Pinterest) links.Pinterest = href;
      if (/x\.com/.test(href) && !links.X) links.X = href;
    });
    var lojas = Object.keys(links).filter(function (k) { return k.indexOf("|") !== -1; })
      .map(function (k) { return { nome: k.split("|")[0], href: links[k] }; });
    var ordem = { "Loja parceira 1": 1, "C&A": 2, "Temu": 3, "Loja parceira 2": 4 };
    var notas = { "C&A": "a Find It é consultora Minha C&amp;A", "Temu": "link de afiliado da Find It",
      "Loja parceira 2": "link de afiliado da Find It" };
    lojas.sort(function (a, b) { return (ordem[a.nome] || 9) - (ordem[b.nome] || 9); });
    var redes = ["Instagram", "YouTube", "TikTok", "Facebook", "Threads", "Pinterest", "X"]
      .filter(function (n) { return links[n]; })
      .map(function (n) { return '<li><a target="_blank" rel="noopener" href="' + links[n] + '">' + n + "</a></li>"; }).join("");
    var lojasHtml = lojas.map(function (l) {
      return '<li><a target="_blank" rel="noopener" href="' + l.href + '">' + l.nome.replace("&", "&amp;") + " ↗</a>" +
        (notas[l.nome] ? "<small>" + notas[l.nome] + "</small>" : "") + "</li>";
    }).join("");
    rodape.classList.add("proto-rodape");
    rodape.innerHTML =
      '<div class="proto-rodape-dentro">' +
        "<div>" + LOGO +
          '<p class="proto-rodape-desc">A Find It pesquisa, compara e confere o preço à mão. ' +
          "Comprando pelos nossos links, você ajuda a Find It a crescer. A compra é sempre " +
          "feita no site oficial da loja.</p></div>" +
        "<div><h3>Comprar</h3><ul>" +
          '<li><a href="' + prefixo + '?cat=moda">Moda</a></li>' +
          '<li><a href="' + prefixo + 'looks/">Looks</a></li>' +
          '<li><a href="' + prefixo + '?cat=casa-e-cozinha">Casa e cozinha</a></li>' +
          '<li><a href="' + prefixo + '?cat=eletronicos">Eletrônicos</a></li>' +
          '<li><a href="' + prefixo + '?pmax=100">Achados até R$ 100</a></li>' +
        "</ul></div>" +
        "<div><h3>Lojas</h3><ul>" + lojasHtml + "</ul></div>" +
        "<div><h3>Redes</h3><ul>" + redes + "</ul></div>" +
        "<div><h3>Ajuda</h3><ul>" +
          '<li><a href="' + prefixo + '?desejos=1">Sua lista de desejos</a></li>' +
          '<li><a href="' + prefixo + 'privacidade.html">Privacidade e cookies</a></li>' +
          (links.Instagram
            ? '<li><a target="_blank" rel="noopener" href="' + links.Instagram + '">Fale com a gente: @find.it.brasil</a></li>' : "") +
        "</ul></div>" +
      "</div>" +
      '<div class="proto-rodape-base"><p>© 2026 Find It | Store</p>' +
      "<p>Preços conferidos na data indicada em cada descoberta e podem mudar na loja. " +
      "A Find It não vende nem entrega os produtos.</p></div>";
  }
  /* Na lista dentro da home, o rodapé é o da home (depois do "Como funciona"). */
  if (emIframe && document.getElementById("grade")) {
    var r = document.querySelector(".rodape");
    if (r) r.style.display = "none";
  } else {
    montarRodape();
  }

  /* Textos dos botões estáticos, hrefs intactos. */
  document.querySelectorAll(".comprar .botao-loja, .d-compra .botao-loja").forEach(function (a) {
    if (/^Comprar/.test(a.textContent.trim())) a.textContent = textoDaLoja(a);
  });
  document.querySelectorAll(".cartao-produto .botao-loja").forEach(function (a) {
    if (/^Comprar/.test(a.textContent.trim())) a.textContent = "Ver preço";
  });

  /* Cartões estáticos (parecidos e looks): selo pelo mesmo critério da grade
     (nota >= 4,8 e 10 mil+ avaliações) e coração da lista de desejos. */
  document.querySelectorAll(".cartao-produto").forEach(function (li) {
    if (li.querySelector(".proto-coracao-card")) return;
    var etiqueta = li.querySelector(".etiqueta");
    var m = etiqueta && etiqueta.textContent.match(/nº\s*(\d+)/);
    if (!m) return;
    var numero = parseInt(m[1], 10);
    var notaLinha = li.querySelector(".nota-linha");
    if (notaLinha) {
      var forte = notaLinha.querySelector("strong");
      var nota = forte ? parseFloat(forte.textContent.replace(".", "").replace(",", ".")) : 0;
      var total = parseInt((notaLinha.textContent.match(/\(([\d.]+)\)/) || [])[1]?.replace(/\./g, "") || "0", 10);
      if (nota >= 4.8 && total >= 10000) {
        var selo = document.createElement("span");
        selo.className = "proto-selo";
        selo.textContent = "Escolha Find It";
        li.appendChild(selo);
      }
    }
    var titulo = li.querySelector("h2 a");
    var botao = document.createElement("button");
    botao.type = "button";
    botao.className = "proto-coracao-card";
    botao.innerHTML = CORACAO;
    function pintar() {
      var dentro = lerDesejos().indexOf(numero) !== -1;
      botao.setAttribute("aria-pressed", dentro ? "true" : "false");
      botao.setAttribute("aria-label",
        (dentro ? "Remover dos favoritos: " : "Salvar nos favoritos: ") +
        (titulo ? titulo.textContent : "descoberta " + numero));
    }
    botao.addEventListener("click", function () {
      var lista = lerDesejos();
      var i = lista.indexOf(numero);
      if (i === -1) lista.push(numero); else lista.splice(i, 1);
      gravarDesejos(lista);
      pintar();
    });
    pintar();
    li.appendChild(botao);
  });

  /* "Por que escolhemos" em caixa branca com barra caramelo. */
  document.querySelectorAll(".por-que").forEach(function (ul) {
    var h2 = ul.previousElementSibling;
    if (!h2 || h2.tagName !== "H2" || ul.parentElement.classList.contains("proto-porque")) return;
    var caixa = document.createElement("div");
    caixa.className = "proto-porque";
    h2.parentNode.insertBefore(caixa, h2);
    caixa.appendChild(h2);
    caixa.appendChild(ul);
  });

  /* Barra inferior de compra no celular (só página do produto aberta direto;
     dentro do iframe da home ela ficaria presa ao fim do documento). */
  if (!emIframe) {
    var compra = document.querySelector(".d-compra .botao-loja");
    var preco = document.querySelector(".preco-valor");
    if (compra && preco) {
      var barra = document.createElement("div");
      barra.className = "proto-barra-compra";
      var forte = document.createElement("strong");
      forte.textContent = preco.textContent.trim();
      var link = document.createElement("a");
      link.href = compra.getAttribute("href");
      link.target = compra.target || "_blank";
      link.rel = compra.rel || "sponsored noopener";
      link.textContent = textoDaLoja(link);
      barra.appendChild(forte);
      barra.appendChild(link);
      document.body.appendChild(barra);
      document.body.classList.add("proto-com-barra");
    }
  }

  /* ---------- Home: menu ativo, título da grade, esconder vitrine ao filtrar ---------- */
  if (document.body.classList.contains("proto-home")) {
    var CATS = {
      "moda": "Moda", "beleza": "Beleza e cuidados", "casa-e-cozinha": "Casa e cozinha",
      "eletronicos": "Eletrônicos", "ar-e-ventilacao": "Ar e ventilação",
      "celulares": "Celulares", "eletrodomesticos": "Eletrodomésticos", "casa": "Casa e decoração",
      "ferramentas": "Ferramentas e construção", "bebes": "Bebês", "brinquedos": "Brinquedos", "informatica": "Informática", "games": "Games",
      "cama-mesa-banho": "Cama, mesa e banho", "moveis": "Móveis", "saude": "Saúde", "esportes": "Esportes",
      "relogios-joias": "Relógios e joias", "livros": "Livros e eBooks", "pet": "Pet", "automotivo": "Automotivo",
      "papelaria": "Papelaria e escritório", "mercado": "Mercado", "instrumentos": "Instrumentos musicais"
    };
    var ficar = false, doFrame = false;
    var CHAVES = ["q", "cat", "sub", "ordem", "pmin", "pmax", "desejos", "nota"];
    function atualizarHome() {
      var u = new URLSearchParams(location.search);
      var filtrando = CHAVES.some(function (k) { return u.get(k); });
      document.body.classList.toggle("proto-ativo", filtrando || doFrame);
      document.body.classList.toggle("proto-filtrando", filtrando || doFrame || ficar);
      var titulo = document.getElementById("protoGradeTitulo");
      var eyebrow = document.getElementById("protoGradeEyebrow");
      if (titulo) {
        var t = "Seleção <em>de produtos</em>", e = "Seleção de produtos";
        if (u.get("desejos") === "1") { t = "Sua lista <em>de desejos</em>"; e = "Favoritos"; }
        else if (u.get("q")) { t = "Resultados para <em>“" + u.get("q").replace(/</g, "&lt;") + "”</em>"; e = "Busca"; }
        else if (u.get("cat")) { t = (CATS[u.get("cat")] || "Descobertas"); e = "Categoria"; }
        else if (u.get("pmax")) { t = "Achados até <em>R$ " + u.get("pmax") + "</em>"; e = "Preço conferido"; }
        else if (u.get("ordem") === "avaliacoes") { t = "Os mais <em>avaliados</em>"; e = "Achados"; }
        else if (u.get("ordem") === "recentes") { t = "Novidades <em>da curadoria</em>"; e = "Achados"; }
        else if (ficar) { t = "Todos <em>os produtos</em>"; e = "Produtos"; }
        titulo.innerHTML = t;
        if (eyebrow) eyebrow.textContent = e;
      }
      document.querySelectorAll(".proto-menu a").forEach(function (a) {
        a.classList.toggle("on", a.getAttribute("href") === location.search);
      });
    }
    atualizarHome();
    window.addEventListener("protoRota", function () { ficar = false; doFrame = false; atualizarHome(); });
    /* Filtro aplicado dentro da lista (iframe) também esconde a vitrine. */
    window.addEventListener("message", function (e) {
      var qd = document.getElementById("quadroLista");
      if (!e.data || !qd || e.source !== qd.contentWindow) return;
      if (typeof e.data.protoFiltrando === "boolean") {
        doFrame = e.data.protoFiltrando;
        var antes = location.search;
        window.dispatchEvent(new Event("protoSync"));
        if (location.search !== antes) ficar = !location.search;
        atualizarHome();
      }
      /* Busca feita dentro da lista: o campo do topo e o título acompanham. */
      if (typeof e.data.protoQ === "string") {
        var ci = document.getElementById("campo-busca");
        if (ci) ci.value = e.data.protoQ;
        var u2 = new URLSearchParams(location.search);
        if (e.data.protoQ) u2.set("q", e.data.protoQ); else u2.delete("q");
        var s2 = u2.toString();
        try { history.replaceState(null, "", s2 ? "?" + s2 : location.pathname); } catch (x) {}
        if (!e.data.protoQ) ficar = true;
        atualizarHome();
      }
    });

    /* Limpar: zera a busca do topo e a de dentro da lista, volta a lista natural
       e continua na vista de produtos (não volta para a tela inicial). */
    function limparTudo(soQ) {
      var ci = document.getElementById("campo-busca"), cc = document.getElementById("buscaCat");
      if (ci) ci.value = "";
      var u3 = new URLSearchParams(location.search);
      (soQ ? ["q"] : CHAVES).forEach(function (k) { u3.delete(k); });
      if (!soQ) { if (cc) cc.value = ""; doFrame = false; }
      var s3 = u3.toString();
      try { history.replaceState(null, "", s3 ? "?" + s3 : location.pathname); } catch (x) {}
      ficar = true;
      atualizarHome();
      var qd = document.getElementById("quadroLista");
      try { qd.contentWindow.postMessage({ protoLimpar: soQ ? "q" : "tudo" }, "*"); } catch (x) {}
    }
    var bl = document.getElementById("protoLimpar");
    if (bl) bl.addEventListener("click", function () { limparTudo(false); });
    var ct = document.getElementById("campo-busca");
    if (ct) ct.addEventListener("input", function () {
      if (ct.value === "" && (new URLSearchParams(location.search).get("q") || document.body.classList.contains("proto-ativo"))) limparTudo(true);
    });

    /* Barra inferior de compra no celular quando o produto abre dentro da
       home (?pg=p/...): preço e link vêm da própria página do produto. */
    var quadro = document.getElementById("quadroLista");
    function atualizarBarra() {
      var antiga = document.querySelector(".proto-barra-compra");
      if (antiga) antiga.remove();
      document.body.classList.remove("proto-com-barra");
      var pg = new URLSearchParams(location.search).get("pg") || "";
      if (!/^p\//.test(pg) || !quadro) return;
      try {
        var d = quadro.contentDocument;
        var compra = d && d.querySelector(".d-compra .botao-loja");
        var preco = d && d.querySelector(".preco-valor");
        if (!compra || !preco) return;
        var barra = document.createElement("div");
        barra.className = "proto-barra-compra";
        var forte = document.createElement("strong");
        forte.textContent = preco.textContent.trim();
        var link = document.createElement("a");
        link.href = compra.getAttribute("href");
        link.target = "_blank";
        link.rel = "sponsored noopener";
        link.textContent = textoDaLoja(link);
        barra.appendChild(forte);
        barra.appendChild(link);
        document.body.appendChild(barra);
        document.body.classList.add("proto-com-barra");
      } catch (e) {}
    }
    if (quadro) quadro.addEventListener("load", atualizarBarra);
    window.addEventListener("protoRota", function () {
      var b = document.querySelector(".proto-barra-compra"); if (b) b.remove();
      document.body.classList.remove("proto-com-barra");
    });

    /* No celular/sem hover, "Categorias" abre a lista de categorias. */
    var todas = document.getElementById("todasCat");
    var nav = document.querySelector("nav.cats");
    if (todas && nav) {
      todas.addEventListener("click", function () {
        if (window.matchMedia("(hover: none), (max-width: 900px)").matches) {
          nav.classList.toggle("proto-aberto");
          todas.setAttribute("aria-expanded", nav.classList.contains("proto-aberto") ? "true" : "false");
        }
      });
    }
  }
})();

/* Coluna da esquerda na home limpa: busca + categorias espelhando as pilulas originais. */
(function () {
  if (window.parent === window) return;
  var orig = document.getElementById("pilulas-categoria"), painel = document.getElementById("painel-filtros");
  var form0 = document.getElementById("busca"), campo0 = document.getElementById("campo-busca");
  if (!orig || !painel || !form0 || !campo0) return;
  var box = document.createElement("div");
  box.className = "proto-lateral";
  box.innerHTML = '<form role="search"><input type="search" placeholder="Digite aqui…" aria-label="Buscar"><button type="submit">Buscar</button></form><h3>Categorias</h3><div class="cats"></div>';
  painel.insertBefore(box, painel.querySelector("#facetas"));
  var inp = box.querySelector("input"), cats = box.querySelector(".cats");
  box.querySelector("form").addEventListener("submit", function (e) {
    e.preventDefault();
    campo0.value = inp.value;
    campo0.dispatchEvent(new Event("input", { bubbles: true }));
    if (form0.requestSubmit) form0.requestSubmit(); else form0.dispatchEvent(new Event("submit", { cancelable: true }));
  });
  /* Avisa a página de fora quando a busca muda aqui dentro; e obedece ao "Limpar" de lá. */
  campo0.addEventListener("input", function () {
    try { parent.postMessage({ protoQ: campo0.value }, "*"); } catch (e) {}
  });
  window.addEventListener("message", function (e) {
    if (e.source !== parent || !e.data || !e.data.protoLimpar) return;
    inp.value = "";
    campo0.value = "";
    campo0.dispatchEvent(new Event("input", { bubbles: true }));
    if (e.data.protoLimpar === "q") return;
    var catSel = document.getElementById("busca-cat"), ordSel = document.getElementById("filtro-ordem"), apl = document.getElementById("aplicados");
    if (catSel && catSel.value) { catSel.value = ""; catSel.dispatchEvent(new Event("change", { bubbles: true })); }
    var lf = apl && apl.querySelector(".ver-mais");
    if (lf) lf.click();
    if (ordSel && ordSel.value !== "recentes") { ordSel.value = "recentes"; ordSel.dispatchEvent(new Event("change", { bubbles: true })); }
  });
  function espelhar() {
    cats.replaceChildren();
    Array.prototype.forEach.call(orig.children, function (o) {
      var b = document.createElement("button");
      b.type = "button";
      var nm = o.querySelector(".departamento-nome");
      b.textContent = nm ? nm.textContent : (o.textContent || "").trim();
      b.setAttribute("aria-pressed", o.getAttribute("aria-pressed") || "false");
      if (o.classList.contains("vazio")) b.className = "vazio";
      b.addEventListener("click", function () { o.click(); });
      cats.appendChild(b);
    });
  }
  new MutationObserver(espelhar).observe(orig, { childList: true, subtree: true, attributes: true });
  espelhar();
})();

/* Titulos da coluna da esquerda (Ordenar, Categoria...) recolhem e abrem com setinha. */
(function () {
  if (window.parent === window) return;
  var fac = document.getElementById("facetas");
  if (!fac) return;
  var fechadas = {};
  function nome(l) { return (l.textContent || "").trim().toLowerCase(); }
  function aplicar() {
    Array.prototype.forEach.call(fac.querySelectorAll(".faceta"), function (f) {
      var l = f.querySelector("legend");
      if (!l) return;
      l.setAttribute("role", "button");
      l.setAttribute("tabindex", "0");
      var fe = !!fechadas[nome(l)];
      f.classList.toggle("proto-fechada", fe);
      l.setAttribute("aria-expanded", fe ? "false" : "true");
    });
  }
  function alternar(e) {
    var l = e.target.closest && e.target.closest("#facetas .faceta > legend");
    if (!l) return;
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    fechadas[nome(l)] = !fechadas[nome(l)];
    aplicar();
  }
  fac.addEventListener("click", alternar);
  fac.addEventListener("keydown", alternar);
  new MutationObserver(aplicar).observe(fac, { childList: true });
  aplicar();
})();

/* Banner de ofertas do topo: troca sozinho a cada 4 s, pausa com o mouse em cima. */
(function () {
  var tr = document.getElementById("protoTrilho"); if (!tr) return;
  var n = tr.children.length, k = 0, pt = document.getElementById("protoPontos"), auto;
  for (var i = 0; i < n; i++) pt.appendChild(document.createElement("i"));
  function marca(i) { Array.prototype.forEach.call(pt.children, function (e, j) { e.classList.toggle("on", j === i); }); }
  function vai(i) { k = (i + n) % n; tr.scrollTo({ left: tr.clientWidth * k, behavior: "smooth" }); marca(k); }
  tr.addEventListener("scroll", function () { var i = Math.round(tr.scrollLeft / tr.clientWidth); if (i !== k) { k = i; marca(k); } });
  document.getElementById("protoAnt").onclick = function () { vai(k - 1); };
  document.getElementById("protoProx").onclick = function () { vai(k + 1); };
  function liga() { clearInterval(auto); auto = setInterval(function () { vai(k + 1); }, 4000); }
  var b = document.getElementById("protoBanner");
  b.addEventListener("pointerenter", function () { clearInterval(auto); });
  b.addEventListener("pointerleave", liga);
  marca(0); liga();
})();

/* número e unidade nunca se separam em quebra de linha (550 W, 12 V, 2 kg…) */
(function () {
  var RE = /(\d)[ \t]+(W|V|kW|Hz|kHz|kg|g|mg|ml|mL|L|cm|mm|m|GB|TB|MB|mAh|polegadas?|pol|litros?|watts?|volts?|pçs|peças|un)(?![A-Za-zÀ-ÿ])/g;
  function cola(raiz) {
    var w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, null), n, lista = [];
    while ((n = w.nextNode())) {
      var p = n.parentNode && n.parentNode.nodeName;
      if (p === "SCRIPT" || p === "STYLE" || p === "TEXTAREA" || p === "OPTION") continue;
      if (RE.test(n.nodeValue)) lista.push(n);
      RE.lastIndex = 0;
    }
    lista.forEach(function (t) { t.nodeValue = t.nodeValue.replace(RE, "$1\u00A0$2"); });
  }
  var ocupado = false;
  function roda() { if (ocupado) return; ocupado = true; try { cola(document.body); } finally { ocupado = false; } }
  function inicia() {
    roda();
    var t;
    new MutationObserver(function () { clearTimeout(t); t = setTimeout(roda, 60); })
      .observe(document.body, { childList: true, subtree: true, characterData: false });
  }
  if (document.body) inicia(); else document.addEventListener("DOMContentLoaded", inicia);
})();


/* regra do banner: largura inteira em pixel; evita fração que deixa um filete do slide vizinho aparecer */
(function () {
  var b = document.getElementById("protoBanner"); if (!b) return;
  function fit() {
    b.style.removeProperty("--bw");
    /* 21/12 (30): com a tela travada em zoom, o inteiro tem que ser em pixel de tela (nao de css), senao sobra fracao e aparece o filete do slide vizinho */
    var z = parseFloat(document.documentElement.style.zoom) || 1;
    var w = Math.floor(b.getBoundingClientRect().width) / z;
    if (w > 0) b.style.setProperty("--bw", w + "px");
    var t = document.getElementById("protoTrilho");
    if (t) { var i = Math.round(t.scrollLeft / (t.clientWidth || 1)); t.scrollTo({ left: t.clientWidth * i, behavior: "instant" }); }
  }
  fit(); addEventListener("load", fit);
  var h; addEventListener("resize", function () { clearTimeout(h); h = setTimeout(fit, 80); });
})();

/* 21/12: clicar em qualquer ponto do slide do banner abre o link do botao dele (sem atrapalhar arrastar nem a roda do mouse). */
(function () {
  var tr = document.getElementById("protoTrilho"); if (!tr) return;
  var x0 = 0, y0 = 0;
  tr.addEventListener("pointerdown", function (e) { x0 = e.clientX; y0 = e.clientY; });
  tr.addEventListener("click", function (e) {
    if (e.target.closest("a,button")) return;
    if (Math.abs(e.clientX - x0) > 6 || Math.abs(e.clientY - y0) > 6) return;
    var s = e.target.closest(".proto-slide"); if (!s) return;
    var a = s.querySelector("a.proto-btn"); if (a) a.click();
  });
})();

/* Clicar fora fecha qualquer painel que abre (Categorias, Looks, Novidades..., lista de categorias do celular
   e o painel de Filtros do celular). Clique dentro do próprio painel não fecha. */
(function () {
  var emIframe = window.parent !== window && !document.getElementById("quadroLista");
  function fechaTopo() {
    var m = document.getElementById("mega"); if (m) m.hidden = true;
    var nav = document.querySelector("nav.cats"); if (nav) nav.classList.remove("proto-aberto");
    var t = document.getElementById("todasCat"); if (t) t.setAttribute("aria-expanded", "false");
  }
  function fechaFiltros() {
    var d = document.getElementById("painel-filtros");
    var s = d && d.querySelector("summary");
    if (!d || d.tagName !== "DETAILS" || !s) return;
    if (window.getComputedStyle(s).display === "none") return; /* tela grande: o painel fica sempre aberto */
    d.open = false;
  }
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    if (emIframe) {
      if (!t.closest("#painel-filtros")) fechaFiltros();
      try { parent.postMessage({ protoFechar: "topo" }, "*"); } catch (x) {}
    } else {
      if (!t.closest("#mega, #todasCat, #lista, nav.cats .seta")) fechaTopo();
      var q = document.getElementById("quadroLista");
      if (q && q.contentWindow) { try { q.contentWindow.postMessage({ protoFechar: "filtros" }, "*"); } catch (x) {} }
    }
  });
  document.addEventListener("protoFecha", function () { if (!emIframe) fechaTopo(); });
  window.addEventListener("message", function (e) {
    if (!e.data || !e.data.protoFechar) return;
    if (emIframe) { if (e.source === parent && e.data.protoFechar === "filtros") fechaFiltros(); }
    else {
      var q = document.getElementById("quadroLista");
      if (q && e.source === q.contentWindow && e.data.protoFechar === "topo") fechaTopo();
    }
  });
})();
