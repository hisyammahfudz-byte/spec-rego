// L014-collections: array, object and set terms (DESIGN.md "The parser", "Values").
//
// `[a, b]`, `{k: v}`, `{a, b}` and the empty set `set()`. A `|` after the first element (or the first
// key/value pair) is a comprehension, so that form is handed to the `comprehension` table's entry with the
// element already read. An object key may be any value; of two equal keys the later pair stands.
// A set element may be any
// value too, composites included, and equal elements are one element. Every element, key and value is
// evaluated in source order, and a term with an undefined part is undefined: it yields nothing.

import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax, syntaxOf } from '../core/registry.js';
import { INFIX } from '../core/syntax.js';
import { arrayOf, objectOf, setOf } from '../core/value.js';

// The first element is read tighter than `|`, so a bar after it is the comprehension's, not set union's;
// later elements are whole terms, union and relations included.
const FIRST_POWER = INFIX['|'].power + 1;
function comprehension(p, kind, first, open) {
  const parse = syntaxOf('comprehension', kind);
  if (parse === undefined) p.fail('comprehensions are not supported here');
  return parse(p, first, open);
}

// The rest of a bracketed list whose first element is read: a comprehension bar, or more elements after
// commas (one trailing comma allowed), up to `close`. `read` reads one more element, `make` the node.
function finishList(p, open, close, kind, first, read, make) {
  if (p.accept('|')) return comprehension(p, kind, first, open);
  const items = [first];
  while (p.accept(',')) {
    if (p.at(close)) break;
    items.push(read());
  }
  p.expect(close);
  return make(items);
}

function parseArray(p, open) {
  if (p.accept(']')) return { kind: 'ArrayTerm', text: p.text(open), items: [] };
  const first = p.parseTerm(FIRST_POWER);
  return finishList(p, open, ']', 'array', first, () => p.parseTerm(0),
    (items) => ({ kind: 'ArrayTerm', text: p.text(open), items }));
}

function parsePair(p) {
  const key = p.parseTerm(0);
  p.expect(':');
  return [key, p.parseTerm(0)];
}

function parseBrace(p, open) {
  if (p.accept('}')) return { kind: 'ObjectTerm', text: p.text(open), entries: [] };
  const first = p.parseTerm(FIRST_POWER);
  if (p.accept(':')) {
    const pair = [first, p.parseTerm(FIRST_POWER)];
    return finishList(p, open, '}', 'object', pair, () => parsePair(p),
      (entries) => ({ kind: 'ObjectTerm', text: p.text(open), entries }));
  }
  return finishList(p, open, '}', 'set', first, () => p.parseTerm(0),
    (items) => ({ kind: 'SetTerm', text: p.text(open), items }));
}
function parseEmptySet(p, open) {
  p.expect('(');
  p.expect(')');
  return { kind: 'SetTerm', text: p.text(open), items: [] };
}

// The values of `terms` from `index` on, each under the env the earlier ones bound, in source order.
function* evalTerms(terms, env, index, acc) {
  if (index === terms.length) {
    yield [acc, env];
    return;
  }
  for (const [value, next] of evaluate(terms[index], env)) {
    yield* evalTerms(terms, next, index + 1, [...acc, value]);
  }
}

function* evalArray(term, env) {
  for (const [values, next] of evalTerms(term.items, env, 0, [])) yield [arrayOf(values), next];
}

function* evalSet(term, env) {
  for (const [values, next] of evalTerms(term.items, env, 0, [])) yield [setOf(values), next];
}
// Object entries in source order; of two equal keys the later pair stands (DESIGN.md "Values").
function* evalEntries(entries, env, index, pairs) {
  if (index === entries.length) {
    yield [objectOf(pairs), env];
    return;
  }
  const [keyTerm, valueTerm] = entries[index];
  for (const [key, afterKey] of evaluate(keyTerm, env)) {
    for (const [value, afterValue] of evaluate(valueTerm, afterKey)) {
      yield* evalEntries(entries, afterValue, index + 1, [...pairs, [key, value]]);
    }
  }
}

function evalObject(term, env) {
  return evalEntries(term.entries, env, 0, []);
}
defineSyntax('term', '[', parseArray);
defineSyntax('term', '{', parseBrace);
defineSyntax('term', 'set()', parseEmptySet);
defineNode('ArrayTerm', evalArray);
defineNode('ObjectTerm', evalObject);
defineNode('SetTerm', evalSet);
