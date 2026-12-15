import * as XLSX from 'xlsx';
import {
  AttributeMapping,
  BatchMappingConfig,
  DetailItem,
  EdgeData,
  EdgeDirectionCondition,
  EntityMappingConfig,
  EntityTypeRule,
  NodeData,
  NodeType,
  ParsedSpreadsheetSource,
} from '../types';

export interface DocumentClassification {
  kind: 'PF' | 'PJ' | 'OTHER';
  canonicalId: string;
  formattedValue: string;
  validCheckDigit: boolean;
}

export interface BatchPreviewRow {
  rowIndex: number;
  sourceFile: string;
  sourceIdRaw: string;
  sourceCanonicalId: string;
  sourceLabel: string;
  sourceKind: 'PF' | 'PJ' | 'OTHER';
  sourceNodeType: NodeType;
  targetIdRaw?: string;
  targetCanonicalId?: string;
  targetLabel?: string;
  targetKind?: 'PF' | 'PJ' | 'OTHER';
  targetNodeType?: NodeType;
  edgeLabel?: string;
  flowReversed?: boolean;
  status: 'new' | 'merged' | 'replaced' | 'skipped';
  note?: string;
}

export interface ConsolidatedEntityPreview {
  canonicalId: string;
  label: string;
  kind: 'PF' | 'PJ' | 'OTHER';
  nodeType: NodeType;
  mentions: number;
  attributesCount: number;
  status: 'new' | 'merged' | 'replaced';
}

export interface BatchBuildStats {
  totalRowsRead: number;
  totalSourceRows: number;
  isSampledPreview: boolean;
  skippedRows: number;
  createdNodes: number;
  mergedNodes: number;
  replacedNodes: number;
  pfCount: number;
  pjCount: number;
  otherCount: number;
  createdEdges: number;
  aggregatedGroups: number;
}

export interface BatchBuildResult {
  nodes: NodeData[];
  edges: EdgeData[];
  stats: BatchBuildStats;
  previewRows: BatchPreviewRow[];
  consolidatedEntities: ConsolidatedEntityPreview[];
}

// --- CPF / CNPJ VALIDATION & NORMALIZATION ---

export function isValidCpf(digits: string): boolean {
  if (digits.length !== 11 || !/^\d{11}$/.test(digits)) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += (digits.charCodeAt(i) - 48) * (10 - i);
  }
  let rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  if (rem !== digits.charCodeAt(9) - 48) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += (digits.charCodeAt(i) - 48) * (11 - i);
  }
  rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  return rem === digits.charCodeAt(10) - 48;
}

export function isValidCnpj(digits: string): boolean {
  if (digits.length !== 14 || !/^\d{14}$/.test(digits)) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += (digits.charCodeAt(i) - 48) * weights1[i];
  }
  let rem = sum % 11;
  const d1 = rem < 2 ? 0 : 11 - rem;
  if (d1 !== digits.charCodeAt(12) - 48) return false;

  sum = 0;
  for (let i = 0; i < 13; i++) {
    sum += (digits.charCodeAt(i) - 48) * weights2[i];
  }
  rem = sum % 11;
  const d2 = rem < 2 ? 0 : 11 - rem;
  return d2 === digits.charCodeAt(13) - 48;
}

