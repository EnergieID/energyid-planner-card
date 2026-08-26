const CARD_TYPE = "energyid-stroomplanner-card";

const STATE_META = {
  very_bad_moment: {
    color: "#cc0f0f",
    symbol: "--",
    nl: "Zeer slecht moment",
    en: "Very bad moment",
  },
  bad_moment: {
    color: "#fe8615",
    symbol: "-",
    nl: "Slecht moment",
    en: "Bad moment",
  },
  neutral: {
    color: "#EBEBEB",
    symbol: "0",
    nl: "Neutraal",
    en: "Neutral",
  },
  good_moment: {
    color: "#7ed784",
    symbol: "+",
    nl: "Goed moment",
    en: "Good moment",
  },
  very_good_moment: {
    color: "#00750e",
    symbol: "++",
    nl: "Zeer goed moment",
    en: "Very good moment",
  },
};

const SIGNAL_META = Object.fromEntries(
  Object.entries(STATE_META).map(([state, meta]) => [meta.symbol, { state, ...meta }]),
);

const LABEL_FIELDS = Object.fromEntries(
  Object.entries(STATE_META).map(([state, meta]) => [
    state,
    `${meta.en} (${meta.symbol})`,
  ]),
);

const TEXT = {
  nl: {
    title: "Stroomplanner",
    unavailable: "Dit stuursignaal is momenteel niet beschikbaar.",
    loading: "Planning laden…",
    noSchedule: "Er is nog geen planning beschikbaar.",
    refresh: "Planning vernieuwen",
    now: "Nu",
    next: "Volgende wijziging",
    perBar: "per balk",
    providerDescription: "Beschrijving van de signaalaanbieder",
    defaultInterpretation: "Standaardinterpretatie voor verbruik",
    missingDescription:
      "De signaalaanbieder heeft niet beschreven waarop deze stroomplanner van toepassing is.",
    meaningNote:
      "De signaalaanbieder bepaalt wat dit voor jouw installatie betekent. Controleer die betekenis voordat je er een automatisering aan koppelt.",
    advice: {
      very_bad_moment: "Het relevante verbruik wordt sterk ontmoedigd.",
      bad_moment: "Het relevante verbruik wordt ontmoedigd.",
      neutral: "Normale werking; het signaal stimuleert of ontmoedigt niet.",
      good_moment: "Het relevante verbruik wordt aangemoedigd.",
      very_good_moment: "Het relevante verbruik wordt sterk aangemoedigd.",
    },
  },
  en: {
    title: "Electricity planner",
    unavailable: "This control signal is currently unavailable.",
    loading: "Loading schedule…",
    noSchedule: "No schedule is available yet.",
    refresh: "Refresh schedule",
    now: "Now",
    next: "Next change",
    perBar: "per bar",
    providerDescription: "Signal provider description",
    defaultInterpretation: "Default interpretation for consumption",
    missingDescription:
      "The signal provider has not described what this electricity planner applies to.",
    meaningNote:
      "The signal provider determines what this means for your installation. Verify that meaning before attaching an automation.",
    advice: {
      very_bad_moment: "The relevant consumption is strongly discouraged.",
      bad_moment: "The relevant consumption is discouraged.",
      neutral: "Normal operation; consumption is neither encouraged nor discouraged.",
      good_moment: "The relevant consumption is encouraged.",
      very_good_moment: "The relevant consumption is strongly encouraged.",
    },
  },
};

class EnergyIDStroomplannerCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._schedule = undefined;
    this._scheduleKey = undefined;
    this._loading = false;
    this._error = undefined;
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: {} } },
        {
          type: "expandable",
          name: "labels",
          title: "Custom display labels",
          schema: Object.keys(LABEL_FIELDS).map((name) => ({
            name,
            selector: { text: {} },
          })),
        },
      ],
      computeLabel: (schema) => LABEL_FIELDS[schema.name],
      computeHelper: (schema) =>
        schema.name === "entity"
          ? "Select an EnergyID directive sensor. Custom labels only change this card, not the entity states used by automations."
          : undefined,
      assertConfig: (config) => EnergyIDStroomplannerCard._assertConfig(config),
    };
  }

  static _assertConfig(config) {
    if (!config.entity) throw new Error("An EnergyID directive entity is required.");
    if (
      config.labels !== undefined &&
      (config.labels === null ||
        Array.isArray(config.labels) ||
        typeof config.labels !== "object" ||
        Object.entries(config.labels).some(
          ([state, label]) =>
            !Object.hasOwn(LABEL_FIELDS, state) ||
            (label != null && typeof label !== "string"),
        ))
    ) {
      throw new Error("Custom labels must be text values for known directive states.");
    }
  }

  static getStubConfig(hass) {
    const entity = Object.keys(hass?.states || {}).find((entityId) =>
      EnergyIDStroomplannerCard.supportsEntity(hass, entityId),
    );
    return entity ? { entity } : {};
  }

  static supportsEntity(hass, entityId) {
    const attrs = hass?.states?.[entityId]?.attributes;
    if (!entityId?.startsWith("sensor.")) return false;
    // Legacy integration builds exposed directive_id as an attribute.
    if (typeof attrs?.directive_id === "string") return true;
    return (
      attrs?.device_class === "enum" &&
      Array.isArray(attrs?.options) &&
      Object.keys(STATE_META).every((state) => attrs.options.includes(state))
    );
  }

  setConfig(config) {
    EnergyIDStroomplannerCard._assertConfig(config);
    this._config = { ...config };
    this._schedule = undefined;
    this._scheduleKey = undefined;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
    const stateObj = hass.states[this._config?.entity];
    if (!EnergyIDStroomplannerCard.supportsEntity(hass, this._config?.entity)) return;
    const scheduleKey = `${this._config.entity}:${stateObj.attributes.next_change || stateObj.last_updated}`;
    if (scheduleKey !== this._scheduleKey && !this._loading) {
      this._loadSchedule(scheduleKey);
    }
  }

  getCardSize() {
    return 4;
  }

  getGridOptions() {
    return { rows: 4, columns: 12, min_rows: 3, min_columns: 6 };
  }

  _language() {
    return this._hass?.locale?.language?.toLowerCase().startsWith("nl") ? "nl" : "en";
  }

  _stateLabel(state, language = this._language()) {
    const customLabel = this._config?.labels?.[state];
    return typeof customLabel === "string" && customLabel.trim()
      ? customLabel.trim()
      : STATE_META[state]?.[language] || state || "—";
  }

  _formatTime(timestamp) {
    if (!timestamp) return "—";
    return new Intl.DateTimeFormat(this._hass?.locale?.language || undefined, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(timestamp));
  }

  _intervalMilliseconds(interval) {
    const match = String(interval || "").match(
      /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i,
    );
    if (!match) return undefined;
    const [, days = 0, hours = 0, minutes = 0, seconds = 0] = match;
    const milliseconds =
      (Number(days) * 24 * 60 * 60 +
        Number(hours) * 60 * 60 +
        Number(minutes) * 60 +
        Number(seconds)) *
      1000;
    return milliseconds > 0 ? milliseconds : undefined;
  }

  _intervalLabel(interval, language) {
    const milliseconds = this._intervalMilliseconds(interval);
    if (!milliseconds) return String(interval || "");
    const minutes = milliseconds / 60_000;
    const formatNumber = (value) =>
      Number.isInteger(value) ? String(value) : value.toLocaleString(language);
    if (minutes < 60) return `${formatNumber(minutes)} min`;
    const hours = minutes / 60;
    return `${formatNumber(hours)} ${
      language === "nl" ? "uur" : hours === 1 ? "hour" : "hours"
    }`;
  }

  _foregroundColor(color) {
    const match = String(color || "").match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
    if (!match) return "white";
    const [, red, green, blue] = match.map((value, index) =>
      index ? Number.parseInt(value, 16) : value,
    );
    return (red * 299 + green * 587 + blue * 114) / 1000 > 160
      ? "#1c1c1c"
      : "white";
  }

  _escape(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  async _loadSchedule(scheduleKey, force = false) {
    if (!this._hass || !this._config?.entity || this._loading) return;
    this._loading = true;
    this._error = undefined;
    this._render();
    try {
      const result = await this._hass.callWS({
        type: "call_service",
        domain: "energyid",
        service: "get_directive_schedule",
        target: { entity_id: this._config.entity },
        return_response: true,
      });
      const response = result?.response || result?.service_response || result;
      // Entity services respond as {entity_id: schedule}; older builds
      // wrapped the same map in a "schedules" key.
      this._schedule =
        response?.schedules?.[this._config.entity] ??
        response?.[this._config.entity];
      this._scheduleKey = force
        ? `${scheduleKey || this._config.entity}:${Date.now()}`
        : scheduleKey;
    } catch (error) {
      this._error = error?.message || String(error);
    } finally {
      this._loading = false;
      this._render();
    }
  }

  _showMoreInfo() {
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: this._config.entity },
      }),
    );
  }

  _timeline() {
    const points = this._schedule?.data || [];
    if (!points.length) return "";
    const now = Date.now();
    const interval =
      this._schedule?.interval ||
      this._hass?.states?.[this._config.entity]?.attributes?.interval;
    const intervalMilliseconds =
      this._intervalMilliseconds(interval) ||
      (points.length > 1
        ? new Date(points[1].timestamp).getTime() -
          new Date(points[0].timestamp).getTime()
        : undefined);
    if (!intervalMilliseconds) return "";

    // Match EnergyID's default planner window: four intervals before the
    // current interval and eighteen after it. Every rendered slot is exactly
    // one interval; adjacent equal signals are deliberately not merged.
    const currentPeriod = Math.floor(now / intervalMilliseconds) * intervalMilliseconds;
    const viewStart = currentPeriod - 4 * intervalMilliseconds;
    const viewEnd = currentPeriod + 18 * intervalMilliseconds;
    const visiblePoints = points.filter((point) => {
      const timestamp = new Date(point.timestamp).getTime();
      return timestamp >= viewStart && timestamp < viewEnd;
    });
    const displayedPoints = visiblePoints.length ? visiblePoints : points.slice(0, 22);
    const rangeStart = new Date(displayedPoints[0].timestamp).getTime();
    const rangeEnd =
      new Date(displayedPoints.at(-1).timestamp).getTime() + intervalMilliseconds;
    return `
      <div class="timeline" style="grid-template-columns:repeat(${displayedPoints.length},minmax(0,1fr))">
        ${displayedPoints
          .map((point) => {
            const meta = SIGNAL_META[point.signal] || {};
            const color = point.color || meta.color || "#777";
            const start = new Date(point.timestamp).getTime();
            const isCurrent = start <= now && now < start + intervalMilliseconds;
            return `<span class="slot ${isCurrent ? "current" : ""}"
              style="--slot-color:${this._escape(color)}"
              title="${this._escape(this._formatTime(start))}–${this._escape(
                this._formatTime(start + intervalMilliseconds),
              )} · ${this._escape(this._stateLabel(meta.state))}"></span>`;
          })
          .join("")}
      </div>
      <div class="range"><span>${this._escape(this._formatTime(rangeStart))}</span><span>${this._escape(
        this._formatTime(rangeEnd),
      )}</span></div>`;
  }

  _render() {
    if (!this.shadowRoot || !this._config) return;
    const language = this._language();
    const text = TEXT[language];
    const stateObj = this._hass?.states?.[this._config.entity];
    const state = stateObj?.state;
    const meta = STATE_META[state] || { color: "#777", symbol: "?" };
    const stateLabel = this._stateLabel(state, language);
    const currentColor = stateObj?.attributes?.color || meta.color;
    const currentForeground = this._foregroundColor(currentColor);
    const title = this._schedule?.title || stateObj?.attributes?.friendly_name || text.title;
    const provider = stateObj?.attributes?.provider || this._schedule?.provider?.display_name || "EnergyID";
    const description =
      this._schedule?.description || stateObj?.attributes?.description || "";
    const advice = text.advice[state] || text.unavailable;
    const nextState = stateObj?.attributes?.next_state;
    const nextMeta = STATE_META[nextState];
    const interval = stateObj?.attributes?.interval || this._schedule?.interval || "";
    const intervalLabel = this._intervalLabel(interval, language);
    const status = this._loading
      ? `<div class="status">${text.loading}</div>`
      : this._error
        ? `<div class="status error">${this._escape(this._error)}</div>`
        : this._schedule?.data?.length
          ? this._timeline()
          : `<div class="status">${text.noSchedule}</div>`;

    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; }
        ha-card { overflow:hidden; }
        .accent { height:6px; background:${this._escape(currentColor)}; }
        .body { padding:16px; }
        .header { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; cursor:pointer; }
        .eyebrow { color:var(--secondary-text-color); font-size:12px; font-weight:600; letter-spacing:.08em; text-transform:uppercase; }
        h2 { margin:3px 0 0; font-size:21px; line-height:1.2; }
        .signal { flex:0 0 auto; min-width:42px; padding:8px 10px; border-radius:14px; color:${this._escape(currentForeground)}; text-align:center; font-weight:800; background:${this._escape(currentColor)}; }
        .state { margin-top:16px; font-size:18px; font-weight:650; }
        .context { margin-top:14px; padding:11px 12px; border-radius:12px; background:var(--secondary-background-color); }
        .context-label { color:var(--secondary-text-color); font-size:12px; }
        .context-value { margin-top:4px; line-height:1.4; }
        .advice { margin-top:12px; line-height:1.4; }
        .advice-label { color:var(--secondary-text-color); font-size:12px; }
        .advice-value { margin-top:4px; }
        .meaning-note { margin-top:6px; color:var(--secondary-text-color); font-size:12px; line-height:1.35; }
        .facts { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:16px 0; }
        .fact { background:var(--secondary-background-color); border-radius:12px; padding:10px 12px; min-width:0; }
        .fact-label { color:var(--secondary-text-color); font-size:12px; }
        .fact-value { margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-weight:600; }
        .timeline { display:grid; gap:1px; height:36px; margin-top:6px; }
        .slot { display:block; background:var(--slot-color); border-radius:3px; opacity:.9; position:relative; }
        .slot.current::after { content:""; position:absolute; inset:-4px -2px; border:2px solid var(--primary-text-color); border-radius:5px; }
        .range { display:flex; justify-content:space-between; margin-top:5px; color:var(--secondary-text-color); font-size:11px; }
        .status { padding:18px 4px 4px; color:var(--secondary-text-color); }
        .status.error { color:var(--error-color); }
        .footer { display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:14px; color:var(--secondary-text-color); font-size:12px; }
        button { border:0; border-radius:10px; padding:7px 10px; color:var(--primary-text-color); background:var(--secondary-background-color); cursor:pointer; }
        @media (max-width:420px) { .facts { grid-template-columns:1fr; } }
      </style>
      <ha-card>
        <div class="accent"></div>
        <div class="body">
          <div class="header" role="button" tabindex="0">
            <div><div class="eyebrow">${this._escape(text.title)} · ${this._escape(provider)}</div><h2>${this._escape(title)}</h2></div>
            <div class="signal">${this._escape(meta.symbol)}</div>
          </div>
          <div class="state">${this._escape(stateLabel)}</div>
          <div class="context">
            <div class="context-label">${this._escape(text.providerDescription)}</div>
            <div class="context-value">${this._escape(description || text.missingDescription)}</div>
          </div>
          <div class="advice">
            <div class="advice-label">${this._escape(text.defaultInterpretation)}</div>
            <div class="advice-value">${this._escape(advice)}</div>
            <div class="meaning-note">${this._escape(text.meaningNote)}</div>
          </div>
          <div class="facts">
            <div class="fact"><div class="fact-label">${this._escape(text.now)}</div><div class="fact-value">${this._escape(stateObj?.attributes?.raw_signal || meta.symbol)}</div></div>
            <div class="fact"><div class="fact-label">${this._escape(text.next)}</div><div class="fact-value">${this._escape(nextMeta ? this._stateLabel(nextState, language) : "—")} · ${this._escape(this._formatTime(stateObj?.attributes?.next_change))}</div></div>
          </div>
          ${status}
          <div class="footer"><span>${this._escape(interval)} · ${this._escape(intervalLabel)} ${this._escape(text.perBar)}</span><button type="button">${this._escape(text.refresh)}</button></div>
        </div>
      </ha-card>`;

    this.shadowRoot.querySelector(".header")?.addEventListener("click", () => this._showMoreInfo());
    this.shadowRoot.querySelector(".header")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") this._showMoreInfo();
    });
    this.shadowRoot.querySelector("button")?.addEventListener("click", () =>
      this._loadSchedule(this._scheduleKey, true),
    );
  }
}

if (!customElements.get(CARD_TYPE)) {
  customElements.define(CARD_TYPE, EnergyIDStroomplannerCard);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === CARD_TYPE)) {
  window.customCards.push({
    type: CARD_TYPE,
    name: "EnergyID Stroomplanner",
    description: "A 24-hour color planner for EnergyID directive signals.",
    preview: false,
    getEntitySuggestion: (hass, entityId) =>
      EnergyIDStroomplannerCard.supportsEntity(hass, entityId)
        ? { config: { type: `custom:${CARD_TYPE}`, entity: entityId } }
        : null,
  });
}
