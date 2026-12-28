/* Kino — مولد ملفات Office حقيقي في المتصفح: Word (.docx) و Excel (.xlsx).
   بيبني الـ XML بنفسه ويحطه في ZIP (store) — من غير أي مكتبة خارجية. */
(function (root) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function safeName(name, ext) {
    var n = String(name || '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').trim().slice(0, 80);
    if (!n) n = 'kino-file';
    if (!/\.[a-z0-9]{2,5}$/i.test(n)) n += ext;
    return n;
  }

  /* ======================= Word ======================= */
  var W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

  function run(text, opt) {
    opt = opt || {};
    var rPr = '<w:rPr><w:rtl/><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' +
      (opt.bold ? '<w:b/><w:bCs/>' : '') +
      (opt.size ? '<w:sz w:val="' + opt.size + '"/><w:szCs w:val="' + opt.size + '"/>' : '') +
      (opt.color ? '<w:color w:val="' + opt.color + '"/>' : '') +
      '</w:rPr>';
    return '<w:r>' + rPr + '<w:t xml:space="preserve">' + esc(text) + '</w:t></w:r>';
  }

  function para(text, opt) {
    opt = opt || {};
    var pPr = '<w:pPr><w:bidi/>' +
      (opt.style ? '<w:pStyle w:val="' + opt.style + '"/>' : '') +
      (opt.numId ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="' + opt.numId + '"/></w:numPr>' : '') +
      '<w:spacing w:before="' + (opt.before || 0) + '" w:after="' + (opt.after == null ? 120 : opt.after) + '" w:line="' + (opt.line || 320) + '" w:lineRule="auto"/>' +
      (opt.align ? '<w:jc w:val="' + opt.align + '"/>' : '') +
      '</w:pPr>';
    var runs = Array.isArray(text) ? text.map(function (t) { return run(t, opt); }).join('') : run(text, opt);
    return '<w:p>' + pPr + runs + '</w:p>';
  }

  function cell(text, width, header) {
    return '<w:tc><w:tcPr><w:tcW w:w="' + width + '" w:type="dxa"/>' +
      (header ? '<w:shd w:val="clear" w:color="auto" w:fill="F2E6EA"/>' : '') +
      '</w:tcPr>' + para(text, { bold: !!header, after: 40, line: 240 }) + '</w:tc>';
  }

  function table(block) {
    var head = Array.isArray(block.head) ? block.head : [];
    var rows = Array.isArray(block.rows) ? block.rows : [];
    var cols = Math.max(head.length, rows.reduce(function (n, r) { return Math.max(n, (r || []).length); }, 0)) || 1;
    var total = 9360, w = Math.floor(total / cols);
    var out = '<w:tbl><w:tblPr><w:bidiVisual/><w:tblStyle w:val="TableGrid"/><w:tblW w:w="' + total + '" w:type="dxa"/></w:tblPr>' +
      '<w:tblGrid>' + new Array(cols + 1).join('<w:gridCol w:w="' + w + '"/>') + '</w:tblGrid>';
    if (head.length) {
      out += '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + head.map(function (h) { return cell(h, w, true); }).join('') + '</w:tr>';
    }
    rows.forEach(function (r) {
      out += '<w:tr>' + r.map(function (c) { return cell(c, w, false); }).join('') + '</w:tr>';
    });
    return out + '</w:tbl>' + para('', { after: 80, line: 120 });
  }

  function docxBody(blocks) {
    return (blocks || []).map(function (b) {
      b = b || {};
      var t = String(b.t || 'p').toLowerCase();
      if (t === 'title') return para(b.text || '', { style: 'Title', bold: true, size: 44, after: 200 });
      if (t === 'h1') return para(b.text || '', { style: 'Heading1', bold: true, size: 34, before: 240, after: 120 });
      if (t === 'h2') return para(b.text || '', { style: 'Heading2', bold: true, size: 28, before: 200, after: 100 });
      if (t === 'h3') return para(b.text || '', { style: 'Heading3', bold: true, size: 26, before: 160, after: 80 });
      if (t === 'bullets') return (b.items || []).map(function (i) { return para(i, { numId: 1 }); }).join('');
      if (t === 'numbers') return (b.items || []).map(function (i) { return para(i, { numId: 2 }); }).join('');
      if (t === 'table') return table(b);
      if (t === 'quote') return para(b.text || '', { style: 'Quote', after: 160 });
      if (t === 'pagebreak') return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      if (t === 'code') return para(b.text || '', { after: 160, line: 260 });
      return para(b.text || '', {});
    }).join('');
  }

  var STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles ' + W_NS + '>' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' +
    '<w:sz w:val="24"/><w:szCs w:val="24"/><w:rtl/><w:lang w:bidi="ar-EG"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:bidi/><w:spacing w:after="120" w:line="320" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:bidi/><w:spacing w:before="0" w:after="200"/><w:jc w:val="center"/></w:pPr>' +
    '<w:rPr><w:b/><w:bCs/><w:sz w:val="44"/><w:szCs w:val="44"/><w:color w:val="6D011A"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:bidi/><w:keepNext/><w:outlineLvl w:val="0"/><w:spacing w:before="240" w:after="120"/></w:pPr>' +
    '<w:rPr><w:b/><w:bCs/><w:sz w:val="34"/><w:szCs w:val="34"/><w:color w:val="6D011A"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:bidi/><w:keepNext/><w:outlineLvl w:val="1"/><w:spacing w:before="200" w:after="100"/></w:pPr>' +
    '<w:rPr><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:bidi/><w:keepNext/><w:outlineLvl w:val="2"/><w:spacing w:before="160" w:after="80"/></w:pPr>' +
    '<w:rPr><w:b/><w:bCs/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:bidi/><w:ind w:start="720" w:end="720"/><w:pBdr><w:start w:val="single" w:sz="18" w:space="8" w:color="6D011A"/></w:pBdr></w:pPr>' +
    '<w:rPr><w:i/><w:iCs/><w:color w:val="444444"/></w:rPr></w:style>' +
    '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr>' +
    '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="D9C7CE"/><w:left w:val="single" w:sz="4" w:color="D9C7CE"/>' +
    '<w:bottom w:val="single" w:sz="4" w:color="D9C7CE"/><w:right w:val="single" w:sz="4" w:color="D9C7CE"/>' +
    '<w:insideH w:val="single" w:sz="4" w:color="D9C7CE"/><w:insideV w:val="single" w:sz="4" w:color="D9C7CE"/></w:tblBorders>' +
    '<w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:start w:w="100" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:end w:w="100" w:type="dxa"/></w:tblCellMar>' +
    '</w:tblPr></w:style>' +
    '</w:styles>';

  var NUMBERING = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:numbering ' + W_NS + '>' +
    '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>' +
    '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/>' +
    '<w:lvlJc w:val="right"/><w:pPr><w:bidi/><w:ind w:start="360" w:hanging="360"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/></w:rPr></w:lvl></w:abstractNum>' +
    '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>' +
    '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/>' +
    '<w:lvlJc w:val="right"/><w:pPr><w:bidi/><w:ind w:start="360" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>' +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
    '<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>' +
    '</w:numbering>';

  function docx(spec) {
    spec = spec || {};
    var body = docxBody(spec.blocks);
    var documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document ' + W_NS + '><w:body>' + body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>' +
      '<w:bidi/><w:docGrid w:linePitch="360"/></w:sectPr></w:body></w:document>';

    var now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    var core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + esc(spec.title || '') + '</dc:title><dc:creator>Kino</dc:creator>' +
      '<cp:lastModifiedBy>Kino</cp:lastModifiedBy>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created>' +
      '<dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified>' +
      '</cp:coreProperties>';

    var app = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">' +
      '<Application>Kino</Application></Properties>';

    var entries = [
      { name: '[Content_Types].xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
        '</Types>' },
      { name: '_rels/.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
        '</Relationships>' },
      { name: 'docProps/core.xml', text: core },
      { name: 'docProps/app.xml', text: app },
      { name: 'word/document.xml', text: documentXml },
      { name: 'word/styles.xml', text: STYLES },
      { name: 'word/numbering.xml', text: NUMBERING },
      { name: 'word/_rels/document.xml.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
        '</Relationships>' }
    ];
    return { blob: root.KinoZip.build(entries), name: safeName(spec.filename || spec.title, '.docx') };
  }

  /* ======================= Excel ======================= */
  function colName(i) {
    var s = '';
    i = i + 1;
    while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }

  function sheetXml(sheet) {
    var rows = sheet.rows || [];
    var maxc = rows.reduce(function (n, r) { return Math.max(n, (r || []).length); }, 0) || 1;
    var cols = '<cols>' + Array.apply(null, new Array(maxc)).map(function (_, i) {
      return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (i === 0 ? 26 : 18) + '" customWidth="1"/>';
    }).join('') + '</cols>';
    var body = rows.map(function (row, ri) {
      var cells = (row || []).map(function (v, ci) {
        var ref = colName(ci) + (ri + 1);
        var isNum = typeof v === 'number' && isFinite(v);
        var style = ri === 0 ? ' s="1"' : '';
        if (isNum) return '<c r="' + ref + '"' + style + '><v>' + v + '</v></c>';
        if (v == null || v === '') return '<c r="' + ref + '"' + style + '/>';
        var txt = String(v);
        if (/^=[^=]/.test(txt)) return '<c r="' + ref + '"' + style + '><f>' + esc(txt.slice(1)) + '</f></c>';
        return '<c r="' + ref + '"' + style + ' t="inlineStr"><is><t xml:space="preserve">' + esc(txt) + '</t></is></c>';
      }).join('');
      return '<row r="' + (ri + 1) + '">' + cells + '</row>';
    }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews>' +
      '<sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>' + cols +
      '<sheetData>' + body + '</sheetData></worksheet>';
  }

  function xlsx(spec) {
    spec = spec || {};
    var sheets = (spec.sheets && spec.sheets.length) ? spec.sheets : [{ name: 'Sheet1', rows: spec.rows || [] }];
    var entries = [];
    var overrides = '';
    var rels = '';
    sheets.forEach(function (s, i) {
      var n = i + 1;
      var name = String(s.name || ('Sheet' + n)).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31) || ('Sheet' + n);
      entries.push({ name: 'xl/worksheets/sheet' + n + '.xml', text: sheetXml({ rows: s.rows || [] }) });
      overrides += '<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
      rels += '<Relationship Id="rId' + n + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/>';
      s.__name = name;
    });

    var workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map(function (s, i) {
        return '<sheet name="' + esc(s.__name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
      }).join('') + '</sheets></workbook>';

    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2"><font><sz val="11"/><name val="Arial"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FF6D011A"/><name val="Arial"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF2E6EA"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">' +
      '<alignment horizontal="right" vertical="center" wrapText="1"/></xf>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">' +
      '<alignment horizontal="right" vertical="center" wrapText="1"/></xf></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>';

    entries.push({ name: 'xl/workbook.xml', text: workbook });
    entries.push({ name: 'xl/styles.xml', text: styles });
    entries.push({ name: 'xl/_rels/workbook.xml.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels +
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>' });
    entries.push({ name: '_rels/.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>' });
    entries.push({ name: '[Content_Types].xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      overrides + '</Types>' });

    return { blob: root.KinoZip.build(entries), name: safeName(spec.filename || spec.title, '.xlsx') };
  }

  root.KinoDoc = { docx: docx, xlsx: xlsx };
})(window);
