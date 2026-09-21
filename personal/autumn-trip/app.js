(() => {
  "use strict";
  const trip = window.AUTUMN_TRIP;
  const plans = trip.plans;
  let planId = "foliage";
  let days = [trip.start, ...plans[planId].days, ...trip.tail];
  const detail = document.getElementById("day-detail");
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const storageKey = "feng-autumn-trip-2026-up-v2";
  let selected = days[2];
  let nycAlternative = false;
  let mapMode = "michigan";
  let map;
  let layers;
  let activeMarkers = [];
  let saved = {};

  const escapeHTML = (text) =>
    String(text).replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  const extLink = (url, text, className = "") =>
    `<a class="${className}" href="${escapeHTML(
      url,
    )}" target="_blank" rel="noopener noreferrer">${escapeHTML(text)} ↗</a>`;
  const effectiveDay = (day) =>
    day.id === "1009" && nycAlternative ? { ...day, ...day.alternative } : day;
  const locationURL = (stop) =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${stop.lat},${stop.lng}`,
    )}`;

  function routeURL(day) {
    if (!day.route) return null;
    const params = new URLSearchParams({
      api: "1",
      origin: day.route[0],
      destination: day.route.at(-1),
      travelmode: "driving",
      waypoints: day.route.slice(1, -1).join("|"),
    });
    return `https://www.google.com/maps/dir/?${params}`;
  }

  function syncURL() {
    try {
      const url = new URL(location.href);
      url.searchParams.set("plan", planId);
      url.hash = `day-${selected.id}`;
      history.replaceState(null, "", url);
    } catch {
      /* Local file previews may not allow history changes. */
    }
  }

  function renderPlan() {
    const plan = plans[planId];
    document.querySelectorAll("[data-plan]").forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.plan === planId),
      );
    });
    document.getElementById("plan-summary").innerHTML = `<strong>${escapeHTML(
      plan.name,
    )} · ${escapeHTML(plan.effort)}</strong><p>${escapeHTML(
      plan.description,
    )} ${escapeHTML(
      plan.mileage,
    )}，含 10/2–6 全段。点击日期看细节，点「自驾全线」比较路线。</p>`;
    document.getElementById("stay-plan-name").textContent = plan.name;
    const stays = [
      [
        "10/1",
        "ORD 机场附近 · 1 晚",
        "若 10/2 凌晨到店，仍订 10/1 入住并提前告知晚到，确认接驳车。",
      ],
      ...plan.lodgings,
      [
        "10/6",
        "Chicago Loop / River North · 1 晚",
        "还车后进城；次日原计划早班飞 BOS，最终按出票时间安排早起。",
      ],
      [
        "10/7",
        "Boston Back Bay · 1 晚",
        "方便公共图书馆与 Newbury Street；早到先寄存行李。",
      ],
      [
        "10/8–9",
        "NYC Midtown / Penn Station 附近 · 2 晚",
        "两晚住同一家，方便地铁与前往 EWR。",
      ],
      [
        "10/10",
        "SF 家中或 SFO 附近 · 1 晚",
        "给国际段留缓冲；住家可从预算中扣掉一晚酒店。",
      ],
    ];
    document.getElementById("stay-list").innerHTML = stays
      .map(
        ([date, title, note]) =>
          `<div class="stay-row"><time>${escapeHTML(
            date,
          )}</time><div><strong>${escapeHTML(title)}</strong><p>${escapeHTML(
            note,
          )}</p></div></div>`,
      )
      .join("");
    const money = (value) => "$" + value.toLocaleString("en-US");
    const range = (values) => values.map(money).join("–");
    const totals = [
      1800 + plan.car[0] + 880 + 400,
      3200 + plan.car[1] + 1540 + 800,
    ];
    document.getElementById("budget-plan").textContent =
      ` 当前：${plan.name}。`;
    document.getElementById("budget-car").textContent = range(plan.car);
    document.getElementById("budget-total").textContent = range(totals);
    document.getElementById("budget-buffer").textContent =
      "约 " + range(totals.map((total) => Math.ceil((total * 1.15) / 10) * 10));
  }

  function checkKey(input) {
    return input.hasAttribute("data-plan-check")
      ? `${planId}:${input.dataset.check}`
      : input.dataset.check;
  }

  function selectPlan(id, scroll = false) {
    if (!Object.hasOwn(plans, id)) return;
    const date = selected.id;
    planId = id;
    days = [trip.start, ...plans[planId].days, ...trip.tail];
    selected = days.find((day) => day.id === date) || days[2];
    mapMode = "michigan";
    saved.plan = planId;
    persist();
    document.querySelectorAll("[data-plan-check]").forEach((input) => {
      input.checked = saved[checkKey(input)] === true;
    });
    renderPlan();
    renderNavigation();
    renderDetail();
    renderMap();
    renderPrint();
    updateProgress();
    syncURL();
    if (scroll)
      document
        .getElementById("itinerary")
        .scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth" });
    document
      .querySelector(`.plan-button[data-plan="${planId}"]`)
      .focus({ preventScroll: true });
  }

  function renderDetail() {
    const day = effectiveDay(selected);
    detail.innerHTML = `<div class="day-heading"><div class="day-kicker"><span>DAY ${String(
      days.indexOf(selected) + 1,
    ).padStart(2, "0")} / ${escapeHTML(day.region.toUpperCase())}</span><span>${
      day.date
    } ${day.weekday}</span></div><h3>${escapeHTML(
      day.title,
    )}</h3><p class="day-summary">${escapeHTML(
      day.summary,
    )}</p><div class="day-meta">${day.tags
      .map((tag) => `<span>${escapeHTML(tag)}</span>`)
      .join("")}</div>${
      day.alternative
        ? `<div class="day-choice" aria-label="选择纽约行程"><button class="choice-button" data-nyc="art" aria-pressed="${!nycAlternative}" type="button">大都会 + 公园</button><button class="choice-button" data-nyc="island" aria-pressed="${nycAlternative}" type="button">自由女神 + 下城</button></div>`
        : ""
    }</div><ol class="stops">${day.stops
      .map(
        (stop, i) =>
          `<li class="stop"><span class="stop-number">${
            i + 1
          }</span><div><span class="stop-time">${escapeHTML(
            stop.time,
          )}</span><button type="button" class="stop-title" data-stop="${i}" aria-label="在地图查看 ${escapeHTML(
            stop.name,
          )}">${escapeHTML(stop.name)}</button><p>${escapeHTML(stop.text)}</p>${
            stop.url ? extLink(stop.url, stop.link) + " · " : ""
          }${extLink(locationURL(stop), "打开地图")}</div></li>`,
      )
      .join(
        "",
      )}</ol><div class="day-footer"><p><strong>住：</strong>${escapeHTML(
      day.stay,
    )}</p><p><strong>交通：</strong>${escapeHTML(
      day.drive,
    )}</p><p class="day-caution">${escapeHTML(day.note)}</p>${
      day.route
        ? extLink(routeURL(day), "Google Maps 打开全天自驾路线", "route-link")
        : ""
    }</div>`;
  }

  function renderNavigation() {
    document.getElementById("day-nav").innerHTML = days
      .map(
        (day) =>
          `<button class="day-button" type="button" data-day="${
            day.id
          }" aria-pressed="${day.id === selected.id}" aria-label="${day.date} ${
            day.weekday
          } ${escapeHTML(day.label)}"><time datetime="2026-${day.id.slice(
            0,
            2,
          )}-${day.id.slice(2)}">${day.date}</time><span>${escapeHTML(
            day.label,
          )}</span></button>`,
      )
      .join("");
    document.getElementById("overview").innerHTML = days
      .map(
        (day) =>
          `<button class="overview-row" type="button" data-day="${day.id}" ${
            day.id === selected.id ? 'aria-current="date"' : ""
          }><time>${day.date}</time><span>${escapeHTML(
            day.label,
          )} · ${escapeHTML(effectiveDay(day).title)}</span><small>${escapeHTML(
            day.weekday,
          )} ↗</small></button>`,
      )
      .join("");
  }

  function selectDay(id, scroll = false) {
    selected = days.find((day) => day.id === id) || days[2];
    mapMode = "day";
    renderNavigation();
    renderDetail();
    renderMap();
    syncURL();
    const button = document.querySelector(
      `.day-button[data-day="${selected.id}"]`,
    );
    const nav = document.getElementById("day-nav");
    nav.scrollTo({
      left: Math.max(
        0,
        button.offsetLeft -
          nav.offsetLeft -
          nav.clientWidth / 2 +
          button.clientWidth / 2,
      ),
      behavior: reducedMotion ? "instant" : "smooth",
    });
    if (scroll)
      document
        .getElementById("itinerary")
        .scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth" });
  }

  function showMapStatus(message) {
    const status = document.getElementById("map-status");
    status.textContent = message;
    status.hidden = !message;
  }

  function initMap() {
    if (!window.L) {
      showMapStatus(
        "地图组件未加载。行程仍可查看，每个地点下方的「打开地图」可用于导航。",
      );
      return;
    }
    map = L.map("map", {
      scrollWheelZoom: false,
      worldCopyJump: true,
      zoomAnimation: false,
    });
    const tiles = L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
    ).addTo(map);
    let tileErrors = 0;
    tiles.on("tileerror", () => {
      tileErrors += 1;
      if (tileErrors >= 3)
        showMapStatus(
          "部分底图未加载；地点标记与行程仍可用，也可点「打开地图」导航。",
        );
    });
    layers = L.featureGroup().addTo(map);
  }

  function renderMap() {
    for (const mode of ["day", "michigan", "all"])
      document
        .getElementById(`${mode}-map`)
        .setAttribute("aria-pressed", String(mapMode === mode));
    if (!map) return;
    map.stop();
    layers.clearLayers();
    activeMarkers = [];
    const visibleDays =
      mapMode === "all"
        ? days
        : mapMode === "michigan"
          ? days.filter((day) => day.roadTrip)
          : [selected];
    const coords = [];
    visibleDays.forEach((originalDay) => {
      const day = effectiveDay(originalDay);
      const dayCoords = [];
      day.stops.forEach((stop, i) => {
        // Draw the Pacific leg across the date line, rather than across Europe.
        const lng =
          stop.lng > 100 && (mapMode === "all" || day.id === "1011")
            ? stop.lng - 360
            : stop.lng;
        const coord = [stop.lat, lng];
        dayCoords.push(coord);
        coords.push(coord);
        const icon = L.divIcon({
          className: "",
          html: `<span class="map-pin" style="--pin-color:${
            day.color
          };width:29px;height:29px">${i + 1}</span>`,
          iconSize: [29, 29],
          iconAnchor: [14, 14],
          popupAnchor: [0, -15],
        });
        const popup = `<span>${day.date} · ${escapeHTML(
          stop.time,
        )}</span><strong>${escapeHTML(stop.name)}</strong><p>${escapeHTML(
          stop.text,
        )}</p>${extLink(locationURL(stop), "Google Maps")}`;
        const marker = L.marker(coord, {
          icon,
          title: `${day.date} ${stop.name}`,
          alt: stop.name,
        })
          .bindPopup(popup)
          .addTo(layers);
        if (day.id === selected.id) activeMarkers[i] = marker;
      });
      if (dayCoords.length > 1)
        L.polyline(dayCoords, {
          color: day.color,
          weight: 2,
          opacity: 0.6,
          dashArray: "5 7",
          interactive: false,
        }).addTo(layers);
    });
    if (coords.length)
      map.fitBounds(L.latLngBounds(coords), {
        padding: [35, 35],
        maxZoom: 13,
        animate: false,
      });
  }

  function renderPrint() {
    const print = document.getElementById("print-itinerary");
    print.innerHTML = `<h2>${escapeHTML(
      plans[planId].name,
    )} · 每日行程 · 10/1–10/11</h2>${days
      .map((originalDay) => {
        const day = effectiveDay(originalDay);
        return `<article class="print-day"><h3>${day.date} ${
          day.weekday
        } · ${escapeHTML(day.title)}</h3><p>${escapeHTML(
          day.summary,
        )}</p><ol>${day.stops
          .map(
            (stop) =>
              `<li><strong>${escapeHTML(stop.time)} · ${escapeHTML(
                stop.name,
              )}</strong><br>${escapeHTML(stop.text)}</li>`,
          )
          .join("")}</ol><p><strong>住宿：</strong>${escapeHTML(
          day.stay,
        )}　<strong>交通：</strong>${escapeHTML(day.drive)}</p><p>${escapeHTML(
          day.note,
        )}</p></article>`;
      })
      .join("")}`;
    // Keep the printed itinerary before the booking and packing sections.
    document.getElementById("itinerary").append(print);
  }

  function updateProgress() {
    const checks = [...document.querySelectorAll("[data-check]")];
    document.getElementById("check-progress").textContent = `${
      checks.filter((input) => input.checked).length
    } / ${checks.length} 已完成`;
  }

  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      saved = parsed;
  } catch {
    document.getElementById("storage-notice").hidden = false;
  }
  nycAlternative = saved.nyc === "island";
  const requestedPlan = new URLSearchParams(location.search).get("plan");
  if (requestedPlan && Object.hasOwn(plans, requestedPlan))
    planId = requestedPlan;
  else if (typeof saved.plan === "string" && Object.hasOwn(plans, saved.plan))
    planId = saved.plan;
  days = [trip.start, ...plans[planId].days, ...trip.tail];
  selected = days[2];
  saved.plan = planId;

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(saved));
    } catch {
      document.getElementById("storage-notice").hidden = false;
    }
  }

  document.querySelectorAll("[data-check]").forEach((input) => {
    input.checked = saved[checkKey(input)] === true;
    input.addEventListener("change", () => {
      saved[checkKey(input)] = input.checked;
      persist();
      updateProgress();
    });
  });

  document.addEventListener("click", (event) => {
    const planButton = event.target.closest("[data-plan]");
    if (planButton)
      selectPlan(planButton.dataset.plan, planButton.dataset.jump === "true");
    const dayButton = event.target.closest("[data-day]");
    if (dayButton) {
      selectDay(
        dayButton.dataset.day,
        dayButton.classList.contains("overview-row"),
      );
      document
        .querySelector(`.day-button[data-day="${selected.id}"]`)
        .focus({ preventScroll: true });
    }
    const choice = event.target.closest("[data-nyc]");
    if (choice) {
      nycAlternative = choice.dataset.nyc === "island";
      saved.nyc = choice.dataset.nyc;
      persist();
      renderDetail();
      renderNavigation();
      renderMap();
      renderPrint();
      detail
        .querySelector(`[data-nyc="${saved.nyc}"]`)
        .focus({ preventScroll: true });
    }
    const stop = event.target.closest("[data-stop]");
    if (stop && map) {
      if (mapMode !== "day") {
        mapMode = "day";
        renderMap();
      }
      const marker = activeMarkers[Number(stop.dataset.stop)];
      if (marker) {
        map.setView(marker.getLatLng(), 13, { animate: false });
        marker.openPopup();
        if (window.innerWidth <= 800)
          document.querySelector(".map-panel").scrollIntoView({
            behavior: reducedMotion ? "instant" : "smooth",
            block: "start",
          });
      }
    }
  });

  for (const mode of ["day", "michigan", "all"])
    document.getElementById(`${mode}-map`).addEventListener("click", () => {
      mapMode = mode;
      renderMap();
    });
  document.getElementById("print-button").addEventListener("click", () => {
    renderPrint();
    window.print();
  });
  window.addEventListener("beforeprint", renderPrint);
  window.addEventListener("hashchange", () => {
    const match = location.hash.match(/^#day-(\d{4})$/);
    if (match) selectDay(match[1], true);
  });
  const initial = location.hash.match(/^#day-(\d{4})$/);
  if (initial) {
    selected = days.find((day) => day.id === initial[1]) || selected;
    mapMode = "day";
  }
  initMap();
  renderPlan();
  renderNavigation();
  renderDetail();
  renderMap();
  renderPrint();
  updateProgress();
  // Keep the selected route in view when the layout changes, including rotation.
  if (map && typeof ResizeObserver !== "undefined") {
    new ResizeObserver((entries) => {
      if (entries[0].contentRect.width > 0 && entries[0].contentRect.height > 0) {
        map.invalidateSize({ pan: false });
        renderMap();
      }
    }).observe(document.getElementById("map"));
  }
})();