export function formatCpf(digits: string): string {
  const d = digits.length === 11 ? digits : digits.padStart(11, '0').slice(-11);
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

export function formatCnpj(digits: string): string {
  const d = digits.length === 14 ? digits : digits.padStart(14, '0').slice(-14);
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12, 14)}`;
}

// Small LRU-like memo cache for repeated CPF/CNPJ values in large spreadsheets
const docClassCache = new Map<string, DocumentClassification>();

/**
 * Classifica um identificador bruto em Pessoa Física (CPF), Pessoa Jurídica (CNPJ) ou Outro ID único.
 * Lida tanto com formatos pontuados quanto numéricos puros (inclusive zeros à esquerda removidos por planilhas).
 */
export function classifyDocumentIdentifier(
  rawValue: string,
  options: { padDocumentZeros?: boolean; columnHint?: string } = {}
): DocumentClassification {
  const trimmed = (rawValue || '').trim();
  if (!trimmed) {
    return {
      kind: 'OTHER',
      canonicalId: '',
      formattedValue: '',
      validCheckDigit: false,
    };
  }

  const padZeros = options.padDocumentZeros !== false;
  const hint = (options.columnHint || '').toLowerCase();
  const hasCpfHint = /\bcpf\b/.test(hint);
  const hasCnpjHint = /\bcnpj\b/.test(hint);
  const hasDocHint = hasCpfHint || hasCnpjHint || /\b(doc|documento|cpf_cnpj|cnpj_cpf|identific)\b/.test(hint);

  const cacheKey = `${padZeros ? '1' : '0'}:${hasCpfHint ? 'c' : hasCnpjHint ? 'j' : hasDocHint ? 'd' : 'n'}:${trimmed}`;
  const cached = docClassCache.get(cacheKey);
  if (cached) return cached;

  const isDocLikeChars = /^[\d.\-/\s]+$/.test(trimmed);
  let result: DocumentClassification | null = null;

  if (isDocLikeChars) {
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length > 0) {
      const hasFormattedCpf = /^\d{1,3}\.\d{3}\.\d{3}-\d{2}$/.test(trimmed);
      const hasFormattedCnpj = /^\d{1,2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(trimmed);

      // 1. Formatted CNPJ or 14-digit CNPJ
      if (hasFormattedCnpj || (digits.length === 14 && !hasCpfHint)) {
        const padded14 = digits.length === 14 ? digits : digits.padStart(14, '0');
        const valid = isValidCnpj(padded14);
        if (valid || hasFormattedCnpj || !/^(\d)\1{13}$/.test(padded14)) {
          result = {
            kind: 'PJ',
            canonicalId: `cnpj:${padded14}`,
            formattedValue: formatCnpj(padded14),
            validCheckDigit: valid,
          };
        }
      }

      // 2. Padded 12-13 digit numeric CNPJ (when Excel stripped leading zeros)
      if (!result && padZeros && digits.length >= 12 && digits.length <= 13 && !hasCpfHint) {
        const padded14 = digits.padStart(14, '0');
        const valid = isValidCnpj(padded14);
        if (valid || hasCnpjHint || hasDocHint) {
          result = {
            kind: 'PJ',
            canonicalId: `cnpj:${padded14}`,
            formattedValue: formatCnpj(padded14),
            validCheckDigit: valid,
          };
        }
      }

      // 3. Formatted CPF or 11-digit CPF
      if (!result && (hasFormattedCpf || (digits.length === 11 && !hasCnpjHint))) {
        const padded11 = digits.length === 11 ? digits : digits.padStart(11, '0');
        const valid = isValidCpf(padded11);
        if (valid || hasFormattedCpf || !/^(\d)\1{10}$/.test(padded11)) {
          result = {
            kind: 'PF',
            canonicalId: `cpf:${padded11}`,
            formattedValue: formatCpf(padded11),
            validCheckDigit: valid,
          };
        }
      }

      // 4. Padded 9-10 digit numeric CPF (when Excel stripped leading zeros)
      if (!result && padZeros && digits.length >= 9 && digits.length <= 10 && !hasCnpjHint) {
        const padded11 = digits.padStart(11, '0');
        const valid = isValidCpf(padded11);
        if (valid || hasCpfHint || hasDocHint) {
          result = {
            kind: 'PF',
            canonicalId: `cpf:${padded11}`,
            formattedValue: formatCpf(padded11),
            validCheckDigit: valid,
          };
        }
      }
    }
  }

  if (!result) {
    const normalized = trimmed.replace(/\s+/g, ' ').toLowerCase();
    result = {
      kind: 'OTHER',
      canonicalId: `id:${normalized}`,
      formattedValue: trimmed,
      validCheckDigit: false,
    };
  }

  if (docClassCache.size > 20000) {
    docClassCache.clear();
  }
  docClassCache.set(cacheKey, result);
  return result;
}

// --- FAST SPREADSHEET PARSING (CSV, XLSX, XLS, ODS) ---

function detectCsvDelimiter(sampleText: string): string {
  const lines: string[] = [];
  let start = 0;
  for (let i = 0; i < sampleText.length && lines.length < 5; i++) {
    if (sampleText.charCodeAt(i) === 10) {
      const line = sampleText.slice(start, i).trim();
      if (line) lines.push(line);
      start = i + 1;
    }
  }
  if (lines.length === 0 && sampleText.trim()) {
    lines.push(sampleText.trim());
  }
  if (lines.length === 0) return ',';

  const candidates = [';', ',', '\t'];
  let bestDelim = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    let minCount = Infinity;
    let totalCount = 0;
    for (const line of lines) {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (!inQuotes && ch === delim) count++;
      }
      if (count < minCount) minCount = count;
      totalCount += count;
    }
    if (minCount > 0 && totalCount > bestScore) {
      bestScore = totalCount;
      bestDelim = delim;
    }
  }

  return bestDelim;
}

/**
 * Parser RFC4180 rápido de uma passagem para arquivos CSV grandes (10k–100k linhas sem overhead de SheetJS).
 */
function parseCsvToMatrixFast(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let fieldStart = 0;
  let inQuotes = false;
  let hasQuotesInField = false;
  const len = text.length;

  for (let i = 0; i < len; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && text[i + 1] === '"') {
          hasQuotesInField = true;
          i++; // skip escaped quote
        } else {
          inQuotes = false;
        }
      }
      continue;
    }

    if (ch === '"') {
      if (i === fieldStart) {
        inQuotes = true;
        hasQuotesInField = true;
      }
    } else if (ch === delimiter) {
      let val = text.slice(fieldStart, i);
      if (hasQuotesInField) {
        val = val.trim();
        if (val.startsWith('"') && val.endsWith('"')) {
          val = val.slice(1, -1).replace(/""/g, '"');
        }
      }
      row.push(val.trim());
      fieldStart = i + 1;
      hasQuotesInField = false;
    } else if (ch === '\r' || ch === '\n') {
      let val = text.slice(fieldStart, i);
      if (hasQuotesInField) {
        val = val.trim();
        if (val.startsWith('"') && val.endsWith('"')) {
          val = val.slice(1, -1).replace(/""/g, '"');
        }
      }
      row.push(val.trim());
      if (row.length > 1 || row[0] !== '') {
        rows.push(row);
      }
      row = [];
      if (ch === '\r' && i + 1 < len && text[i + 1] === '\n') {
        i++;
      }
      fieldStart = i + 1;
      hasQuotesInField = false;
    }
  }

  // Last field
  if (fieldStart <= len) {
    let val = text.slice(fieldStart);
    if (hasQuotesInField) {
      val = val.trim();
      if (val.startsWith('"') && val.endsWith('"')) {
        val = val.slice(1, -1).replace(/""/g, '"');
      }
    }
    row.push(val.trim());
    if (row.length > 1 || row[0] !== '') {
      rows.push(row);
    }
  }

  return rows;
}

function formatCellRaw(cell: unknown): string {
  if (cell === undefined || cell === null || cell === '') return '';
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) return '';
    const dd = String(cell.getDate()).padStart(2, '0');
    const mm = String(cell.getMonth() + 1).padStart(2, '0');
    const yyyy = cell.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  if (typeof cell === 'string') return cell.trim();
  if (typeof cell === 'number') {
    // Avoid scientific notation for long numeric CPFs/CNPJs when Excel stored as number
    if (Number.isInteger(cell) && Math.abs(cell) >= 1e9 && Math.abs(cell) < 1e16) {
      return cell.toFixed(0);
    }
    return String(cell);
  }
  return String(cell).trim();
}

function normalizeSheetMatrix(matrix: unknown[][]): {
  headers: string[];
  rows: Record<string, string>[];
} {
  if (!matrix || matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  let headerRowIdx = -1;
  for (let i = 0; i < matrix.length; i++) {
    const row = matrix[i];
    if (Array.isArray(row) && row.some(cell => formatCellRaw(cell) !== '')) {
      headerRowIdx = i;
      break;
    }
  }

  if (headerRowIdx === -1) {
    return { headers: [], rows: [] };
  }

  const rawHeaderRow = matrix[headerRowIdx] || [];
  let maxCols = rawHeaderRow.length;
  const sampleLimit = Math.min(matrix.length, headerRowIdx + 50);
  for (let i = headerRowIdx + 1; i < sampleLimit; i++) {
    if (Array.isArray(matrix[i]) && matrix[i].length > maxCols) {
      maxCols = matrix[i].length;
    }
  }

  const usedHeaders = new Set<string>();
  const headers: string[] = [];

  for (let col = 0; col < maxCols; col++) {
    let base = formatCellRaw(rawHeaderRow[col]);
    if (!base) base = `Coluna ${col + 1}`;
    let candidate = base;
    let suffix = 2;
    while (usedHeaders.has(candidate)) {
      candidate = `${base} (${suffix})`;
      suffix++;
    }
    usedHeaders.add(candidate);
    headers.push(candidate);
  }

  const colCount = headers.length;
  const rows: Record<string, string>[] = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    if (!Array.isArray(rawRow)) continue;
    const record: Record<string, string> = {};
    let hasAnyValue = false;
    for (let c = 0; c < colCount; c++) {
      const val = formatCellRaw(rawRow[c]);
      if (val !== '') hasAnyValue = true;
      record[headers[c]] = val;
    }
    if (hasAnyValue) {
      rows.push(record);
    }
  }

  return { headers, rows };
}

export function isSpreadsheetFile(fileName: string): boolean {
  return /\.(csv|xlsx|xls|ods)$/i.test(fileName);
}

export async function parseSpreadsheetFiles(files: FileList | File[]): Promise<ParsedSpreadsheetSource[]> {
  const fileArray = Array.from(files);
  const sources: ParsedSpreadsheetSource[] = [];

  for (const file of fileArray) {
    const extMatch = file.name.toLowerCase().match(/\.(csv|xlsx|xls|ods)$/);
    if (!extMatch) continue;
    const fileFormat = extMatch[1] as 'csv' | 'xlsx' | 'xls' | 'ods';

    const buffer = await file.arrayBuffer();

    if (fileFormat === 'csv') {
      let text = new TextDecoder('utf-8').decode(buffer);
      if (text.includes('\uFFFD')) {
        text = new TextDecoder('iso-8859-1').decode(buffer);
      }
      if (text.charCodeAt(0) === 0xfeff) {
        text = text.slice(1);
      }
      const delimiter = detectCsvDelimiter(text.slice(0, 8192));
      const matrix = parseCsvToMatrixFast(text, delimiter);
      const { headers, rows } = normalizeSheetMatrix(matrix);
      if (headers.length > 0 && rows.length > 0) {
        sources.push({
          id: `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-0`,
          fileName: file.name,
          sheetName: 'CSV',
          fileFormat,
          headers,
          rows,
          enabled: true,
        });
      }
      continue;
    }

    // XLSX / XLS / ODS via SheetJS using fast raw: true extraction
    const workbook = XLSX.read(buffer, {
      type: 'array',
      cellDates: true,
      cellNF: false,
      cellStyles: false,
    });

    workbook.SheetNames.forEach((sheetName, idx) => {
      const worksheet = workbook.Sheets[sheetName];
      if (!worksheet) return;
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
        header: 1,
        defval: '',
        raw: true,
      });
      const { headers, rows } = normalizeSheetMatrix(matrix);
      if (headers.length === 0 || rows.length === 0) return;

      sources.push({
        id: `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${idx}`,
        fileName: file.name,
        sheetName,
        fileFormat,
        headers,
        rows,
        enabled: true,
      });
    });
  }

  return sources;
}

// --- AUTO-SUGGESTION ENGINE ---

function guessIconForHeader(header: string): string {
  const h = header.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/cpf|cnpj|doc|ident|rg|titulo/.test(h)) return 'id';
  if (/valor|montante|credito|debito|saldo|preco|quantia|total|r\$|brl/.test(h)) return 'money';
  if (/data|dt_|emissao|nascimento|vencimento|periodo|ano/.test(h)) return 'calendar';
  if (/hora|horario|duracao/.test(h)) return 'clock';
  if (/fone|tel|celular|whatsapp/.test(h)) return 'phone';
  if (/mail|e-mail/.test(h)) return 'mail';
  if (/endereco|logradouro|rua|cidade|municipio|bairro|cep|local/.test(h)) return 'map';
  if (/uf|estado|pais|nacionalidade/.test(h)) return 'flag';
  if (/banco|agencia|conta|ispb|pix/.test(h)) return 'bank';
  if (/cargo|funcao|profissao|ocupacao|empresa|ramo|cnae|atividade/.test(h)) return 'briefcase';
  if (/processo|contrato|nota|nf|inquerito|boletim|arquivo|protocolo/.test(h)) return 'file';
  if (/placa|veiculo|carro|chassi|renavam/.test(h)) return 'car';
  if (/alerta|risco|suspeita|crime|infracao|irregular/.test(h)) return 'alert';
  if (/site|url|dominio|web/.test(h)) return 'globe';
  return 'hash';
}

function findColumnByKeywords(headers: string[], patterns: RegExp[], exclude: Set<string>): string {
  for (const pat of patterns) {
    const found = headers.find(h => {
      if (exclude.has(h)) return false;
      const norm = h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return pat.test(norm);
    });
    if (found) return found;
  }
  return '';
}

function scoreDocumentColumns(headers: string[], rows: Record<string, string>[]): string[] {
  const sample = rows.slice(0, 25);
  const scored = headers.map(header => {
    let score = 0;
    const norm = header.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (/cpf|cnpj/.test(norm)) score += 6;
    if (/id|codigo|chave|doc|ident/.test(norm)) score += 3;

    let docHits = 0;
    for (const row of sample) {
      const val = row[header] || '';
      const cls = classifyDocumentIdentifier(val, { padDocumentZeros: true, columnHint: header });
      if (cls.kind === 'PF' || cls.kind === 'PJ') {
        docHits += cls.validCheckDigit ? 2 : 1;
      }
    }
    score += docHits;
    return { header, score };
  });

  return scored
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(s => s.header);
}

export function suggestInitialBatchConfig(
  sources: ParsedSpreadsheetSource[],
  _hasExistingCanvasNodes: boolean
): BatchMappingConfig {
  const firstEnabled = sources.find(s => s.enabled) || sources[0];
  const headers = firstEnabled?.headers || [];
  const rows = firstEnabled?.rows || [];
  const used = new Set<string>();

  const docCols = scoreDocumentColumns(headers, rows);

  let sourceIdCol = findColumnByKeywords(
    headers,
    [
      /origem.*(cpf|cnpj|id|doc)/,
      /(cpf|cnpj|id|doc).*origem/,
      /remetente.*(cpf|cnpj|id|doc)/,
      /pagador.*(cpf|cnpj|id|doc)/,
      /socio.*(cpf|cnpj|id|doc)/,
      /cpf_cnpj_origem|id_origem|doc_origem/,
    ],
    used
  );
  if (!sourceIdCol && docCols.length > 0) sourceIdCol = docCols[0];
  if (!sourceIdCol && headers.length > 0) sourceIdCol = headers[0];
  if (sourceIdCol) used.add(sourceIdCol);

  let targetIdCol = findColumnByKeywords(
    headers,
    [
      /destino.*(cpf|cnpj|id|doc)/,
      /(cpf|cnpj|id|doc).*destino/,
      /favorecido.*(cpf|cnpj|id|doc)/,
      /recebedor.*(cpf|cnpj|id|doc)/,
      /empresa.*(cnpj|cpf|id|doc)/,
      /beneficiario.*(cpf|cnpj|id|doc)/,
      /cpf_cnpj_destino|id_destino|doc_destino/,
    ],
    used
  );
  if (!targetIdCol && docCols.length > 1) {
    targetIdCol = docCols.find(c => !used.has(c)) || '';
  }
  if (targetIdCol) used.add(targetIdCol);

  const sourceLabelCol = findColumnByKeywords(
    headers,
    [
      /(nome|razao).*origem/,
      /origem.*(nome|razao)/,
      /remetente|pagador|socio/,
      /nome|razao_social|razao|entidade|titular/,
    ],
    used
  );
  if (sourceLabelCol) used.add(sourceLabelCol);

  const targetLabelCol = findColumnByKeywords(
    headers,
    [
      /(nome|razao).*destino/,
      /destino.*(nome|razao)/,
      /favorecido|recebedor|beneficiario|empresa|organizacao|contratada/,
    ],
    used
  );
  if (targetLabelCol) used.add(targetLabelCol);

  if (!targetIdCol && targetLabelCol) {
    targetIdCol = targetLabelCol;
  }

  const isSourceTarget = Boolean(sourceIdCol && targetIdCol && sourceIdCol !== targetIdCol);

  const edgeLabelCol = findColumnByKeywords(
    headers,
    [/relacao|vinculo|tipo_relacao|tipo_ligacao|acao|operacao|natureza|participacao|cargo/],
    used
  );
  if (edgeLabelCol) used.add(edgeLabelCol);

  const sumCol = findColumnByKeywords(
    headers,
    [/valor|montante|quantia|total|credito|debito/],
    new Set()
  );

  const directionCol = findColumnByKeywords(
    headers,
    [/^(d_c|dc|c_d|cd|natureza|tipo_mov|tipo_lancamento|cred_deb|deb_cred|sentido)$/, /natureza|d_c|credito_debito|deb_cred|tipo_mov|sentido/],
    new Set()
  );

  const edgeAttributes: AttributeMapping[] = [];
  if (isSourceTarget) {
    if (sumCol && !used.has(sumCol)) {
      edgeAttributes.push({
        id: `attr-edge-sum-${Date.now()}`,
        column: sumCol,
        icon: 'money',
        prefix: '',
      });
      used.add(sumCol);
    }
    const dateCol = findColumnByKeywords(headers, [/data|dt_|emissao/], used);
    if (dateCol) {
      edgeAttributes.push({
        id: `attr-edge-date-${Date.now()}`,
        column: dateCol,
        icon: 'calendar',
        prefix: '',
      });
      used.add(dateCol);
    }
  }

  const sourceAttributes: AttributeMapping[] = [];
  headers
    .filter(h => !used.has(h))
    .slice(0, 3)
    .forEach((h, idx) => {
      sourceAttributes.push({
        id: `attr-src-${Date.now()}-${idx}`,
        column: h,
        icon: guessIconForHeader(h),
        prefix: `${h}: `,
      });
    });

  return {
    mode: isSourceTarget ? 'source-target' : 'single-entity',
    source: {
      idColumn: sourceIdCol,
      labelColumn: sourceLabelCol,
      typeRule: 'auto-pf-pj',
      includeDocumentDetail: true,
      attributes: sourceAttributes,
    },
    target: {
      idColumn: targetIdCol,
      labelColumn: targetLabelCol,
      typeRule: 'auto-pf-pj',
      includeDocumentDetail: true,
      attributes: [],
    },
    sharedLinkColumn: headers.find(h => h !== sourceIdCol && h !== sourceLabelCol) || headers[0] || '',
    sharedLinkStyle: 'hub-node',
    sharedHubType: NodeType.EVENT,
    sharedHubIcon: 'file',
    edge: {
      labelMode: edgeLabelCol ? 'column' : 'fixed',
      labelColumn: edgeLabelCol,
      fixedLabel: isSourceTarget ? 'Vinculado a' : 'Compartilha',
      direction: isSourceTarget ? 'uni' : 'none',
      directionCondition: {
        mode: 'fixed',
        column: directionCol || sumCol || '',
        forwardValues: 'C, Crédito, Entrada',
        reverseValues: 'D, Débito, Saída',
        positiveDirection: 'forward',
        fallbackDirection: 'forward',
      },
      style: 'solid',
      color: '#64748b',
      attributes: edgeAttributes,
    },
    conflictStrategy: 'merge',
    duplicateEdgeStrategy: 'aggregate',
    aggregateSumColumn: sumCol || '',
    padDocumentZeros: true,
    postLayout: 'no-cross',
  };
}

// --- TYPE & VALUE HELPERS ---

function resolveNodeTypeFromColumnText(rawType: string): NodeType {
  const norm = rawType.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!norm) return NodeType.GENERIC;
  if (/\b(pf|pessoa fisica|pessoa|individuo|socio|natural|person)\b/.test(norm)) return NodeType.PERSON;
  if (/\b(pj|pessoa juridica|empresa|organizacao|cnpj|cia|ltda|sa|org|institution)\b/.test(norm)) return NodeType.ORGANIZATION;
  if (/\b(local|endereco|cidade|uf|estado|pais|lugar|location)\b/.test(norm)) return NodeType.LOCATION;
  if (/\b(evento|fato|transacao|ocorrencia|processo|event)\b/.test(norm)) return NodeType.EVENT;
  return NodeType.GENERIC;
}

function resolveEntityNodeType(
  rule: EntityTypeRule,
  docKind: 'PF' | 'PJ' | 'OTHER',
  typeColValue?: string
): NodeType {
  switch (rule) {
    case 'auto-pf-pj':
      if (docKind === 'PF') return NodeType.PERSON;
      if (docKind === 'PJ') return NodeType.ORGANIZATION;
      return NodeType.GENERIC;
    case 'person':
      return NodeType.PERSON;
    case 'organization':
      return NodeType.ORGANIZATION;
    case 'location':
      return NodeType.LOCATION;
    case 'event':
      return NodeType.EVENT;
    case 'from-column':
      return resolveNodeTypeFromColumnText(typeColValue || '');
    case 'generic':
    default:
      return NodeType.GENERIC;
  }
}

function parseLocalizedNumber(raw: string): number | null {
  let cleaned = (raw || '').replace(/[R$\s]/gi, '').trim();
  if (!cleaned) return null;

  let isNegative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (cleaned.endsWith('-')) {
    isNegative = true;
    cleaned = cleaned.slice(0, -1).trim();
  }
  if (cleaned.startsWith('-')) {
    isNegative = true;
    cleaned = cleaned.slice(1).trim();
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1).trim();
  }

  if (!cleaned) return null;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  let normalized = cleaned;
  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = cleaned.split(',');
    if (parts[1] && parts[1].length <= 2) {
      normalized = cleaned.replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return isNegative ? -Math.abs(num) : num;
}

function normalizeConditionText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileTokenMatcher(rawTokenList: string) {
  const tokens = rawTokenList
    .split(/[,;|]/)
    .map(t => normalizeConditionText(t))
    .filter(Boolean);

  const exactSet = new Set(tokens);
  const singleCharRegexes: RegExp[] = [];
  const multiCharTokens: string[] = [];

  for (const t of tokens) {
    if (t.length === 1) {
      singleCharRegexes.push(new RegExp(`(^|[^a-z0-9])${escapeRegExp(t)}([^a-z0-9]|$)`));
    } else {
      multiCharTokens.push(t);
    }
  }

  return (normalizedValue: string): boolean => {
    if (!normalizedValue) return false;
    if (exactSet.has(normalizedValue)) return true;
    for (let i = 0; i < multiCharTokens.length; i++) {
      if (normalizedValue.includes(multiCharTokens[i])) return true;
    }
    for (let i = 0; i < singleCharRegexes.length; i++) {
      if (singleCharRegexes[i].test(normalizedValue)) return true;
    }
    return false;
  };
}

export function createDirectionResolver(
  condition?: EdgeDirectionCondition
): (row: Record<string, string>) => 'forward' | 'reverse' {
  if (!condition || condition.mode === 'fixed' || !condition.column) {
    return () => 'forward';
  }

  const col = condition.column;
  const fallback: 'forward' | 'reverse' = condition.fallbackDirection === 'reverse' ? 'reverse' : 'forward';

  if (condition.mode === 'numeric-sign') {
    const posDir: 'forward' | 'reverse' = condition.positiveDirection === 'reverse' ? 'reverse' : 'forward';
    const negDir: 'forward' | 'reverse' = posDir === 'forward' ? 'reverse' : 'forward';

    return (row: Record<string, string>) => {
      const raw = row[col];
      if (!raw) return fallback;
      const num = parseLocalizedNumber(raw);
      if (num === null || num === 0) return fallback;
      return num > 0 ? posDir : negDir;
    };
  }

  // mode === 'text-match'
  const matchesForward = compileTokenMatcher(condition.forwardValues || '');
  const matchesReverse = compileTokenMatcher(condition.reverseValues || '');

  return (row: Record<string, string>) => {
    const raw = row[col];
    if (!raw) return fallback;
    const norm = normalizeConditionText(raw);
    if (!norm) return fallback;

    const isFwd = matchesForward(norm);
    const isRev = matchesReverse(norm);
    if (isFwd && !isRev) return 'forward';
    if (isRev && !isFwd) return 'reverse';
    if (isFwd && isRev) {
      // Disambiguate if both matched (e.g. exact match takes precedence)
      return fallback;
    }
    return fallback;
  };
}

function formatPtBrNumber(value: number, isCurrencyLike: boolean): string {
  if (isCurrencyLike) {
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

function extractCanonicalKeysFromExistingNode(node: NodeData): string[] {
  const keys: string[] = [];
  if (node.externalId) {
    keys.push(node.externalId);
  }
  for (const d of node.details || []) {
    const val = d.value || '';
    const match = val.match(/\d{2,3}\.?\d{3}\.?\d{3}[/-]?\d{2,4}-?\d{0,2}/);
    if (match) {
      const cls = classifyDocumentIdentifier(match[0], { padDocumentZeros: false });
      if (cls.kind === 'PF' || cls.kind === 'PJ') {
        keys.push(cls.canonicalId);
      }
    }
  }
  if (node.label) {
    keys.push(`label:${node.label.trim().toLowerCase()}`);
  }
  return keys;
}

// --- HIGH-PERFORMANCE BATCH GRAPH BUILDER (SYNC + CHUNKED ASYNC) ---

export interface BuildBatchOptions {
  usePerSourceMapping?: boolean;
  maxRowsPerSource?: number; // Used for instant live preview on giant spreadsheets
  maxTotalRows?: number;
  previewRowLimit?: number;
  entityTrackingLimit?: number;
  onProgress?: (processed: number, total: number) => void;
}

interface PendingEdgeOccurrence {
  sourceNodeId: string;
  targetNodeId: string;
  label: string;
  direction: EdgeData['direction'];
  style: EdgeData['style'];
  color: string;
  details: DetailItem[];
  numericVal: number | null;
  isCurrencyLike: boolean;
}

function createBatchBuilderContext(
  sources: ParsedSpreadsheetSource[],
  globalConfig: BatchMappingConfig,
  existingNodes: NodeData[],
  existingEdges: EdgeData[],
  options: BuildBatchOptions = {}
) {
  const clearAll = globalConfig.conflictStrategy === 'clear-all';
  const workingNodes: NodeData[] = clearAll
    ? []
    : existingNodes.map(n => ({ ...n, details: [...(n.details || [])] }));
  const workingEdges: EdgeData[] = clearAll
    ? []
    : existingEdges.map(e => ({ ...e, details: [...(e.details || [])] }));

  // O(1) lookup indexes
  const canonicalToNodeIndex = new Map<string, number>();
  const labelFallbackToNodeIndex = new Map<string, number>();
  const existingNodeIdsAtStart = new Set<string>();
  const nodeDetailKeysMap = new Map<string, Set<string>>();

  for (let idx = 0; idx < workingNodes.length; idx++) {
    const node = workingNodes[idx];
    existingNodeIdsAtStart.add(node.id);

    const detailSet = new Set<string>();
    if (node.details) {
      for (const d of node.details) {
        detailSet.add(`${d.icon}::${d.value.trim().toLowerCase()}`);
      }
    }
    nodeDetailKeysMap.set(node.id, detailSet);

    const keys = extractCanonicalKeysFromExistingNode(node);
    for (const k of keys) {
      if (k.startsWith('label:')) {
        if (!labelFallbackToNodeIndex.has(k)) labelFallbackToNodeIndex.set(k, idx);
      } else {
        if (!canonicalToNodeIndex.has(k)) canonicalToNodeIndex.set(k, idx);
      }
    }
  }

  let totalSourceRows = 0;
  for (const s of sources) {
    if (s.enabled) totalSourceRows += s.rows.length;
  }

  const stats: BatchBuildStats = {
    totalRowsRead: 0,
    totalSourceRows,
    isSampledPreview: false,
    skippedRows: 0,
    createdNodes: 0,
    mergedNodes: 0,
    replacedNodes: 0,
    pfCount: 0,
    pjCount: 0,
    otherCount: 0,
    createdEdges: 0,
    aggregatedGroups: 0,
  };

  const previewRowLimit = options.previewRowLimit ?? 120;
  const entityTrackingLimit = options.entityTrackingLimit ?? 2500;
  const previewRows: BatchPreviewRow[] = [];
  const entityTracking = new Map<string, ConsolidatedEntityPreview>();
  const seenKindByCanonical = new Set<string>();
  const touchedExistingStatus = new Map<string, 'merged' | 'replaced'>();

  let uidCounter = Date.now();
  const nextId = (prefix: string) => `${prefix}-${uidCounter++}`;

  const appendUniqueDetailsInPlace = (
    nodeId: string,
    targetArr: DetailItem[],
    incoming: DetailItem[],
    reset: boolean = false
  ) => {
    let keySet = nodeDetailKeysMap.get(nodeId);
    if (!keySet || reset) {
      keySet = new Set<string>();
      nodeDetailKeysMap.set(nodeId, keySet);
      if (reset) targetArr.length = 0;
    }
    for (const item of incoming) {
      const trimmed = item.value.trim();
      if (!trimmed) continue;
      const key = `${item.icon}::${trimmed.toLowerCase()}`;
      if (!keySet.has(key)) {
        keySet.add(key);
        targetArr.push({ ...item, value: trimmed });
      }
    }
  };

  const upsertEntity = (
    entityCfg: EntityMappingConfig,
    row: Record<string, string>,
    padDocumentZeros: boolean,
    conflictStrategy: BatchMappingConfig['conflictStrategy']
  ): {
    nodeId: string;
    canonicalId: string;
    label: string;
    kind: 'PF' | 'PJ' | 'OTHER';
    nodeType: NodeType;
    status: 'new' | 'merged' | 'replaced';
  } | null => {
    const rawId = (row[entityCfg.idColumn] || '').trim();
    const rawLabel = entityCfg.labelColumn ? (row[entityCfg.labelColumn] || '').trim() : '';

    if (!rawId && !rawLabel) return null;

    const effectiveIdSource = rawId || rawLabel;
    const docInfo = classifyDocumentIdentifier(effectiveIdSource, {
      padDocumentZeros,
      columnHint: entityCfg.idColumn,
    });

    const canonicalId = docInfo.canonicalId;
    const typeColVal = entityCfg.typeColumn ? row[entityCfg.typeColumn] : undefined;
    const resolvedType = resolveEntityNodeType(entityCfg.typeRule, docInfo.kind, typeColVal);
    const displayLabel = rawLabel || docInfo.formattedValue || effectiveIdSource;

    const incomingDetails: DetailItem[] = [];
    if (entityCfg.includeDocumentDetail && (docInfo.kind === 'PF' || docInfo.kind === 'PJ')) {
      incomingDetails.push({
        id: nextId('det'),
        icon: 'id',
        value: `${docInfo.kind === 'PF' ? 'CPF' : 'CNPJ'}: ${docInfo.formattedValue}`,
      });
    } else if (entityCfg.includeDocumentDetail && rawId && rawLabel && rawId !== rawLabel) {
      incomingDetails.push({
        id: nextId('det'),
        icon: 'id',
        value: `ID: ${rawId}`,
      });
    }

    for (const attr of entityCfg.attributes) {
      if (!attr.column) continue;
      const val = (row[attr.column] || '').trim();
      if (!val) continue;
      incomingDetails.push({
        id: nextId('det'),
        icon: attr.icon || 'hash',
        value: attr.prefix ? `${attr.prefix}${val}` : val,
      });
    }

    let existingIdx = canonicalToNodeIndex.get(canonicalId);
    if (existingIdx === undefined && docInfo.kind === 'OTHER') {
      existingIdx = labelFallbackToNodeIndex.get(`label:${displayLabel.trim().toLowerCase()}`);
    }

    let status: 'new' | 'merged' | 'replaced' = 'new';
    let nodeId = '';
    let finalNode: NodeData;

    if (existingIdx !== undefined) {
      const existingNode = workingNodes[existingIdx];
      nodeId = existingNode.id;
      const wasOriginallyOnCanvas = existingNodeIdsAtStart.has(existingNode.id);
      if (!existingNode.details) existingNode.details = [];

      if (
        wasOriginallyOnCanvas &&
        conflictStrategy === 'replace-matching' &&
        !touchedExistingStatus.has(existingNode.id)
      ) {
        status = 'replaced';
        touchedExistingStatus.set(existingNode.id, 'replaced');
        stats.replacedNodes++;
        existingNode.externalId = canonicalId;
        existingNode.label = displayLabel;
        existingNode.type = resolvedType;
        if (entityCfg.mainIcon) existingNode.mainIcon = entityCfg.mainIcon;
        appendUniqueDetailsInPlace(existingNode.id, existingNode.details, incomingDetails, true);
      } else {
        status = wasOriginallyOnCanvas ? touchedExistingStatus.get(existingNode.id) || 'merged' : 'new';
        if (wasOriginallyOnCanvas && !touchedExistingStatus.has(existingNode.id)) {
          touchedExistingStatus.set(existingNode.id, 'merged');
          stats.mergedNodes++;
        }

        const shouldUpgradeLabel =
          rawLabel &&
          (!existingNode.label ||
            existingNode.label === docInfo.formattedValue ||
            existingNode.label === rawId);

        if (shouldUpgradeLabel) existingNode.label = displayLabel;
        if (existingNode.type === NodeType.GENERIC && resolvedType !== NodeType.GENERIC) {
          existingNode.type = resolvedType;
        }
        existingNode.externalId = existingNode.externalId || canonicalId;
        if (!existingNode.mainIcon && entityCfg.mainIcon) existingNode.mainIcon = entityCfg.mainIcon;
        appendUniqueDetailsInPlace(existingNode.id, existingNode.details, incomingDetails, false);
      }
      canonicalToNodeIndex.set(canonicalId, existingIdx);
      finalNode = existingNode;
    } else {
      const newIdx = workingNodes.length;
      nodeId = nextId('node');
      const detailsArr: DetailItem[] = [];
      appendUniqueDetailsInPlace(nodeId, detailsArr, incomingDetails, true);
      const newNode: NodeData = {
        id: nodeId,
        externalId: canonicalId,
        x: 160 + (newIdx % 6) * 210,
        y: 160 + Math.floor(newIdx / 6) * 180,
        label: displayLabel,
        type: resolvedType,
        mainIcon: entityCfg.mainIcon || undefined,
        details: detailsArr,
      };
      workingNodes.push(newNode);
      canonicalToNodeIndex.set(canonicalId, newIdx);
      labelFallbackToNodeIndex.set(`label:${displayLabel.trim().toLowerCase()}`, newIdx);
      stats.createdNodes++;
      status = 'new';
      finalNode = newNode;
    }

    if (!seenKindByCanonical.has(canonicalId)) {
      seenKindByCanonical.add(canonicalId);
      if (docInfo.kind === 'PF') stats.pfCount++;
      else if (docInfo.kind === 'PJ') stats.pjCount++;
      else stats.otherCount++;
    }

    const tracked = entityTracking.get(canonicalId);
    if (tracked) {
      tracked.mentions += 1;
      tracked.label = finalNode.label;
      tracked.nodeType = finalNode.type;
      tracked.attributesCount = finalNode.details?.length || 0;
    } else if (entityTracking.size < entityTrackingLimit) {
      entityTracking.set(canonicalId, {
        canonicalId,
        label: finalNode.label,
        kind: docInfo.kind,
        nodeType: finalNode.type,
        mentions: 1,
        attributesCount: finalNode.details?.length || 0,
        status,
      });
    }

    return {
      nodeId,
      canonicalId,
      label: finalNode.label,
      kind: docInfo.kind,
      nodeType: finalNode.type,
      status,
    };
  };

  const pendingEdgeOccurrences: PendingEdgeOccurrence[] = [];
  const sharedValueGroups = new Map<
    string,
    { rawValue: string; nodeIds: Set<string>; cfg: BatchMappingConfig }
  >();
  const directionResolvers = new Map<
    BatchMappingConfig,
    (row: Record<string, string>) => 'forward' | 'reverse'
  >();

  const getDirectionResolver = (cfg: BatchMappingConfig) => {
    let fn = directionResolvers.get(cfg);
    if (!fn) {
      fn =
        cfg.edge.direction === 'uni'
          ? createDirectionResolver(cfg.edge.directionCondition)
          : () => 'forward';
      directionResolvers.set(cfg, fn);
    }
    return fn;
  };

  const processSingleRow = (source: ParsedSpreadsheetSource, cfg: BatchMappingConfig, rIdx: number) => {
    const row = source.rows[rIdx];
    stats.totalRowsRead++;

    if (!cfg.source.idColumn && !cfg.source.labelColumn) {
      stats.skippedRows++;
      return;
    }

    const srcRes = upsertEntity(cfg.source, row, cfg.padDocumentZeros, cfg.conflictStrategy);
    if (!srcRes) {
      stats.skippedRows++;
      if (previewRows.length < previewRowLimit) {
        previewRows.push({
          rowIndex: rIdx + 1,
          sourceFile: `${source.fileName} (${source.sheetName})`,
          sourceIdRaw: '',
          sourceCanonicalId: '',
          sourceLabel: '—',
          sourceKind: 'OTHER',
          sourceNodeType: NodeType.GENERIC,
          status: 'skipped',
          note: 'ID de origem vazio',
        });
      }
      return;
    }

    if (cfg.mode === 'single-entity') {
      if (previewRows.length < previewRowLimit) {
        previewRows.push({
          rowIndex: rIdx + 1,
          sourceFile: `${source.fileName} (${source.sheetName})`,
          sourceIdRaw: row[cfg.source.idColumn] || '',
          sourceCanonicalId: srcRes.canonicalId,
          sourceLabel: srcRes.label,
          sourceKind: srcRes.kind,
          sourceNodeType: srcRes.nodeType,
          status: srcRes.status,
        });
      }
      return;
    }

    if (cfg.mode === 'shared-column') {
      const sharedRaw = cfg.sharedLinkColumn ? (row[cfg.sharedLinkColumn] || '').trim() : '';
      if (!sharedRaw) {
        if (previewRows.length < previewRowLimit) {
          previewRows.push({
            rowIndex: rIdx + 1,
            sourceFile: `${source.fileName} (${source.sheetName})`,
            sourceIdRaw: row[cfg.source.idColumn] || '',
            sourceCanonicalId: srcRes.canonicalId,
            sourceLabel: srcRes.label,
            sourceKind: srcRes.kind,
            sourceNodeType: srcRes.nodeType,
            status: srcRes.status,
            note: 'Coluna em comum vazia',
          });
        }
        return;
      }

      const sharedCanonical = `shared:${cfg.sharedLinkColumn.toLowerCase()}:${sharedRaw.toLowerCase()}`;

      if (cfg.sharedLinkStyle === 'hub-node') {
        let hubIdx = canonicalToNodeIndex.get(sharedCanonical);
        let hubNodeId = '';
        if (hubIdx === undefined) {
          hubIdx = workingNodes.length;
          hubNodeId = nextId('node');
          workingNodes.push({
            id: hubNodeId,
            externalId: sharedCanonical,
            x: 200 + (hubIdx % 6) * 210,
            y: 200 + Math.floor(hubIdx / 6) * 180,
            label: sharedRaw,
            type: cfg.sharedHubType || NodeType.EVENT,
            mainIcon: cfg.sharedHubIcon || undefined,
            details: cfg.sharedLinkColumn
              ? [{ id: nextId('det'), icon: guessIconForHeader(cfg.sharedLinkColumn), value: cfg.sharedLinkColumn }]
              : [],
          });
          canonicalToNodeIndex.set(sharedCanonical, hubIdx);
          stats.createdNodes++;
        } else {
          hubNodeId = workingNodes[hubIdx].id;
        }

        const edgeLabel =
          cfg.edge.labelMode === 'column' && cfg.edge.labelColumn
            ? (row[cfg.edge.labelColumn] || '').trim() || cfg.edge.fixedLabel
            : cfg.edge.fixedLabel;

        const edgeDetails: DetailItem[] = [];
        for (const a of cfg.edge.attributes) {
          if (!a.column) continue;
          const v = row[a.column];
          if (v) edgeDetails.push({ id: nextId('edet'), icon: a.icon || 'hash', value: `${a.prefix || ''}${v}` });
        }

        const sumRaw = cfg.aggregateSumColumn ? row[cfg.aggregateSumColumn] || '' : '';
        const isReversed = cfg.edge.direction === 'uni' && getDirectionResolver(cfg)(row) === 'reverse';
        pendingEdgeOccurrences.push({
          sourceNodeId: isReversed ? hubNodeId : srcRes.nodeId,
          targetNodeId: isReversed ? srcRes.nodeId : hubNodeId,
          label: edgeLabel,
          direction: cfg.edge.direction,
          style: cfg.edge.style,
          color: cfg.edge.color || '#64748b',
          details: edgeDetails,
          numericVal: cfg.aggregateSumColumn ? parseLocalizedNumber(sumRaw) : null,
          isCurrencyLike: Boolean(
            cfg.aggregateSumColumn &&
              (sumRaw.includes('R$') || /valor|montante|credito|debito|total/i.test(cfg.aggregateSumColumn))
          ),
        });

        if (previewRows.length < previewRowLimit) {
          previewRows.push({
            rowIndex: rIdx + 1,
            sourceFile: `${source.fileName} (${source.sheetName})`,
            sourceIdRaw: row[cfg.source.idColumn] || '',
            sourceCanonicalId: srcRes.canonicalId,
            sourceLabel: srcRes.label,
            sourceKind: srcRes.kind,
            sourceNodeType: srcRes.nodeType,
            targetIdRaw: sharedRaw,
            targetCanonicalId: sharedCanonical,
            targetLabel: sharedRaw,
            targetKind: 'OTHER',
            targetNodeType: cfg.sharedHubType || NodeType.EVENT,
            edgeLabel,
            flowReversed: cfg.edge.direction === 'uni' ? isReversed : undefined,
            status: srcRes.status,
          });
        }
      } else {
        let grp = sharedValueGroups.get(sharedCanonical);
        if (!grp) {
          grp = { rawValue: sharedRaw, nodeIds: new Set(), cfg };
          sharedValueGroups.set(sharedCanonical, grp);
        }
        grp.nodeIds.add(srcRes.nodeId);

        if (previewRows.length < previewRowLimit) {
          previewRows.push({
            rowIndex: rIdx + 1,
            sourceFile: `${source.fileName} (${source.sheetName})`,
            sourceIdRaw: row[cfg.source.idColumn] || '',
            sourceCanonicalId: srcRes.canonicalId,
            sourceLabel: srcRes.label,
            sourceKind: srcRes.kind,
            sourceNodeType: srcRes.nodeType,
            edgeLabel: `${cfg.edge.fixedLabel || cfg.sharedLinkColumn}: ${sharedRaw}`,
            status: srcRes.status,
          });
        }
      }
      return;
    }

    // Mode: source-target
    const tgtRes = upsertEntity(cfg.target, row, cfg.padDocumentZeros, cfg.conflictStrategy);
    if (!tgtRes) {
      if (previewRows.length < previewRowLimit) {
        previewRows.push({
          rowIndex: rIdx + 1,
          sourceFile: `${source.fileName} (${source.sheetName})`,
          sourceIdRaw: row[cfg.source.idColumn] || '',
          sourceCanonicalId: srcRes.canonicalId,
          sourceLabel: srcRes.label,
          sourceKind: srcRes.kind,
          sourceNodeType: srcRes.nodeType,
          status: srcRes.status,
          note: 'Destino vazio (apenas origem processada)',
        });
      }
      return;
    }

    const edgeLabel =
      cfg.edge.labelMode === 'column' && cfg.edge.labelColumn
        ? (row[cfg.edge.labelColumn] || '').trim() || cfg.edge.fixedLabel
        : cfg.edge.fixedLabel;

    const edgeDetails: DetailItem[] = [];
    for (const a of cfg.edge.attributes) {
      if (!a.column) continue;
      const v = row[a.column];
      if (v) edgeDetails.push({ id: nextId('edet'), icon: a.icon || 'hash', value: `${a.prefix || ''}${v}` });
    }

    const sumRaw = cfg.aggregateSumColumn ? row[cfg.aggregateSumColumn] || '' : '';
    const numericVal = cfg.aggregateSumColumn ? parseLocalizedNumber(sumRaw) : null;
    const isCurrencyLike = Boolean(
      cfg.aggregateSumColumn &&
        (sumRaw.includes('R$') || /valor|montante|credito|debito|total/i.test(cfg.aggregateSumColumn))
    );
    const isReversed = cfg.edge.direction === 'uni' && getDirectionResolver(cfg)(row) === 'reverse';

    pendingEdgeOccurrences.push({
      sourceNodeId: isReversed ? tgtRes.nodeId : srcRes.nodeId,
      targetNodeId: isReversed ? srcRes.nodeId : tgtRes.nodeId,
      label: edgeLabel,
      direction: cfg.edge.direction,
      style: cfg.edge.style,
      color: cfg.edge.color || '#64748b',
      details: edgeDetails,
      numericVal,
      isCurrencyLike,
    });

    if (previewRows.length < previewRowLimit) {
      previewRows.push({
        rowIndex: rIdx + 1,
        sourceFile: `${source.fileName} (${source.sheetName})`,
        sourceIdRaw: row[cfg.source.idColumn] || '',
        sourceCanonicalId: srcRes.canonicalId,
        sourceLabel: srcRes.label,
        sourceKind: srcRes.kind,
        sourceNodeType: srcRes.nodeType,
        targetIdRaw: row[cfg.target.idColumn] || '',
        targetCanonicalId: tgtRes.canonicalId,
        targetLabel: tgtRes.label,
        targetKind: tgtRes.kind,
        targetNodeType: tgtRes.nodeType,
        edgeLabel,
        flowReversed: cfg.edge.direction === 'uni' ? isReversed : undefined,
        status: srcRes.status,
      });
    }
  };

  const finalizeEdgesAndResult = (): BatchBuildResult => {
    sharedValueGroups.forEach(group => {
      const ids = Array.from(group.nodeIds);
      if (ids.length < 2) return;
      const edgeText = group.cfg.edge.fixedLabel
        ? `${group.cfg.edge.fixedLabel}: ${group.rawValue}`
        : group.rawValue;
      if (ids.length <= 12) {
        for (let i = 0; i < ids.length; i++) {
          for (let j = i + 1; j < ids.length; j++) {
            pendingEdgeOccurrences.push({
              sourceNodeId: ids[i],
              targetNodeId: ids[j],
              label: edgeText,
              direction: 'none',
              style: group.cfg.edge.style,
              color: group.cfg.edge.color || '#64748b',
              details: [],
              numericVal: null,
              isCurrencyLike: false,
            });
          }
        }
      } else {
        for (let i = 1; i < ids.length; i++) {
          pendingEdgeOccurrences.push({
            sourceNodeId: ids[0],
            targetNodeId: ids[i],
            label: edgeText,
            direction: 'none',
            style: group.cfg.edge.style,
            color: group.cfg.edge.color || '#64748b',
            details: [],
            numericVal: null,
            isCurrencyLike: false,
          });
        }
      }
    });

    const dupStrategy = globalConfig.duplicateEdgeStrategy;

    if (dupStrategy === 'aggregate') {
      // O(1) lookup set for pre-existing canvas edges
      const existingEdgeKeySet = new Set<string>();
      for (const e of workingEdges) {
        existingEdgeKeySet.add(`${e.source}::${e.target}::${(e.label || '').trim().toLowerCase()}`);
      }

      const grouped = new Map<
        string,
        {
          first: PendingEdgeOccurrence;
          count: number;
          sum: number;
          hasSum: boolean;
          isCurrencyLike: boolean;
          detailKeys: Set<string>;
          mergedDetails: DetailItem[];
        }
      >();

      for (const occ of pendingEdgeOccurrences) {
        const safeLabel = occ.label || '';
        const key = `${occ.sourceNodeId}::${occ.targetNodeId}::${safeLabel.trim().toLowerCase()}`;
        let existing = grouped.get(key);
        if (existing) {
          existing.count += 1;
          if (occ.numericVal !== null) {
            existing.sum += occ.numericVal;
            existing.hasSum = true;
          }
          if (occ.isCurrencyLike) existing.isCurrencyLike = true;
          if (existing.mergedDetails.length < 6) {
            for (const d of occ.details) {
              if (existing.mergedDetails.length >= 6) break;
              const dk = `${d.icon}::${d.value.trim().toLowerCase()}`;
              if (!existing.detailKeys.has(dk)) {
                existing.detailKeys.add(dk);
                existing.mergedDetails.push(d);
              }
            }
          }
        } else {
          const detailKeys = new Set<string>();
          const mergedDetails: DetailItem[] = [];
          for (const d of occ.details) {
            if (mergedDetails.length >= 6) break;
            const dk = `${d.icon}::${d.value.trim().toLowerCase()}`;
            if (!detailKeys.has(dk)) {
              detailKeys.add(dk);
              mergedDetails.push(d);
            }
          }
          grouped.set(key, {
            first: occ,
            count: 1,
            sum: occ.numericVal !== null ? occ.numericVal : 0,
            hasSum: occ.numericVal !== null,
            isCurrencyLike: occ.isCurrencyLike,
            detailKeys,
            mergedDetails,
          });
        }
      }

      grouped.forEach(group => {
        const { first, count, sum, hasSum, isCurrencyLike, mergedDetails } = group;
        let finalLabel = first.label;
        if (count > 1) {
          stats.aggregatedGroups++;
          const suffixParts: string[] = [`${count}x`];
          if (hasSum) {
            suffixParts.push(formatPtBrNumber(sum, isCurrencyLike));
          }
          finalLabel = finalLabel ? `${finalLabel} (${suffixParts.join(' · ')})` : suffixParts.join(' · ');
        }

        const safeFinalLabel = finalLabel || '';
        const edgeKey = `${first.sourceNodeId}::${first.targetNodeId}::${safeFinalLabel.trim().toLowerCase()}`;
        if (!existingEdgeKeySet.has(edgeKey)) {
          existingEdgeKeySet.add(edgeKey);
          workingEdges.push({
            id: nextId('edge'),
            source: first.sourceNodeId,
            target: first.targetNodeId,
            label: finalLabel,
            direction: first.direction,
            style: first.style,
            color: first.color,
            details: mergedDetails,
            isLocked: false,
          });
          stats.createdEdges++;
        }
      });
    } else if (dupStrategy === 'first-only') {
      const seenPairs = new Set<string>(workingEdges.map(e => `${e.source}::${e.target}`));
      for (const occ of pendingEdgeOccurrences) {
        const key = `${occ.sourceNodeId}::${occ.targetNodeId}`;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        workingEdges.push({
          id: nextId('edge'),
          source: occ.sourceNodeId,
          target: occ.targetNodeId,
          label: occ.label,
          direction: occ.direction,
          style: occ.style,
          color: occ.color,
          details: occ.details,
          isLocked: false,
        });
        stats.createdEdges++;
      }
    } else {
      const pairCounts = new Map<string, number>();
      for (const occ of pendingEdgeOccurrences) {
        const pairKey = [occ.sourceNodeId, occ.targetNodeId].sort().join('::');
        const idx = pairCounts.get(pairKey) || 0;
        pairCounts.set(pairKey, idx + 1);

        const offsetMagnitude = Math.ceil(idx / 2) * 38;
        const curvatureOffset = idx === 0 ? 0 : idx % 2 === 1 ? offsetMagnitude : -offsetMagnitude;

        workingEdges.push({
          id: nextId('edge'),
          source: occ.sourceNodeId,
          target: occ.targetNodeId,
          label: occ.label,
          direction: occ.direction,
          style: occ.style,
          color: occ.color,
          details: occ.details,
          curvatureOffset,
          isLocked: false,
        });
        stats.createdEdges++;
      }
    }

    return {
      nodes: workingNodes,
      edges: workingEdges,
      stats,
      previewRows,
      consolidatedEntities: Array.from(entityTracking.values()),
    };
  };

  return {
    totalSourceRows,
    stats,
    processSingleRow,
    finalizeEdgesAndResult,
  };
}

export function buildBatchGraph(
  sources: ParsedSpreadsheetSource[],
  globalConfig: BatchMappingConfig,
  existingNodes: NodeData[],
  existingEdges: EdgeData[],
  options: BuildBatchOptions = {}
): BatchBuildResult {
  const ctx = createBatchBuilderContext(sources, globalConfig, existingNodes, existingEdges, options);
  const maxTotal = options.maxTotalRows ?? Infinity;

  for (const source of sources) {
    if (!source.enabled) continue;
    const cfg = options.usePerSourceMapping && source.customMapping ? source.customMapping : globalConfig;
    const rowLimit = options.maxRowsPerSource
      ? Math.min(source.rows.length, options.maxRowsPerSource)
      : source.rows.length;

    if (rowLimit < source.rows.length) {
      ctx.stats.isSampledPreview = true;
    }

    for (let rIdx = 0; rIdx < rowLimit; rIdx++) {
      if (ctx.stats.totalRowsRead >= maxTotal) {
        ctx.stats.isSampledPreview = true;
        break;
      }
      ctx.processSingleRow(source, cfg, rIdx);
    }
    if (ctx.stats.totalRowsRead >= maxTotal) break;
  }

  return ctx.finalizeEdgesAndResult();
}

/**
 * Execução assíncrona em lotes para planilhas gigantes (10k–100k+ linhas) sem travar a interface.
 */
export async function buildBatchGraphAsync(
  sources: ParsedSpreadsheetSource[],
  globalConfig: BatchMappingConfig,
  existingNodes: NodeData[],
  existingEdges: EdgeData[],
  options: BuildBatchOptions = {}
): Promise<BatchBuildResult> {
  const ctx = createBatchBuilderContext(sources, globalConfig, existingNodes, existingEdges, options);
  const CHUNK_SIZE = 2000;
  let processedSinceYield = 0;

  for (const source of sources) {
    if (!source.enabled) continue;
    const cfg = options.usePerSourceMapping && source.customMapping ? source.customMapping : globalConfig;

    for (let rIdx = 0; rIdx < source.rows.length; rIdx++) {
      ctx.processSingleRow(source, cfg, rIdx);
      processedSinceYield++;

      if (processedSinceYield >= CHUNK_SIZE) {
        processedSinceYield = 0;
        options.onProgress?.(ctx.stats.totalRowsRead, ctx.totalSourceRows);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
  }

  options.onProgress?.(ctx.stats.totalRowsRead, ctx.totalSourceRows);
  return ctx.finalizeEdgesAndResult();
}
