import { useRef, useState } from "react";
import { CsvRow, decodeCsv, parseCsv } from "../../lib/csvParse";

interface CsvDropzoneProps {
  onParsed: (headers: string[], rows: CsvRow[]) => void;
}

export default function CsvDropzone({ onParsed }: CsvDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  async function parseFile(file: File) {
    setError(null);
    try {
      const { headers, rows } = parseCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())));
      onParsed(headers, rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that file.");
    }
  }

  return (
    <div
      className={`dropzone${dragging ? " dropzone-active" : ""}`}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file) void parseFile(file);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // so choosing the same file again, once fixed, still counts
          if (file) void parseFile(file);
        }}
      />
      <p>Drop a CSV file here, or click to choose one.</p>
      {error && <p className="auth-error">{error}</p>}
    </div>
  );
}
