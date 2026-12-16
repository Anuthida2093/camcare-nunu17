import { MODULES, statusLabel } from '../lib/modules';
import { fmtValue } from '../lib/format';

/** Printable A4 report of a single ticket (rendered into the print portal). */
export default function OfficialReport({ module: mod, ticket, imageUrls = [], assigneeName }) {
  const m = MODULES[mod];
  const now = new Date();
  const requester = ticket[m.personField] || '-';
  const date = m.dateField ? fmtValue({ type: 'date' }, ticket[m.dateField]) : '-';
  const textFields = m.fields.filter((f) => f.type === 'textarea');
  const infoFields = m.fields.filter((f) => f.type !== 'textarea');

  return (
    <div style={{ fontFamily: 'Prompt, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #1f2937', paddingBottom: 12, marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 2 }}>CAMCARE SYSTEM</div>
          <div style={{ fontSize: 12, color: '#475569' }}>ใบรายงาน{m.label}</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 11 }}>
          <div>วันที่พิมพ์: {now.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok' })}</div>
          <div>เวลา: {now.toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok' })}</div>
        </div>
      </div>

      <table style={{ marginBottom: 16 }}>
        <tbody>
          <tr>
            <th>รหัสอ้างอิง</th><td>{ticket.id}</td>
            <th>วันที่รายการ</th><td>{date}</td>
          </tr>
          <tr>
            <th>สถานะ</th><td>{statusLabel(ticket.status)}</td>
            <th>ผู้รับผิดชอบ</th><td>{assigneeName || '-'}</td>
          </tr>
        </tbody>
      </table>

      <h3 style={{ fontSize: 14, fontWeight: 800, borderLeft: '4px solid #1f2937', paddingLeft: 8, margin: '12px 0 8px' }}>ข้อมูลรายการ</h3>
      <table className="print-avoid">
        <tbody>
          {infoFields.map((f) => (
            <tr key={f.name}><th style={{ width: '32%' }}>{f.label}</th><td>{fmtValue(f, ticket[f.name])}</td></tr>
          ))}
        </tbody>
      </table>

      {textFields.map((f) => (
        <div key={f.name} className="print-avoid">
          <h3 style={{ fontSize: 14, fontWeight: 800, borderLeft: '4px solid #1f2937', paddingLeft: 8, margin: '16px 0 8px' }}>{f.label}</h3>
          <div style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: 12, minHeight: 70, whiteSpace: 'pre-wrap' }}>{ticket[f.name] || '-'}</div>
        </div>
      ))}

      {imageUrls.length > 0 && (
        <div>
          <h3 style={{ fontSize: 14, fontWeight: 800, borderLeft: '4px solid #1f2937', paddingLeft: 8, margin: '16px 0 8px' }}>รูปภาพประกอบ</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            {imageUrls.map((u) => (
              <img key={u} src={u} alt="" className="print-avoid" style={{ width: '100%', maxHeight: 220, objectFit: 'contain', border: '1px solid #e2e8f0', borderRadius: 8 }} />
            ))}
          </div>
        </div>
      )}

      <div className="print-avoid" style={{ display: 'flex', justifyContent: 'space-around', marginTop: 56, textAlign: 'center', fontSize: 12 }}>
        <div>
          <div style={{ marginBottom: 36, fontWeight: 700 }}>ลงชื่อผู้แจ้ง / ลูกค้า</div>
          <div>.............................................</div>
          <div style={{ marginTop: 6 }}>( {requester} )</div>
          <div style={{ marginTop: 4, color: '#64748b' }}>วันที่ ......../......../........</div>
        </div>
        <div>
          <div style={{ marginBottom: 36, fontWeight: 700 }}>ลงชื่อเจ้าหน้าที่ผู้ดำเนินการ</div>
          <div>.............................................</div>
          <div style={{ marginTop: 6 }}>( {assigneeName || '.................................'} )</div>
          <div style={{ marginTop: 4, color: '#64748b' }}>วันที่ ......../......../........</div>
        </div>
      </div>
    </div>
  );
}

/** Printable table for list exports. */
export function PrintTable({ title, columns, rows }) {
  return (
    <div style={{ fontFamily: 'Prompt, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #1f2937', paddingBottom: 8, marginBottom: 12 }}>
        <div style={{ fontSize: 18, fontWeight: 800 }}>CAMCARE — {title}</div>
        <div style={{ fontSize: 11 }}>พิมพ์เมื่อ {new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })} • {rows.length} รายการ</div>
      </div>
      <table>
        <thead><tr>{columns.map((c) => <th key={c.key}>{c.header}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id || i}>{columns.map((c) => <td key={c.key}>{String((c.value ? c.value(r) : r[c.key]) ?? '-')}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
