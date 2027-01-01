# Duck.ai Enhancement Suite

A collection of privacy-focused userscripts designed to declutter the interface and add productivity tools to the Duck.ai chat experience.

## Installation

1. Install a userscript manager such as **Tampermonkey** or **Violentmonkey**.
2. Install the `.user.js` files for the tools you wish to use from this repository.

## Available Tools

- **Custom Tools Menu**: Consolidates multiple tool buttons into a single grid icon in the input bar. It automatically detects installed scripts and launches them via a unified menu to keep the interface clean.
- **MarkItDown Converter**: Adds a `</>` button to the input area to convert documents (`.docx`, `.pdf`, `.txt`), data (`.xlsx`, `.csv`, `.json`), presentations (`.pptx`), and emails (`.msg`) into LLM-optimized Markdown locally in your browser.
- **Text Splitter**: Adds a splitter icon to the input bar to break long texts into numbered chunks (1k to 30k characters). It supports sequence wrapping (e.g., `[Part 1 of 5]`) to help the AI track long inputs.
- **Quick Prompts**: Adds a locally-stored prompt picker, allowing you to save and quickly insert your most frequently used prompt templates into the chat.
- **Code Collapser**: Adds a chevron to code blocks for manual toggling and an **Auto-Collapse** setting in **Settings** $\rightarrow$ **Chats** to ensure all new code blocks start collapsed.
- **Zen Mode**: Adds a toggle in **Settings** $\rightarrow$ **Appearance** to hide distracting UI elements, popups, and subscription advertisements for a minimal workspace.

## Privacy & Security

All scripts in this suite are entirely client-side. 
- **No Data Transmission**: Files, text, and chat history are processed locally in your browser and are never uploaded to a third-party server.
- **Local Storage**: Only basic preferences (such as toggle states, preferred chunk sizes, or saved prompts) are saved in your browser's `localStorage`.

## Limitations

Because these scripts interact with Duck.ai's DOM and obfuscated CSS classes, site updates by DuckDuckGo may occasionally break functionality. If a tool stops working, please check the repository for an updated version of the script.

## License

Distributed under the MIT License.
