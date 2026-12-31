// ==UserScript==
// @name         Duck.ai MarkItDown Converter
// @namespace    duck-ai-userscripts.markitdown-converter
// @version      1.0.0
// @description  Convert DOCX, PDF, PPTX, XLSX/XLS, HTML, MSG, and plain-text files to Markdown. Integrated into Duck.ai.
// @author       Community
// @license      MIT
// @match        *://duck.ai/*
// @require      https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js
// @require      https://cdn.jsdelivr.net/npm/@kenjiuno/msgreader@1.22.0/dist/msgreader.min.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const BUTTON_ATTR = "data-mark-it-down";
    const BUTTON_VALUE = "integrated-button";
    const ANCHOR_SELECTOR = '[data-testid="duckai-chat-input"] :has(> div > div:nth-of-type(1) > input[type="file"])';

    const SUPPORTED_ACCEPT = '.docx,.xlsx,.xls,.pptx,.pdf,.html,.htm,.msg,.txt,.csv,.json,.xml';
    const SUPPORTED_ACCEPT_HINT = '.docx · .pdf · .txt · .html · .htm · .xlsx · .xls · .pptx · .msg · .csv · .json · .xml';

    const MAX_FILE_SIZE = 50 * 1024 * 1024;

    const EXTENSION_TO_MIME = {
        '.html': 'text/html',
        '.htm': 'text/html',
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.xls': 'application/vnd.ms-excel',
        '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        '.pdf': 'application/pdf',
        '.txt': 'text/plain',
        '.csv': 'text/csv',
        '.json': 'application/json',
        '.xml': 'application/xml',
        '.msg': 'application/vnd.ms-outlook',
    };

    function getExtension(filename) {
        const lastDot = filename.lastIndexOf('.');
        if (lastDot === -1) return '';
        return filename.slice(lastDot).toLowerCase();
    }

    function detectFileType(file) {
        const filename = file.name;
        const extension = getExtension(filename);
        const mimetype = file.type || EXTENSION_TO_MIME[extension] || 'application/octet-stream';
        return { mimetype, extension, filename };
    }

    function mimeTypeMatches(mimetype, prefix) {
        return mimetype.toLowerCase().startsWith(prefix.toLowerCase());
    }

    function extensionMatches(extension, extensions) {
        return extensions.includes(extension.toLowerCase());
    }

    function formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function formatFileDisplay(file) {
        const size = formatFileSize(file.size);
        const ext = getExtension(file.name).slice(1).toUpperCase();
        return ext ? `${file.name} (${size}, ${ext})` : `${file.name} (${size})`;
    }

    class DocumentConverter {}

    const PRIORITY_SPECIFIC_FILE_FORMAT = 0.0;
    const PRIORITY_GENERIC_FILE_FORMAT = 10.0;

    class FileConversionException extends Error {
        constructor(message, cause) {
            super(message);
            this.cause = cause;
            this.name = 'FileConversionException';
        }
    }

    class UnsupportedFormatException extends Error {
        constructor(message) {
            super(message);
            this.name = 'UnsupportedFormatException';
        }
    }

    class MarkItDown {
        constructor(options) {
            this.converters = [];
            this.builtinsEnabled = false;
            if (options?.enableBuiltins !== false) {
                this.enableBuiltins();
            }
        }

        enableBuiltins() {
            if (this.builtinsEnabled) return;
            this.registerConverter(new OutlookMsgConverter(), PRIORITY_SPECIFIC_FILE_FORMAT);
            this.registerConverter(new PptxConverter(), PRIORITY_SPECIFIC_FILE_FORMAT);
            this.registerConverter(new XlsxConverter(), PRIORITY_SPECIFIC_FILE_FORMAT);
            this.registerConverter(new PdfConverter(), PRIORITY_SPECIFIC_FILE_FORMAT);
            this.registerConverter(new DocxConverter(), PRIORITY_SPECIFIC_FILE_FORMAT);
            this.registerConverter(new TextConverter(), PRIORITY_SPECIFIC_FILE_FORMAT);
            this.registerConverter(new HtmlConverter(), PRIORITY_GENERIC_FILE_FORMAT);
            this.builtinsEnabled = true;
        }

        registerConverter(converter, priority) {
            this.converters.unshift({ converter, priority });
        }

        async convert(file) {
            const arrayBuffer = await file.arrayBuffer();
            const streamInfo = detectFileType(file);
            return this.convertStream(arrayBuffer, streamInfo);
        }

        async convertStream(fileStream, streamInfo) {
            const sorted = [...this.converters].sort((a, b) => a.priority - b.priority);
            const failedAttempts = [];

            for (const { converter } of sorted) {
                try {
                    if (converter.accepts(fileStream, streamInfo)) {
                        const result = await converter.convert(fileStream, streamInfo);

                        let normalized = result.markdown
                            .split('\n')
                            .map(line => line.trimEnd())
                            .join('\n');
                        normalized = normalized.replace(/\n{3,}/g, '\n\n');

                        return { markdown: normalized, title: result.title };
                    }
                } catch (error) {
                    console.error('[MarkItDown] Converter failed:', converter.constructor.name, error);
                    failedAttempts.push({
                        converter: converter.constructor.name,
                        error: error instanceof Error ? error : new Error(String(error)),
                    });
                }
            }

            if (failedAttempts.length > 0) {
                const messages = failedAttempts
                    .map(f => `${f.converter}: ${f.error.message}`)
                    .join('; ');
                throw new FileConversionException(`All converters failed: ${messages}`);
            }
            throw new UnsupportedFormatException(
                'Could not convert file to Markdown. No converter supports this file type.'
            );
        }
    }

    const domToMarkdownMixin = {
        elementToMarkdown(element) {
            let markdown = '';
            for (const node of element.childNodes) {
                if (node.nodeType === Node.TEXT_NODE) {
                    const text = node.textContent?.trim();
                    if (text) markdown += text + ' ';
                } else if (node.nodeType === Node.ELEMENT_NODE) {
                    const el = node;
                    const tagName = el.tagName.toLowerCase();
                    switch (tagName) {
                        case 'h1': markdown += `# ${this.getTextContent(el)}\n\n`; break;
                        case 'h2': markdown += `## ${this.getTextContent(el)}\n\n`; break;
                        case 'h3': markdown += `### ${this.getTextContent(el)}\n\n`; break;
                        case 'h4': markdown += `#### ${this.getTextContent(el)}\n\n`; break;
                        case 'h5': markdown += `##### ${this.getTextContent(el)}\n\n`; break;
                        case 'h6': markdown += `###### ${this.getTextContent(el)}\n\n`; break;
                        case 'p': markdown += `${this.getTextContent(el)}\n\n`; break;
                        case 'br': markdown += '\n'; break;
                        case 'strong':
                        case 'b': markdown += `**${this.getTextContent(el)}**`; break;
                        case 'em':
                        case 'i': markdown += `*${this.getTextContent(el)}*`; break;
                        case 'a': {
                            const href = el.getAttribute('href');
                            markdown += href
                                ? `[${this.getTextContent(el)}](${href})`
                                : this.getTextContent(el);
                            break;
                        }
                        case 'ul': markdown += this.convertList(el, '- '); break;
                        case 'ol': markdown += this.convertList(el, '1. '); break;
                        case 'li': break;
                        case 'table': markdown += this.convertTable(el); break;
                        case 'blockquote': markdown += `> ${this.getTextContent(el)}\n\n`; break;
                        case 'code': markdown += `\`${this.getTextContent(el)}\``; break;
                        case 'pre': markdown += `\`\`\`\n${this.getTextContent(el)}\n\`\`\`\n\n`; break;
                        case 'img': {
                            const src = el.getAttribute('src');
                            const alt = el.getAttribute('alt') || '';
                            if (src) markdown += `![${alt}](${src})\n\n`;
                            break;
                        }
                        case 'div':
                        case 'section':
                        case 'article':
                        case 'main':
                        case 'header':
                        case 'footer':
                            markdown += this.elementToMarkdown(el);
                            break;
                        default:
                            markdown += this.getTextContent(el);
                    }
                }
            }
            return markdown;
        },

        getTextContent(element) {
            return element.textContent?.trim() || '';
        },

        convertList(listElement, bullet) {
            let markdown = '';
            const items = listElement.querySelectorAll(':scope > li');
            items.forEach((item, index) => {
                const prefix = bullet === '1. ' ? `${index + 1}. ` : bullet;
                markdown += `${prefix}${this.getTextContent(item)}\n`;
            });
            return markdown + '\n';
        },

        convertTable(tableElement) {
            let markdown = '';
            const rows = tableElement.querySelectorAll('tr');
            rows.forEach((row, rowIndex) => {
                const cells = row.querySelectorAll('th, td');
                const cellContents = Array.from(cells).map(cell => this.getTextContent(cell));
                markdown += '| ' + cellContents.join(' | ') + ' |\n';
                if (rowIndex === 0) {
                    markdown += '| ' + cellContents.map(() => '---').join(' | ') + ' |\n';
                }
            });
            return markdown + '\n';
        },
    };

    class DocxConverter extends DocumentConverter {
        accepts(_fileStream, streamInfo) {
            const extension = (streamInfo.extension || '').toLowerCase();
            if (extensionMatches(extension, ['.docx'])) return true;
            return mimeTypeMatches(streamInfo.mimetype || '', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        }
        async convert(fileStream, streamInfo) {
            const result = await mammoth.convertToHtml({ arrayBuffer: fileStream });
            const doc = new DOMParser().parseFromString(result.value, 'text/html');
            return { markdown: this.elementToMarkdown(doc.body || document.createElement('div')), title: streamInfo.filename };
        }
    }
    Object.assign(DocxConverter.prototype, domToMarkdownMixin);

    class HtmlConverter extends DocumentConverter {
        accepts(_fileStream, streamInfo) {
            const extension = (streamInfo.extension || '').toLowerCase();
            if (extensionMatches(extension, ['.html', '.htm'])) return true;
            return mimeTypeMatches(streamInfo.mimetype || '', 'text/html') || mimeTypeMatches(streamInfo.mimetype || '', 'application/xhtml');
        }
        async convert(fileStream, streamInfo) {
            const htmlContent = new TextDecoder(streamInfo.charset || 'utf-8').decode(fileStream);
            const titleMatch = htmlContent.match(/<title[^>]*>([^<]*)<\/title>/i);
            const doc = new DOMParser().parseFromString(htmlContent, 'text/html');
            doc.querySelectorAll('script, style').forEach(el => el.remove());
            return { markdown: this.elementToMarkdown(doc.body || document.createElement('div')), title: titleMatch ? titleMatch[1].trim() : undefined };
        }
    }
    Object.assign(HtmlConverter.prototype, domToMarkdownMixin);

    class TextConverter extends DocumentConverter {
        accepts(_fileStream, streamInfo) {
            const extension = (streamInfo.extension || '').toLowerCase();
            if (extensionMatches(extension, ['.txt', '.csv', '.json', '.xml'])) return true;
            const mime = (streamInfo.mimetype || '').toLowerCase();
            return mimeTypeMatches(mime, 'text/plain') ||
                   mimeTypeMatches(mime, 'text/csv') ||
                   mimeTypeMatches(mime, 'application/json') ||
                   mimeTypeMatches(mime, 'application/xml');
        }
        async convert(fileStream, streamInfo) {
            const text = new TextDecoder('utf-8').decode(fileStream);
            return { markdown: text, title: streamInfo.filename };
        }
    }

    class OutlookMsgConverter extends DocumentConverter {
        accepts(_fileStream, streamInfo) {
            const extension = (streamInfo.extension || '').toLowerCase();
            if (extensionMatches(extension, ['.msg'])) return true;
            return mimeTypeMatches(streamInfo.mimetype || '', 'application/vnd.ms-outlook');
        }
        async convert(fileStream, streamInfo) {
            const MsgReaderCtor = window.MsgReader || window.MSGReader || window.msgreader || window.MsgReaderModule?.default;
            if (!MsgReaderCtor) throw new Error('MSG reader library is not loaded.');
            const reader = new MsgReaderCtor(new Uint8Array(fileStream));
            const data = reader.getFileData();
            if (data.error) throw new Error(`Failed to parse .msg file: ${data.error}`);
            const lines = ['# Email Message'];
            if (data.subject) lines.push('', `**Subject:** ${data.subject}`);
            if (data.senderName || data.senderEmail || data.senderSmtpAddress) {
                const senderDisplay = data.senderName ? `${data.senderName}${data.senderEmail ? ` <${data.senderEmail}>` : ''}` : (data.senderSmtpAddress || data.senderEmail || '');
                if (senderDisplay) lines.push(`**From:** ${senderDisplay}`);
            }
            const recipients = data.recipients;
            if (recipients && recipients.length > 0) {
                const pick = type => recipients.filter(r => r.recipType === type).map(r => r.email || r.name).filter(Boolean);
                const to = pick('to'), cc = pick('cc'), bcc = pick('bcc');
                if (to.length) lines.push(`**To:** ${to.join('; ')}`);
                if (cc.length) lines.push(`**Cc:** ${cc.join('; ')}`);
                if (bcc.length) lines.push(`**Bcc:** ${bcc.join('; ')}`);
            }
            if (data.clientSubmitTime) lines.push(`**Date:** ${data.clientSubmitTime}`);
            lines.push('', '## Content', '');
            const body = data.bodyHtml || data.body;
            if (body) lines.push(data.bodyHtml ? body : body.replace(/\r\n/g, '\n').trim());
            return { markdown: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), title: data.subject || streamInfo.filename };
        }
    }

    class PdfConverter extends DocumentConverter {
        accepts(_fileStream, streamInfo) {
            const extension = (streamInfo.extension || '').toLowerCase();
            if (extensionMatches(extension, ['.pdf'])) return true;
            return mimeTypeMatches(streamInfo.mimetype || '', 'application/pdf');
        }
        async convert(fileStream, streamInfo) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(fileStream) }).promise;
            let markdown = '';
            for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
                const page = await pdf.getPage(pageNum);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map(item => ('str' in item ? item.str : '')).filter(text => text.trim()).join(' ');
                if (pageText.trim()) {
                    if (pdf.numPages > 1) markdown += `## Page ${pageNum}\n\n`;
                    markdown += pageText + '\n\n';
                }
            }
            return { markdown: markdown.trim() || '*No text content could be extracted from this PDF.*', title: streamInfo.filename };
        }
    }

    class PptxConverter extends DocumentConverter {
        accepts(_fileStream, streamInfo) {
            const extension = (streamInfo.extension || '').toLowerCase();
            if (extensionMatches(extension, ['.pptx'])) return true;
            return mimeTypeMatches(streamInfo.mimetype || '', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
        }
        async convert(fileStream, streamInfo) {
            const zip = await JSZip.loadAsync(fileStream);
            let markdown = '';
            let slideNumber = 0;
            const slideFiles = Object.keys(zip.files).filter(name => /ppt\/slides\/slide\d+\.xml/.test(name)).sort();
            for (const slideFile of slideFiles) {
                slideNumber++;
                const slideXml = await zip.files[slideFile].async('string');
                const xmlDoc = new DOMParser().parseFromString(slideXml, 'text/xml');
                const textElements = xmlDoc.getElementsByTagName('a:t');
                const slideTexts = [];
                for (let i = 0; i < textElements.length; i++) {
                    const text = textElements[i].textContent?.trim();
                    if (text) slideTexts.push(text);
                }
                if (slideTexts.length > 0) {
                    markdown += `## Slide ${slideNumber}\n\n` + slideTexts.join('\n\n') + '\n\n';
                }
            }
            return { markdown: markdown.trim() || '*No text content could be extracted from this presentation.*', title: streamInfo.filename };
        }
    }

    class XlsxConverter extends DocumentConverter {
        accepts(_fileStream, streamInfo) {
            const extension = (streamInfo.extension || '').toLowerCase();
            if (extensionMatches(extension, ['.xlsx', '.xls'])) return true;
            return mimeTypeMatches(streamInfo.mimetype || '', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') || mimeTypeMatches(streamInfo.mimetype || '', 'application/vnd.ms-excel');
        }
        async convert(fileStream, streamInfo) {
            const workbook = XLSX.read(fileStream, { type: 'array' });
            let markdown = '';
            for (const sheetName of workbook.SheetNames) {
                const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1 });
                if (jsonData.length === 0) continue;
                if (workbook.SheetNames.length > 1) markdown += `## ${sheetName}\n\n`;
                markdown += this.jsonToMarkdownTable(jsonData) + '\n\n';
            }
            return { markdown: markdown.trim() || '*No data could be extracted from this spreadsheet.*', title: streamInfo.filename };
        }
        jsonToMarkdownTable(data) {
            if (data.length === 0) return '';
            const maxCols = Math.max(...data.map(row => row.length));
            const normalized = data.map(row => {
                const r = [...row];
                while (r.length < maxCols) r.push('');
                return r;
            });
            const header = normalized[0];
            const rows = normalized.slice(1);
            let table = '| ' + header.map(c => this.escapeTableCell(String(c || ''))).join(' | ') + ' |\n';
            table += '| ' + header.map(() => '---').join(' | ') + ' |\n';
            for (const row of rows) {
                table += '| ' + row.map(c => this.escapeTableCell(String(c || ''))).join(' | ') + ' |\n';
            }
            return table;
        }
        escapeTableCell(text) {
            return text.replace(/\|/g, '\\|').replace(/\n/g, ' ').replace(/\r/g, '');
        }
    }

    const markItDown = new MarkItDown();

    const THEME_TOKENS_CSS = `
        --mdx-surface: var(--theme-col-bg-modal, var(--ds-surface-canvas, #ffffff));
        --mdx-surface-alt: var(--theme-col-bg-card-header, var(--ds-surface-tertiary, #fafafa));
        --mdx-surface-hover: var(--theme-col-bg-ui-active, var(--ds-control-secondary-background-color, #f7f7f7));
        --mdx-input-bg: var(--theme-col-bg-textarea, var(--ds-surface-tertiary, #ffffff));
        --mdx-text: var(--theme-col-txt-card, var(--ds-text-primary, #111111));
        --mdx-text-muted: var(--theme-col-txt-tertiary, var(--ds-text-tertiary, rgba(0, 0, 0, 0.6)));
        --mdx-border: var(--theme-col-border-ui, var(--ds-surface-decoration-secondary, #e5e5e5));
        --mdx-border-strong: var(--theme-col-border-card-nested, var(--ds-surface-decoration-secondary, #dddddd));
        --mdx-accent: var(--theme-col-bg-button-primary, var(--ds-accent-primary, #3969ef));
        --mdx-accent-hover: var(--theme-col-bg-button-primary-hover, var(--ds-accent-secondary, #2b55ca));
        --mdx-accent-active: var(--theme-col-bg-button-primary-active, var(--ds-accent-tertiary, #1e42a4));
        --mdx-accent-text: var(--theme-col-txt-button-primary, var(--ds-accent-primary-content-color, #ffffff));
        --mdx-focus: var(--col-result-focus-outline, var(--ds-accent-primary, #3969ef));
        --mdx-glow: var(--theme-col-glow, rgba(57, 105, 239, 0.2));
        --mdx-error: var(--theme-col-error, #bc4726);
        --mdx-success: var(--theme-col-success, #288419);
        --mdx-shadow: var(--theme-shadow-elevation-50, 0px 2px 6px 0px rgba(0, 0, 0, 0.1), 0px 8px 16px 0px rgba(0, 0, 0, 0.08));
        --mdx-radius: var(--rounded-lg, 12px);
        --mdx-radius-sm: var(--rounded-md, 8px);
        --mdx-font: var(--ducksans-product-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif);
        --mdx-mono: ui-monospace, Menlo, Consolas, "Liberation Mono", monospace;
    `;

    const UI_PRIMITIVES_CSS = `
        .mdx-btn {
            font-family: inherit;
            font-size: 14px;
            font-weight: 430;
            line-height: 1.4;
            letter-spacing: inherit;
            padding: 8px 14px;
            min-height: 36px;
            border-radius: var(--mdx-radius-sm);
            border: 1px solid var(--mdx-border-strong);
            background: var(--mdx-surface);
            color: var(--mdx-text);
            cursor: pointer;
            box-sizing: border-box;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            -webkit-tap-highlight-color: transparent;
            transition: background-color 0.15s ease, border-color 0.15s ease;
        }
        .mdx-btn:focus-visible {
            outline: 1px solid var(--mdx-focus);
            outline-offset: -1px;
        }
        .mdx-btn.primary,
        .mdx-btn.active {
            background: var(--mdx-accent);
            color: var(--mdx-accent-text);
            border-color: var(--mdx-accent);
            font-weight: 530;
        }
        .mdx-btn:active {
            background: var(--mdx-surface-hover);
        }
        .mdx-btn.primary:active,
        .mdx-btn.active:active {
            background: var(--mdx-accent-active);
            border-color: var(--mdx-accent-active);
        }
        .mdx-btn:disabled {
            opacity: 0.45;
            cursor: not-allowed;
            background: var(--mdx-surface);
            color: var(--mdx-text);
        }
        .mdx-btn.primary:disabled {
            background: var(--mdx-accent);
            color: var(--mdx-accent-text);
            border-color: var(--mdx-accent);
        }
        .mdx-btn.mdx-btn-sm {
            font-size: 12px;
            font-weight: 430;
            padding: 5px 10px;
            min-height: 0;
            line-height: 1.4;
        }
        .mdx-close-x {
            width: var(--ds-space-x07, 32px);
            height: var(--ds-space-x07, 32px);
            padding: 0;
            margin: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            background: none;
            border: 0;
            border-radius: var(--ds-radius-full, 9999px);
            cursor: pointer;
            color: var(--ds-text-primary, var(--mdx-text, #111111));
            -webkit-tap-highlight-color: transparent;
            flex-shrink: 0;
        }
        .mdx-close-x svg {
            width: calc(var(--ds-px-in-rem, 0.0625rem) * 16);
            height: calc(var(--ds-px-in-rem, 0.0625rem) * 16);
        }
        .mdx-close-x:focus-visible {
            outline: 2px solid var(--mdx-focus);
            outline-offset: -1px;
        }
        @media (hover: hover) {
            .mdx-btn:hover {
                background: var(--mdx-surface-hover);
            }
            .mdx-btn.primary:hover,
            .mdx-btn.active:hover {
                background: var(--mdx-accent-hover);
                border-color: var(--mdx-accent-hover);
            }
            .mdx-close-x:hover {
                background-color: var(--ds-control-primary-background-color, var(--mdx-surface-hover));
            }
        }
    `;

    const ThemeSync = {
        overlay: null,
        observer: null,
        PROBE_TOKENS: ['--ds-surface-canvas', '--theme-col-bg-page', '--ds-surface-backdrop', '--theme-col-bg-modal'],

        init(overlay) {
            this.overlay = overlay;
            this.apply();
            this.observer = new MutationObserver(() => this.apply());
            const opts = { attributes: true, attributeFilter: ['class', 'data-theme', 'theme', 'style'] };
            this.observer.observe(document.documentElement, opts);
            if (document.body) this.observer.observe(document.body, opts);
        },

        apply() {
            if (!this.overlay) return;
            for (const target of [document.documentElement, document.body]) {
                if (!target) continue;
                const cs = getComputedStyle(target);
                for (const name of this.PROBE_TOKENS) {
                    const value = cs.getPropertyValue(name).trim();
                    if (!value) continue;
                    const rgb = this.parseColor(value);
                    if (!rgb) continue;
                    const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
                    this.overlay.style.colorScheme = lum < 128 ? 'dark' : 'light';
                    return;
                }
            }
            this.overlay.style.colorScheme = '';
        },

        parseColor(value) {
            const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
            if (hex) {
                let h = hex[1];
                if (h.length === 3) h = h.split('').map(c => c + c).join('');
                return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16));
            }
            const m = value.match(/rgba?\(([^)]+)\)/i);
            if (m) {
                const parts = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat);
                if (parts.length >= 3 && parts.slice(0, 3).every(n => !Number.isNaN(n))) {
                    return parts.slice(0, 3);
                }
            }
            return null;
        }
    };

    const STYLES = `
        #mdx-overlay {
            ${THEME_TOKENS_CSS}
            ${UI_PRIMITIVES_CSS}

            position: fixed;
            inset: 0;
            z-index: 2147483647;
            background: rgba(0, 0, 0, 0.5);
            display: flex;
            align-items: center;
            justify-content: center;
            font-family: var(--mdx-font);
            font-size: 14px;
            line-height: 1.5;
            letter-spacing: var(--ducksans-product-letter-spacing, 0.005em);
            color: var(--mdx-text);
        }
        #mdx-overlay[hidden] { display: none; }

        #mdx-dialog {
            background: var(--mdx-surface);
            color: var(--mdx-text);
            width: min(640px, 92vw);
            max-height: 90vh;
            border-radius: var(--mdx-radius);
            padding: 20px;
            box-sizing: border-box;
            box-shadow: var(--mdx-shadow);
            border: 1px solid var(--mdx-border);
            display: flex;
            flex-direction: column;
        }

        .mdx-dialog-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            flex: 0 0 auto;
            margin-bottom: 12px;
        }

        #mdx-dialog-body {
            flex: 1 1 auto;
            overflow-y: auto;
            min-height: 0;
        }

        #mdx-dialog h2 {
            margin: 0;
            font-size: 18px;
            font-weight: 530;
            line-height: 1.3;
            color: var(--mdx-text);
        }

        #mdx-drop {
            border: 2px dashed var(--mdx-border-strong);
            border-radius: var(--mdx-radius-sm);
            padding: 28px;
            text-align: center;
            cursor: pointer;
            color: var(--mdx-text-muted);
            background: var(--mdx-surface-alt);
            transition: border-color 0.15s ease, background-color 0.15s ease;
            -webkit-tap-highlight-color: transparent;
        }
        #mdx-drop:focus-visible {
            outline: 1px solid var(--mdx-focus);
            outline-offset: -1px;
        }
        #mdx-drop.over {
            border-color: var(--mdx-accent);
            background: var(--mdx-glow);
            color: var(--mdx-text);
        }
        #mdx-drop small {
            display: inline-block;
            margin-top: 4px;
            font-size: 12px;
            color: var(--mdx-text-muted);
        }

        #mdx-file-name {
            margin: 10px 0;
            color: var(--mdx-text-muted);
            word-break: break-all;
            font-size: 14px;
        }

        .mdx-actions {
            display: flex;
            gap: 8px;
            margin-top: 8px;
            justify-content: flex-end;
            flex: 0 0 auto;
        }
        .mdx-actions.start { justify-content: flex-start; }
        .mdx-actions.start .mdx-btn { flex: 1; }

        #mdx-status {
            margin: 10px 0;
            color: var(--mdx-text-muted);
            min-height: 1.2em;
            font-size: 14px;
        }
        #mdx-status.error { color: var(--mdx-error); }
        #mdx-status.success { color: var(--mdx-success); }

        #mdx-result { margin-top: 12px; }
        #mdx-result[hidden] { display: none; }

        .mdx-result-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 8px;
        }

        #mdx-toggle {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            flex: 1 1 auto;
            min-height: 36px;
            padding: 6px 4px;
            margin: 0;
            background: none;
            border: none;
            border-radius: var(--mdx-radius-sm);
            font-family: inherit;
            font-size: 14px;
            font-weight: 530;
            letter-spacing: inherit;
            color: var(--mdx-text);
            text-align: left;
            cursor: pointer;
            -webkit-tap-highlight-color: transparent;
        }
        #mdx-toggle:focus-visible {
            outline: 1px solid var(--mdx-focus);
            outline-offset: -1px;
        }
        #mdx-toggle-icon {
            display: inline-block;
            width: 1em;
            text-align: center;
            color: var(--mdx-text-muted);
        }

        .mdx-result-meta {
            font-size: 12px;
            color: var(--mdx-text-muted);
            margin-bottom: 8px;
            word-break: break-word;
        }
        .mdx-result-meta[hidden] { display: none; }

        #mdx-result-body[hidden] { display: none; }

        #mdx-output {
            width: 100%;
            min-height: 240px;
            box-sizing: border-box;
            font-family: var(--mdx-mono);
            font-size: 13px;
            line-height: 1.5;
            border: 1px solid var(--mdx-border-strong);
            border-radius: var(--mdx-radius-sm);
            padding: 8px;
            resize: vertical;
            color: var(--mdx-text);
            background: var(--mdx-input-bg);
        }
        #mdx-output:focus-visible {
            outline: 1px solid var(--mdx-focus);
            outline-offset: -1px;
        }

        @media (hover: hover) {
            #mdx-drop:hover,
            #mdx-toggle:hover {
                background: var(--mdx-surface-hover);
            }
        }
    `;

    const DIALOG_HTML = `
        <div id="mdx-dialog" role="dialog" aria-modal="true" aria-labelledby="mdx-title">
            <div class="mdx-dialog-header">
                <h2 id="mdx-title">MarkItDown Converter</h2>
                <button type="button" class="mdx-close-x" id="mdx-close" aria-label="Close">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style="fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;">
                        <line x1="18" y1="6" x2="6" y2="18"/>
                        <line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                </button>
            </div>
            <div id="mdx-dialog-body">
                <div id="mdx-drop" role="button" tabindex="0" aria-label="Choose a file or drop one here">
                    Click to choose a file or drag and drop it here<br>
                    <small>${SUPPORTED_ACCEPT_HINT}</small>
                </div>
                <input type="file" id="mdx-input" accept="${SUPPORTED_ACCEPT}" hidden>
                <div id="mdx-file-name">No file selected</div>
                <div class="mdx-actions start">
                    <button type="button" class="mdx-btn primary" id="mdx-convert" title="Convert to Markdown (Ctrl+Enter)" disabled>Convert</button>
                    <button type="button" class="mdx-btn" id="mdx-clear">Clear</button>
                </div>
                <div id="mdx-status" role="status" aria-live="polite"></div>
                <div id="mdx-result" hidden>
                    <div class="mdx-result-header">
                        <button type="button" id="mdx-toggle" aria-expanded="false" aria-controls="mdx-result-body">
                            <span>Markdown output</span>
                            <span id="mdx-toggle-icon" aria-hidden="true">&#9656;</span>
                        </button>
                        <button type="button" class="mdx-btn mdx-btn-sm" id="mdx-copy" disabled>Copy</button>
                    </div>
                    <div id="mdx-result-meta" class="mdx-result-meta" hidden></div>
                    <div id="mdx-result-body" hidden>
                        <textarea id="mdx-output" readonly></textarea>
                    </div>
                </div>
            </div>
        </div>
    `;

    let pendingFile = null;

    function setStatus(text, type = '') {
        const el = document.getElementById('mdx-status');
        if (!el) return;
        el.textContent = text;
        el.classList.remove('error', 'success');
        if (type) el.classList.add(type);
    }

    function setResultExpanded(expanded) {
        const body = document.getElementById('mdx-result-body');
        const toggle = document.getElementById('mdx-toggle');
        const icon = document.getElementById('mdx-toggle-icon');
        if (!body || !toggle || !icon) return;
        body.hidden = !expanded;
        toggle.setAttribute('aria-expanded', String(expanded));
        icon.textContent = expanded ? '\u25BE' : '\u25B8';
    }

    function setPendingFile(file) {
        if (file && file.size > MAX_FILE_SIZE) {
            setStatus(
                `File too large (${formatFileSize(file.size)}). Maximum is ${formatFileSize(MAX_FILE_SIZE)}.`,
                'error'
            );
            pendingFile = null;
            document.getElementById('mdx-file-name').textContent = 'No file selected';
            document.getElementById('mdx-convert').disabled = true;
            document.getElementById('mdx-result').hidden = true;
            setResultExpanded(false);
            document.getElementById('mdx-copy').disabled = true;
            document.getElementById('mdx-output').value = '';
            const input = document.getElementById('mdx-input');
            if (input) input.value = '';
            return;
        }

        pendingFile = file;
        document.getElementById('mdx-file-name').textContent = file ? formatFileDisplay(file) : 'No file selected';
        document.getElementById('mdx-convert').disabled = !file;
        document.getElementById('mdx-result').hidden = true;
        setResultExpanded(false);
        document.getElementById('mdx-copy').disabled = true;
        document.getElementById('mdx-output').value = '';
        setStatus('');

        const input = document.getElementById('mdx-input');
        if (input && input.value) input.value = '';
    }

    function openDialog() {
        const overlay = document.getElementById('mdx-overlay');
        if (overlay) overlay.hidden = false;
        document.getElementById('mdx-drop')?.focus();
    }

    function closeDialog() {
        const overlay = document.getElementById('mdx-overlay');
        if (overlay) overlay.hidden = true;
        const trigger = document.querySelector(`[${BUTTON_ATTR}="${BUTTON_VALUE}"] button`);
        trigger?.focus({ preventScroll: true });
    }

    function updateOutputStats(markdown, title) {
        const metaEl = document.getElementById('mdx-result-meta');
        if (!metaEl) return;
        const parts = [];
        if (title && (!pendingFile || title !== pendingFile.name)) {
            parts.push(title);
        }
        parts.push(`${markdown.length.toLocaleString()} character${markdown.length === 1 ? '' : 's'}`);
        metaEl.textContent = parts.join(' · ');
        metaEl.hidden = false;
    }

    async function runConversion() {
        if (!pendingFile) return;
        const convertBtn = document.getElementById('mdx-convert');
        const originalLabel = convertBtn.textContent;
        convertBtn.disabled = true;
        convertBtn.textContent = 'Converting…';
        setStatus('Converting…');
        try {
            const result = await markItDown.convert(pendingFile);
            document.getElementById('mdx-output').value = result.markdown;
            document.getElementById('mdx-result').hidden = false;
            document.getElementById('mdx-copy').disabled = false;
            setResultExpanded(true);
            updateOutputStats(result.markdown, result.title);
            setStatus('Conversion complete.', 'success');
        } catch (err) {
            console.error('[MarkItDown] Conversion error:', err);
            setStatus(`Error: ${err.message}`, 'error');
        } finally {
            convertBtn.disabled = !pendingFile;
            convertBtn.textContent = originalLabel;
        }
    }

    async function copyOutput() {
        const text = document.getElementById('mdx-output').value;
        if (!text) return;
        const copyBtn = document.getElementById('mdx-copy');
        try {
            await navigator.clipboard.writeText(text);
            const original = copyBtn.textContent;
            copyBtn.textContent = 'Copied';
            setTimeout(() => { copyBtn.textContent = original; }, 1500);
        } catch (err) {
            setStatus('Copy failed. Expand the output and copy the text manually.', 'error');
        }
    }

    function findAnchor() {
        return document.querySelector(ANCHOR_SELECTOR);
    }

    function ensureMarkItDownButton() {
        const existing = document.querySelector(`[${BUTTON_ATTR}="${BUTTON_VALUE}"]`);
        if (existing) return existing.querySelector("button");

        const container = findAnchor();
        if (!container) return null;

        const refBtn = container.querySelector("button:nth-of-type(1)");
        if (!refBtn) return null;

        const refInner = refBtn.parentElement;
        const refOuter = refInner && refInner.parentElement;
        if (!refInner || !refOuter) return null;

        const outer = document.createElement("div");
        outer.setAttribute(BUTTON_ATTR, BUTTON_VALUE);
        outer.className = refOuter.className;

        const inner = document.createElement("div");
        inner.className = refInner.className;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("aria-label", "Convert to Markdown");
        btn.title = "Convert to Markdown";
        btn.tabIndex = 0;
        btn.className = refBtn.className;
        btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style="fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>';

        btn.addEventListener("click", openDialog);

        inner.appendChild(btn);
        outer.appendChild(inner);
        container.appendChild(outer);
        return btn;
    }

    function initIntegratedUI() {
        ensureMarkItDownButton();
        const observer = new MutationObserver(() => {
            if (findAnchor() && !document.querySelector(`[${BUTTON_ATTR}="${BUTTON_VALUE}"]`)) {
                ensureMarkItDownButton();
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    function setupDialog() {
        const style = document.createElement('style');
        style.textContent = STYLES;
        document.head.appendChild(style);

        const overlay = document.createElement('div');
        overlay.id = 'mdx-overlay';
        overlay.hidden = true;
        overlay.innerHTML = DIALOG_HTML;
        document.body.appendChild(overlay);

        ThemeSync.init(overlay);

        const drop = document.getElementById('mdx-drop');
        const input = document.getElementById('mdx-input');

        document.getElementById('mdx-close').addEventListener('click', closeDialog);
        overlay.addEventListener('click', e => { if (e.target === overlay) closeDialog(); });

        document.addEventListener('keydown', e => {
            if (!overlay || overlay.hidden) return;
            if (e.key === 'Escape') {
                closeDialog();
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                const convertBtn = document.getElementById('mdx-convert');
                if (convertBtn && !convertBtn.disabled) runConversion();
            }
        });

        overlay.addEventListener('paste', e => {
            const file = e.clipboardData?.files?.[0];
            if (file) {
                e.preventDefault();
                setPendingFile(file);
            }
        });

        drop.addEventListener('click', () => input.click());
        drop.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                input.click();
            }
        });
        input.addEventListener('change', () => setPendingFile(input.files[0] || null));

        drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('over'));
        drop.addEventListener('drop', e => {
            e.preventDefault();
            drop.classList.remove('over');
            const file = e.dataTransfer?.files?.[0];
            if (file) setPendingFile(file);
        });

        document.getElementById('mdx-convert').addEventListener('click', runConversion);
        document.getElementById('mdx-clear').addEventListener('click', () => {
            setPendingFile(null);
        });

        document.getElementById('mdx-toggle').addEventListener('click', () => {
            const body = document.getElementById('mdx-result-body');
            setResultExpanded(body.hidden);
        });
        document.getElementById('mdx-copy').addEventListener('click', copyOutput);
    }

    function start() {
        setupDialog();
        initIntegratedUI();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start);
    } else {
        start();
    }
})();