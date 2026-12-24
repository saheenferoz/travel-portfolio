/* Map page: one continuous map of every place photographed or logged.
   Countries zoom in on the same map, and a place opens in a side panel. */
(function () {
  "use strict";

  const PHONE = 760; // same width as the media query in map.css
  const NEAR = 2.2; // zoomed in this far, dots open into photos
  const MAX_ZOOM = 42;
  const LOG_BANDS = 16;
  const LONG_LIST = 8;
  const SHORT_LIST = 6;
  const DEFAULT_TINT = "150,150,150";

  // [type, heading, heading when there is only one]
  const LOG_TYPES = [
    ["sight", "Sights", "Sight"],
    ["trail", "Trails", "Trail"],
    ["activity", "Activities", "Activity"],
    ["event", "Events", "Event"],
    ["food", "Food", "Food"],
    ["drive", "Drives", "Drive"],
    ["wildlife", "Wildlife", "Wildlife"],
    ["stay", "Stays", "Stay"],
    ["note", "Notes", "Note"],
  ];

  const { W, H } = MapShapes;
  const { fileName, thumbFor, formatDate, reducedMotion } = Photos;
  const el = document.getElementById("map");
  const stage = document.getElementById("map-stage");
  const countryList = document.getElementById("map-countries");
  const yearBar = document.getElementById("map-years");

  // Filled in once from the site's JSON files.
  let places = []; // {name, country, x, y, photos, tint, pin}, one per photographed location
  let logPlaces = []; // {name, country, x, y, entries}, logged but not photographed
  let countries = []; // {name, entries}
  let years = [];
  let logGroups = new Map();
  let shapes = null;
  let photoInfo = {}; // {filename: {ratio, tint, glow}}

  // What is showing.
  let chosenYears = []; // empty means all
  let openCountry = "";
  let openPlace = null;
  let introYear = "";
  let introTimers = null;
  let revealed = null; // places shown so far by the intro; null means all
  let photoIndex = 0;
  let expanded = new Set(); // log headings showing their full list

  // The map itself.
  let width = 0;
  let height = 0;
  let homeScale = 1;
  let home = d3.zoomIdentity;
  let transform = d3.zoomIdentity;
  let transformBeforePanel = null;
  let transformWithPanel = null;
  let focusAfterPanel = null;
  let canvas, svg, layer, zoom, logBands, logTree, countryPaths, card, ring, panel;

  const isPhone = () => width < PHONE;
  const isNear = (t) => t.k > homeScale * NEAR;
  const isYearShown = (year) => !chosenYears.length || chosenYears.includes(year);
  const yearOf = (photo) => photo.date.slice(0, 4);
  const shownPhotos = (place) => place.photos.filter((p) => isYearShown(yearOf(p)));
  const isShown = (place) => (!revealed || revealed.has(place)) && shownPhotos(place).length > 0;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const pinUrl = (photo) => `photos/pins/${encodeURIComponent(fileName(photo))}`;
  const cssUrl = (url) => `url("${url.replace(/"/g, "%22")}")`;

  function node(tag, className, text, parent) {
    const n = document.createElement(tag);
    if (tag === "button") n.type = "button";
    if (className) n.className = className;
    if (text) n.textContent = text;
    if (parent) parent.append(n);
    return n;
  }

  /* ---- Data ---- */

  function readData(world, states, data, locations, logs, info) {
    photoInfo = info;
    const at = (name) => {
      const spot = locations[name];
      if (!spot) return null; // not geocoded yet
      const [x, y] = MapShapes.project([spot.lng, spot.lat]);
      return { x, y };
    };

    logGroups = LogCard.groupByLocation(logs);
    LogCard.photosByLocation(data.photos.filter((p) => p.date)).forEach((photos, name) => {
      const spot = at(name);
      if (!spot) return;
      const group = logGroups.get(name);
      const tint = (info[fileName(photos[0])] || {}).tint || DEFAULT_TINT;
      places.push({ name, country: group ? group.country : "", photos, tint, ...spot });
    });
    const photographed = new Set(places.map((p) => p.name));
    logGroups.forEach((group, name) => {
      const spot = at(name);
      if (spot && !photographed.has(name)) {
        logPlaces.push({ name, country: group.country, entries: group.entries.length, ...spot });
      }
    });

    shapes = MapShapes.build(world, states, places.concat(logPlaces));

    const entries = d3.rollup(logs, (list) => list.length, (e) => e.country);
    countries = Array.from(new Set(places.concat(logPlaces).map((p) => p.country)), (name) => ({
      name,
      entries: entries.get(name) || 0,
    }));
    const photoCount = (name) => d3.sum(places, (p) => (p.country === name ? p.photos.length : 0));
    countries.sort((a, b) => photoCount(b.name) - photoCount(a.name) || b.entries - a.entries);
    years = Array.from(new Set(places.flatMap((p) => p.photos.map(yearOf)))).sort();
  }

  /* ---- Building the map ---- */

  function build() {
    canvas = node("canvas", "", "", el);
    canvas.width = W;
    canvas.height = H;

    svg = d3.select(el).append("svg");
    const world = svg.append("g").attr("class", "map-world");
    const path = (d, className) => world.append("path").attr("d", d).attr("class", className);
    path(`M-3000,-3000H5000V4000H-3000Z${shapes.land}`, "map-sea");
    path(shapes.states, "map-line map-states");
    // Short pieces, so only the borders on screen are drawn while zooming.
    shapes.borders.forEach((d) => path(d, "map-line"));

    countryPaths = new Map(countries.map(({ name }) => [name, path(shapes.countries[name], "map-country")
      .on("click", (e) => {
        e.stopPropagation();
        onTap(e, name);
      })
      .on("pointermove", (e) => onHover(e, name))
      .on("pointerleave", () => showCard(null))]));

    const bands = Array.from({ length: LOG_BANDS }, () => "");
    logPlaces.forEach((p) => { bands[bandOf(p)] += `M${p.x},${p.y}h0`; });
    logBands = bands.map((d) => path(d || "M0,0", "map-log-dots").node());
    logTree = d3.quadtree(logPlaces, (p) => p.x, (p) => p.y);

    layer = node("div", "", "", el);
    places.forEach((place) => {
      const pin = place.pin = node("button", "pin is-hidden", "", layer);
      pin.tabIndex = -1;
      pin.setAttribute("aria-label", place.name);
      node("i", "pin-dot", "", pin);
      node("i", "pin-photo", "", pin);
      const hover = () => {
        if (openPlace === place) return;
        const [dx, dy] = place.nudge || [0, 0];
        showCard({ place, x: transform.applyX(place.x) + dx, y: transform.applyY(place.y) + dy });
      };
      pin.addEventListener("click", () => openPanel(place, pin));
      pin.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") hover(); });
      pin.addEventListener("focus", () => { if (pin.matches(":focus-visible")) hover(); });
      pin.addEventListener("pointerleave", () => showCard(null));
      pin.addEventListener("blur", () => showCard(null));
    });
    ring = node("i", "map-ring", "", layer);

    card = node("div", "map-card", "", el);
    panel = node("section", "panel", "", stage);
    panel.setAttribute("role", "dialog");
    panel.inert = true;

    zoom = d3.zoom()
      .on("start", () => showCard(null))
      .on("zoom", (e) => applyTransform(e.transform))
      .on("end", () => layoutPins(transform));
    svg.call(zoom).on("dblclick.zoom", null).on("click", (e) => onTap(e, ""));

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (openPlace) closePanel();
      else if (openCountry) goTo("");
    });

    fit();
    new ResizeObserver(() => {
      if (el.clientWidth !== width || el.clientHeight !== height) fit();
    }).observe(el);
    el.classList.add("is-ready");
  }

  const bandOf = (p) => Math.max(0, Math.min(LOG_BANDS - 1, Math.floor((1 - p.x / W) * LOG_BANDS)));

  function fit() {
    width = el.clientWidth;
    height = el.clientHeight;
    if (!width || !height) return;
    // A phone leaves out the empty Pacific, so the countries are larger.
    const [x0, x1] = isPhone() ? [190, 1330] : [0, W];
    homeScale = isPhone() ? width / (x1 - x0) : Math.min(width / W, height / H);
    home = d3.zoomIdentity
      .translate((width - (x0 + x1) * homeScale) / 2, (height - H * homeScale) / 2)
      .scale(homeScale);
    zoom.extent([[0, 0], [width, height]])
      .scaleExtent([homeScale, homeScale * MAX_ZOOM])
      .translateExtent([[isPhone() ? 0 : -200, -260], [W + 200, H + 260]]);
    transformBeforePanel = null;
    svg.interrupt().call(zoom.transform, openCountry ? frameCountry(openCountry) : home);
  }

  function applyTransform(t) {
    transform = t;
    canvas.style.transform = `translate(${t.x}px,${t.y}px) scale(${t.k})`;
    canvas.style.opacity = Math.max(0.06, 1 - 0.3 * Math.log2(Math.max(1, t.k / homeScale)));
    svg.select(".map-world").attr("transform", t);
    places.forEach((p) => { p.pin.style.transform = `translate(${t.applyX(p.x)}px,${t.applyY(p.y)}px)`; });
    if (openPlace) placeRing();
  }

  function placeRing() {
    const [dx, dy] = openPlace.nudge || [0, 0];
    ring.style.transform =
      `translate(${transform.applyX(openPlace.x) + dx}px,${transform.applyY(openPlace.y) + dy}px)`;
  }

  function moveTo(t, duration) {
    if (reducedMotion()) svg.interrupt().call(zoom.transform, t);
    else svg.transition().duration(duration).ease(d3.easeCubicInOut).call(zoom.transform, t);
  }

  /** Frames the part of a country that was visited, or all of a small one. */
  function frameCountry(name) {
    const [bx0, by0, bx1, by1] = shapes.bounds[name];
    const visited = places.concat(logPlaces).filter((p) => p.country === name);
    const [x0, x1] = d3.extent(visited, (p) => p.x);
    const [y0, y1] = d3.extent(visited, (p) => p.y);
    const [left, right, top] = isPhone() ? [30, 30, 34] : [230, 110, 60];
    const w = Math.max(80, width - left - right);
    const h = Math.max(80, height - top * 2);

    const whole = Math.min(w / (bx1 - bx0), h / (by1 - by0));
    const share = Math.max((x1 - x0) / (bx1 - bx0), (y1 - y0) / (by1 - by0));
    const closest = whole * (share < 0.3 && whole < 20 ? 2.6 : 1.1);
    const k = Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, y1 - y0), closest, homeScale * MAX_ZOOM);
    const [cx, cy] = k <= whole * 1.01
      ? [(bx0 + bx1) / 2, (by0 + by1) / 2]
      : [(x0 + x1) / 2, (y0 + y1) / 2];
    return d3.zoomIdentity.translate(left + w / 2 - cx * k, top + h / 2 - cy * k).scale(k);
  }

  function goTo(name) {
    finishIntro();
    showCard(null);
    closePanel({ stay: true });
    openCountry = name;
    countryPaths.forEach((path, country) => path.classed("is-open", country === name));
    renderCountries();
    const target = name ? frameCountry(name) : home;
    // Going out, photos close up at once; going in, they open just before arriving.
    if (!name) layoutPins(target);
    else setTimeout(() => { if (openCountry === name && !openPlace) layoutPins(target); }, reducedMotion() ? 0 : 800);
    moveTo(target, 1250);
  }

  /* ---- Pins and glow ---- */

  let pinPhotosLoaded = false;

  function loadPinPhotos() {
    if (pinPhotosLoaded) return;
    pinPhotosLoaded = true;
    places.forEach(paintPin);
  }

  /** The newest photo from the chosen years; the thumbnail stands in until the
      sync job has made a small pin picture. */
  function paintPin(place) {
    const photo = shownPhotos(place)[0];
    if (!photo || place.pinPhoto === photo) return;
    place.pinPhoto = photo;
    place.pin.lastChild.style.backgroundImage = photoInfo[fileName(photo)]
      ? cssUrl(pinUrl(photo))
      : cssUrl(thumbFor(photo));
  }

  /** Decides which pins are large photos, small photos or dots at this zoom,
      and nudges crowded ones apart. */
  function layoutPins(t) {
    const near = isNear(t);
    const phone = isPhone();
    el.classList.toggle("is-near", near);
    if (near) loadPinPhotos();

    const shown = places.filter(isShown).map((place) => ({
      place,
      x: t.applyX(place.x),
      y: t.applyY(place.y),
    }));
    const neighbours = (a, distance) =>
      shown.filter((b) => b !== a && Math.hypot(a.x - b.x, a.y - b.y) < distance).length;

    const big = [];
    const small = [];
    if (near) {
      shown.sort((a, b) => (b.place === openPlace) - (a.place === openPlace));
      shown.forEach((spot) => {
        const roomy = phone || spot.place === openPlace || !neighbours(spot, 34);
        if (roomy && big.every((b) => Math.hypot(b.x - spot.x, b.y - spot.y) > 60)) big.push(spot);
        else if (!phone || neighbours(spot, 24) < 2) small.push(spot);
      });
    }

    // Each circle still sits at its place: never moved by more than 16px.
    const circles = big.map((s) => ({ spot: s, r: 27, x: s.x, y: s.y, fx: s.x, fy: s.y }))
      .concat(small.map((s) => ({ spot: s, r: 13.5, x: s.x, y: s.y })));
    d3.forceSimulation(circles).stop()
      .force("x", d3.forceX((c) => c.spot.x).strength(0.12))
      .force("y", d3.forceY((c) => c.spot.y).strength(0.12))
      .force("apart", d3.forceCollide((c) => c.r).strength(0.9).iterations(2))
      .tick(60);
    const nudges = new Map(circles.map((c) => {
      const dx = c.x - c.spot.x;
      const dy = c.y - c.spot.y;
      const limit = Math.min(1, 16 / (Math.hypot(dx, dy) || 1));
      return [c.spot.place, [dx * limit, dy * limit]];
    }));

    const visible = new Set(shown.map((s) => s.place));
    const bigPlaces = new Set(big.map((s) => s.place));
    const smallPlaces = new Set(small.map((s) => s.place));
    places.forEach((place) => {
      const { classList, style } = place.pin;
      classList.toggle("is-hidden", !visible.has(place));
      classList.toggle("is-big", bigPlaces.has(place));
      classList.toggle("is-small", smallPlaces.has(place));
      classList.toggle("is-open", place === openPlace);
      place.pin.tabIndex = near && visible.has(place) ? 0 : -1;
      place.nudge = nudges.get(place) || [0, 0];
      style.setProperty("--nudge", place.nudge.map((v) => v.toFixed(1) + "px").join(" "));
    });
    if (openPlace) placeRing();
  }

  function glow({ x, y }, radius, rgb, strength) {
    const c = canvas.getContext("2d");
    const g = c.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(${rgb},${strength})`);
    g.addColorStop(0.45, `rgba(${rgb},${strength * 0.45})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  const glowLog = (p) => glow(p, 8, "190,190,190", 0.3);
  const glowPhoto = (p) => glow(p, 12, p.tint, 0.85);

  /** The land lights up only around places visited, in their photo's colour. */
  function paint() {
    canvas.getContext("2d").clearRect(0, 0, W, H);
    logPlaces.forEach(glowLog);
    places.filter(isShown).forEach(glowPhoto);
    if (pinPhotosLoaded) places.forEach(paintPin);
    layoutPins(transform);
  }

  /* ---- Intro: log dots sweep in from east to west, then photos by date ---- */

  function startIntro() {
    introTimers = [];
    revealed = new Set();
    const at = (ms, f) => introTimers.push(setTimeout(f, ms));
    renderYears();

    logBands.forEach((band, i) => at(250 + i * 85, () => {
      band.classList.add("is-shown");
      logPlaces.filter((p) => bandOf(p) === i).forEach(glowLog);
    }));

    let time = 1750;
    let year = "";
    const firstVisit = (p) => d3.min(p.photos, (photo) => photo.date);
    d3.sort(places, firstVisit).forEach((place) => {
      const visitYear = firstVisit(place).slice(0, 4);
      if (visitYear !== year) {
        if (year) time += 260;
        year = visitYear;
        at(time, () => {
          introYear = visitYear;
          renderYears();
        });
      }
      at(time, () => {
        revealed.add(place);
        glowPhoto(place);
        place.pin.classList.remove("is-hidden");
      });
      time += 38;
    });
    at(time + 500, finishIntro);
  }

  function finishIntro() {
    if (!introTimers) return;
    introTimers.forEach(clearTimeout);
    introTimers = null;
    showEverything();
  }

  function showEverything() {
    revealed = null;
    introYear = "";
    logBands.forEach((band) => band.classList.add("is-shown"));
    renderYears();
    paint();
  }

  /* ---- Country list and years ---- */

  function renderCountries() {
    if (!countryList.children.length) {
      [""].concat(countries.map((c) => c.name)).forEach((name) => {
        const button = node("button", "", name || "World", countryList);
        node("span", "", "", button);
        button.dataset.country = name;
        button.addEventListener("click", () => goTo(name));
      });
    }
    Array.from(countryList.children).forEach((button) => {
      const { country } = button.dataset;
      const count = d3.sum(places, (p) => (!country || p.country === country ? shownPhotos(p).length : 0));
      button.setAttribute("aria-pressed", country === openCountry);
      button.lastChild.textContent = count || "";
    });
  }

  function renderYears() {
    if (!yearBar.children.length) {
      ["All years"].concat(years).forEach((label, i) => {
        const button = node("button", "", label, yearBar);
        button.dataset.year = i ? label : "";
        button.addEventListener("click", () => toggleYear(button.dataset.year));
      });
    }
    Array.from(yearBar.children).forEach((button) => {
      const { year } = button.dataset;
      const pressed = year ? chosenYears.includes(year) : !chosenYears.length;
      button.setAttribute("aria-pressed", pressed);
      button.classList.toggle("is-on", introTimers ? !!year && year === introYear : pressed);
      button.classList.toggle("is-past", !!introTimers && !!year && year < introYear);
    });
  }

  function toggleYear(year) {
    finishIntro();
    if (!year) chosenYears = [];
    else if (chosenYears.includes(year)) chosenYears = chosenYears.filter((y) => y !== year);
    else chosenYears = chosenYears.concat(year);
    if (chosenYears.length === years.length) chosenYears = [];
    renderYears();
    renderCountries();
    paint();
    if (!openPlace) return;
    if ((openPlace.photos && shownPhotos(openPlace).length) || logGroups.has(openPlace.name)) renderPanel();
    else closePanel();
  }

  /* ---- Pointing and tapping ---- */

  function nearestLog(x, y, reach) {
    return logTree.find(transform.invertX(x), transform.invertY(y), reach / transform.k);
  }

  function onHover(e, country) {
    if (e.pointerType === "touch") return;
    const [x, y] = d3.pointer(e, el);
    const log = isNear(transform) && nearestLog(x, y, 12);
    if (log) {
      return showCard({
        x: transform.applyX(log.x),
        y: transform.applyY(log.y),
        title: log.name,
        text: plural(log.entries, "entry", "entries") + " in the logs",
      });
    }
    if (country === openCountry) return showCard(null);
    const photos = d3.sum(places, (p) => (p.country === country ? shownPhotos(p).length : 0));
    const { entries } = countries.find((c) => c.name === country);
    showCard({
      x,
      y: y - 6,
      title: country,
      text: [
        photos && plural(photos, "photo", "photos"),
        entries && plural(entries, "entry", "entries") + " in the logs",
      ].filter(Boolean).join(", "),
    });
  }

  function showCard(about) {
    card.classList.toggle("is-shown", !!about);
    if (!about) return;
    card.textContent = "";
    const { place } = about;
    if (place) {
      const photos = shownPhotos(place);
      if (!photos.length) return card.classList.remove("is-shown");
      const img = node("img", "", "", card);
      img.alt = "";
      img.src = thumbFor(photos[0]);
      about.title = place.name;
      about.text = plural(photos.length, "photo", "photos") + ", " +
        Array.from(new Set(photos.map(yearOf))).join(", ");
    }
    const text = node("p", "", "", card);
    node("b", "", about.title, text);
    text.append(about.text);

    const gap = place ? 32 : 14;
    const above = about.y - card.offsetHeight - gap;
    const x = Math.max(8, Math.min(width - card.offsetWidth - 8, about.x - card.offsetWidth / 2));
    const y = above > 4 ? above : Math.min(height - card.offsetHeight - 4, about.y + gap);
    card.style.transform = `translate(${x}px,${y}px)`;
  }

  /** A tap opens the nearest place within reach, else closes the panel, else
      goes to the country. */
  function onTap(e, country) {
    const [x, y] = d3.pointer(e, el);
    if (isNear(transform)) {
      let reach = matchMedia("(pointer: coarse)").matches ? 24 : 14;
      let best = nearestLog(x, y, reach) || null;
      const distance = (p) => Math.hypot(transform.applyX(p.x) - x, transform.applyY(p.y) - y);
      if (best) reach = distance(best);
      places.filter(isShown).forEach((p) => {
        if (distance(p) < reach) {
          reach = distance(p);
          best = p;
        }
      });
      if (best) return openPanel(best);
    }
    if (openPlace) return closePanel();
    goTo(country !== openCountry ? country : "");
  }

  /* ---- Place panel ---- */

  function openPanel(place, from) {
    finishIntro();
    showCard(null);
    if (openPlace === place) return;
    const wasOpen = !!openPlace;
    if (!wasOpen) {
      transformBeforePanel = transform;
      focusAfterPanel = from || null;
    }

    // Where the photo is now, before the panel or the map moves it.
    const pinSize = !place.pin ? 0
      : place.pin.classList.contains("is-big") ? 52
      : place.pin.classList.contains("is-small") ? 26 : 0;
    const [dx, dy] = place.nudge || [0, 0];
    const x = transform.applyX(place.x);
    const y = transform.applyY(place.y);

    openPlace = place;
    photoIndex = 0;
    expanded = new Set();
    panel.style.setProperty("--tint", place.tint || "120,120,120");
    ring.className = "map-ring is-shown" + (place.photos ? "" : " is-dot");
    renderPanel();
    panel.scrollTop = 0;

    // Slide the map along if the panel would cover the place.
    const phone = isPhone();
    const room = phone ? width : width - 480;
    const offSide = !phone && (x > room - 50 || x < 60);
    const offEnd = y < 50 || y > height - 40;
    transformWithPanel = transform;
    if (offSide || offEnd) {
      const toX = phone ? width / 2 : x < 60 ? 330 : x > room - 50 ? room - 90 : x;
      const toY = offEnd ? height / 2 : y;
      transformWithPanel = d3.zoomIdentity
        .translate(toX - place.x * transform.k, toY - place.y * transform.k)
        .scale(transform.k);
      moveTo(transformWithPanel, 550);
    }
    stage.classList.toggle("is-slid", !phone && (offSide || stage.classList.contains("is-slid")));
    layoutPins(transform);
    placeRing();

    panel.inert = false;
    panel.classList.add("is-open");
    panel.querySelector(".panel-close").focus({ preventScroll: true });
    if (phone) window.scrollTo({ top: 0, behavior: reducedMotion() ? "instant" : "smooth" });
    else if (pinSize && !wasOpen && !reducedMotion()) flyPhoto(x + dx, y + dy, pinSize);
  }

  function closePanel({ stay = false } = {}) {
    if (!openPlace) return;
    const focusTo = focusAfterPanel;
    const t = transform;
    const w = transformWithPanel;
    const untouched = w && Math.abs(w.x - t.x) + Math.abs(w.y - t.y) < 1 && w.k === t.k;
    openPlace = null;
    panel.classList.remove("is-open");
    panel.inert = true;
    ring.className = "map-ring";
    stage.classList.remove("is-slid");
    if (stay) return;
    // Slide back, unless the map has been moved since.
    if (untouched && transformBeforePanel && transformBeforePanel !== t) moveTo(transformBeforePanel, 550);
    layoutPins(transform);
    if (focusTo) focusTo.focus({ preventScroll: true });
  }

  /** The round photo on the map grows into the one in the panel. */
  function flyPhoto(x, y, size) {
    const img = panel.querySelector(".panel-photo img");
    const place = openPlace;
    const started = performance.now();
    img.decode().then(() => {
      // On a slow connection the moment has passed; the photo just appears.
      if (openPlace !== place || !img.isConnected || performance.now() - started > 350) return;
      const copy = img.cloneNode();
      copy.className = "flying-photo";
      img.style.visibility = "hidden";
      stage.append(copy);
      const box = (left, top, w, h, radius) => ({
        left: left + "px",
        top: top + "px",
        width: w + "px",
        height: h + "px",
        borderRadius: radius + "px",
      });
      const flight = copy.animate([
        box(x - size / 2, y - size / 2, size, size, size / 2),
        box(panel.offsetLeft + img.offsetLeft, panel.offsetTop + img.offsetTop, img.offsetWidth, img.offsetHeight, 4),
      ], { duration: 480, easing: "cubic-bezier(.3,.7,.2,1)", fill: "forwards" });
      flight.onfinish = flight.oncancel = () => {
        img.style.visibility = "";
        copy.remove();
      };
    }, () => {});
  }

  /** "Bixby Bridge, California" with no logs titles as "Bixby Bridge". */
  function titleFor(place) {
    const group = logGroups.get(place.name);
    if (group) return [LogCard.groupTitle(group), LogCard.groupSubtitle(group)];
    const [title, ...rest] = place.name.split(", ");
    return [title, rest.concat(rest.includes(place.country) ? [] : place.country).join(", ")];
  }

  function renderPanel() {
    const photos = openPlace.photos ? shownPhotos(openPlace) : [];
    const hadFocus = panel.contains(document.activeElement);
    panel.textContent = "";

    const close = node("button", "panel-close", "×", panel);
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", () => closePanel());
    const [title, region] = titleFor(openPlace);
    node("h2", "", title, panel);
    node("p", "panel-region", region, panel);
    panel.setAttribute("aria-label", title);

    if (photos.length) renderPanelPhotos(photos);
    const group = logGroups.get(openPlace.name);
    if (group) renderPanelLogs(group.entries, title, photos.length > 0);
    if (hadFocus) close.focus({ preventScroll: true });
  }

  function renderPanelPhotos(photos) {
    const hero = node("button", "panel-photo", "", panel);
    const img = node("img", "", "", hero);
    const caption = node("p", "panel-caption", "", panel);
    const strip = photos.length > 1 && node("div", "panel-strip", "", panel);

    const select = (i) => {
      photoIndex = i;
      const photo = photos[i];
      const ratio = ratioOf(photo);
      hero.style.aspectRatio = Math.max(ratio, 0.95);
      img.style.aspectRatio = ratio;
      img.src = thumbFor(photo);
      img.alt = photo.caption || photo.location;
      hero.setAttribute("aria-label", "Open full screen: " + (photo.caption || photo.location));
      caption.textContent = "";
      if (photo.caption) node("b", "", photo.caption, caption);
      caption.append(formatDate(photo.date));
      if (strip) {
        Array.from(strip.children).forEach((b, k) => b.setAttribute("aria-pressed", k === i));
      }
    };

    if (strip) {
      photos.forEach((photo, i) => {
        const button = node("button", "", "", strip);
        button.setAttribute("aria-label", `Photo ${i + 1} of ${photos.length}`);
        button.style.backgroundImage = cssUrl(photoInfo[fileName(photo)] ? pinUrl(photo) : thumbFor(photo));
        button.addEventListener("click", () => select(i));
      });
    }
    hero.addEventListener("click", () => showPhoto(photoIndex));
    select(Math.min(photoIndex, photos.length - 1));
  }

  const hasDetails = (entry) => (entry.notes || []).length > 0 || (entry.items || []).length > 0;

  function renderPanelLogs(entries, title, hasPhotos) {
    // A lone entry that only repeats the heading above it adds nothing.
    const repeatsTitle = entries.length === 1 && entries[0].name === title;
    if (repeatsTitle && hasPhotos && !hasDetails(entries[0]) && !entries[0].verdict) return;

    const box = node("div", "panel-logs", "", panel);
    LOG_TYPES.forEach(([type, many, one]) => {
      let list = entries.filter((e) => e.type === type);
      if (!list.length) return;
      const section = node("section", "", "", box);
      const heading = node("h3", "", list.length > 1 ? many : one, section);
      if (list.length > 1) node("span", "", String(list.length), heading);

      // Long lists start short, led by the entries that say something.
      const total = list.length;
      const isLong = total > LONG_LIST;
      const isExpanded = expanded.has(type);
      if (isLong) {
        list = list.filter(hasDetails).concat(list.filter((e) => !hasDetails(e)));
        if (!isExpanded) list = list.slice(0, SHORT_LIST);
      }
      if (!repeatsTitle || hasDetails(list[0]) || list[0].verdict) {
        const ul = node("ul", "", "", section);
        list.forEach((entry) => renderEntry(entry, repeatsTitle, ul));
      }
      if (!isLong) return;

      const more = node("button", "panel-more",
        isExpanded ? "Show fewer" : `Show ${total - SHORT_LIST} more`, section);
      more.dataset.type = type;
      more.setAttribute("aria-expanded", isExpanded);
      more.addEventListener("click", () => {
        const { scrollTop } = panel;
        if (isExpanded) expanded.delete(type);
        else expanded.add(type);
        renderPanel();
        panel.scrollTop = scrollTop;
        const again = panel.querySelector(`.panel-more[data-type="${type}"]`);
        again.focus({ preventScroll: true });
        if (isExpanded) again.scrollIntoView({ block: "nearest" });
      });
    });
  }

  function renderEntry(entry, hideName, list) {
    const li = node("li", "", "", list);
    const verdict = (text, parent) => {
      if (text) node("span", "verdict is-" + LogCard.slugify(text), text, parent);
    };
    if (!hideName) li.append(entry.name);
    verdict(entry.verdict, li);
    (entry.notes || []).forEach((note) => node("p", "", note, li));
    (entry.items || []).forEach((item) => {
      const line = node("p", "", [item.name].concat(item.notes || []).join(". "), li);
      verdict(item.verdict, line);
    });
  }

  /* ---- Full-screen photo ---- */

  const ratioOf = (photo) => (photoInfo[fileName(photo)] || {}).ratio || 1.5;

  const viewer = Photos.createViewer({
    onStep(direction) {
      const { length } = shownPhotos(openPlace);
      showPhoto((photoIndex + direction + length) % length);
    },
    onClose() {
      viewer.hide();
      renderPanel(); // on the photo last viewed
      panel.querySelector(".panel-photo").focus({ preventScroll: true });
    },
  });

  function showPhoto(index) {
    const photos = shownPhotos(openPlace);
    photoIndex = index;
    viewer.show(photos[index], { ratio: ratioOf(photos[index]), index, total: photos.length, count: true });
  }

  /* ---- Start ---- */

  const load = (url) => fetch(url).then((res) => {
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json();
  });
  // The photos still show if the logs or extras fail to load.
  const optional = (url, fallback) => load(url).catch((err) => {
    console.error("Could not load", err);
    return fallback;
  });

  Promise.all([
    load("vendor/countries-50m.json"),
    load("vendor/us-states-10m.json"),
    load("photos.json"),
    load("locations.json"),
    optional("logs.json", { entries: [] }),
    optional("photo-info.json", {}),
  ]).then(([world, states, data, locations, logs, info]) => {
    Photos.renderOwner(data.profile);
    document.title = data.profile.name + " — Travel";
    readData(world, states, data, locations, logs.entries || [], info);
    build();
    renderCountries();
    if (reducedMotion()) showEverything();
    else startIntro();
  }).catch((err) => {
    console.error("Failed to load the map:", err);
    el.classList.add("is-ready");
    el.style.background = "none";
    node("p", "load-error", "Could not load the map. Please try again.", el);
  });
})();
