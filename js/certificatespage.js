const CERT_CATEGORIES = {
  appreciation: { label: "Appreciation", color: "#0d9488" },
  best_paper: { label: "Best Paper", color: "#d97706" },
  presentation: { label: "Presentation", color: "#2563eb" },
  participation: { label: "Participation", color: "#7c3aed" },
  other: { label: "Other", color: "#64748b" },
};

let certificates = [];
let certFilterState = { cat: "all", query: "" };
let certVisibleIndices = [];
let certActiveModalPos = 0;
let certModalEventsBound = false;

function certificatesPage() {
  const container = document.getElementById("CertificatesPage");
  if (!container) return;
  certificates = websiteData.certificates || [];
  certFilterState = { cat: "all", query: "" };

  const usedCats = ["all", ...new Set(certificates.map((c) => c.category))];

  container.innerHTML = `
    <div class="members-page certificates-page-wrap">
      <div class="cert-header-row">
        <div>
          <h1 class="cert-main-title">Certificates &amp; Awards</h1>
          <p class="cert-main-sub">Recognitions, best paper awards, and conference presentations.</p>
        </div>
        <div class="search-input-wrap">
          <i class="fa-solid fa-magnifying-glass"></i>
          <input
            type="search"
            placeholder="Search recipient, event…"
            aria-label="Search certificates"
            oninput="_certSearch(this.value)"
          />
        </div>
      </div>

      <div class="cert-filter-bar" id="certFilterBar">
        ${usedCats
          .map(
            (cat) => `
          <button
            type="button"
            class="cert-filter-btn ${cat === "all" ? "active" : ""}"
            data-cat="${_esc(cat)}"
            onclick="_certFilter('${_esc(cat)}', this)"
          >
            ${cat === "all" ? "All" : _esc(CERT_CATEGORIES[cat]?.label ?? cat)}
          </button>`,
          )
          .join("")}
      </div>

      <div class="cert-list" id="certList"></div>

      <p class="cert-empty" id="certEmpty" style="display:none;">
        No certificates match your current filter.
      </p>
    </div>

    <div id="certModal" class="cert-modal-overlay" style="display:none;" role="dialog" aria-modal="true" aria-label="Certificate preview">
      <div class="cert-modal-box">
        <button type="button" class="cert-modal-close" id="certModalClose" aria-label="Close preview">&times;</button>
        <div class="cert-modal-stage">
          <button type="button" class="cert-modal-nav cert-modal-prev" id="certModalPrev" aria-label="Previous certificate" onclick="_stepCertModal(-1)">
            <i class="fa-solid fa-chevron-left"></i>
          </button>
          <img id="certModalImg" class="cert-modal-img" src="" alt="Certificate" />
          <button type="button" class="cert-modal-nav cert-modal-next" id="certModalNext" aria-label="Next certificate" onclick="_stepCertModal(1)">
            <i class="fa-solid fa-chevron-right"></i>
          </button>
        </div>
        <div class="cert-modal-footer" id="certModalFooter"></div>
      </div>
    </div>
  `;

  _buildCertList();
  _bindModalEvents();
}

function _certFilter(cat, btn) {
  certFilterState.cat = cat;
  document
    .querySelectorAll(".cert-filter-btn")
    .forEach((b) => b.classList.remove("active"));
  if (btn) btn.classList.add("active");
  _buildCertList();
}

function _certSearch(query) {
  certFilterState.query = String(query || "").trim().toLowerCase();
  _buildCertList();
}

