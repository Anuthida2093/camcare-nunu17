import { Wrench, ShieldCheck, Handshake, Hammer, Package, Video } from 'lucide-react';

export const CATEGORIES = [
  'กล้อง', 'เครื่องบันทึกและจัดเก็บ', 'สายสัญญาณและตัวแปลง', 'ระบบจ่ายไฟ',
  'อุปกรณ์เครือข่ายและการแสดงผล', 'อุปกรณ์ติดตั้งและป้องกัน',
];

export const ROLE_LABELS = {
  superadmin: 'Super Admin', admin: 'ผู้ดูแลระบบ', employee: 'พนักงาน', user: 'ผู้ใช้งานทั่วไป',
};

const TONES = {
  yellow: 'bg-amber-100 text-amber-800', orange: 'bg-orange-100 text-orange-800', green: 'bg-emerald-100 text-emerald-800',
  blue: 'bg-blue-100 text-blue-800', red: 'bg-red-100 text-red-700', indigo: 'bg-indigo-100 text-indigo-800',
  gray: 'bg-slate-100 text-slate-700',
};

export const STATUS = {
  Rep_Pending: { label: 'รอดำเนินการ', tone: 'yellow' },
  Rep_Purchasing: { label: 'กำลังจัดซื้ออุปกรณ์', tone: 'orange' },
  Rep_Completed: { label: 'ซ่อมสำเร็จ', tone: 'green' },
  Clm_Pending: { label: 'รอดำเนินการ', tone: 'yellow' },
  Clm_Reviewing: { label: 'รอพิจารณา', tone: 'blue' },
  Clm_Approved: { label: 'อนุมัติ', tone: 'green' },
  Clm_Rejected: { label: 'ไม่อนุมัติ', tone: 'red' },
  Brw_Pending: { label: 'รอดำเนินการ', tone: 'yellow' },
  Brw_Reviewing: { label: 'พิจารณา', tone: 'blue' },
  Brw_Borrowed: { label: 'ยืม', tone: 'indigo' },
  Brw_Returned: { label: 'คืนแล้ว', tone: 'green' },
  Inst_Pending: { label: 'รอดำเนินการ', tone: 'yellow' },
  Inst_InProgress: { label: 'กำลังติดตั้ง', tone: 'blue' },
  Inst_Completed: { label: 'ติดตั้งสำเร็จ', tone: 'green' },
  Inv_Available: { label: 'พร้อมใช้งาน', tone: 'green' },
  Inv_Pending: { label: 'รอดำเนินการ', tone: 'yellow' },
  Inv_Broken: { label: 'มีปัญหา', tone: 'red' },
  normal: { label: 'ปกติ', tone: 'green' },
  abnormal: { label: 'ขัดข้อง', tone: 'red' },
  stream: { label: 'Streaming', tone: 'blue' },
  external: { label: 'หน่วยงานภายนอก', tone: 'yellow' },
  pending: { label: 'รออนุมัติ', tone: 'yellow' },
  active: { label: 'ใช้งานปกติ', tone: 'green' },
  suspended: { label: 'ระงับการใช้งาน', tone: 'red' },
};

export const statusLabel = (s) => STATUS[s]?.label || s || '-';
export const statusClass = (s) => TONES[STATUS[s]?.tone || 'gray'];

/** Statuses that count as "finished" on dashboards. */
export const DONE_STATUSES = ['Rep_Completed', 'Clm_Approved', 'Clm_Rejected', 'Brw_Returned', 'Inst_Completed'];

export const ACCENTS = {
  orange: { bg: 'bg-orange-500', hover: 'hover:bg-orange-600', text: 'text-orange-600', soft: 'bg-orange-50', bar: 'bg-orange-400' },
  purple: { bg: 'bg-purple-600', hover: 'hover:bg-purple-700', text: 'text-purple-600', soft: 'bg-purple-50', bar: 'bg-purple-400' },
  indigo: { bg: 'bg-indigo-600', hover: 'hover:bg-indigo-700', text: 'text-indigo-600', soft: 'bg-indigo-50', bar: 'bg-indigo-400' },
  teal: { bg: 'bg-teal-600', hover: 'hover:bg-teal-700', text: 'text-teal-600', soft: 'bg-teal-50', bar: 'bg-teal-400' },
  blue: { bg: 'bg-blue-600', hover: 'hover:bg-blue-700', text: 'text-blue-600', soft: 'bg-blue-50', bar: 'bg-blue-400' },
};

