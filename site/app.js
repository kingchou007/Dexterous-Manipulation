// Renders the paper list from papers.json, one flat list in file order (newest year first).
// To add a paper, edit papers.json and README.md; scripts/check_papers.py --readme keeps them in step.
// metrics.json (GitHub stars and citation counts) is written at deploy time by
// scripts/fetch_metrics.py; when it or a single count is missing, nothing is shown.
(function () {
  "use strict";

  var list = document.getElementById("list");
  var status = document.getElementById("status");
  var input = document.getElementById("q");

  var filterBox = document.getElementById("filter");
  var filterName = document.getElementById("filter-name");

  var papers = []; // { el, text, keywords, tags, fields: [{ el, text }] }; fields are the parts a search highlights
  var keyword = null; // the keyword the list is filtered to, set by clicking a tag

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // Keys into metrics.json; keep in step with scripts/fetch_metrics.py.
  function repoKey(url) {
    var m = /^https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url);
    return m ? (m[1] + "/" + m[2]).toLowerCase() : null;
  }

  function paperKey(paper) {
    var links = paper.links || [];
    for (var i = 0; i < links.length; i += 1) {
      var m = /^https?:\/\/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/.exec(links[i].url || "");
      if (m) return "arxiv:" + m[1];
    }
    return paper.doi ? "doi:" + paper.doi.toLowerCase() : null;
  }

  function count(table, key) {
    var value = table && key ? table[key] : null;
    return typeof value === "number" && value >= 0 ? value : null;
  }

  function safeUrl(url) {
    return /^https?:\/\//i.test(url) ? url : null;
  }

  // Writes `text` into `node`, wrapping case-insensitive matches of each term in <mark>.
  function highlight(node, text, terms) {
    node.textContent = "";
    if (!terms.length) {
      node.textContent = text;
      return;
    }
    var lower = text.toLowerCase();
    var hits = [];
    terms.forEach(function (term) {
      var from = 0;
      var at;
      while ((at = lower.indexOf(term, from)) !== -1) {
        hits.push([at, at + term.length]);
        from = at + term.length;
      }
    });
    hits.sort(function (a, b) { return a[0] - b[0]; });
    var pos = 0;
    hits.forEach(function (hit) {
      if (hit[1] <= pos) return;
      var start = Math.max(hit[0], pos);
      if (start > pos) node.appendChild(document.createTextNode(text.slice(pos, start)));
      node.appendChild(el("mark", null, text.slice(start, hit[1])));
      pos = hit[1];
    });
    if (pos < text.length) node.appendChild(document.createTextNode(text.slice(pos)));
  }

  function renderPaper(paper, metrics) {
    var item = el("li", "paper");
    var fields = [];
    var title = el("h2", "title", paper.title);
    fields.push({ el: title, text: paper.title });
    item.appendChild(title);

    var meta = el("p", "meta", String(paper.year));
    if (paper.authors) {
      meta.appendChild(document.createTextNode(" · "));
      var authors = el("span", null, paper.authors);
      fields.push({ el: authors, text: paper.authors });
      meta.appendChild(authors);
    }
    item.appendChild(meta);

    [["TL;DR", paper.tldr], ["Insight", paper.insight]].forEach(function (note) {
      if (!note[1]) return;
      var p = el("p", "note");
      p.appendChild(el("b", null, note[0] + ": "));
      var body = el("span", null, note[1]);
      fields.push({ el: body, text: note[1] });
      p.appendChild(body);
      item.appendChild(p);
    });

    var tags = [];
    var keywords = paper.keywords || [];
    if (keywords.length) {
      var tagList = el("ul", "tags");
      tagList.setAttribute("aria-label", "Keywords");
      keywords.forEach(function (name) {
        var button = el("button", null, name);
        button.type = "button";
        button.title = "Show only papers tagged " + name;
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", function () { setKeyword(keyword === name ? null : name); });
        tags.push({ el: button, name: name });
        var li = el("li");
        li.appendChild(button);
        tagList.appendChild(li);
      });
      item.appendChild(tagList);
    }

    var links = el("ul", "links");
    (paper.links || []).forEach(function (link) {
      var href = safeUrl(link.url);
      if (!href) return;
      var a = el("a", null, link.label);
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener";
      a.setAttribute("aria-label", link.label + ": " + paper.title);
      var li = el("li");
      li.appendChild(a);
      var stars = count(metrics.stars, repoKey(href));
      if (stars !== null) {
        var badge = el("span", "stat", " ★ " + stars.toLocaleString("en-US"));
        badge.title = stars.toLocaleString("en-US") + " GitHub stars";
        li.appendChild(badge);
      }
      links.appendChild(li);
    });
    var cited = count(metrics.citations, paperKey(paper));
    if (cited) {
      var citedItem = el("li", "stat", "Cited by " + cited.toLocaleString("en-US"));
      citedItem.title = "Citation count from Semantic Scholar";
      links.appendChild(citedItem);
    }
    if (links.children.length) item.appendChild(links);

    return {
      el: item,
      fields: fields,
      keywords: keywords,
      tags: tags,
      // Link URLs are searchable too, so a project name that is not in the title still matches.
      text: [paper.title, paper.authors, paper.year, paper.tldr, paper.insight, keywords.join(" ")]
        .concat((paper.links || []).map(function (link) { return link.url; }))
        .join(" ").toLowerCase()
    };
  }

  function render(data, metrics) {
    list.textContent = "";
    var ul = el("ul", "papers");
    papers = data.map(function (paper) {
      var rendered = renderPaper(paper, metrics);
      ul.appendChild(rendered.el);
      return rendered;
    });
    list.appendChild(ul);

    var empty = el("p", "empty", "No papers match your search.");
    empty.id = "empty";
    empty.hidden = true;
    list.appendChild(empty);
  }

  function applyFilter() {
    var terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    var shown = 0;

    papers.forEach(function (paper) {
      var match = (!keyword || paper.keywords.indexOf(keyword) !== -1) &&
        terms.every(function (term) { return paper.text.indexOf(term) !== -1; });
      paper.tags.forEach(function (tag) { tag.el.setAttribute("aria-pressed", String(tag.name === keyword)); });
      paper.el.hidden = !match;
      if (!match) return;
      shown += 1;
      paper.fields.forEach(function (field) { highlight(field.el, field.text, terms); });
    });

    document.getElementById("empty").hidden = shown !== 0;
    var total = papers.length + (papers.length === 1 ? " paper" : " papers");
    status.textContent = terms.length || keyword ? shown + " of " + total : total;
    filterBox.hidden = !keyword;
    filterName.textContent = keyword || "";
  }

  // Filters the list to one keyword (null clears it) and keeps it in the URL as ?k=.
  function setKeyword(name) {
    keyword = name;
    var url = new URL(location.href);
    if (name) url.searchParams.set("k", name);
    else url.searchParams.delete("k");
    history.replaceState(null, "", url);
    applyFilter();
  }

  input.addEventListener("input", applyFilter);
  document.getElementById("filter-clear").addEventListener("click", function () { setKeyword(null); });

  document.addEventListener("keydown", function (event) {
    if (event.key === "/" && document.activeElement !== input && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      input.focus();
      input.select();
    } else if (event.key === "Escape" && document.activeElement === input) {
      input.value = "";
      applyFilter();
      input.blur();
    }
  });

  var metricsRequest = fetch("metrics.json")
    .then(function (response) { return response.ok ? response.json() : {}; })
    .catch(function () { return {}; });

  fetch("papers.json")
    .then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    })
    .then(function (data) {
      return metricsRequest.then(function (metrics) { return [data, metrics || {}]; });
    })
    .then(function (loaded) {
      render(loaded[0], loaded[1]);
      // ?q=grasping opens the page with a search already applied, ?k=grasping with a keyword filter.
      var params = new URLSearchParams(location.search);
      input.value = params.get("q") || "";
      keyword = params.get("k") || null;
      applyFilter();
    })
    .catch(function (error) {
      status.textContent = "Could not load papers.json";
      list.textContent = "";
      var message = el("p", "empty", "The paper list failed to load (" + error.message + "). The same papers are in the ");
      var link = el("a", null, "README");
      link.href = "https://github.com/kingchou007/Dexterous-Manipulation#readme";
      message.appendChild(link);
      message.appendChild(document.createTextNode("."));
      list.appendChild(message);
    });
})();
