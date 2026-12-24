/* Turns the vendored world and US topologies into flat (Miller) SVG paths for
   the map, and works out which country each place is in. Runs in the browser, so
   a photo from a new country needs no extra step. */
(function () {
  "use strict";

  const W = 1440;
  const SCALE = W / (2 * Math.PI);
  const RAD = Math.PI / 180;
  const miller = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * RAD));
  const TOP = miller(83.7);
  const H = Math.round((TOP - miller(-56)) * SCALE);

  const project = ([lng, lat]) => [
    W / 2 + lng * RAD * SCALE,
    (TOP - miller(Math.max(-89, lat))) * SCALE,
  ];

  const nameOf = (geometry) =>
    geometry.properties.name === "United States of America" ? "United States" : geometry.properties.name;

  /** Decodes the topology's arcs into map coordinates, in place. */
  function projectArcs(topology) {
    const { scale, translate } = topology.transform;
    topology.arcs = topology.arcs.map((arc) => {
      let x = 0;
      let y = 0;
      return arc.map((step) => {
        x += step[0];
        y += step[1];
        return project([x * scale[0] + translate[0], y * scale[1] + translate[1]]);
      });
    });
    delete topology.transform;
  }

  /** Drops points closer together than the arc's tolerance. Neighbours share
      arcs, so their borders stay joined. */
  function simplifyArcs(topology, toleranceFor) {
    topology.arcs = topology.arcs.map((arc, i) => {
      const tolerance = toleranceFor(i);
      let last = arc[0];
      return arc.filter((point, k) => {
        if (k && k < arc.length - 1 && Math.hypot(point[0] - last[0], point[1] - last[1]) < tolerance) return false;
        last = point;
        return true;
      });
    });
  }

  const polygonsOf = (shape) => (shape.type === "Polygon" ? [shape.coordinates] : shape.coordinates || []);

  function boundsOf(ring) {
    const [x0, x1] = d3.extent(ring, (p) => p[0]);
    const [y0, y1] = d3.extent(ring, (p) => p[1]);
    return [x0, y0, x1, y1];
  }

  function linePath(points, closed) {
    let last = null;
    const steps = [];
    points.forEach(([x, y]) => {
      if (last && Math.abs(x - last[0]) > W * 0.6) return; // crossing the date line
      steps.push(`${last ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`);
      last = [x, y];
    });
    return steps.join("") + (closed ? "Z" : "");
  }

  /** Leaves out islands too small to see. */
  function shapePath(shape, minArea) {
    return polygonsOf(shape).filter(([outer]) => {
      const [x0, y0, x1, y1] = boundsOf(outer);
      return (x1 - x0) * (y1 - y0) >= minArea;
    }).flat().map((ring) => linePath(ring, true)).join("");
  }

  const borderLines = (topology, object) =>
    topojson.mesh(topology, object, (a, b) => a !== b).coordinates.map((line) => linePath(line));

  /** The country at a point, or the nearest one for a spot just off the coast. */
  function countryAt(features, [x, y]) {
    let nearest = null;
    let best = Infinity;
    for (const { name, rings } of features) {
      for (const { ring, bounds: [x0, y0, x1, y1] } of rings) {
        const away = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
        if (away >= best) continue;
        if (!away && d3.polygonContains(ring, [x, y])) return name;
        for (const p of ring) {
          const distance = Math.hypot(p[0] - x, p[1] - y);
          if (distance < best) {
            best = distance;
            nearest = name;
          }
        }
      }
    }
    return nearest;
  }

  /** places: [{x, y, country}] in map coordinates; an empty or unrecognised
      country is looked up from the place's position, and written back. */
  function build(world, states, places) {
    projectArcs(world);
    projectArcs(states);
    const countries = world.objects.countries;
    countries.geometries = countries.geometries.filter((g) => nameOf(g) !== "Antarctica");

    const outlines = topojson.feature(world, countries).features.map((f) => ({
      name: nameOf(f),
      rings: polygonsOf(f.geometry).map(([ring]) => ({ ring, bounds: boundsOf(ring) })),
    }));
    const outlineByName = new Map(outlines.map((c) => [c.name, c]));

    // The logs may spell a country differently from the map (Czechia).
    const outlineFor = new Map();
    places.forEach((place) => {
      if (!place.country) place.country = countryAt(outlines, [place.x, place.y]);
      if (outlineFor.has(place.country)) return;
      outlineFor.set(place.country, outlineByName.has(place.country)
        ? place.country
        : countryAt(outlines, [place.x, place.y]));
    });

    // Small countries fill the screen when opened, so they keep more detail.
    const mainBounds = (name) => d3.greatest(outlineByName.get(name).rings,
      (r) => Math.abs(d3.polygonArea(r.ring))).bounds;
    const visited = new Set(outlineFor.values());
    const detailed = new Set();
    countries.geometries.forEach((g) => {
      if (!visited.has(nameOf(g))) return;
      const [x0, , x1] = mainBounds(nameOf(g));
      if (x1 - x0 < 170) g.arcs.flat(3).forEach((i) => detailed.add(i < 0 ? ~i : i));
    });
    const bounds = {};
    outlineFor.forEach((outline, country) => { bounds[country] = mainBounds(outline); });

    simplifyArcs(world, (i) => (detailed.has(i) ? 0.12 : 0.55));
    simplifyArcs(states, () => 0.2);

    const shapes = new Map(topojson.feature(world, countries).features.map((f) => [nameOf(f), f.geometry]));
    const outlinePaths = {};
    outlineFor.forEach((outline, country) => { outlinePaths[country] = shapePath(shapes.get(outline), 0); });

    return {
      land: shapePath(topojson.merge(world, countries.geometries), 0.15),
      borders: borderLines(world, countries),
      states: borderLines(states, states.objects.states).join(""),
      countries: outlinePaths,
      bounds,
    };
  }

  window.MapShapes = { W, H, project, build };
})();
