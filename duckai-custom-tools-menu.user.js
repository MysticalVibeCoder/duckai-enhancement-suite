// ==UserScript==
// @name         Duck.ai Custom Tools Menu
// @namespace    duck-ai-userscripts.tools-hub
// @version      1.0.0
// @description  Consolidates custom Duck.ai toolbar buttons into a single hub menu button.
// @author       Community
// @license      MIT
// @match        https://duck.ai/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
  "use strict";

  var HUB_ID = "duckai-tools-hub-root";
  var HUB_ATTR = "data-duckai-tools-hub";
  var HIDDEN_ATTR = "data-duckai-hub-hidden";
  var ANCHOR_SELECTOR =
    '[data-testid="duckai-chat-input"] :has(> div > div:nth-of-type(1) > input[type="file"])';

  var THEME_TOKENS_CSS = `
    --mdx-surface: var(--theme-col-bg-modal, var(--ds-surface-canvas, #ffffff));
    --mdx-surface-alt: var(--theme-col-bg-card-header, var(--ds-surface-tertiary, rgba(128, 128, 128, 0.12)));
    --mdx-surface-hover: rgba(128, 128, 128, 0.22);
    --mdx-text: var(--theme-col-txt-card, var(--ds-text-primary, #111111));
    --mdx-text-muted: var(--theme-col-txt-tertiary, var(--ds-text-tertiary, rgba(128, 128, 128, 0.75)));
    --mdx-border: var(--theme-col-border-ui, var(--ds-surface-decoration-secondary, rgba(128, 128, 128, 0.28)));
    --mdx-focus: var(--col-result-focus-outline, var(--ds-accent-primary, #3969ef));
    --mdx-shadow: var(--theme-shadow-elevation-50, 0px 2px 6px 0px rgba(0, 0, 0, 0.1), 0px 8px 16px 0px rgba(0, 0, 0, 0.08));
    --mdx-radius: var(--rounded-lg, 12px);
    --mdx-radius-sm: var(--rounded-md, 8px);
    --mdx-font: var(--ducksans-product-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif);
  `;

  var TOOLS = [
    {
      id: "markitdown",
      title: "Convert to Markdown",
      description: "DOCX, PDF, PPTX, XLSX, HTML, MSG",
      selector: '[data-mark-it-down="integrated-button"]',
      icon:
        '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
    },
    {
      id: "text-chunker",
      title: "Text Splitter",
      description: "Split long text into chunks",
      selector: '[data-text-chunker="fake-button"]',
      icon:
        '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/></svg>',
    },
    {
      id: "quick-prompts",
      title: "Quick Prompts",
      description: "Search and insert saved prompts",
      selector: '[data-duckai-tools-quick-prompts="fake-button"]',
      icon:
        '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style="fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;"><path d="M19 3H9C7.11438 3 6.17157 3 5.58579 3.58579C5 4.17157 5 5.11438 5 7V10.5V17"/><path d="M14 17V19C14 20.1046 14.8954 21 16 21C17.1046 21 18 20.1046 18 19V9V4.5C18 3.67157 18.6716 3 19.5 3C20.3284 3 21 3.67157 21 4.5C21 5.32843 20.3284 6 19.5 6H18.5"/><path d="M16 21H5C3.89543 21 3 20.1046 3 19C3 17.8954 3.89543 17 5 17H14"/><path d="M9 7H14"/><path d="M9 11H14"/></svg>',
    },
  ];

  var ThemeSync = {
    host: null,
    observer: null,
    PROBE_TOKENS: [
      "--ds-surface-canvas",
      "--theme-col-bg-page",
      "--ds-surface-backdrop",
      "--theme-col-bg-modal",
    ],

    init: function (host) {
      this.host = host;
      this.apply();
      if (this.observer) {
        return;
      }
      var self = this;
      this.observer = new MutationObserver(function () {
        self.apply();
      });
      var opts = {
        attributes: true,
        attributeFilter: ["class", "data-theme", "theme", "style"],
      };
      this.observer.observe(document.documentElement, opts);
      if (document.body) {
        this.observer.observe(document.body, opts);
      }
    },

    apply: function () {
      if (!this.host) {
        return;
      }
      var targets = [document.documentElement, document.body];
      var t;
      for (t = 0; t < targets.length; t += 1) {
        var target = targets[t];
        if (!target) {
          continue;
        }
        var cs = getComputedStyle(target);
        var i;
        for (i = 0; i < this.PROBE_TOKENS.length; i += 1) {
          var name = this.PROBE_TOKENS[i];
          var value = cs.getPropertyValue(name).trim();
          if (!value) {
            continue;
          }
          var rgb = this.parseColor(value);
          if (!rgb) {
            continue;
          }
          var lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
          this.host.style.colorScheme = lum < 128 ? "dark" : "light";
          return;
        }
      }
      this.host.style.colorScheme = "";
    },

    parseColor: function (value) {
      var hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
      if (hex) {
        var h = hex[1];
        if (h.length === 3) {
          h = h
            .split("")
            .map(function (c) {
              return c + c;
            })
            .join("");
        }
        return [0, 2, 4].map(function (i) {
          return parseInt(h.substr(i, 2), 16);
        });
      }
      var m = value.match(/rgba?\(([^)]+)\)/i);
      if (m) {
        var parts = m[1]
          .split(/[\s,\/]+/)
          .filter(Boolean)
          .map(parseFloat);
        if (
          parts.length >= 3 &&
          parts.slice(0, 3).every(function (n) {
            return !Number.isNaN(n);
          })
        ) {
          return parts.slice(0, 3);
        }
      }
      return null;
    },
  };

  var state = {
    isOpen: false,
    hubRoot: null,
    popover: null,
    hubButton: null,
    hideObserver: null,
  };

  function injectBaseStyle() {
    if (document.getElementById("duckai-tools-hub-base-style")) {
      return;
    }
    var style = document.createElement("style");
    style.id = "duckai-tools-hub-base-style";
    style.textContent = `
      [${HIDDEN_ATTR}="true"] {
        display: none !important;
      }
    `;
    document.head.appendChild(style);
  }

  function hideOriginalButtons() {
    var i;
    for (i = 0; i < TOOLS.length; i += 1) {
      var wrapper = document.querySelector(TOOLS[i].selector);
      if (wrapper && wrapper.getAttribute(HIDDEN_ATTR) !== "true") {
        wrapper.setAttribute(HIDDEN_ATTR, "true");
      }
    }
  }

  function getHubButton() {
    var outer = document.querySelector("[" + HUB_ATTR + '="trigger"]');
    return outer ? outer.querySelector("button") : null;
  }

  function ensureHubButton() {
    var existing = getHubButton();
    if (existing) {
      state.hubButton = existing;
      return existing;
    }

    var container = document.querySelector(ANCHOR_SELECTOR);
    if (!container) {
      return null;
    }

    var refBtn = container.querySelector("button:nth-of-type(1)");
    if (!refBtn) {
      return null;
    }

    var refInner = refBtn.parentElement;
    var refOuter = refInner && refInner.parentElement;
    if (!refInner || !refOuter) {
      return null;
    }

    var outer = document.createElement("div");
    outer.setAttribute(HUB_ATTR, "trigger");
    outer.className = refOuter.className;

    var inner = document.createElement("div");
    inner.className = refInner.className;

    var btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("aria-label", "Custom tools");
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    btn.title = "Custom tools";
    btn.tabIndex = 0;
    btn.className = refBtn.className;
    btn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style="fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>';

    btn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (state.isOpen) {
        closePopover();
      } else {
        openPopover(event);
      }
    });

    inner.appendChild(btn);
    outer.appendChild(inner);
    container.appendChild(outer);
    state.hubButton = btn;
    return btn;
  }

  function ensureHubRoot() {
    if (state.hubRoot && document.body.contains(state.hubRoot)) {
      return state.hubRoot;
    }

    var old = document.getElementById(HUB_ID);
    if (old) {
      old.remove();
    }

    var root = document.createElement("div");
    root.id = HUB_ID;
    root.setAttribute(HUB_ATTR, "root");

    var style = document.createElement("style");
    style.textContent = `
      #${HUB_ID} {
        ${THEME_TOKENS_CSS}
        position: fixed;
        inset: 0;
        z-index: 2147483645;
        pointer-events: none;
        font-family: var(--mdx-font);
        font-size: 14px;
        line-height: 1.4;
        color: var(--mdx-text);
      }
      #${HUB_ID} *, #${HUB_ID} {
        box-sizing: border-box;
      }

      #${HUB_ID} [${HUB_ATTR}="popover"] {
        position: fixed;
        pointer-events: auto;
        width: min(290px, calc(100vw - 24px));
        background: var(--mdx-surface);
        color: var(--mdx-text);
        border: 1px solid var(--mdx-border);
        border-radius: var(--mdx-radius);
        box-shadow: var(--mdx-shadow);
        padding: 6px;
        display: none;
        flex-direction: column;
        gap: 2px;
      }
      #${HUB_ID} [${HUB_ATTR}="popover"].open {
        display: flex;
      }

      #${HUB_ID} [${HUB_ATTR}="item"] {
        width: 100%;
        border: 0;
        background: transparent;
        color: inherit;
        text-align: left;
        display: flex;
        align-items: flex-start;
        gap: 12px;
        padding: 10px 12px;
        border-radius: var(--mdx-radius-sm);
        cursor: pointer;
        font-family: inherit;
        font-size: 14px;
        margin: 0;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 0.15s ease;
      }
      #${HUB_ID} [${HUB_ATTR}="item"]:focus-visible {
        outline: 2px solid var(--mdx-focus);
        outline-offset: -2px;
      }
      #${HUB_ID} [${HUB_ATTR}="item"][disabled] {
        opacity: 0.5;
        cursor: not-allowed;
      }

      #${HUB_ID} [${HUB_ATTR}="icon"] {
        width: 20px;
        height: 20px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        margin-top: 2px;
        color: var(--mdx-text);
      }

      #${HUB_ID} [${HUB_ATTR}="text"] {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex: 1;
      }

      #${HUB_ID} [${HUB_ATTR}="title"] {
        font-size: 14px;
        font-weight: 500;
        line-height: 1.3;
        color: var(--mdx-text);
      }

      #${HUB_ID} [${HUB_ATTR}="desc"] {
        font-size: 12px;
        line-height: 1.35;
        color: var(--mdx-text-muted);
        margin-top: 2px;
      }

      @media (hover: hover) {
        #${HUB_ID} [${HUB_ATTR}="item"]:not([disabled]):hover {
          background: var(--mdx-surface-hover);
        }
      }
    `;

    var popover = document.createElement("div");
    popover.setAttribute(HUB_ATTR, "popover");
    popover.setAttribute("role", "menu");
    popover.setAttribute("aria-label", "Custom tools");

    root.appendChild(style);
    root.appendChild(popover);
    document.body.appendChild(root);

    ThemeSync.init(root);

    state.hubRoot = root;
    state.popover = popover;
    return root;
  }

  function isAnyToolOpen() {
    if (document.querySelector("#mdx-overlay:not([hidden])")) {
      return true;
    }
    if (document.querySelector("#chunker-root #backdrop.open")) {
      return true;
    }
    if (document.querySelector("#duckai-tools-quick-prompts-root")) {
      return true;
    }
    return false;
  }

  function buildItems() {
    var popover = state.popover;
    if (!popover) {
      return;
    }

    popover.innerHTML = "";

    var i;
    for (i = 0; i < TOOLS.length; i += 1) {
      var tool = TOOLS[i];
      var wrapper = document.querySelector(tool.selector);
      var available = !!(wrapper && wrapper.querySelector("button"));

      var item = document.createElement("button");
      item.type = "button";
      item.setAttribute(HUB_ATTR, "item");
      item.setAttribute("role", "menuitem");
      item.setAttribute("data-tool-id", tool.id);

      if (!available) {
        item.disabled = true;
        item.setAttribute("aria-disabled", "true");
      } else {
        item.addEventListener("click", function (w) {
          return function (event) {
            event.preventDefault();
            event.stopPropagation();
            var btn = w.querySelector("button");
            closePopover();
            if (btn) {
              btn.click();
            }
          };
        }(wrapper));
      }

      var iconEl = document.createElement("span");
      iconEl.setAttribute(HUB_ATTR, "icon");
      iconEl.innerHTML = tool.icon;

      var textEl = document.createElement("span");
      textEl.setAttribute(HUB_ATTR, "text");

      var titleEl = document.createElement("span");
      titleEl.setAttribute(HUB_ATTR, "title");
      titleEl.textContent = tool.title;

      var descEl = document.createElement("span");
      descEl.setAttribute(HUB_ATTR, "desc");
      descEl.textContent = available
        ? tool.description
        : "Not available for selected model";

      textEl.appendChild(titleEl);
      textEl.appendChild(descEl);

      item.appendChild(iconEl);
      item.appendChild(textEl);
      popover.appendChild(item);
    }
  }

  function positionPopover() {
    var popover = state.popover;
    var btn = state.hubButton || getHubButton();
    if (!popover || !btn) {
      return;
    }

    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var margin = 8;
    var gap = 8;
    var rect = btn.getBoundingClientRect();

    var width = Math.min(290, vw - margin * 2);
    popover.style.width = width + "px";

    var prevVisibility = popover.style.visibility;
    popover.style.visibility = "hidden";
    var height = popover.offsetHeight;
    popover.style.visibility = prevVisibility;

    var left = rect.right - width;
    if (left < margin) {
      left = margin;
    }
    if (left + width > vw - margin) {
      left = vw - width - margin;
    }

    var top = rect.top - height - gap;
    if (top < margin) {
      top = rect.bottom + gap;
    }
    if (top + height > vh - margin) {
      top = Math.max(margin, vh - height - margin);
    }

    popover.style.left = left + "px";
    popover.style.top = top + "px";
  }

  function openPopover(event) {
    ensureHubRoot();
    buildItems();

    state.isOpen = true;
    state.popover.classList.add("open");
    positionPopover();

    var btn = state.hubButton || getHubButton();
    if (btn) {
      btn.setAttribute("aria-expanded", "true");
    }

    document.addEventListener("pointerdown", onOutsidePointerDown, true);
    document.addEventListener("focusin", onOutsideFocus, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onViewportChange, { passive: true });
    window.addEventListener("scroll", onViewportChange, {
      passive: true,
      capture: true,
    });

    if (event && event.detail === 0) {
      var first = state.popover.querySelector(
        "[" + HUB_ATTR + '="item"]:not([disabled])',
      );
      if (first) {
        first.focus({ preventScroll: true });
      }
    }
  }

  function closePopover(returnFocus) {
    if (!state.isOpen) {
      return;
    }

    state.isOpen = false;

    if (state.popover) {
      state.popover.classList.remove("open");
      state.popover.style.visibility = "";
      state.popover.style.display = "";
    }

    var btn = state.hubButton || getHubButton();
    if (btn) {
      btn.setAttribute("aria-expanded", "false");
    }

    document.removeEventListener("pointerdown", onOutsidePointerDown, true);
    document.removeEventListener("focusin", onOutsideFocus, true);
    document.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("resize", onViewportChange);
    window.removeEventListener("scroll", onViewportChange, true);

    if (returnFocus && btn) {
      btn.focus({ preventScroll: true });
    }
  }

  function onOutsidePointerDown(event) {
    if (!state.isOpen) {
      return;
    }
    var path = event.composedPath ? event.composedPath() : [];
    if (state.hubRoot && path.indexOf(state.hubRoot) !== -1) {
      return;
    }
    var btn = state.hubButton || getHubButton();
    if (btn && path.indexOf(btn) !== -1) {
      return;
    }
    closePopover();
  }

  function onOutsideFocus(event) {
    if (!state.isOpen) {
      return;
    }
    var target = event.target;
    if (!target) {
      return;
    }
    if (state.hubRoot && state.hubRoot.contains(target)) {
      return;
    }
    var btn = state.hubButton || getHubButton();
    if (btn && (btn === target || btn.contains(target))) {
      return;
    }
    closePopover();
  }

  function onKeyDown(event) {
    if (!state.isOpen) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePopover(true);
    }
  }

  function onViewportChange() {
    if (state.isOpen) {
      positionPopover();
    }
  }

  function ensureAll() {
    injectBaseStyle();
    hideOriginalButtons();
    ensureHubButton();
  }

  function init() {
    ensureAll();

    if (!state.hideObserver) {
      state.hideObserver = new MutationObserver(function () {
        var container = document.querySelector(ANCHOR_SELECTOR);
        if (container && !getHubButton()) {
          ensureHubButton();
        }
        hideOriginalButtons();

        if (state.isOpen && isAnyToolOpen()) {
          closePopover();
        }
      });
      state.hideObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
