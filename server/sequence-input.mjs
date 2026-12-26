// Repeated keys in the question refer to existing identities. Do not erase
// extra data, e.g. a request to change a key or a second list.
export function withoutRepeatedReferences(text, values) {
  if (!values) return text;
  return text.replace(
    /(?:两个|两项|这两(?:个|项)|前(?:面)?(?:那|这)?个|后(?:面)?(?:那|这)?个|第一(?:个|项)|第二(?:个|项)|最后一个|相同的|同值的)\s*([+-]?\d+(?:\.\d+)?)(?![\d.])/g,
    (phrase, key) => (values.filter((value) => value === Number(key)).length > 1 ? "同值项" : phrase),
  );
}

const sequence = /[+-]?\d+(?:\.\d+)?(?:(?:\s*[,、;]\s*|\s+)[+-]?\d+(?:\.\d+)?)+/g;

export function sortInput(q) {
  const normalized = q.normalize("NFKC").replaceAll("−", "-");
  const lists = normalized.match(sequence);
  if (lists?.length !== 1 || /(^|\D)\.\d|\d\.(?!\d)/.test(q)) return null;
  const values = lists[0].split(/[,、;\s]+/).map(Number);
  const rest = normalized.replace(lists[0], "#");
  // A numeric subrange inside a malformed array must not become the full problem.
  if (
    /[[\]【】]/.test(rest.replace(/\[\s*#\s*\]|【\s*#\s*】/, "")) ||
    /[\w.+\-]#|#(?:[\w+\-]|\.[\d.]|\s*(?:%|°|秒|厘米|元|米))/.test(rest)
  )
    return null;
  const residual = withoutRepeatedReferences(rest, values);
  if (/\d/.test(residual)) return null;
  const descending = /降序|从大到小|由大到小|递减|descending/i.test(q);
  if (descending && /升序|从小到大|递增|ascending/i.test(q)) return null;
  return { values, descending };
}
