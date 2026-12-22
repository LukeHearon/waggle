import { useEffect, useRef, useState } from 'react';
import { Copy, Download, X } from 'lucide-react';
import { MARK_COLUMNS } from '../../shared/columns.ts';
import { toCsv, toTsv } from './results.ts';

/** The marks as a table, to copy into the class sheet or to download. */
export function ExportData({ rows, video, onExported, onClose }: { rows: string[][]; video: string; onExported: () => void; onClose: () => void }) {
  const [copied, setCopied] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableSectionElement>(null);
  useEffect(() => {
    box.current!.focus();
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(toTsv(rows)); setCopied('Copied'); }
    catch {
      const r = document.createRange(); r.selectNodeContents(table.current!);
      const s = getSelection()!; s.removeAllRanges(); s.addRange(r);
      setCopied('Selected. Press Ctrl or ⌘ + C.');
    }
    onExported();
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${video.replace(/\.[^.]+$/, '')} waggle marks.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onExported();
  };
  return (
    <div className="backdrop" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Export Data" tabIndex={-1} ref={box} data-help="results">
        <div className="panel-head"><h2>Export Data</h2>
          <div className="right"><button className="icon" aria-label="Close" title="Close (Esc)" onClick={onClose}><X size={17} /></button></div></div>
        <div className="results-body"><table>
          <thead><tr>{MARK_COLUMNS.map(c => <th key={c}>{c}</th>)}</tr></thead>
          <tbody ref={table}>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table></div>
        <div className="modal-foot">
          <span className="muted" role="status">{copied}</span>
          <button onClick={download}><Download size={15} />Download CSV</button>
          <button className="primary" data-help="copy" onClick={() => void copy()}><Copy size={15} />Copy rows</button>
        </div>
      </div>
    </div>
  );
}
