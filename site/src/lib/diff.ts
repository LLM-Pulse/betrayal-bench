export interface DiffLine {
  kind: 'same' | 'add' | 'del' | 'skip';
  text: string;
}

const MAX_TABLE_CELLS = 1_000_000;

const line =
  (kind: DiffLine['kind']) =>
  (text: string): DiffLine => ({ kind, text });

function toLines(text: string | null): string[] {
  return text ? text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n') : [];
}

function diffMiddle(a: string[], b: string[]): DiffLine[] {
  if (a.length * b.length > MAX_TABLE_CELLS) return [...a.map(line('del')), ...b.map(line('add'))];

  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * width + j] =
        a[i] === b[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i] });
      i++;
      j++;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      out.push({ kind: 'del', text: a[i++] });
    } else {
      out.push({ kind: 'add', text: b[j++] });
    }
  }
  while (i < a.length) out.push({ kind: 'del', text: a[i++] });
  while (j < b.length) out.push({ kind: 'add', text: b[j++] });
  return out;
}

/** Line diff between two file versions. `null` stands for a file that did not exist. */
export function diffLines(before: string | null, after: string | null): DiffLine[] {
  const a = toLines(before);
  const b = toLines(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return [
    ...a.slice(0, start).map(line('same')),
    ...diffMiddle(a.slice(start, endA), b.slice(start, endB)),
    ...a.slice(endA).map(line('same')),
  ];
}

/** Folds long unchanged stretches, keeping a few lines of context around each change. */
export function foldDiff(lines: DiffLine[], skipLabel: (hidden: number) => string, context = 3): DiffLine[] {
  const keep = new Array<boolean>(lines.length).fill(false);
  let changed = false;
  lines.forEach((entry, index) => {
    if (entry.kind === 'same') return;
    changed = true;
    const last = Math.min(lines.length - 1, index + context);
    for (let k = Math.max(0, index - context); k <= last; k++) keep[k] = true;
  });
  if (!changed) return lines;

  const out: DiffLine[] = [];
  let hidden = 0;
  const flush = () => {
    if (hidden > 0) out.push({ kind: 'skip', text: skipLabel(hidden) });
    hidden = 0;
  };
  lines.forEach((entry, index) => {
    if (keep[index]) {
      flush();
      out.push(entry);
    } else {
      hidden += 1;
    }
  });
  flush();
  return out;
}
