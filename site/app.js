// Renders the paper list from papers.json. To add a paper, edit papers.json only.
// metrics.json (GitHub stars and citation counts) is written at deploy time by
// scripts/fetch_metrics.py; when it or a single count is missing, nothing is shown.
(function () {
  "use strict";

  var list = document.getElementById("list");
  var nav = document.getElementById("nav");
  var status = document.getElementById("status");
  var input = document.getElementById("q");

  var sections = []; // { el, navLink, navCount, headCount, papers: [{ el, text, titleEl, authorsEl, title, authors }] }
  var total = 0;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function slug(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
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

  function renderPaper(paper, categoryName, metrics) {
    var item = el("li", "paper");
    var title = el("h3", "title", paper.title);
    item.appendChild(title);

    var meta = el("p", "meta", String(paper.year));
    var authors = null;
    if (paper.authors) {
      meta.appendChild(document.createTextNode(" · "));
      authors = el("span", null, paper.authors);
      meta.appendChild(authors);
    }
    item.appendChild(meta);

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
      titleEl: title,
      authorsEl: authors,
      title: paper.title,
      authors: paper.authors || "",
      // Link URLs are searchable too, so a project name that is not in the title still matches.
      text: [paper.title, paper.authors, paper.year, categoryName]
        .concat((paper.links || []).map(function (link) { return link.url; }))
        .join(" ").toLowerCase()
    };
  }

  function render(data, metrics) {
    list.textContent = "";
    data.categories.forEach(function (category) {
      var id = slug(category.name);
      var section = el("section", "cat");
      section.id = id;

      var heading = el("h2", null, category.name);
      var headCount = el("span", "count", String(category.papers.length));
      heading.appendChild(headCount);
      section.appendChild(heading);

      var ul = el("ul", "papers");
      var papers = category.papers.map(function (paper) {
        var rendered = renderPaper(paper, category.name, metrics);
        ul.appendChild(rendered.el);
        return rendered;
      });
      section.appendChild(ul);
      list.appendChild(section);

      var navLink = el("a");
      navLink.href = "#" + id;
      navLink.appendChild(el("span", null, category.name));
      var navCount = el("span", "count", String(papers.length));
      navLink.appendChild(navCount);
      nav.appendChild(navLink);

      total += papers.length;
      sections.push({ el: section, navLink: navLink, navCount: navCount, headCount: headCount, papers: papers });
    });

    var empty = el("p", "empty", "No papers match your search.");
    empty.id = "empty";
    empty.hidden = true;
    list.appendChild(empty);
  }

  function applyFilter() {
    var terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    var shown = 0;

    sections.forEach(function (section) {
      var visible = 0;
      section.papers.forEach(function (paper) {
        var match = terms.every(function (term) { return paper.text.indexOf(term) !== -1; });
        paper.el.hidden = !match;
        if (match) {
          visible += 1;
          highlight(paper.titleEl, paper.title, terms);
          if (paper.authorsEl) highlight(paper.authorsEl, paper.authors, terms);
        }
      });
      section.el.hidden = visible === 0;
      section.navLink.dataset.empty = String(visible === 0);
      section.navCount.textContent = String(visible);
      section.headCount.textContent = String(visible);
      shown += visible;
    });

    document.getElementById("empty").hidden = shown !== 0;
    status.textContent = terms.length
      ? shown + " of " + total + " papers"
      : total + " papers in " + sections.length + " categories";
  }

  function watchScroll() {
    if (!("IntersectionObserver" in window)) return;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        sections.forEach(function (section) {
          if (section.el === entry.target) section.navLink.setAttribute("aria-current", "true");
          else section.navLink.removeAttribute("aria-current");
        });
      });
    }, { rootMargin: "-15% 0px -75% 0px" });
    sections.forEach(function (section) { observer.observe(section.el); });
  }

  input.addEventListener("input", applyFilter);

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
      // ?q=tactile opens the page with a search already applied.
      input.value = new URLSearchParams(location.search).get("q") || "";
      applyFilter();
      watchScroll();
      // The sections did not exist when the browser first handled the URL hash.
      if (location.hash) {
        var target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (target) target.scrollIntoView();
      }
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
