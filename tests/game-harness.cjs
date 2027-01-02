// Exercise the real game closures without starting a browser or HTTP listener.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

class Element {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.classList = { add() {}, remove() {}, contains() { return false; }, toggle() {} };
    this.textContent = "";
    this.value = "";
    this.scrollTop = 0;
    this.isConnected = true;
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this[name] = String(value); }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  click() { return this.listeners.click?.({ target: this }); }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  focus() {}
}

function game(exports, options = {}) {
  const nodes = new Map();
  const lookup = (id) => {
    if (!nodes.has(id)) nodes.set(id, new Element());
    return nodes.get(id);
  };
  const document = {
    body: new Element(), getElementById: lookup, querySelector: lookup, addEventListener() {},
    querySelectorAll: () => [], createElement: () => new Element(),
  };
  const context = {
    document, window: { addEventListener() {}, setTimeout() {}, clearTimeout() {} },
    location: { hash: "" }, CSS: { escape: String }, URLSearchParams, AbortController, performance, ...options,
  };
  const script = readFileSync(join(__dirname, "../static/game.js"), "utf8");
  const exposed = `globalThis.api = {state, els, ready() { serverReady = true; }, ${exports}};`;
  runInNewContext(script.replace("void initialize();", exposed), context, { filename: "game.js" });
  return context.api;
}

module.exports = { game, Element };
