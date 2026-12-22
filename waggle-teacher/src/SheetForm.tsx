import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Download, FileSpreadsheet, Map, Sheet, X } from 'lucide-react';
import { loadExcel, sheetIdOf, type SheetData } from './sheet.ts';

/** The launch screen: where the dances come from. The link of a Google Sheet is asked for on a second screen. */
export function SheetForm({ current, canClose, hasExample, onChoose, onFile, onExample, onClose, openHelp }: {
  current: string; canClose: boolean; hasExample: boolean; onChoose: (id: string) => void; onFile: (data: SheetData, name: string) => void; onExample: () => void; onClose: () => void; openHelp: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [google, setGoogle] = useState(false);
  const [text, setText] = useState(current);
  const [wrong, setWrong] = useState('');
  const open = async (f?: File) => {
    if (!f) return;
    try { onFile(await loadExcel(f), f.name); } catch (e) { setWrong((e as Error).message); }
  };
  const show = (g: boolean) => { setGoogle(g); setWrong(''); };
  useEffect(() => { dialog.current!.showModal(); }, []);
  const problem = wrong && <p className="warn" role="alert">{wrong}</p>;
  return (
    <dialog ref={dialog} className="ask" aria-label={google ? 'From Google Sheet' : 'Getting started'} onClose={onClose}>
      {google ? <form onSubmit={e => { e.preventDefault(); const id = sheetIdOf(text); if (id) onChoose(id); else setWrong('This is not the address of a Google Sheet. Open the sheet and copy the address from the browser.'); }}>
        <h2>From Google Sheet</h2>
        <label>Link to your Google Sheet<input autoFocus value={text} aria-invalid={!!wrong} placeholder="https://docs.google.com/spreadsheets/d/…"
          onFocus={e => e.target.select()} onChange={e => { setText(e.target.value); setWrong(''); }} /></label>
        {problem}
        <p>Make sure your permissions are set to “Anyone with the link”. <button type="button" className="link" onClick={openHelp}>How to set it up</button></p>
        <div className="row"><button type="button" onClick={() => show(false)}><ChevronLeft size={16} />Back</button><button className="primary">Show dances</button></div>
      </form> : <div className="launch">
        <div className="ask-head"><h2>Getting started</h2>{canClose && <button className="icon" aria-label="Close" title="Close" onClick={onClose}><X size={18} /></button>}</div>
        <h3>Import Data</h3>
        <div className="row">
          <label className="button"><FileSpreadsheet size={16} />From Excel File
            <input type="file" accept=".xlsx" onChange={e => { void open(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <button onClick={() => show(true)}><Sheet size={16} />From Google Sheet</button>
          {hasExample && <button onClick={onExample}><Map size={16} />See Example Data</button>}
        </div>
        {problem}
        <h3>First Time Setup</h3>
        <p>Download the Excel template to get started! The data will need to be in this format for Waggle to read it.</p>
        <div className="row"><a className="button" href="class-sheet-template.xlsx" download><Download size={16} />Download the template</a></div>
      </div>}
    </dialog>
  );
}
