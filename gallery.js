/* Gallery page: every photo, newest first, in uncropped rows under its year. */
(function () {
  "use strict";

  const { fileName, thumbFor, formatDate } = Photos;
  const gallery = document.getElementById("photo-gallery");
  const yearNav = document.getElementById("year-nav");

  let photos = [];
  let photoInfo = {}; // {filename: {ratio, tint, glow}}
  let tiles = [];
  let currentIndex = 0;
  let scrollWhenOpened = 0;

  function node(tag, className, text, parent) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text) n.textContent = text;
    if (parent) parent.append(n);
    return n;
  }

  /* ---- Photos ---- */

  function createTile(photo, index) {
    const info = photoInfo[fileName(photo)] || {};
    const tile = node("a", "photo");
    tile.href = photoHash(index);
    tile.setAttribute("aria-label",
      [photo.caption, photo.location, formatDate(photo.date)].filter(Boolean).join(", ") || `Photo ${index + 1}`);
    tile.style.setProperty("--glow", info.glow || "150,150,150");
    setRatio(tile, info.ratio || 1.5);

    const img = node("img");
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("load", () => {
      tile.classList.add("is-loaded");
      // Only until the sync job has recorded a new photo's shape.
      if (!info.ratio) {
        setRatio(tile, img.naturalWidth / img.naturalHeight);
        layoutRows();
      }
    });
    img.addEventListener("error", () => {
      if (img.getAttribute("src") !== photo.src) img.src = photo.src;
      else tile.classList.add("is-loaded");
    });
    img.src = thumbFor(photo);
    tile.append(img);

    const text = node("span", "photo-text", photo.location, tile);
    text.setAttribute("aria-hidden", "true");
    node("span", "", formatDate(photo.date), text);

    tile.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // open in a new tab
      e.preventDefault();
      openPhoto(index);
    });
    return tile;
  }

  function setRatio(tile, ratio) {
    tile.ratio = ratio;
    tile.style.setProperty("--ratio", ratio);
  }

  function renderPhotos() {
    tiles = photos.map(createTile);
    const tilesByYear = new Map();
    photos.forEach((photo, i) => {
      const year = photo.date ? photo.date.slice(0, 4) : "Unknown";
      if (!tilesByYear.has(year)) tilesByYear.set(year, []);
      tilesByYear.get(year).push(tiles[i]);
    });
    tilesByYear.forEach((yearTiles, year) => {
      const section = node("section", "year-section", "", gallery);
      const heading = node("h2", "year-heading", year, section);
      heading.id = "year-" + year;
      heading.tabIndex = -1;
      section.setAttribute("aria-labelledby", heading.id);
      section.tiles = yearTiles;
    });
    layoutRows();
  }

  /** How wide a full row is, as a multiple of its height. */
  function rowRatio() {
    if (window.innerWidth <= 760) return 0; // phones: always two photos
    return Math.max(2.8, Math.round(gallery.clientWidth / 340 * 2) / 2);
  }

  let laidOutFor = null;

  function layoutRows() {
    const target = rowRatio();
    laidOutFor = target;
    gallery.querySelectorAll(".year-section").forEach((section) => {
      section.querySelectorAll(".photo-row").forEach((row) => row.remove());
      let row = [];
      let sum = 0;
      const finish = (missing) => {
        const box = node("div", "photo-row", "", section);
        box.append(...row);
        if (missing > 0) node("span", "photo-row-rest", "", box).style.setProperty("--ratio", missing);
        row = [];
        sum = 0;
      };
      section.tiles.forEach((tile) => {
        row.push(tile);
        sum += tile.ratio;
        if (target ? sum >= target : row.length === 2) finish(0);
      });
      if (!row.length) return;
      const missing = target ? target - sum : row[0].ratio;
      finish(target && sum > target * 0.8 ? 0 : missing);
    });
  }

  /* ---- Year links ---- */

  let yearMarks = [];
  // The last years are too short to reach the top of a tall screen, so a
  // clicked year stays highlighted until the page scrolls away from it.
  let pinnedMark = null;
  let pinnedScrollY = 0;

  function renderYearNav() {
    yearMarks = Array.from(gallery.querySelectorAll(".year-heading"), (heading) => {
      const link = node("a", "", heading.textContent, yearNav);
      link.href = "#" + heading.id;
      const mark = { heading, link };
      link.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        history.replaceState(history.state, "", link.href);
        jumpToYear(mark);
      });
      return mark;
    });
    if (!yearMarks.length) return;

    let queued = false;
    const queueUpdate = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        updateCurrentYear();
      });
    };
    window.addEventListener("scroll", queueUpdate, { passive: true });
    window.addEventListener("resize", () => {
      if (rowRatio() !== laidOutFor) layoutRows();
      queueUpdate();
    });
    updateCurrentYear();
  }

  function jumpToYear(mark) {
    // Instant: a smooth scroll would load every thumbnail along the way.
    mark.heading.scrollIntoView({ block: "start", behavior: "instant" });
    mark.heading.focus({ preventScroll: true });
    pinnedMark = mark;
    pinnedScrollY = window.scrollY;
    updateCurrentYear();
  }

  /** The current year is the last one whose heading is above a line just below
      the years; the line slides to the bottom as the page runs out of scroll. */
  function updateCurrentYear() {
    if (pinnedMark && Math.abs(window.scrollY - pinnedScrollY) > 2) pinnedMark = null;
    let current = pinnedMark;
    if (!current) {
      const viewport = window.innerHeight;
      const remaining = document.documentElement.scrollHeight - viewport - window.scrollY;
      const line = Math.max(140, viewport - Math.max(0, remaining));
      current = yearMarks[0];
      yearMarks.forEach((mark) => {
        if (mark.heading.getBoundingClientRect().top <= line) current = mark;
      });
    }
    if (current.link.hasAttribute("aria-current")) return;

    yearMarks.forEach((mark) => {
      if (mark === current) mark.link.setAttribute("aria-current", "true");
      else mark.link.removeAttribute("aria-current");
    });
    // On a phone the years overflow, so keep the current one in the middle.
    yearNav.scrollTo({
      left: current.link.offsetLeft - (yearNav.clientWidth - current.link.offsetWidth) / 2,
      behavior: "instant",
    });
  }

  /** The headings are rendered by script, so the browser misses #year-2021. */
  function jumpToYearInUrl() {
    const mark = yearMarks.find((m) => window.location.hash === "#" + m.heading.id);
    if (mark) jumpToYear(mark);
  }

  /* ---- Photo links ----
     An open photo is in the URL as #photo=<filename without extension>, so it
     can be shared, and it has its own history entry, so Back closes it. */

  const photoId = (photo) => fileName(photo).replace(/\.[^.]+$/, "");
  const photoHash = (index) => "#photo=" + encodeURIComponent(photoId(photos[index]));

  /** Index of the photo named in the URL, or -1. */
  function indexFromUrl() {
    const match = /^#photo=(.+)$/.exec(window.location.hash);
    if (!match) return -1;
    try {
      const id = decodeURIComponent(match[1]);
      return photos.findIndex((photo) => photoId(photo) === id);
    } catch (err) {
      return -1;
    }
  }

  const viewer = Photos.createViewer({ onStep: step, onClose: closePhoto });

  function showPhoto(index) {
    if (!viewer.isOpen()) scrollWhenOpened = window.scrollY;
    currentIndex = index;
    viewer.show(photos[index], { ratio: tiles[index].ratio, index, total: photos.length });
  }

  /** Makes the viewer match the URL: on load, Back/Forward and edited links. */
  function syncViewerToUrl() {
    const index = indexFromUrl();
    if (index === -1) {
      if (viewer.isOpen()) hidePhoto();
      history.scrollRestoration = "auto";
    } else if (!viewer.isOpen() || index !== currentIndex) {
      showPhoto(index);
    }
  }

  function openPhoto(index) {
    // Otherwise closing restores the old scroll position at an unpredictable
    // moment, undoing the scroll to the photo last viewed.
    history.scrollRestoration = "manual";
    history.pushState({ openedFromGrid: true }, "", photoHash(index));
    showPhoto(index);
  }

  function step(direction) {
    const index = (currentIndex + direction + photos.length) % photos.length;
    // Replace, so Back closes the viewer rather than stepping through photos.
    history.replaceState(history.state, "", photoHash(index));
    showPhoto(index);
  }

  function closePhoto() {
    const openedFromGrid = history.state && history.state.openedFromGrid;
    hidePhoto();
    if (openedFromGrid) {
      history.back();
    } else {
      // Arrived on a photo link: stay on the gallery instead of leaving it.
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  function hidePhoto() {
    viewer.hide();
    const tile = tiles[currentIndex];
    tile.focus({ preventScroll: true });
    // Next frame, as going Back can make the browser scroll to a year link.
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollWhenOpened, behavior: "instant" });
      tile.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
  }

  /* ---- Start ---- */

  const load = (url) => fetch(url).then((res) => {
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json();
  });

  Promise.all([
    load("photos.json"),
    load("photo-info.json").catch((err) => {
      console.error("Could not load", err);
      return {};
    }),
  ]).then(([data, info]) => {
    Photos.renderOwner(data.profile);
    document.title = data.profile.name + " — Gallery";
    photos = data.photos;
    photoInfo = info;
    renderPhotos();
    renderYearNav();
    window.addEventListener("popstate", syncViewerToUrl);
    jumpToYearInUrl();
    syncViewerToUrl();
  }).catch((err) => {
    console.error("Failed to load the gallery:", err);
    node("p", "load-error", "Could not load the photos. Please try again.", gallery);
  });
})();
