# คู่มือติดตั้งและดูแลระบบ CAMCARE

[← กลับไปหน้า README](../README.md)

## ขั้นตอนติดตั้ง (ทำครั้งเดียว)

### 1. สร้างโปรเจกต์ Supabase
1. สมัคร / เข้า https://supabase.com แล้วกด **New project** (แนะนำ Region: Singapore)
2. เปิด **Project Settings → API** แล้วจดค่าต่อไปนี้ไว้
   - `Project URL` เช่น `https://abcd1234.supabase.co`
   - `anon` / `publishable` key ใช้กับหน้าเว็บ
   - `service_role` / `secret` key **ห้ามใส่ในหน้าเว็บเด็ดขาด** ใช้เฉพาะกับสคริปต์ในข้อ 5 และ 7

### 2. สร้างฐานข้อมูล
เลือกวิธีใดวิธีหนึ่ง
- **SQL Editor:** เปิด `supabase/migrations/20261216000000_camcare_init.sql` แล้ววางทั้งไฟล์ใน **SQL Editor → Run**
- **Supabase CLI:** `supabase link --project-ref <ref>` แล้วตามด้วย `supabase db push --remote`

### 3. ตั้งค่า Authentication (สำคัญ)
ไปที่ **Authentication → Sign In / Providers → Email**
- ✅ เปิด Email provider
- ❌ **ปิด "Confirm email"** เพราะระบบใช้ Username ไม่ได้ส่งอีเมลยืนยัน
- ตั้ง **Minimum password length = 8**
- ถ้าใช้แพ็กเกจ Pro ขึ้นไป ให้เปิด **Leaked password protection** ด้วย

ไปที่ **Authentication → URL Configuration** แล้วตั้ง `Site URL` เป็นโดเมนของระบบ เช่น `https://camcare.example.com`

### 4. Deploy Edge Function (ใช้เพิ่ม/ลบผู้ใช้ และรีเซ็ตรหัสผ่าน)
```bash
npm i -g supabase            # หรือ brew install supabase/tap/supabase
supabase login
supabase link --project-ref <ref>
supabase secrets set ALLOWED_ORIGIN=https://camcare.example.com AUTH_EMAIL_DOMAIN=users.camcare.internal
supabase functions deploy admin-users
```
> ถ้าใช้หลายโดเมน ให้คั่นด้วยจุลภาค เช่น `ALLOWED_ORIGIN=https://a.com,http://localhost:8080`
> หาก deploy แล้วเรียกใช้ไม่ได้เพราะเรื่อง JWT verification ให้ deploy ด้วย `--no-verify-jwt` ได้ เพราะตัวฟังก์ชันตรวจ token และสิทธิ์ผู้ดูแลระบบเองอยู่แล้ว

### 5. สร้างบัญชี Super Admin คนแรก
```bash
cd scripts
cp .env.example .env          # ใส่ SUPABASE_URL และ SUPABASE_SERVICE_ROLE_KEY
npm install
npm run create-superadmin -- --username superadmin --name "ผู้ดูแลระบบสูงสุด"
# ระบบจะถามรหัสผ่าน (อย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข)
```

### 6. รันเว็บด้วย Docker Compose
```bash
cp .env.example .env          # ใส่ SUPABASE_URL และ SUPABASE_ANON_KEY
docker compose up -d --build
```
เปิด `http://<server>:8080`

