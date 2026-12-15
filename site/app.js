// Renders the paper list from papers.json. To add a paper, edit papers.json only.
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

  function renderPaper(paper, categoryName) {
    var item = el("li", "paper");
    item.appendChild(el("div", "year", String(paper.year)));

    var body = el("div", "body");
    var title = el("h3", "title", paper.title);
    body.appendChild(title);

    var authors = null;
    if (paper.authors) {
      authors = el("p", "authors", paper.authors);
      body.appendChild(authors);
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
      links.appendChild(li);
    });
    if (links.children.length) body.appendChild(links);

    item.appendChild(body);

    return {
      el: item,
      titleEl: title,
      authorsEl: authors,
      title: paper.title,
      authors: paper.authors || "",
      text: [paper.title, paper.authors, paper.year, categoryName].join(" ").toLowerCase()
    };
  }

  function render(data) {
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
        var rendered = renderPaper(paper, category.name);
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

  fetch("papers.json")
    .then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    })
    .then(function (data) {
      render(data);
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
