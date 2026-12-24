/* Logs page: every country in a list. One opens at a time, showing its map and
   regions, and the chosen region's places with their photos and entries. */
(function () {
  "use strict";

  const LONG_LIST = 12;
  const SHORT_LIST = 8;
  const FOLD_MS = 550; // same as the transition in logs.css
  const BIG_MAP = 20; // a country with more regions than this gets a wide map

  // Photo behind a country's name. Without one, it is the country's newest
  // wide photo.
  const COVERS = {
    "Canada": "2026-10-03_Toronto,_Canada_1.jpg",
    "India": "2022-06-04_Idukki_Reservoir.jpg",
    "Japan": "2024-03-29_Fujikawaguchiko,_Japan_2.JPG",
    "Switzerland": "2019-07-11_Switzerland.JPG",
    "United States": "2026-11-05_Goosenecks_State_Park.JPG",
  };

  const { fileName, thumbFor, formatDate, reducedMotion } = Photos;
  const { hasDetails, slugify } = LogCard;
  const content = document.getElementById("logs");

  let countries = [];
  let photoInfo = {}; // {filename: {ratio, tint, glow}}
  let locations = {};
  let opened = null; // the open country
  let foldRun = 0;

  const collator = new Intl.Collator("en", { sensitivity: "base" });
  const byName = (a, b) => collator.compare(a.name, b.name);
  const infoFor = (photo) => photoInfo[fileName(photo)] || {};
  const ratioOf = (photo) => infoFor(photo).ratio || 1.5;

  function node(tag, className, text, parent) {
    const n = document.createElement(tag);
    if (tag === "button") n.type = "button";
    if (className) n.className = className;
    if (text) n.textContent = text;
    if (parent) parent.append(n);
    return n;
  }

  function svgNode(tag, attributes, parent) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attributes).forEach(([name, value]) => n.setAttribute(name, value));
    parent.append(n);
    return n;
  }

  function groupBy(list, keyOf) {
    const groups = new Map();
    list.forEach((item) => {
      const key = keyOf(item);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    return groups;
  }

  /* ---- Data ----
     country {name, id, entries, regions}
     region {name, id, entries, places}
     place {name, id, entries, photos, isMixed}, isMixed for the one-stop
     places gathered under "Elsewhere in ..." */

  function buildCountries(entries, photos) {
    const photosAt = LogCard.photosByLocation(photos);
    const logged = new Set(entries.map((e) => e.location));
    const used = new Set();

    /** Newest first. Two places can share a location; the first keeps its photos. */
    const takePhotos = (names) => Array.from(new Set(names))
      .flatMap((name) => photosAt.get(name) || [])
      .filter((photo) => !used.has(photo) && used.add(photo))
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const locationsOf = (list) => list.map((e) => e.location).filter(Boolean);
    const photoCount = (list) => new Set(locationsOf(list).flatMap((name) => photosAt.get(name) || [])).size;

    function buildPlaces(region) {
      const areas = groupBy(region.entries, (e) => (e.area === region.name ? "" : e.area || ""));
      const places = [];
      const rest = [];
      areas.forEach((list, area) => {
        if (area && (list.length > 1 || areas.size === 1 || photoCount(list) > 1)) {
          places.push({ name: area, id: `${region.id}-${slugify(area)}`, entries: list });
        } else {
          rest.push(...list);
        }
      });
      places.sort(byName);
      places.forEach((place) => { place.photos = takePhotos(locationsOf(place.entries)); });

      // A photographed place with no log entry still belongs to its region.
      const unlogged = Array.from(photosAt.keys())
        .filter((name) => !logged.has(name) && name.endsWith(", " + region.name));
      if (rest.length || unlogged.length) {
        places.push({
          name: places.length ? `Elsewhere in ${region.name}` : "",
          id: `${region.id}-elsewhere`,
          entries: rest,
          photos: takePhotos(locationsOf(rest).concat(unlogged)),
          isMixed: true,
        });
      }
      return places;
    }

    return Array.from(groupBy(entries, (e) => e.country), ([name, list]) => ({
      name,
      id: slugify(name),
      entries: list,
      regions: Array.from(groupBy(list, (e) => e.region), ([region, regionEntries]) => ({
        name: region,
        id: slugify(region),
        entries: regionEntries,
      })).sort(byName),
    })).sort(byName).map((country) => {
      country.regions.forEach((region) => { region.places = buildPlaces(region); });
      return country;
    });
  }

  /* ---- The list of countries ---- */

  function coverFor(country) {
    const photos = country.regions.flatMap((r) => r.places.flatMap((p) => p.photos));
    return photos.find((p) => fileName(p) === COVERS[country.name]) ||
      photos.filter((p) => ratioOf(p) > 1.3).sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
  }

  function renderCountry(country) {
    const section = node("section", "country", "", content);
    section.id = country.id;
    country.section = section;

    const heading = node("h2", "", "", section);
    const button = node("button", "country-name", "", heading);
    button.setAttribute("aria-expanded", "false");
    country.button = button;

    const cover = coverFor(country);
    const tint = cover && infoFor(cover).tint;
    if (tint) {
      const mix = (amount, base) => tint.split(",")
        .map((v) => Math.round(v * amount + base * (1 - amount))).join(",");
      section.style.setProperty("--back", `rgb(${mix(0.44, 6)})`);
      section.style.setProperty("--dim", `rgb(${mix(0.35, 255)})`);
    }
    if (cover) {
      const img = node("img", "country-photo", "", button);
      img.alt = "";
      img.src = thumbFor(cover);
    }

    const text = node("span", "country-text", "", button);
    node("span", "country-title", country.name, text);
    const count = country.entries.length;
    // The space keeps the name and count apart for screen readers.
    text.append(" ");
    node("span", "country-count", `${count} ${count === 1 ? "entry" : "entries"}`, text);

    const fold = node("div", "fold", "", section);
    country.fold = node("div", "fold-inner", "", fold);
    button.addEventListener("click", () => {
      if (opened === country) closeCountry();
      else openCountry(country, 0, true);
    });
  }

  function closeCountry() {
    const closing = opened;
    opened = null;
    foldAway(closing);
    setUrl("");
  }

  function foldAway(country) {
    country.section.classList.remove("is-open");
    country.button.setAttribute("aria-expanded", "false");
    country.fold.inert = true;
    setTimeout(() => {
      if (opened !== country) country.fold.textContent = "";
    }, reducedMotion() ? 0 : FOLD_MS);
  }

  function openCountry(country, regionIndex, glide) {
    const from = country.section.getBoundingClientRect().top;
    const previous = opened;
    opened = country;
    country.fold.inert = false;
    renderInside(country, regionIndex);
    country.fold.getBoundingClientRect(); // so that opening starts from closed
    country.section.classList.add("is-open");
    country.button.setAttribute("aria-expanded", "true");
    if (previous && previous !== country) foldAway(previous);
    if (!glide) return;
    setUrl("#" + country.id);
    glideToTop(country.section, from);
  }

  const stickyHeight = () =>
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sticky-height"));

  /** Brings a section to the top of the page and keeps it on course while the
      country above it folds away. Scrolling by hand takes over. */
  function glideToTop(section, from) {
    const run = ++foldRun;
    const to = stickyHeight();
    const put = (top) => window.scrollBy({
      top: section.getBoundingClientRect().top - top,
      behavior: "instant",
    });
    // The fold is emptied by a timer, after which the page has its final height.
    if (reducedMotion()) return void setTimeout(() => put(to), 0);

    let stopped = false;
    const stop = () => { stopped = true; };
    const manual = ["wheel", "touchmove"];
    manual.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    const start = performance.now();
    const tick = () => {
      const done = Math.min(1, (performance.now() - start) / (FOLD_MS + 100));
      if (!stopped && run === foldRun) {
        put(from + (to - from) * (1 - Math.pow(1 - done, 3)));
        if (done < 1) return void requestAnimationFrame(tick);
      }
      manual.forEach((name) => window.removeEventListener(name, stop));
    };
    requestAnimationFrame(tick);
  }

  /* ---- Inside a country ---- */

  function renderInside(country, regionIndex) {
    country.fold.textContent = "";
    const inside = node("div", "country-inside", "", country.fold);
    country.map = node("div", "country-map", "", inside);
    country.map.classList.toggle("is-big", country.regions.length > BIG_MAP);

    const list = node("div", "regions", "", inside);
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Region");
    country.regionButtons = country.regions.map((region, i) => {
      const button = node("button", "", "", list);
      node("span", "", region.name, button);
      node("span", "region-count", String(region.entries.length), button);
      button.addEventListener("click", () => {
        setUrl("?region=" + region.id);
        showRegion(country, i);
        const heading = country.log.firstChild;
        if (heading.getBoundingClientRect().top < stickyHeight()) {
          heading.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth" });
        }
      });
      return button;
    });

    country.log = node("div", "region-log", "", inside);
    node("h3", "", "", country.log).setAttribute("aria-live", "polite");
    renderMap(country);
    showRegion(country, regionIndex);

    // On a phone the regions scroll sideways.
    const current = country.regionButtons[regionIndex];
    list.scrollLeft = current.offsetLeft - list.offsetLeft - (list.clientWidth - current.offsetWidth) / 2;
  }

  function showRegion(country, index) {
    const region = country.regions[index];
    country.region = region;
    country.regionButtons.forEach((button, i) => button.setAttribute("aria-pressed", i === index));
    markPins(country);

    const heading = country.log.firstChild;
    heading.textContent = region.name;
    const photos = region.places.flatMap((place) => place.photos);
    country.log.replaceChildren(heading, ...region.places.map((place) => renderPlace(place, photos)));
  }

  function renderPlace(place, regionPhotos) {
    const section = node("section", "place");
    section.id = place.id;
    if (place.name) {
      const heading = node("h4", "", place.name, section);
      if (place.entries.length > 1) node("span", "count", String(place.entries.length), heading);
    }
    if (place.photos.length) {
      const row = node("div", "place-photos", "", section);
      place.photos.forEach((photo) => row.append(renderPhoto(photo, regionPhotos, place.isMixed)));
    }
    const types = node("div", "place-types", "", section);
    LogCard.TYPES.forEach(([type, many, one]) => {
      const entries = place.entries.filter((e) => e.type === type).sort(byName);
      if (entries.length) types.append(renderType(entries, entries.length > 1 ? many : one, place));
    });
    types.classList.toggle("is-single", types.children.length === 1);
    return section;
  }

  function renderPhoto(photo, regionPhotos, showPlace) {
    const { tint } = infoFor(photo);
    const button = node("button", "place-photo");
    button.setAttribute("aria-label", "Open photo: " +
      [photo.caption, photo.location, formatDate(photo.date)].filter(Boolean).join(", "));
    button.style.setProperty("--ratio", ratioOf(photo));
    if (tint) button.style.setProperty("--tint", tint);

    const img = node("img", "", "", button);
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("load", () => {
      // Only until the sync job has recorded a new photo's shape.
      if (!infoFor(photo).ratio) button.style.setProperty("--ratio", img.naturalWidth / img.naturalHeight);
    });
    img.addEventListener("error", () => {
      if (img.getAttribute("src") !== photo.src) img.src = photo.src;
    });
    img.src = thumbFor(photo);
    if (showPlace) node("span", "", photo.location.split(", ")[0], button);

    photo.button = button;
    button.addEventListener("click", () => showPhoto(regionPhotos, regionPhotos.indexOf(photo)));
    return button;
  }

  function renderType(entries, label, place) {
    const box = node("section");
    const heading = node("h5", "", label, box);
    if (entries.length > 1) node("span", "count", String(entries.length), heading);
    const list = node("ul", "", "", box);

    const render = (shown) => list.replaceChildren(...shown.map((entry) => {
      const { area, name, region } = entry;
      const town = place.isMixed && area && area !== name && area !== region ? area : "";
      const li = LogCard.renderEntry(entry, { place: town });
      if (entry.id !== place.id) li.id = entry.id;
      return li;
    }));
    if (entries.length <= LONG_LIST) {
      render(entries);
      return box;
    }

    // Long lists start short, favouring the entries that say something.
    const picked = new Set(entries.filter(hasDetails)
      .concat(entries.filter((e) => !hasDetails(e))).slice(0, SHORT_LIST));
    const short = entries.filter((e) => picked.has(e));
    const more = node("button", "show-all", "", box);
    const expand = (all) => {
      render(all ? entries : short);
      more.textContent = all ? "Show fewer" : `Show all ${entries.length}`;
      more.setAttribute("aria-expanded", all);
    };
    more.addEventListener("click", () => {
      const all = more.getAttribute("aria-expanded") !== "true";
      expand(all);
      if (!all) more.scrollIntoView({ block: "nearest" });
    });
    expand(entries.some((e) => !picked.has(e) && window.location.hash === "#" + e.id));
    return box;
  }

  /* ---- Country maps ----
     Drawn once the outlines have loaded; the page works without them. */

  function addMaps(world) {
    const outlines = topojson.feature(world, world.objects.countries).features;
    countries.forEach((country) => {
      const spots = Array.from(groupBy(country.entries, (e) => e.location), ([name, list]) => ({
        at: locations[name] && [locations[name].lng, locations[name].lat],
        regions: new Set(list.map((e) => e.region)),
      })).filter((spot) => spot.at);
      const mapName = country.name === "United States" ? "United States of America" : country.name;
      // The logs may spell a country differently from the map (Czechia).
      const outline = outlines.find((f) => f.properties.name === mapName) ||
        outlines.find((f) => spots.some((spot) => d3.geoContains(f, spot.at)));
      if (!outline) return;

      const big = country.regions.length > BIG_MAP;
      const [width, height] = big ? [1000, 560] : [320, 320];
      const main = mainland(outline);
      const [lng, lat] = d3.geoCentroid(main);
      const projection = big
        ? d3.geoConicEqualArea().parallels([lat - 8, lat + 8]).rotate([-lng, 0])
        : d3.geoMercator().rotate([-lng, 0]);
      projection.fitExtent([[12, 12], [width - 12, height - 12]], main);
      country.shape = {
        width,
        height,
        radius: big ? 4 : 4.5,
        path: d3.geoPath(projection).digits(1)(main),
        spots: spots.map(({ at, regions }) => ({ at: projection(at), regions })),
      };
      if (!country.button.querySelector(".country-photo")) {
        drawOutline(country.shape, country.button).classList.add("country-icon");
      }
      if (country.fold.firstChild) renderMap(country);
    });
  }

  /** The country without far-off parts (Alaska, French Guiana), which would
      leave the rest too small to read. */
  function mainland(outline) {
    if (outline.geometry.type !== "MultiPolygon") return outline;
    const parts = outline.geometry.coordinates.map((coordinates) => ({ type: "Polygon", coordinates }));
    const largest = d3.greatest(parts, d3.geoArea);
    const center = d3.geoCentroid(largest);
    // In radians. Newfoundland is far out but sizeable; Alaska's islands are not.
    const reach = (part) => (d3.geoArea(part) > d3.geoArea(largest) / 100 ? 0.52 : 0.4);
    return {
      type: "MultiPolygon",
      coordinates: parts.filter((part) => d3.geoDistance(d3.geoCentroid(part), center) < reach(part))
        .map((part) => part.coordinates),
    };
  }

  function drawOutline(shape, parent) {
    const svg = svgNode("svg", { viewBox: `0 0 ${shape.width} ${shape.height}`, "aria-hidden": "true" }, parent);
    svgNode("path", { d: shape.path }, svg);
    return svg;
  }

  function renderMap(country) {
    if (!country.shape) return;
    country.map.textContent = "";
    const svg = drawOutline(country.shape, country.map);
    country.pins = country.shape.spots.map(({ at: [cx, cy], regions }) =>
      ({ regions, circle: svgNode("circle", { cx, cy, r: country.shape.radius }, svg) }));
    markPins(country);
  }

  function markPins(country) {
    if (!country.region) return;
    (country.pins || []).forEach(({ circle, regions }) => {
      const isHere = regions.has(country.region.name);
      circle.classList.toggle("is-here", isHere);
      circle.setAttribute("r", country.shape.radius * (isHere ? 1.5 : 1));
    });
  }

  /* ---- Full-screen photo ---- */

  let viewed = [];
  let viewedIndex = 0;

  const viewer = Photos.createViewer({
    onStep: (direction) => showPhoto(viewed, (viewedIndex + direction + viewed.length) % viewed.length),
    onClose() {
      viewer.hide();
      const { button } = viewed[viewedIndex];
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: "nearest", behavior: "instant" });
    },
  });

  function showPhoto(photos, index) {
    viewed = photos;
    viewedIndex = index;
    viewer.show(photos[index], { ratio: ratioOf(photos[index]), index, total: photos.length, count: true });
  }

  /* ---- Links ----
     ?region=utah opens a region and #canada a country. #<id> also finds a place
     or an entry, with or without its region. */

  function setUrl(suffix) {
    history.replaceState(null, "", window.location.pathname + suffix);
  }

  function openFromUrl() {
    const slug = new URLSearchParams(window.location.search).get("region");
    const anchor = window.location.hash.slice(1);
    const all = countries.flatMap((country) => country.regions.map((region, index) => ({ country, region, index })));
    const owns = ({ region }) => region.id === anchor ||
      region.places.some((p) => p.id === anchor) || region.entries.some((e) => e.id === anchor ||
        // A one-stop town no longer has a heading of its own.
        `${region.id}-${slugify(e.area || "")}` === anchor);

    const named = all.find(({ region }) => region.id === slug);
    const country = !named && countries.find((c) => c.id === anchor);
    const found = named || (country && { country, index: 0 }) || (anchor && all.find(owns));
    if (!found) return;

    openCountry(found.country, found.index, false);
    const target = anchor && document.getElementById(anchor);
    const heading = found.country.log.firstChild;
    (target || (country ? found.country.section : heading)).scrollIntoView({ behavior: "instant" });
  }

  /* ---- Start ---- */

  const load = (url) => fetch(url).then((res) => {
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json();
  });
  // The logs still show if the maps or extras fail to load.
  const optional = (url, fallback) => load(url).catch((err) => {
    console.error("Could not load", err);
    return fallback;
  });

  const outlines = optional("vendor/countries-50m.json", null);

  Promise.all([
    load("logs.json"),
    load("photos.json"),
    optional("photo-info.json", {}),
    optional("locations.json", {}),
  ]).then(([logs, data, info, spots]) => {
    Photos.renderOwner(data.profile);
    document.title = data.profile.name + " — Logs";
    photoInfo = info;
    locations = spots;
    countries = buildCountries(logs.entries, data.photos);
    countries.forEach(renderCountry);
    // No opening animation when arriving on a link.
    content.classList.add("is-still");
    openFromUrl();
    requestAnimationFrame(() => requestAnimationFrame(() => content.classList.remove("is-still")));
    outlines.then((world) => { if (world) addMaps(world); });
  }).catch((err) => {
    console.error("Failed to load the logs:", err);
    content.textContent = "";
    node("p", "load-error", "Could not load the logs. Please try again.", content);
  });
})();