**กรณีต้องการ HTTPS อัตโนมัติ (Let's Encrypt)**
1. ชี้ DNS ของโดเมนมาที่เซิร์ฟเวอร์ และเปิดพอร์ต 80/443
2. ใส่ `DOMAIN=camcare.example.com` ใน `.env`
3. รัน
```bash
docker compose --profile https up -d --build
```

> สำหรับ production ต้องใช้งานผ่าน HTTPS เสมอ จะใช้ Caddy ด้านบน หรือ reverse proxy เดิมขององค์กรก็ได้

### 7. ย้ายข้อมูลเก่าจาก Google Sheets (ถ้ามี)
1. เปิด Google Sheet เดิม แล้วเลือก **File → Download → Microsoft Excel (.xlsx)**
2. รันคำสั่ง
```bash
cd scripts
npm run migrate -- ./camcare.xlsx --dry-run   # ตรวจรายงานก่อน ยังไม่เขียนข้อมูล
npm run migrate -- ./camcare.xlsx             # ย้ายจริง (รันซ้ำได้ ไม่สร้างข้อมูลซ้ำ)
```
- **ผู้ใช้ทุกคนจะได้รหัสผ่านชั่วคราวใหม่**
  - รหัสผ่านชั่วคราวถูกบันทึกในไฟล์ `migration-credentials-*.csv`
  - แจกให้ผู้ใช้อย่างปลอดภัย แล้ว **ลบไฟล์ทิ้ง**
  - ผู้ใช้ต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก
- Username ใหม่ต้องเป็น a-z, 0-9, `. _ -` หรือเป็นอีเมล ตัวพิมพ์ใหญ่จะถูกแปลงเป็นตัวเล็กอัตโนมัติ
  - Username ที่เป็นภาษาไทยจะถูกข้ามและแสดงในรายงาน
- ไฟล์แนบจาก Google Drive จะถูกดาวน์โหลดมาเก็บใน Supabase Storage
  - ไฟล์ใน Drive ต้องยังแชร์แบบ "ทุกคนที่มีลิงก์" อยู่
  - ใช้ `--skip-files` ถ้าไม่ต้องการย้ายไฟล์
- ประวัติการแจ้งเตือนเก่าจะไม่ถูกย้าย

---

## การพัฒนาบนเครื่อง (Development)
```bash
cd frontend
cp .env.example .env.local     # ใส่ VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
npm install
npm run dev                    # http://localhost:5173
```
อย่าลืมเพิ่ม `http://localhost:5173` ใน secret `ALLOWED_ORIGIN` ของ Edge Function ด้วย

---

## ข้อมูลสมมติสำหรับเว็บเดโม
ใช้กับ **โปรเจกต์ Supabase ที่แยกไว้สำหรับเดโมเท่านั้น** ห้ามใช้กับระบบจริง เพราะสคริปต์จะสร้างบัญชีทดลองที่แชร์รหัสผ่านกัน

```bash
npx supabase login
npx supabase projects create camcare-demo --org-id <org-id> --region ap-southeast-1   # รอประมาณ 2 นาทีให้โปรเจกต์พร้อม
cd scripts
npm install
npm run setup-demo -- --ref <รหัสโปรเจกต์เดโม>
```
คำสั่งสุดท้ายสร้างตาราง ใส่ข้อมูลสมมติ ทดสอบล็อกอิน และ build เว็บไว้ที่ `frontend/dist-demo` จากนั้นลากโฟลเดอร์นี้ไปวางที่ https://app.netlify.com/drop

key และรหัสผ่านบัญชีทดลองเก็บใน `scripts/.env.demo` ซึ่งไม่ขึ้น git รันเฉพาะการใส่ข้อมูลใหม่ได้ด้วย `npm run seed-demo -- --confirm-ref <รหัสโปรเจกต์เดโม>`

ได้บัญชี `demo.user` (ลูกค้า) และ `demo.staff` (พนักงาน) สคริปต์ไม่สร้างบัญชีผู้ดูแลระบบ และจะหยุดเองถ้าพบงานที่ไม่ใช่ข้อมูลเดโมในฐานข้อมูล

---

## ข้อควรรู้
- `service_role` key ใช้ได้เฉพาะในสคริปต์บนเครื่องที่ไว้ใจได้ และใน Edge Function เท่านั้น
- ระบบแปลง Username เป็นอีเมลภายใน `username@AUTH_EMAIL_DOMAIN` เพราะ Supabase Auth ต้องการอีเมล
  - ค่านี้ต้องตรงกันทั้งใน `.env` และใน secret ของ Edge Function
  - **ตั้งครั้งเดียวแล้วอย่าเปลี่ยน** ไม่อย่างนั้นผู้ใช้เดิมจะล็อกอินไม่ได้
  - ถ้า Supabase ปฏิเสธโดเมนนี้ ให้เปลี่ยนเป็นโดเมนย่อยขององค์กรที่ไม่ได้ใช้รับอีเมล เช่น `users.yourcompany.co.th`
- **การสำรองข้อมูล:** แพ็กเกจ Pro ขึ้นไปมี Daily Backup และเปิด Point-in-Time Recovery ได้ ส่วนแพ็กเกจฟรีควรใช้ `supabase db dump` เป็นประจำ

---

## การดูแลรักษา
- **อัปเดตเว็บ:** `git pull` แล้วรัน `docker compose up -d --build`
- **ดู log:** `docker compose logs -f web`
- **แก้ฐานข้อมูล:** สร้างไฟล์ migration ใหม่ใน `supabase/migrations/` แล้วรัน `supabase db push --remote` (อย่าแก้ไฟล์เดิมที่รันไปแล้ว)
- **ตรวจความปลอดภัย:** ใช้ **Advisors → Security Advisor** ใน Supabase Dashboard
  - คำเตือนเรื่อง view `cctv_public` เป็นสิ่งที่ตั้งใจไว้ เพราะ view นี้เปิดให้หน้าแผนที่สาธารณะเห็นเฉพาะชื่อ พิกัด และสถานะกล้อง

## ทดสอบกฎความปลอดภัยของฐานข้อมูล (ไม่บังคับ)
`supabase/tests/` มีชุดทดสอบ RLS และ trigger 24 กรณี ใช้กับ PostgreSQL 15 ขึ้นไปบนเครื่อง **ห้ามรันกับฐานข้อมูลจริง**
```bash
createdb camcare_test
psql -d camcare_test -f supabase/tests/00_local_supabase_stubs.sql
psql -d camcare_test -f supabase/migrations/20261216000000_camcare_init.sql
psql -d camcare_test -f supabase/tests/10_security_tests.sql   # ทุกแถว pass ต้องเป็น t
```
