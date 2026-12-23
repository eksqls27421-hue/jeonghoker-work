// 엑셀 파일(.xlsx)을 이 기기에서 바로 만든다. 글자는 모두 글자 칸으로 넣어 수식으로 실행되지 않는다.
export type Cell = string | number | null | undefined;

const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** 압축하지 않고 담기만 하는 zip */
function zip(files: [string, string][]) {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], index: Uint8Array[] = [], now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(); let at = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), sum = crc(d), head = (central: boolean) => {
      const h = new DataView(new ArrayBuffer(central ? 46 : 30)); let i = 0; const w2 = (v: number) => { h.setUint16(i, v, true); i += 2; }, w4 = (v: number) => { h.setUint32(i, v, true); i += 4; };
      w4(central ? 0x02014b50 : 0x04034b50); if (central) w2(20); w2(20); w2(0x0800); w2(0); w2(time); w2(date); w4(sum); w4(d.length); w4(d.length); w2(n.length); w2(0); if (central) { w2(0); w2(0); w2(0); w4(0); w4(at); }
      return new Uint8Array(h.buffer);
    };
    index.push(head(true), n); parts.push(head(false), n, d); at += 30 + n.length + d.length;
  }
  const size = index.reduce((s, x) => s + x.length, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...index, new Uint8Array(end.buffer)] as BlobPart[], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
// 엑셀이 못 읽는 제어 문자는 뺀다
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const col = (i: number): string => (i > 25 ? col(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + i % 26);
const wide = (s: string) => [...s].reduce((n, c) => n + (c > "\u00ff" ? 2 : 1), 0);

export function xlsx(sheet: string, cols: string[], rows: Cell[][]) {
  const all: Cell[][] = [cols, ...rows], W = cols.map((_, i) => Math.min(60, Math.max(8, ...all.map((r) => wide(typeof r[i] === "number" ? r[i].toLocaleString("en") : String(r[i] ?? "").split("\n")[0]))) + 2));
  const cell = (v: Cell, r: number, c: number) => { const at = `r="${col(c)}${r + 1}"`; if (v === null || v === undefined || v === "") return ""; if (typeof v === "number" && Number.isFinite(v)) return `<c ${at} s="${Number.isInteger(v) && Math.abs(v) >= 1000 ? 4 : 2}"><v>${v}</v></c>`; return `<c ${at} t="inlineStr" s="${r ? 3 : 1}"><is><t xml:space="preserve">${esc(String(v).slice(0, 32000))}</t></is></c>`; };
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", P = "http://schemas.openxmlformats.org/package/2006", T = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return zip([
    ["[Content_Types].xml", `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${T}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}.styles+xml"/></Types>`],
    ["_rels/.rels", `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${X}<workbook ${M} xmlns:r="${R}"><sheets><sheet name="${esc(sheet.replace(/[\\/?*[\]:]/g, " ").slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `${X}<styleSheet ${M}><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9E7FF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", `${X}<worksheet ${M}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${W.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${all.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join("")}</row>`).join("")}</sheetData></worksheet>`],
  ]);
}