/**
 * Field types: text | tel | textarea | category | date | time | number | url | coords
 *  required    – required on create
 *  auto        – not shown on create (server default), shown in detail
 *  prefill     – key of profile used to prefill on create
 *  defaultValue– function returning default on create
 *  full        – spans both columns
 * `userEditable` must match the list in the SQL trigger (TG_ARGV[2]).
 */
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
const nowTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });

export const MODULES = {
  repairs: {
    key: 'repairs', table: 'repairs', label: 'แจ้งซ่อม', title: 'ระบบแจ้งซ่อม', formTitle: 'แบบฟอร์มแจ้งซ่อม',
    icon: Wrench, accent: 'orange', initial: 'Rep_Pending',
    statuses: ['Rep_Pending', 'Rep_Purchasing', 'Rep_Completed'],
    dateField: 'report_date', titleField: 'item_name', subField: 'customer_name', detailField: 'problem', personField: 'customer_name',
    searchFields: ['id', 'item_name', 'customer_name', 'project', 'serial', 'problem', 'phone'],
    userEditable: ['problem'],
    fields: [
      { name: 'report_date', label: 'วันที่แจ้ง', type: 'date', auto: true },
      { name: 'customer_name', label: 'ชื่อผู้แจ้ง', required: true, prefill: 'full_name' },
      { name: 'phone', label: 'เบอร์โทรศัพท์', type: 'tel', required: true },
      { name: 'item_name', label: 'ชื่อสินค้า/อุปกรณ์', required: true },
      { name: 'category', label: 'หมวดหมู่ประเภท', type: 'category', required: true },
      { name: 'project', label: 'โครงการ', required: true },
      { name: 'serial', label: 'Serial Number' },
      { name: 'problem', label: 'อาการเสีย', type: 'textarea', required: true, full: true },
    ],
  },
  claims: {
    key: 'claims', table: 'claims', label: 'เคลมสินค้า', title: 'ระบบเคลมสินค้า', formTitle: 'แบบฟอร์มส่งเคลมสินค้า',
    icon: ShieldCheck, accent: 'purple', initial: 'Clm_Pending',
    statuses: ['Clm_Pending', 'Clm_Reviewing', 'Clm_Approved', 'Clm_Rejected'],
    dateField: 'report_date', titleField: 'item_name', subField: 'customer_name', detailField: 'reason', personField: 'customer_name',
    searchFields: ['id', 'item_name', 'customer_name', 'project', 'vendor', 'serial', 'reason'],
    userEditable: ['reason', 'vendor'],
    fields: [
      { name: 'report_date', label: 'วันที่แจ้ง', type: 'date', auto: true },
      { name: 'customer_name', label: 'ชื่อผู้แจ้ง', required: true, prefill: 'full_name' },
      { name: 'project', label: 'ชื่อโครงการ', required: true },
      { name: 'vendor', label: 'Vendor (ผู้จำหน่าย)', required: true },
      { name: 'phone', label: 'เบอร์โทรศัพท์', type: 'tel', required: true },
      { name: 'item_name', label: 'ชื่อสินค้าที่เคลม', required: true },
      { name: 'category', label: 'หมวดหมู่ประเภท', type: 'category', required: true },
      { name: 'serial', label: 'Serial Number' },
      { name: 'reason', label: 'เหตุผลที่เคลม', type: 'textarea', required: true, full: true },
    ],
  },
  borrows: {
    key: 'borrows', table: 'borrows', label: 'ยืม-คืนอุปกรณ์', title: 'ระบบยืม-คืน', formTitle: 'แบบฟอร์มขอยืมอุปกรณ์',
    icon: Handshake, accent: 'indigo', initial: 'Brw_Pending',
    statuses: ['Brw_Pending', 'Brw_Reviewing', 'Brw_Borrowed', 'Brw_Returned'],
    dateField: 'borrow_date', titleField: 'borrow_item', subField: 'borrower_name', detailField: 'reason', personField: 'borrower_name',
    searchFields: ['id', 'borrow_item', 'item_model', 'borrower_name', 'department', 'reason', 'phone'],
    userEditable: ['reason', 'return_date'],
    fields: [
      { name: 'borrower_name', label: 'ชื่อผู้ยืม', required: true, prefill: 'full_name' },
      { name: 'department', label: 'หน่วยงาน', required: true },
      { name: 'borrow_item', label: 'สิ่งที่ต้องการยืม', required: true },
      { name: 'item_model', label: 'รุ่น/ประเภท', required: true },
      { name: 'category', label: 'หมวดหมู่ประเภท', type: 'category', required: true },
      { name: 'phone', label: 'เบอร์โทรติดต่อ', type: 'tel', required: true },
      { name: 'borrow_date', label: 'วันที่ยืม', type: 'date', required: true, defaultValue: today },
      { name: 'return_date', label: 'วันที่คืน', type: 'date', required: true },
      { name: 'reason', label: 'เหตุผล', type: 'textarea', required: true, full: true },
    ],
  },
  installations: {
    key: 'installations', table: 'installations', label: 'งานติดตั้ง', title: 'ระบบงานติดตั้ง', formTitle: 'แบบฟอร์มแจ้งงานติดตั้ง',
    icon: Hammer, accent: 'teal', initial: 'Inst_Pending',
    statuses: ['Inst_Pending', 'Inst_InProgress', 'Inst_Completed'],
    dateField: 'install_date', titleField: 'project', subField: 'customer_name', detailField: 'details', personField: 'customer_name',
    searchFields: ['id', 'project', 'customer_name', 'location', 'details', 'phone'],
    userEditable: ['details'],
    fields: [
      { name: 'customer_name', label: 'ชื่อผู้แจ้ง', required: true, prefill: 'full_name' },
      { name: 'phone', label: 'เบอร์ติดต่อลูกค้า', type: 'tel', required: true },
      { name: 'project', label: 'โครงการ', required: true },
      { name: 'location', label: 'สถานที่ติดตั้ง', required: true },
      { name: 'install_date', label: 'วันที่', type: 'date', required: true, defaultValue: today },
      { name: 'install_time', label: 'เวลา', type: 'time', required: true, defaultValue: nowTime },
      { name: 'details', label: 'รายละเอียดงานติดตั้ง', type: 'textarea', required: true, full: true },
    ],
  },
  inventory: {
    key: 'inventory', table: 'inventory', label: 'คลังสินค้า', title: 'คลังสินค้า', formTitle: 'เพิ่มสินค้าเข้าคลัง',
    icon: Package, accent: 'blue', initial: 'Inv_Available',
    statuses: ['Inv_Available', 'Inv_Pending', 'Inv_Broken'],
    dateField: 'item_date', titleField: 'name', subField: 'project', detailField: 'notes', personField: 'project',
    searchFields: ['id', 'name', 'project', 'serial', 'notes'],
    userEditable: ['notes', 'price'],
    fields: [
      { name: 'item_date', label: 'วันที่ทำรายการ', type: 'date', required: true, defaultValue: today },
      { name: 'project', label: 'ชื่อโครงการ', required: true },
      { name: 'name', label: 'ชื่อสินค้า', required: true },
      { name: 'category', label: 'หมวดหมู่ประเภท', type: 'category', required: true },
      { name: 'serial', label: 'Serial Number' },
      { name: 'price', label: 'ราคา (บาท)', type: 'number' },
      { name: 'notes', label: 'รายละเอียด', type: 'textarea', full: true },
    ],
  },
  cctv: {
    key: 'cctv', table: 'cctv_cameras', label: 'กล้อง CCTV', title: 'ระบบจัดการกล้อง CCTV', formTitle: 'ลงทะเบียนกล้องใหม่',
    icon: Video, accent: 'blue', initial: null, adminOnlyCreate: true, chooseStatusOnCreate: true, showStats: true,
    statuses: ['normal', 'abnormal', 'stream', 'external'],
    dateField: null, titleField: 'name', subField: null, detailField: null, personField: null,
    searchFields: ['id', 'name'],
    userEditable: [],
    fields: [
      { name: 'name', label: 'สถานที่ / จุดติดตั้ง', required: true, full: true, geocode: true },
      { name: 'lat', label: 'Latitude', type: 'number', required: true, step: 'any' },
      { name: 'lng', label: 'Longitude', type: 'number', required: true, step: 'any' },
      { name: 'stream_url', label: 'ลิงก์วิดีโอสตรีม / YouTube Live (https เท่านั้น)', type: 'url', full: true },
    ],
  },
};

export const TICKET_MODULES = ['repairs', 'installations', 'claims', 'borrows'];
export const ALL_MODULE_KEYS = ['repairs', 'claims', 'borrows', 'installations', 'inventory'];
export const PERMISSION_OPTIONS = ALL_MODULE_KEYS.map((k) => ({ id: k, label: MODULES[k].label }));

export function moduleFromId(id) {
  const p = String(id || '').split('-')[0].toUpperCase();
  return { REP: 'repairs', CLM: 'claims', BRW: 'borrows', INS: 'installations', INV: 'inventory', CAM: 'cctv' }[p] || null;
}
