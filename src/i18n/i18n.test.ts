import { describe, expect, it } from "vitest";
import { BASE_LISTS } from "../game/catalog";
import en from "./locales/en";
import fi from "./locales/fi";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") result[path] = value;
    else Object.assign(result, flatten(value, path));
  }
  return result;
}

const fiFlat = flatten(fi);
const enFlat = flatten(en);
const variables = (text: string) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort();
const tags = (text: string) => [...text.matchAll(/<(\w+)>/g)].map((m) => m[1]).sort();

describe("käännökset", () => {
  it("fi- ja en-avainjoukot ovat samat", () => {
    expect(Object.keys(enFlat).sort()).toEqual(Object.keys(fiFlat).sort());
  });

  it("interpolaatiomuuttujat ja tagit vastaavat toisiaan", () => {
    for (const key of Object.keys(fiFlat)) {
      expect(variables(enFlat[key]), key).toEqual(variables(fiFlat[key]));
      expect(tags(enFlat[key]), key).toEqual(tags(fiFlat[key]));
    }
  });

  it("tyhjiä arvoja ei ole", () => {
    for (const flat of [fiFlat, enFlat]) {
      for (const [key, value] of Object.entries(flat)) expect(value.trim(), key).not.toBe("");
    }
  });

  it("jokaisella pohjalistalla on käännös", () => {
    for (const list of BASE_LISTS) {
      expect(fiFlat[`catalog.lists.${list.id}`], list.id).toBeTruthy();
      expect(enFlat[`catalog.lists.${list.id}`], list.id).toBeTruthy();
    }
  });
});
