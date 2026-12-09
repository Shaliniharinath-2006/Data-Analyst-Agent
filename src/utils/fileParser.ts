import Papa from 'papaparse';
import { readSheet } from 'read-excel-file/browser';

export interface ParsedUploadResult {
  name: string;
  headers: string[];
  rows: Array<Record<string, unknown>>;
}

export async function parseDatasetFile(file: File): Promise<ParsedUploadResult> {
  const lower = file.name.toLowerCase();
  const baseName = file.name.replace(/\.(csv|xlsx|xls|tsv)$/i, '').trim() || 'Uploaded Dataset';

  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    return new Promise((resolve, reject) => {
      Papa.parse<Record<string, unknown>>(file, {
        header: true,
        skipEmptyLines: 'greedy',
        dynamicTyping: false,
        complete: (results) => {
          if (results.errors.length > 0 && results.data.length === 0) {
            reject(new Error(results.errors[0].message || 'Unable to parse CSV file.'));
            return;
          }
          const headers = (results.meta.fields ?? [])
            .map((h) => h.trim())
            .filter((h) => h !== '');
          if (headers.length === 0 || results.data.length === 0) {
            reject(new Error('The CSV file appears to be empty or missing column headers.'));
            return;
          }
          resolve({
            name: baseName,
            headers,
            rows: results.data,
          });
        },
        error: (err) => {
          reject(new Error(err.message || 'Failed to read CSV file.'));
        },
      });
    });
  }

  if (lower.endsWith('.xlsx')) {
    const rawGrid = await readSheet(file);
    if (!rawGrid || rawGrid.length < 2) {
      throw new Error('The Excel worksheet must contain a header row and at least one data row.');
    }
    const rawHeaders = rawGrid[0].map((cell, idx) => {
      const label = cell === null || cell === undefined ? '' : String(cell).trim();
      return label || `Column_${idx + 1}`;
    });
    const rows: Array<Record<string, unknown>> = [];
    for (let i = 1; i < rawGrid.length; i++) {
      const line = rawGrid[i];
      if (!line || line.every((c) => c === null || c === undefined || String(c).trim() === '')) {
        continue;
      }
      const record: Record<string, unknown> = {};
      for (let c = 0; c < rawHeaders.length; c++) {
        const val = line[c];
        record[rawHeaders[c]] = val instanceof Date ? val.toISOString().slice(0, 10) : val ?? null;
      }
      rows.push(record);
    }
    if (rows.length === 0) {
      throw new Error('No populated data rows were found in the Excel file.');
    }
    return {
      name: baseName,
      headers: rawHeaders,
      rows,
    };
  }

  throw new Error('Unsupported file format. Please upload a .csv or .xlsx file.');
}