function _buildCertList() {
  const list = document.getElementById("certList");
  const empty = document.getElementById("certEmpty");
  if (!list) return;

  certVisibleIndices = [];
  certificates.forEach((c, index) => {
    if (certFilterState.cat !== "all" && c.category !== certFilterState.cat) {
      return;
    }
    if (certFilterState.query) {
      const hay = `${c.title} ${c.event} ${c.recipient} ${c.date}`.toLowerCase();
      if (!hay.includes(certFilterState.query)) return;
    }
    certVisibleIndices.push(index);
  });

  if (certVisibleIndices.length === 0) {
    list.innerHTML = "";
    empty.style.display = "block";
    return;
  }

  empty.style.display = "none";

  list.innerHTML = certVisibleIndices
    .map((idx, pos) => {
      const c = certificates[idx];
      const catMeta = CERT_CATEGORIES[c.category] ?? CERT_CATEGORIES.other;
      const tagStyle = `background:${catMeta.color}10; color:${catMeta.color}; border:1px solid ${catMeta.color}28;`;

      return `
        <div class="cert-card-h">
          <div class="cert-thumb-h" onclick="_openCertModalByPos(${pos})">
            ${
              c.image
                ? `<img src="${_esc(c.image)}" alt="${_esc(c.title)}" loading="lazy"
                        onerror="this.parentElement.innerHTML='${_phHTML()}'" />`
                : _phHTML()
            }
          </div>

          <div class="cert-info-h">
            <div class="cert-tag-row">
              <span class="cert-tag" style="${tagStyle}">${_esc(catMeta.label)}</span>
              <span class="cert-date-inline">${_esc(c.date)}</span>
            </div>

            <div class="cert-title-h" onclick="_openCertModalByPos(${pos})">${_esc(c.title)}</div>
            <div class="cert-meta-line">${_esc(c.recipient)}</div>
            <div class="cert-event-line">${_esc(c.event)}</div>

            <div class="cert-actions">
              <button type="button" class="cert-link-action" onclick="_openCertModalByPos(${pos})">Preview</button>
              ${
                c.image
                  ? `<a class="cert-link-action" href="${_esc(c.image)}" download target="_blank" rel="noopener">Download ↗</a>`
                  : ""
              }
            </div>
          </div>
        </div>`;
    })
    .join("");
}

function _openCertModalByPos(pos) {
  if (!certVisibleIndices.length) return;
  certActiveModalPos =
    ((pos % certVisibleIndices.length) + certVisibleIndices.length) %
    certVisibleIndices.length;
  const idx = certVisibleIndices[certActiveModalPos];
  const c = certificates[idx];
  const modal = document.getElementById("certModal");
  const img = document.getElementById("certModalImg");
  const footer = document.getElementById("certModalFooter");
  const prevBtn = document.getElementById("certModalPrev");
  const nextBtn = document.getElementById("certModalNext");

  if (c.image) {
    img.src = c.image;
    img.alt = c.title;
    img.style.display = "block";
  } else {
    img.style.display = "none";
  }

  const showNav = certVisibleIndices.length > 1;
  if (prevBtn) prevBtn.style.display = showNav ? "grid" : "none";
  if (nextBtn) nextBtn.style.display = showNav ? "grid" : "none";

  if (footer) {
    footer.innerHTML = `
      <div class="cert-modal-meta">
        <strong>${_esc(c.title)}</strong>
        <span>${_esc(c.recipient)} · ${_esc(c.event)} (${_esc(c.date)})</span>
      </div>
      ${
        c.image
          ? `<a class="cert-link-action" href="${_esc(c.image)}" download target="_blank" rel="noopener">Download ↗</a>`
          : ""
      }
    `;
  }

  modal.style.display = "flex";
}

function _stepCertModal(delta) {
  _openCertModalByPos(certActiveModalPos + delta);
}

function _bindModalEvents() {
  if (certModalEventsBound) return;
  certModalEventsBound = true;

  document.addEventListener("click", function (e) {
    const modal = document.getElementById("certModal");
    if (!modal || modal.style.display === "none") return;
    if (e.target === modal || e.target.id === "certModalClose") {
      modal.style.display = "none";
    }
  });

  document.addEventListener("keydown", function (e) {
    const modal = document.getElementById("certModal");
    if (!modal || modal.style.display === "none") return;
    if (e.key === "Escape") {
      modal.style.display = "none";
    } else if (e.key === "ArrowLeft") {
      _stepCertModal(-1);
    } else if (e.key === "ArrowRight") {
      _stepCertModal(1);
    }
  });
}

function _esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _phHTML() {
  return `<div class='cert-placeholder'><span>No image</span></div>`;
}
