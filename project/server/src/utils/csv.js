// A small RFC 4180 CSV reader and writer. The format needs only quoting
// rules, so a dependency would add more surface than it saves.

/**
 * Parses CSV text into records. Each record is { line, values }, where
 * `line` is the line number the record starts on (1 = the first line), the
 * same number a spreadsheet shows, so a report can say "row 14".
 *
 * Handles quoted fields with commas, doubled quotes and line breaks; CRLF,
 * LF or CR line endings; a UTF-8 byte-order mark (Excel adds one). Lines
 * that are entirely empty are skipped. Throws on an unterminated quote,
 * since every record after it would be misread.
 */
export function parseCsv(text) {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records = [];
  let values = [];
  let field = '';
  let quoted = false; // inside a quoted field
  let line = 1;
  let startLine = 1;
  let touched = false; // the current record has any content

  const endField = () => {
    values.push(field);
    field = '';
  };
  const endRecord = () => {
    endField();
    if (touched) records.push({ line: startLine, values });
    values = [];
    touched = false;
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        if (ch === '\n' || (ch === '\r' && src[i + 1] !== '\n')) line++;
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
      touched = true;
    } else if (ch === ',') {
      endField();
      touched = true;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      endRecord();
      line++;
      startLine = line;
    } else {
      field += ch;
      touched = true;
    }
  }
  if (quoted) throw new Error(`Unclosed quote in the record starting on line ${startLine}`);
  endRecord();
  return records;
}

// A cell a spreadsheet would run as a formula (=, +, -, @, tab, CR) gets a
// leading apostrophe, so an exported file can't execute anything when opened
// (CSV injection). Numbers are left alone: -3 is a quantity, not a formula.
function neutralise(value) {
  if (typeof value === 'number') return String(value);
  const text = value == null ? '' : String(value);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function quote(value) {
  const text = neutralise(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Rows (arrays of cells) to CSV text with CRLF line endings, as RFC 4180 and
// Excel expect.
export function toCsv(rows) {
  return rows.map((row) => row.map(quote).join(',')).join('\r\n') + '\r\n';
}

// Header names compared loosely: "Reorder level", "reorder_level" and
// "reorderLevel" are the same column.
export const headerKey = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
