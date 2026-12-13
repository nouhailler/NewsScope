import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'https://newsscope.local/',
});

// Expose fake-indexeddb on jsdom window as well
(dom.window as unknown as { indexedDB: IDBFactory }).indexedDB = globalThis.indexedDB;
dom.window.scrollTo = () => {};

const propsToAssign: Array<[string, unknown]> = [
  ['window', dom.window],
  ['document', dom.window.document],
  ['navigator', dom.window.navigator],
  ['localStorage', dom.window.localStorage],
  ['HTMLElement', dom.window.HTMLElement],
  ['HTMLInputElement', dom.window.HTMLInputElement],
  ['Element', dom.window.Element],
  ['Node', dom.window.Node],
  ['Event', dom.window.Event],
  ['KeyboardEvent', dom.window.KeyboardEvent],
  ['CustomEvent', dom.window.CustomEvent],
  ['getComputedStyle', dom.window.getComputedStyle.bind(dom.window)],
  ['matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })],
];

for (const [key, value] of propsToAssign) {
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  });
}
