// ==UserScript==
// @name         Duck.ai Code Collapser
// @namespace    duck-ai-userscripts.code-collapser
// @version      1.0.0
// @description  Collapsible code snippets with an Auto-Collapse toggle placed below Chat History, separated by a divider
// @author       Assistant
// @match        https://duck.ai/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const STORAGE_KEY = 'duckai_auto_collapse';
    const SETTING_ID = 'duckai-auto-collapse-setting';
    const DIVIDER_ID = 'duckai-auto-collapse-divider';
    const CODE_CONTAINER_SELECTOR = '.p-2.bg-sidebar.border-border.border.rounded-xl.gap-2.flex-col.w-full.flex.my-4';
    const SETTINGS_LIST_CLASS = 'OkiH8_IHK8ApC_mnvM7m';
    const TITLE_CLASS = 'Oec9Jf5K5xbP0j2fwMrg';
    const CHAT_HISTORY_LABEL_SELECTOR = 'label.RO1Asmt4p2PrVFIXfx4G.a1XCHmLKELsUtn5bTl8v.izm1N4JHZIEU2ARE7qzN';
    const ACTIVE_TOGGLE_CLASS = 'SF0313uU48HsQ_qJGTa3';

    const getAutoCollapse = () => localStorage.getItem(STORAGE_KEY) === 'true';
    const setAutoCollapse = (value) => localStorage.setItem(STORAGE_KEY, String(value));

    const style = document.createElement('style');
    style.textContent = `
        .code-collapsed > *:not(:first-child):not(.sticky) {
            display: none !important;
        }
        .collapse-svg-btn {
            cursor: pointer;
            padding: 4px;
            border-radius: 4px;
            transition: background 0.1s ease, opacity 0.1s ease;
            display: flex;
            align-items: center;
            justify-content: center;
            color: inherit;
            opacity: 0.7;
            margin-right: 4px;
            border: none;
            background: transparent;
            -webkit-tap-highlight-color: transparent;
        }
        .collapse-svg-btn:active {
            background: rgba(255, 255, 255, 0.2) !important;
            opacity: 1;
        }
        @media (hover: hover) {
            .collapse-svg-btn:hover {
                background: rgba(255, 255, 255, 0.1);
                opacity: 1;
            }
        }
        .collapse-svg-btn svg {
            width: 16px;
            height: 16px;
            transition: transform 0.2s ease;
        }
        .collapsed-rotate {
            transform: rotate(180deg);
        }
    `;
    document.head.appendChild(style);

    const CHEVRON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>';

    function processCodeBlocks() {
        document.querySelectorAll(CODE_CONTAINER_SELECTOR).forEach((container) => {
            if (container.dataset.collapsibleAdded) return;

            const sticky = container.querySelector('.sticky');
            if (!sticky) return;

            const buttonGroup = sticky.querySelector('.flex.items-center');
            if (!buttonGroup) return;

            const toggleBtn = document.createElement('button');
            toggleBtn.className = 'collapse-svg-btn';
            toggleBtn.title = 'Toggle Code';
            toggleBtn.innerHTML = CHEVRON_SVG;
            buttonGroup.prepend(toggleBtn);

            const icon = toggleBtn.querySelector('svg');

            if (getAutoCollapse()) {
                container.classList.add('code-collapsed');
                icon.classList.add('collapsed-rotate');
            }

            toggleBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const isCollapsed = container.classList.toggle('code-collapsed');
                icon.classList.toggle('collapsed-rotate', isCollapsed);
            });

            container.dataset.collapsibleAdded = 'true';
        });
    }

    function climbToSettingsRow(start) {
        let el = start;
        while (el && el.parentElement) {
            if (el.parentElement.classList.contains(SETTINGS_LIST_CLASS)) return el;
            el = el.parentElement;
        }
        return null;
    }

    function findChatHistoryRow() {
        const titles = document.querySelectorAll('.' + TITLE_CLASS);
        for (const title of titles) {
            if (title.textContent.trim() === 'Chat History') {
                const row = climbToSettingsRow(title);
                if (row) return row;
            }
        }

        const label = document.querySelector(CHAT_HISTORY_LABEL_SELECTOR);
        if (label) {
            const row = climbToSettingsRow(label);
            if (row) return row;
        }

        return null;
    }

    function relabelClone(row) {
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        const textNodes = [];
        while (walker.nextNode()) textNodes.push(walker.currentNode);

        textNodes.forEach((node) => {
            const text = node.nodeValue.trim();
            if (text === 'Chat History') {
                node.nodeValue = 'Auto-Collapse Code';
            } else if (text.startsWith('Save your recent chats')) {
                node.nodeValue = 'Automatically collapse code snippets to save space.';
            }
        });

        row.querySelectorAll('*').forEach((el) => {
            if (el.children.length === 0 && el.textContent.trim().toLowerCase() === 'how it works') {
                (el.closest('a') || el).remove();
            }
        });
    }

    function createDivider(chatHistoryRow) {
        const parent = chatHistoryRow.parentNode;
        const existingHr = Array.from(parent.children).find((el) => el.tagName === 'HR');

        let divider;
        if (existingHr) {
            divider = existingHr.cloneNode(true);
            divider.removeAttribute('id');
        } else {
            divider = document.createElement('hr');
            divider.style.cssText = 'border: 0; border-top: 1px solid rgba(128, 128, 128, 0.25); margin: 0;';
        }

        divider.id = DIVIDER_ID;
        return divider;
    }

    function injectSetting() {
        if (document.getElementById(SETTING_ID)) return;

        const chatHistoryRow = findChatHistoryRow();
        if (!chatHistoryRow || !chatHistoryRow.parentNode) return;

        const parent = chatHistoryRow.parentNode;

        const divider = createDivider(chatHistoryRow);

        const newRow = chatHistoryRow.cloneNode(true);
        newRow.id = SETTING_ID;

        relabelClone(newRow);

        newRow.querySelectorAll('input').forEach((input) => input.remove());
        newRow.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));

        const toggle = newRow.querySelector('label');
        if (toggle) {
            const updateVisuals = () => {
                const on = getAutoCollapse();
                toggle.classList.toggle(ACTIVE_TOGGLE_CLASS, on);
                toggle.setAttribute('aria-checked', String(on));
            };

            updateVisuals();

            toggle.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                setAutoCollapse(!getAutoCollapse());
                updateVisuals();
            });
        }
        parent.insertBefore(divider, chatHistoryRow.nextSibling);
        parent.insertBefore(newRow, divider.nextSibling);
    }

    let scheduled = false;
    const observer = new MutationObserver(() => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            processCodeBlocks();
            injectSetting();
        });
    });

    observer.observe(document.body, { childList: true, subtree: true });
    processCodeBlocks();
    injectSetting();
})();