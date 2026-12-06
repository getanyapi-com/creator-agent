import { Fragment, isValidElement, type ReactNode } from "react";

/** Props a mark sets for the page alone, which a standalone SVG file has no use for. */
const PAGE_ONLY = new Set(["children", "className", "key", "style"]);

function escape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** SVG's own camelCase attribute names, which stay as they are. */
const SVG_CAMEL_CASE = new Set(["viewBox", "pathLength"]);

/** strokeWidth to stroke-width: React's camelCase SVG attribute names as SVG writes them. */
function attributeName(prop: string): string {
  if (SVG_CAMEL_CASE.has(prop)) return prop;
  return prop.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/**
 * A mark's elements as SVG markup, for the icons drawn on the server. Next refuses react-dom/server in a route
 * handler ("You're importing a component that imports react-dom/server"), and a mark is only plain SVG elements,
 * fragments and arrays, drawn by components without hooks, so this small walk covers all of it.
 */
export function svgMarkup(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return escape(String(node));
  if (Array.isArray(node)) return node.map(svgMarkup).join("");
  if (!isValidElement<Record<string, unknown>>(node)) throw new Error("a mark may hold only elements, text and arrays");
  const { type, props } = node;
  const children = props.children as ReactNode;
  if (type === Fragment) return svgMarkup(children);
  if (typeof type === "function") return svgMarkup((type as (p: typeof props) => ReactNode)(props));
  if (typeof type !== "string") throw new Error("a mark may hold only plain SVG elements");
  const attributes = Object.entries(props)
    .filter(([prop, value]) => !PAGE_ONLY.has(prop) && value !== undefined)
    .map(([prop, value]) => ` ${attributeName(prop)}="${escape(String(value))}"`)
    .join("");
  return `<${type}${attributes}>${svgMarkup(children)}</${type}>`;
}
