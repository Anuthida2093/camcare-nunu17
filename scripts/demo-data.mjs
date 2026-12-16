// Fictional data for a public demo. Every name, phone number and project is made up.
export const DEMO_USERS = [
  { username: 'demo.user', full_name: 'ลูกค้า ทดลอง', role: 'user', permissions: ['repairs', 'claims', 'borrows', 'installations', 'inventory'] },
  { username: 'demo.staff', full_name: 'ช่าง ทดลอง', role: 'employee', permissions: [] },
];

const PROJECTS = ['โครงการตัวอย่าง A', 'โครงการตัวอย่าง B', 'โครงการตัวอย่าง C'];
const PHONE = '000-000-0000';
const pad = (n) => String(n).padStart(2, '0');

/** Builds all rows. `ids` maps a demo username to its auth user id. */
export function buildDemoRows(ids, now = new Date()) {
  const user = ids['demo.user'];
  const staff = ids['demo.staff'];
  const ago = (days) => new Date(now.getTime() - days * 86400000);
  const day = (days) => ago(days).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  // the first status of each module is "not started": leave those tickets unassigned
  const meta = (prefix, i, days, started) => ({
    id: `${prefix}-DEMO-${pad(i + 1)}`, created_by: user, assignee_id: started ? staff : null, created_at: ago(days).toISOString(),
  });

  const repairs = [
    ['กล้องโดม 4MP', 'กล้อง', 'ภาพดับเป็นช่วงๆ ในเวลากลางคืน', 'Rep_Pending', 1],
    ['เครื่องบันทึก NVR 16 ช่อง', 'เครื่องบันทึกและจัดเก็บ', 'ไม่บันทึกภาพย้อนหลัง', 'Rep_Purchasing', 4],
    ['PoE Switch 8 พอร์ต', 'อุปกรณ์เครือข่ายและการแสดงผล', 'พอร์ต 3 ไม่จ่ายไฟ', 'Rep_Completed', 12],
    ['กล้องกระบอก 2MP', 'กล้อง', 'ภาพเบลอ ปรับโฟกัสไม่ได้', 'Rep_Completed', 20],
    ['อะแดปเตอร์ 12V', 'ระบบจ่ายไฟ', 'ไฟไม่เข้า', 'Rep_Pending', 2],
  ].map(([item_name, category, problem, status, d], i) => ({
    ...meta('REP', i, d, status !== 'Rep_Pending'), report_date: day(d), customer_name: 'ลูกค้า ทดลอง', phone: PHONE,
    item_name, category, project: PROJECTS[i % 3], serial: `DEMO-R${pad(i + 1)}`, problem, status,
  }));

  const claims = [
    ['ฮาร์ดดิสก์ 4TB', 'เครื่องบันทึกและจัดเก็บ', 'พบ Bad Sector ภายในระยะประกัน', 'Clm_Reviewing', 5],
    ['กล้อง PTZ', 'กล้อง', 'มอเตอร์หมุนไม่ทำงาน', 'Clm_Approved', 15],
    ['สาย LAN CAT6', 'สายสัญญาณและตัวแปลง', 'สายชำรุดจากโรงงาน', 'Clm_Pending', 1],
    ['กล่องกันน้ำ', 'อุปกรณ์ติดตั้งและป้องกัน', 'แตกจากการใช้งาน', 'Clm_Rejected', 18],
  ].map(([item_name, category, reason, status, d], i) => ({
    ...meta('CLM', i, d, status !== 'Clm_Pending'), report_date: day(d), customer_name: 'ลูกค้า ทดลอง', phone: PHONE,
    vendor: 'ผู้จำหน่ายตัวอย่าง', item_name, category, project: PROJECTS[i % 3], serial: `DEMO-C${pad(i + 1)}`, reason, status,
  }));

  const borrows = [
    ['เครื่องทดสอบสายสัญญาณ', 'รุ่นตัวอย่าง T1', 'สายสัญญาณและตัวแปลง', 'ตรวจสอบสายหน้างาน', 'Brw_Borrowed', 3],
    ['กล้องสำรอง', 'รุ่นตัวอย่าง C2', 'กล้อง', 'ใช้แทนตัวที่ส่งซ่อม', 'Brw_Returned', 16],
    ['จอมอนิเตอร์ 24 นิ้ว', 'รุ่นตัวอย่าง M3', 'อุปกรณ์เครือข่ายและการแสดงผล', 'ใช้ในงานสาธิต', 'Brw_Pending', 0],
  ].map(([borrow_item, item_model, category, reason, status, d], i) => ({
    ...meta('BRW', i, d, status !== 'Brw_Pending'), borrower_name: 'ลูกค้า ทดลอง', department: 'แผนกตัวอย่าง', phone: PHONE,
    borrow_item, item_model, category, borrow_date: day(d), return_date: day(d - 7), reason, status,
  }));

  const installations = [
    ['อาคารตัวอย่าง ชั้น 1', 'ติดตั้งกล้องโดม 6 จุด', 'Inst_InProgress', 2],
    ['ลานจอดรถตัวอย่าง', 'ติดตั้งกล้องกระบอก 4 จุด พร้อมเดินสาย', 'Inst_Completed', 14],
    ['โกดังตัวอย่าง', 'สำรวจพื้นที่และติดตั้ง NVR', 'Inst_Pending', 0],
  ].map(([location, details, status, d], i) => ({
    ...meta('INS', i, d, status !== 'Inst_Pending'), install_date: day(d - 3), install_time: '09:30', customer_name: 'ลูกค้า ทดลอง',
    phone: PHONE, project: PROJECTS[i % 3], location, details, status,
  }));

  const inventory = [
    ['กล้องโดม 4MP', 'กล้อง', 2500, 'Inv_Available'],
    ['NVR 16 ช่อง', 'เครื่องบันทึกและจัดเก็บ', 8900, 'Inv_Available'],
    ['PoE Switch 8 พอร์ต', 'อุปกรณ์เครือข่ายและการแสดงผล', 3200, 'Inv_Pending'],
    ['Power Supply 12V 10A', 'ระบบจ่ายไฟ', 650, 'Inv_Broken'],
  ].map(([name, category, price, status], i) => ({
    ...meta('INV', i, 10 + i, status !== 'Inv_Available'), item_date: day(10 + i), project: PROJECTS[i % 3],
    name, category, serial: `DEMO-I${pad(i + 1)}`, price, notes: 'ข้อมูลสมมติ', status,
  }));

  // public landmarks, not real camera positions
  const cctv_cameras = [
    ['กล้องตัวอย่าง 1 (ข้อมูลสมมติ)', 13.7563, 100.5018, 'normal'],
    ['กล้องตัวอย่าง 2 (ข้อมูลสมมติ)', 13.7466, 100.5347, 'normal'],
    ['กล้องตัวอย่าง 3 (ข้อมูลสมมติ)', 13.7308, 100.5418, 'abnormal'],
    ['กล้องตัวอย่าง 4 (ข้อมูลสมมติ)', 13.8, 100.5533, 'external'],
  ].map(([name, lat, lng, status], i) => ({
    id: `CAM-DEMO-${pad(i + 1)}`, name, lat, lng, status, assignee_id: staff, created_by: null, created_at: ago(30).toISOString(),
  }));

  const comments = [
    [staff, 'ช่าง ทดลอง', 'employee', 'ตรวจสอบแล้ว ต้องเปลี่ยนฮาร์ดดิสก์ กำลังสั่งซื้อครับ', 3],
    [user, 'ลูกค้า ทดลอง', 'user', 'รับทราบ ขอบคุณค่ะ', 2],
  ].map(([author_id, author_name, author_role, body, d]) => ({
    entity_type: 'repairs', entity_id: 'REP-DEMO-02', author_id, author_name, author_role, body, created_at: ago(d).toISOString(),
  }));

  return { tickets: { repairs, claims, borrows, installations, inventory, cctv_cameras }, comments };
}
