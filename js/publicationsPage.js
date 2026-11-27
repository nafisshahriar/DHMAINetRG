const pubViewState = {
  ListPub: { query: "", type: "all", year: "all" },
  ListSub: { query: "", type: "all", year: "all" },
};

function stripHtmlTags(html) {
  const tmp = document.createElement("div");
  tmp.innerHTML = String(html || "");
  return (tmp.textContent || tmp.innerText || "").replace(/\s+/g, " ").trim();
}

function extractEmbeddedHref(html) {
  const match = String(html || "").match(/href=["']([^"']+)["']/i);
  return match ? match[1].trim() : "";
}

function copyCitationText(button, encodedText) {
  const plain = decodeURIComponent(encodedText);
  if (!navigator.clipboard) return;
  navigator.clipboard.writeText(plain).then(() => {
    const original = button.textContent;
    button.classList.add("copied");
    button.textContent = "Copied";
    setTimeout(() => {
      button.classList.remove("copied");
      button.textContent = original;
    }, 1600);
  });
}

function createPublicationActions(paper) {
  const cleanCitation = stripHtmlTags(paper.text);
  const encoded = encodeURIComponent(cleanCitation);
  const directLink =
    paper.link && paper.link !== "#"
      ? paper.link.trim()
      : extractEmbeddedHref(paper.text);

  return `
    <div class="publication-actions">
      <button
        type="button"
        class="pub-action-btn"
        onclick="copyCitationText(this, '${encoded}')"
      >Copy citation</button>
      ${
        directLink
          ? `<a
              href="${escapeHtml(directLink)}"
              target="_blank"
              rel="noopener noreferrer"
              class="pub-action-btn pub-action-link"
            >Paper ↗</a>`
          : ""
      }
    </div>
  `;
}

function renderFilteredCatalog(containerId, years, mainTitle, subtitle, isSubmission) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const distinctYears = [...new Set(years.map((y) => String(y.year)))].sort(
    (a, b) => Number(b) - Number(a),
  );

  container.innerHTML = `
    <div class="members-page publications-page">
      <header class="page-editorial-head">
        <h1 class="publications-main-title">${escapeHtml(mainTitle)}</h1>
        <p class="publications-intro">${escapeHtml(subtitle)}</p>
      </header>

      <div class="pub-toolbar">
        <div class="pub-type-pills" role="tablist" aria-label="Filter by publication type">
          <button type="button" class="pub-pill active" data-type="all" onclick="setPubTypeFilter('${containerId}', 'all')">All</button>
          <button type="button" class="pub-pill" data-type="journal" onclick="setPubTypeFilter('${containerId}', 'journal')">Journal</button>
          <button type="button" class="pub-pill" data-type="conference" onclick="setPubTypeFilter('${containerId}', 'conference')">Conference</button>
        </div>

        <div class="pub-toolbar-right">
          <select
            class="pub-year-select"
            aria-label="Filter by year"
            onchange="setPubYearFilter('${containerId}', this.value)"
          >
            <option value="all">All years</option>
            ${distinctYears.map((yr) => `<option value="${escapeHtml(yr)}">${escapeHtml(yr)}</option>`).join("")}
          </select>

          <div class="search-input-wrap pub-search-wrap">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input
              type="search"
              placeholder="Search title, author, venue…"
              aria-label="Search publications"
              oninput="setPubSearchQuery('${containerId}', this.value)"
            />
          </div>
        </div>
      </div>

      <div id="${containerId}-results" class="publication-categories"></div>
    </div>
  `;

  updatePubResults(containerId, years, isSubmission);
}

function setPubTypeFilter(containerId, type) {
  pubViewState[containerId].type = type;
  const container = document.getElementById(containerId);
  if (container) {
    container.querySelectorAll(".pub-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.type === type);
    });
  }
  const years =
    containerId === "ListPub"
      ? websiteData.publications?.years || []
      : websiteData.submittedPublications?.years || [];
  updatePubResults(containerId, years, containerId === "ListSub");
}

function setPubYearFilter(containerId, year) {
  pubViewState[containerId].year = year;
  const years =
    containerId === "ListPub"
      ? websiteData.publications?.years || []
      : websiteData.submittedPublications?.years || [];
  updatePubResults(containerId, years, containerId === "ListSub");
}

function setPubSearchQuery(containerId, query) {
  pubViewState[containerId].query = String(query || "").trim().toLowerCase();
  const years =
    containerId === "ListPub"
      ? websiteData.publications?.years || []
      : websiteData.submittedPublications?.years || [];
  updatePubResults(containerId, years, containerId === "ListSub");
}

function renderPubCategoryBlock(years, type, title, state, emptyText) {
  if (state.type !== "all" && state.type !== type) {
    return "";
  }

  let counter = 1;
  let sectionContent = "";

  years.forEach((yearData) => {
    const yrStr = String(yearData.year);
    if (state.year !== "all" && state.year !== yrStr) {
      return;
    }

    const filteredPapers = (yearData.items || []).filter((paper) => {
      if (paper.type !== type) return false;
      if (!state.query) return true;
      const plain = stripHtmlTags(paper.text).toLowerCase();
      return plain.includes(state.query) || yrStr.includes(state.query);
    });

    if (filteredPapers.length === 0) {
      return;
    }

    const papersHTML = filteredPapers
      .map(
        (paper) => `
          <li class="publication-item">
            <span class="publication-number">${counter++}.</span>
            <div class="publication-content">
              <div class="publication-text">${paper.text}</div>
              ${createPublicationActions(paper)}
            </div>
          </li>
        `,
      )
      .join("");

    sectionContent += `
      <div class="publication-year-group">
        <h3 class="publication-year">${escapeHtml(yrStr)}</h3>
        <ul class="publication-list">
          ${papersHTML}
        </ul>
      </div>
    `;
  });

  const totalShown = counter - 1;
  if (totalShown === 0 && state.query) {
    return "";
  }

  return `
    <section class="publication-category publication-category-${type}">
      <div class="publication-category-heading">
        <h2>${escapeHtml(title)}</h2>
      </div>
      ${
        sectionContent ||
        `<p class="publication-empty">${escapeHtml(emptyText)}</p>`
      }
    </section>
  `;
}

function updatePubResults(containerId, years, isSubmission) {
  const resultsEl = document.getElementById(`${containerId}-results`);
  if (!resultsEl) return;
  const state = pubViewState[containerId];

  const journalBlock = renderPubCategoryBlock(
    years,
    "journal",
    isSubmission ? "Journal Submissions" : "Journal Articles",
    state,
    isSubmission
      ? "No journal submissions are currently under review."
      : "No journal articles found.",
  );

  const confBlock = renderPubCategoryBlock(
    years,
    "conference",
    isSubmission ? "Conference Submissions" : "Conference Proceedings",
    state,
    isSubmission
      ? "No conference submissions are currently under review."
      : "No conference papers found.",
  );

  const combined = `${journalBlock}${confBlock}`;
  resultsEl.innerHTML =
    combined ||
    `<div class="filter-empty-state">No publications match your search.</div>`;
}

function publicationsPage() {
  pubViewState.ListPub = { query: "", type: "all", year: "all" };
  renderFilteredCatalog(
    "ListPub",
    websiteData.publications?.years || [],
    "Publications",
    "Peer-reviewed journal articles and conference proceedings.",
    false,
  );
}

function submissionsPage() {
  pubViewState.ListSub = { query: "", type: "all", year: "all" };
  renderFilteredCatalog(
    "ListSub",
    websiteData.submittedPublications?.years || [],
    "Under Review",
    "Manuscripts currently undergoing peer review.",
    true,
  );
}
