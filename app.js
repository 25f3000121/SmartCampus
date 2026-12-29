/* SmartCampus Web Conversion
   Converted from the supplied Java Swing + SQLite project.
   Production mode: static browser UI + Supabase Edge Function + Postgres.
   Demo mode: localStorage only, so the website can be opened immediately.
*/

const CONFIG = window.SMARTCAMPUS_CONFIG || {};
const REAL_MODE = Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_PUBLISHABLE_KEY && window.supabase);
const sb = REAL_MODE ? window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_PUBLISHABLE_KEY) : null;
const sessionKey = "smartcampus.session.v4";
const DEMO_DB_KEY = "smartcampus.demo.db.v4";

const state = {
  view: "login",
  loginMode: null,
  rolePickerOpen: false,
  pendingOtp: null,
  pendingSetup: null,
  userEmail: "",
  unreadCount: 0,
  theme: localStorage.getItem("smartcampus.theme") || "system",
  customers: [],
  organizations: [],
  user: null,
  customer: null,
  organization: null,
  selectedSuperCustomerId: null,
  pendingSuperLogin: null,
  data: null
};

const DEMO = {
  customers: [{ id: 1, code: "CUST1", name: "Demo Customer", status: "ACTIVE" }],
  organizations: [{ id: 1, customer_id: 1, code: "ABC001", name: "ABC College", status: "ACTIVE", created_at: "2026-01-01 10:00:00" }],
  users: [
    { id: 1, customer_id: 1, organization_id: 1, username: "student1", password: "1234", full_name: "Kishore", role: "STUDENT", status: "ACTIVE", must_change_password: true },
    { id: 2, customer_id: 1, organization_id: 1, username: "student2", password: "1234", full_name: "Rahul", role: "STUDENT", status: "ACTIVE", must_change_password: true },
    { id: 3, customer_id: 1, organization_id: 1, username: "student3", password: "1234", full_name: "Priya", role: "STUDENT", status: "ACTIVE", must_change_password: true },
    { id: 4, customer_id: 1, organization_id: 1, username: "admin", password: "admin123", full_name: "College Admin", role: "ORG_ADMIN", status: "ACTIVE", must_change_password: false },
    { id: 5, customer_id: 1, organization_id: null, username: "superadmin", password: "Admin@123", full_name: "Super Administrator", role: "SUPER_ADMIN", status: "ACTIVE", must_change_password: false }
  ],
  complaints: [],
  services: [],
  requests: [],
  notices: [{ id: 1, customer_id: 1, organization_id: 1, title: "Welcome to Smart Campus", body: "Digital notices, requests, messages and support are now available here.", audience: "ALL", posted_by: 4, posted_at: "2026-01-02 09:00:00" }],
  messages: [],
  feedback: [],
  faqs: [
    { id: 1, question: "How do I track an application?", answer: "Open My Applications from your dashboard to view the latest status." },
    { id: 2, question: "How do I contact the college office?", answer: "Use Student-Admin Messages to send a message to your organization admin." },
    { id: 3, question: "What happens when a complaint is unresolved?", answer: "You can request escalation after the configured waiting period." }
  ],
  notifications: [],
  audits: [],
  next: { users: 6, complaints: 1, services: 1, requests: 1, notices: 2, messages: 1, feedback: 1, notifications: 1, orgs: 2, customers: 2 }
};

function cloneDemo() { return JSON.parse(JSON.stringify(DEMO)); }
function getDemo() {
  const raw = localStorage.getItem(DEMO_DB_KEY);
  if (raw) return JSON.parse(raw);
  const db = cloneDemo(); localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db)); return db;
}
function saveDemo(db) { localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db)); }
function token() { try { const raw = JSON.parse(sessionStorage.getItem(sessionKey) || "null"); return raw?.token || ""; } catch { return ""; } }
function setSession(payload) {
  sessionStorage.setItem(sessionKey, JSON.stringify(payload));
  state.user = payload.user; state.customer = payload.customer || null; state.organization = payload.organization || null; state.userEmail = payload.identity?.email || payload.user?.email || state.userEmail || "";
}
function clearSession() {
  sessionStorage.removeItem(sessionKey);
  state.user = null; state.customer = null; state.organization = null; state.data = null; state.userEmail = ""; state.unreadCount = 0;
}
function readSession() {
  const raw = sessionStorage.getItem(sessionKey);
  if (!raw) return false;
  try { const p = JSON.parse(raw); state.user = p.user; state.customer = p.customer; state.organization = p.organization; return true; } catch { return false; }
}
function today() { return new Date().toISOString().slice(0, 10); }
function now() { return new Date().toISOString().replace("T", " ").slice(0, 19); }
function esc(v) { return String(v ?? "").replace(/[&<>'"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c])); }
function status(v) { return `<span class="status ${esc(v)}">${esc(v)}</span>`; }
function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2600); }
function modal(html) { const d = document.getElementById("modal"); document.getElementById("modalContent").innerHTML = html; d.showModal(); }
function closeModal() { document.getElementById("modal").close(); }
function formValue(id) { return document.getElementById(id)?.value.trim() || ""; }
function htmlButton(text, action, cls="btn-secondary", extra="") { return `<button type="button" class="btn ${cls}" data-action="${action}" ${extra}>${esc(text)}</button>`; }

async function call(action, payload = {}) {
  if (!REAL_MODE) return demoCall(action, payload);
  const headers = { "Content-Type": "application/json", apikey: CONFIG.SUPABASE_PUBLISHABLE_KEY };
  const authState = sb ? await sb.auth.getSession() : null;
  const accessToken = authState && authState.data && authState.data.session ? authState.data.session.access_token : null;
  if (accessToken) headers.Authorization = "Bearer " + accessToken;
  const session = token();
  if (session) headers["x-smartcampus-session"] = session;
  const res = await fetch(`${CONFIG.SUPABASE_URL.replace(/\/$/, "")}/functions/v1/smartcampus-api`, {
    method: "POST", headers, body: JSON.stringify({ action, ...payload })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

function makeDemoSession(user, customer, organization) {
  const t = "demo-" + Math.random().toString(36).slice(2) + Date.now();
  sessionStorage.setItem(sessionKey, JSON.stringify({ token: t, user, customer, organization }));
  return { token: t, user, customer, organization };
}
function demoAuthUser(user) {
  return { id:user.id, customer_id:user.customer_id, organization_id:user.organization_id, username:user.username, full_name:user.full_name, role:user.role, status:user.status, must_change_password:Boolean(user.must_change_password) };
}
function audit(db, userId, customerId, orgId, action, details) { db.audits.push({ id: db.audits.length+1, user_id:userId, customer_id:customerId, organization_id:orgId, action, details, timestamp:now() }); }
function assertDemoSession(db) {
  const raw = sessionStorage.getItem(sessionKey); if (!raw) throw new Error("Please log in first.");
  const p = JSON.parse(raw); const user = db.users.find(u => u.id === p.user.id);
  if (!user || user.status !== "ACTIVE") throw new Error("Your session is no longer active.");
  return { raw:p, user };
}
function orgForUser(db, user) { return db.organizations.find(o => o.id === user.organization_id); }

async function demoCall(action, p) {
  const db = getDemo();
  if (action === "setup_status") return { has_super_admin: db.users.some(u => u.role === "SUPER_ADMIN"), customers_count: db.customers.length };
  if (action === "list_customers") return { customers: db.customers.filter(c => c.status === "ACTIVE") };
  if (action === "list_organizations") return { organizations: db.organizations.filter(o => o.customer_id === Number(p.customer_id) && o.status === "ACTIVE") };
  if (action === "setup_first_customer") {
    // Demo Mode intentionally allows creating additional test customers/Super Admins
    // so the cloud onboarding flow can be tested without a real Supabase project.
    const customerCode = String(p.customer_code || "").trim().toUpperCase();
    const customerName = String(p.customer_name || "").trim();
    const username = String(p.username || "").trim();
    if (db.customers.some(c => c.code.toLowerCase() === customerCode.toLowerCase())) throw new Error("That customer code is already in use in Demo Mode.");
    if (db.users.some(u => u.role === "SUPER_ADMIN" && u.username.toLowerCase() === username.toLowerCase())) throw new Error("That Super Admin username is already in use in Demo Mode.");
    const cid = db.next.customers++;
    const customer = { id:cid, code:customerCode, name:customerName, status:"ACTIVE" };
    db.customers.push(customer);
    db.users.push({ id:db.next.users++, customer_id:cid, organization_id:null, username, password:p.password, full_name:p.full_name, role:"SUPER_ADMIN", status:"ACTIVE", must_change_password:false });
    saveDemo(db);
    return { success:true, customer:{...customer}, customer_id:cid, customer_code:customerCode, username };
  }
  if (action === "login_org") {
    const org = db.organizations.find(o => o.id === Number(p.organization_id) && o.status === "ACTIVE");
    if (!org) throw new Error("This organization is not active.");
    const u = db.users.find(x => x.organization_id === org.id && x.username === p.username && ["STUDENT","ORG_ADMIN"].includes(x.role));
    if (!u || u.password !== p.password || u.status !== "ACTIVE") { audit(db,null,org.customer_id,org.id,"LOGIN_FAILED",`username=${p.username}`); saveDemo(db); throw new Error("Invalid username or password."); }
    const customer = db.customers.find(c => c.id === org.customer_id); const s = makeDemoSession(demoAuthUser(u), customer, org); audit(db,u.id,u.customer_id,org.id,"LOGIN_SUCCESS",`role=${u.role}`); saveDemo(db); return s;
  }
  if (action === "login_super") {
    const customerId = Number(p.customer_id);
    const username = String(p.username || "").trim();
    const password = String(p.password || "");
    const u = db.users.find(x => x.role === "SUPER_ADMIN" && x.customer_id === customerId && String(x.username).trim().toLowerCase() === username.toLowerCase());
    if (!u || u.password !== password || u.status !== "ACTIVE") {
      throw new Error(`Access denied. Check Customer ID ${customerId}, username "${username}", and password.`);
    }
    const customer = db.customers.find(c => c.id === u.customer_id);
    if (!customer) throw new Error("The selected Customer ID no longer exists.");
    const s = makeDemoSession(demoAuthUser(u), customer, null);
    audit(db,u.id,u.customer_id,null,"SUPER_ADMIN_LOGIN_SUCCESS",null);
    saveDemo(db);
    return s;
  }
  if (action === "register_student") {
    const org = db.organizations.find(o => o.id === Number(p.organization_id) && o.status === "ACTIVE"); if (!org) throw new Error("That organization is not available.");
    if (db.users.some(u => u.organization_id === org.id && u.username.toLowerCase() === p.username.toLowerCase())) throw new Error("That username is already taken in this organization.");
    const u = { id:db.next.users++, customer_id:org.customer_id, organization_id:org.id, username:p.username, password:p.password, full_name:p.full_name, role:"STUDENT", status:"ACTIVE", must_change_password:false };
    db.users.push(u); saveDemo(db); return { success:true };
  }
  if (action === "get_me") { const s=assertDemoSession(db); const org=orgForUser(db,s.user); return { user:demoAuthUser(s.user), customer:db.customers.find(c=>c.id===s.user.customer_id), organization:org || null }; }
  if (action === "logout") { sessionStorage.removeItem(sessionKey); return {success:true}; }
  const s = assertDemoSession(db), u = s.user; const org = orgForUser(db,u); const sameOrg = (id) => u.role === "SUPER_ADMIN" ? db.organizations.find(o=>o.id===id && o.customer_id===u.customer_id) : (u.organization_id===id ? org : null);
  if (action === "change_password") { if (u.password !== p.current_password) throw new Error("Current password is incorrect."); if (p.new_password.length<6) throw new Error("Password must be at least 6 characters."); u.password=p.new_password; u.must_change_password=false; audit(db,u.id,u.customer_id,u.id===null?null:u.organization_id,"PASSWORD_CHANGED",null); saveDemo(db); return {success:true}; }
  if (action === "list_notices") return { notices: db.notices.filter(n => n.organization_id === (u.organization_id || p.organization_id) && (n.audience === "ALL" || n.audience === u.role)).sort((a,b) => String(b.posted_at).localeCompare(String(a.posted_at))) };
  if (action === "list_faqs") return { faqs: db.faqs };
  if (action === "student_notifications") return { notifications: db.notifications.filter(n => n.user_id === u.id).sort((a,b) => String(b.created_at).localeCompare(String(a.created_at))) };
  if (action === "student_escalate_complaint") { const c=db.complaints.find(x=>x.id===Number(p.complaint_id)&&x.student_user_id===u.id&&x.organization_id===org?.id); if(!c) throw new Error("Complaint not found."); if(c.status === "Resolved") throw new Error("Resolved complaints cannot be escalated."); c.escalated=true; c.escalated_at=now(); db.notifications.push({id:db.next.notifications++,user_id:u.id,title:"Complaint escalated",body:`Complaint #${c.id} has been escalated to the organization admin.`,read:false,created_at:now()}); db.users.filter(x=>x.organization_id===org?.id&&x.role==="ORG_ADMIN").forEach(a=>db.notifications.push({id:db.next.notifications++,user_id:a.id,title:"Complaint escalation",body:`Complaint #${c.id} needs attention.`,read:false,created_at:now()})); saveDemo(db); return {success:true}; }
  if (action === "mark_notification_read") { const n=db.notifications.find(x=>x.id===Number(p.notification_id)&&x.user_id===u.id); if(n)n.read=true; saveDemo(db); return {success:true}; }
  if (action === "student_send_message") { const row={id:db.next.messages++,customer_id:u.customer_id,organization_id:org?.id,from_user_id:u.id,from_name:u.full_name,to_role:"ORG_ADMIN",subject:p.subject,body:p.body,status:"Unread",created_at:now()}; db.messages.unshift(row); db.users.filter(x=>x.organization_id===org?.id&&x.role==="ORG_ADMIN").forEach(a=>db.notifications.push({id:db.next.notifications++,user_id:a.id,title:"New student message",body:row.subject,read:false,created_at:now()})); saveDemo(db); return {id:row.id}; }
  if (action === "student_list_messages") return { messages: db.messages.filter(m=>m.organization_id===org?.id && (m.from_user_id===u.id || u.role==="ORG_ADMIN")) };
  if (action === "student_submit_feedback") { const row={id:db.next.feedback++,customer_id:u.customer_id,organization_id:org?.id,user_id:u.id,student_name:u.full_name,rating:Number(p.rating),message:p.message,status:"New",created_at:now()}; db.feedback.unshift(row); saveDemo(db); return {id:row.id}; }
  if (u.role === "STUDENT") {
    if (!org) throw new Error("Organization not found.");
    if (action === "student_create_request") { const row={id:db.next.requests++,customer_id:u.customer_id,organization_id:org.id,student_user_id:u.id,student_name:u.full_name,request_type:p.request_type,department:p.department||"Office",subject:p.subject||p.request_type,details:p.details,attachment_name:p.attachment_name||"",status:"Pending",submitted_at:today(),escalated:false}; db.requests.unshift(row); db.notifications.push({id:db.next.notifications++,user_id:u.id,title:"Application submitted",body:`${row.request_type} application #${row.id} was submitted.`,read:false,created_at:now()}); db.users.filter(x=>x.organization_id===org.id&&x.role==="ORG_ADMIN").forEach(a=>db.notifications.push({id:db.next.notifications++,user_id:a.id,title:"New application",body:`${row.request_type} from ${u.full_name}`,read:false,created_at:now()})); saveDemo(db); return {id:row.id}; }
    if (action === "student_list_requests") return { requests: db.requests.filter(r=>r.organization_id===org.id&&r.student_user_id===u.id) };

    if (action === "student_create_complaint") { let priority=p.priority; if (["Electricity","Water"].includes(p.category)) priority="High"; const row={id:db.next.complaints++,customer_id:u.customer_id,organization_id:org.id,student_user_id:u.id,student_name:u.full_name,category:p.category,description:p.description,priority,status:"Pending",complaint_date:today()}; db.complaints.unshift(row); audit(db,u.id,u.customer_id,org.id,"COMPLAINT_CREATED",`id=${row.id} category=${p.category}`); saveDemo(db); return {id:row.id}; }
    if (action === "student_list_complaints") return { complaints:db.complaints.filter(c=>c.organization_id===org.id&&c.student_user_id===u.id).map(x=>({...x})) };
    if (action === "student_create_service") { const row={id:db.next.services++,customer_id:u.customer_id,organization_id:org.id,student_user_id:u.id,student_name:u.full_name,service:p.service,description:p.description,status:"Pending",request_date:today()}; db.services.unshift(row); audit(db,u.id,u.customer_id,org.id,"SERVICE_REQUEST_CREATED",`id=${row.id}`); saveDemo(db); return {id:row.id}; }
    if (action === "student_list_services") return { requests:db.services.filter(r=>r.organization_id===org.id&&r.student_user_id===u.id).map(x=>({...x})) };
  }
  if (u.role === "ORG_ADMIN") {
    if (!org) throw new Error("Organization not found.");
    if (action === "org_requests") return { requests: db.requests.filter(r=>r.organization_id===org.id) };
    if (action === "org_set_request_status") { const r=db.requests.find(x=>x.id===Number(p.request_id)&&x.organization_id===org.id); if(!r) throw new Error("Application not found."); r.status=p.status; r.department=p.department||r.department; db.notifications.push({id:db.next.notifications++,user_id:r.student_user_id,title:"Application updated",body:`Application #${r.id} is now ${r.status}.`,read:false,created_at:now()}); saveDemo(db); return {success:true}; }
    if (action === "org_route_request") { const r=db.requests.find(x=>x.id===Number(p.request_id)&&x.organization_id===org.id); if(!r) throw new Error("Application not found."); r.department=p.department; r.status="Routed"; saveDemo(db); return {success:true}; }
    if (action === "org_create_notice") { const row={id:db.next.notices++,customer_id:u.customer_id,organization_id:org.id,title:p.title,body:p.body,audience:p.audience||"ALL",posted_by:u.id,posted_at:now()}; db.notices.unshift(row); saveDemo(db); return {id:row.id}; }
    if (action === "org_messages") return { messages: db.messages.filter(m=>m.organization_id===org.id) };
    if (action === "org_send_message") { const student=db.users.find(x=>x.id===Number(p.student_user_id)&&x.organization_id===org.id&&x.role==="STUDENT"); if(!student) throw new Error("Student not found."); const row={id:db.next.messages++,customer_id:u.customer_id,organization_id:org.id,from_user_id:u.id,from_name:u.full_name,to_user_id:student.id,to_name:student.full_name,subject:p.subject,body:p.body,status:"Unread",created_at:now()}; db.messages.unshift(row); db.notifications.push({id:db.next.notifications++,user_id:student.id,title:"New admin message",body:row.subject,read:false,created_at:now()}); saveDemo(db); return {id:row.id}; }
    if (action === "org_feedback") return { feedback: db.feedback.filter(f=>f.organization_id===org.id) };

    if (action === "org_students") return { students:db.users.filter(x=>x.organization_id===org.id&&x.role==="STUDENT").sort((a,b)=>a.full_name.localeCompare(b.full_name)).map(demoAuthUser) };
    if (action === "org_set_student_status") { const t=db.users.find(x=>x.id===Number(p.user_id)&&x.organization_id===org.id&&x.role==="STUDENT"); if(!t) throw new Error("Student not found in your organization."); t.status=p.status; audit(db,u.id,u.customer_id,org.id,"USER_STATUS_CHANGED",`userId=${t.id} status=${p.status}`); saveDemo(db); return {success:true}; }
    if (action === "org_complaints") return { complaints:db.complaints.filter(c=>c.organization_id===org.id) };
    if (action === "org_set_complaint_status") { const c=db.complaints.find(x=>x.id===Number(p.complaint_id)&&x.organization_id===org.id); if(!c) throw new Error("Complaint not found in your organization."); c.status=p.status; audit(db,u.id,u.customer_id,org.id,"COMPLAINT_STATUS_CHANGED",`id=${c.id} status=${p.status}`); saveDemo(db); return {success:true}; }
    if (action === "org_delete_complaint") { const i=db.complaints.findIndex(x=>x.id===Number(p.complaint_id)&&x.organization_id===org.id); if(i<0) throw new Error("Complaint not found in your organization."); const [c]=db.complaints.splice(i,1); audit(db,u.id,u.customer_id,org.id,"COMPLAINT_DELETED",`id=${c.id}`); saveDemo(db); return {success:true}; }
    if (action === "org_services") return { requests:db.services.filter(c=>c.organization_id===org.id) };
    if (action === "org_set_service_status") { const r=db.services.find(x=>x.id===Number(p.request_id)&&x.organization_id===org.id); if(!r) throw new Error("Service request not found in your organization."); r.status=p.status; audit(db,u.id,u.customer_id,org.id,"SERVICE_STATUS_CHANGED",`id=${r.id} status=${p.status}`); saveDemo(db); return {success:true}; }
    if (action === "org_delete_service") { const i=db.services.findIndex(x=>x.id===Number(p.request_id)&&x.organization_id===org.id); if(i<0) throw new Error("Service request not found in your organization."); const [r]=db.services.splice(i,1); audit(db,u.id,u.customer_id,org.id,"SERVICE_REQUEST_DELETED",`id=${r.id}`); saveDemo(db); return {success:true}; }
    if (action === "org_summary") { const cs=db.complaints.filter(c=>c.organization_id===org.id); const m={}; cs.forEach(c=>{ (m[c.category]??=(new Set())).add(c.student_name); }); return {summary:Object.entries(m).map(([category,set])=>({category,total_complaints:[...cs].filter(c=>c.category===category).length,students_who_reported:[...set]}))}; }
  }
  if (u.role === "SUPER_ADMIN") {
    if (action === "super_organizations") return { organizations:db.organizations.filter(o=>o.customer_id===u.customer_id).sort((a,b)=>a.name.localeCompare(b.name)) };
    if (action === "super_create_organization") { if(!p.code||!p.name) throw new Error("All fields are required."); if(db.organizations.some(o=>o.customer_id===u.customer_id&&o.code.toLowerCase()===p.code.toLowerCase())) throw new Error("That organization code is already in use."); const o={id:db.next.orgs++,customer_id:u.customer_id,code:p.code.toUpperCase(),name:p.name,status:p.status||"ACTIVE",created_at:now()}; db.organizations.push(o); audit(db,u.id,u.customer_id,o.id,"ORGANIZATION_CREATED",`code=${o.code}`); saveDemo(db); return {success:true,id:o.id}; }
    if (action === "super_set_organization_status") { const o=sameOrg(Number(p.organization_id)); if(!o) throw new Error("Organization not found."); o.status=p.status; audit(db,u.id,u.customer_id,o.id,"ORGANIZATION_STATUS_CHANGED",`status=${p.status}`); saveDemo(db); return {success:true}; }
    if (action === "super_org_admins") return { admins:db.users.filter(x=>x.customer_id===u.customer_id&&x.role==="ORG_ADMIN").map(x=>({...demoAuthUser(x),organization_name:db.organizations.find(o=>o.id===x.organization_id)?.name||"?"})) };
    if (action === "super_create_org_admin") { const o=sameOrg(Number(p.organization_id)); if(!o) throw new Error("Organization not found."); if(db.users.some(x=>x.organization_id===o.id&&x.username.toLowerCase()===p.username.toLowerCase())) throw new Error("That username is already taken in this organization."); const a={id:db.next.users++,customer_id:u.customer_id,organization_id:o.id,username:p.username,password:p.temp_password,full_name:p.full_name,role:"ORG_ADMIN",status:"ACTIVE",must_change_password:true}; db.users.push(a); audit(db,u.id,u.customer_id,o.id,"ORG_ADMIN_CREATED",`adminId=${a.id}`); saveDemo(db); return {success:true,id:a.id}; }
    if (action === "super_reset_org_admin_password") { const a=db.users.find(x=>x.id===Number(p.user_id)&&x.customer_id===u.customer_id&&x.role==="ORG_ADMIN"); if(!a) throw new Error("Admin not found."); a.password=p.temp_password; a.must_change_password=true; audit(db,u.id,u.customer_id,a.organization_id,"ORG_ADMIN_PASSWORD_RESET",`adminId=${a.id}`); saveDemo(db); return {success:true}; }
    if (action === "super_set_user_status") { const t=db.users.find(x=>x.id===Number(p.user_id)&&x.customer_id===u.customer_id&&["STUDENT","ORG_ADMIN"].includes(x.role)); if(!t) throw new Error("User not found."); t.status=p.status; audit(db,u.id,u.customer_id,t.organization_id,"USER_STATUS_CHANGED",`userId=${t.id} status=${p.status}`); saveDemo(db); return {success:true}; }
    if (action === "super_students") return { students:db.users.filter(x=>x.customer_id===u.customer_id&&x.role==="STUDENT").map(x=>({...demoAuthUser(x),organization_name:db.organizations.find(o=>o.id===x.organization_id)?.name||"?"})) };
    if (action === "super_complaints") { let rows=db.complaints.filter(c=>c.customer_id===u.customer_id); if(p.organization_id) rows=rows.filter(c=>c.organization_id===Number(p.organization_id)); return {complaints:rows}; }
    if (action === "super_services") { let rows=db.services.filter(r=>r.customer_id===u.customer_id); if(p.organization_id) rows=rows.filter(r=>r.organization_id===Number(p.organization_id)); return {requests:rows}; }
    if (action === "super_statistics") { const orgs=db.organizations.filter(o=>o.customer_id===u.customer_id); return {stats:orgs.map(o=>({organization:o.name,students:db.users.filter(x=>x.customer_id===u.customer_id&&x.organization_id===o.id&&x.role==="STUDENT").length,complaints:db.complaints.filter(x=>x.organization_id===o.id).length,pending:db.complaints.filter(x=>x.organization_id===o.id&&x.status==="Pending").length,resolved:db.complaints.filter(x=>x.organization_id===o.id&&x.status==="Resolved").length,service_requests:db.services.filter(x=>x.organization_id===o.id).length}))}; }
  }
  throw new Error("Unsupported action or insufficient permission.");
}

function applyTheme(){const t=state.theme||"system";document.documentElement.dataset.theme=t==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t;}
function cycleTheme(){const v=["system","light","dark"];state.theme=v[(v.indexOf(state.theme)+1)%v.length];localStorage.setItem("smartcampus.theme",state.theme);applyTheme();toast("Theme: "+state.theme);}
function layout(content,subtitle=""){const u=state.user,role=u?String(u.role).replaceAll("_"," "):"",line=u?'<strong>'+esc(u.full_name)+'</strong> · '+esc(role):"Campus services, connected",bell=u?'<button type="button" class="icon-button notification-bell" data-action="notifications" aria-label="Notifications">♧<span class="unread-count">'+(state.unreadCount||0)+'</span></button>':"";return '<div class="topbar"><div class="container topbar-inner"><div class="brand"><img class="brand-logo" src="SmartCampusLOGO.png" alt="SmartCampus logo"><div class="brand-copy">SmartCampus<small>'+line+'</small></div></div><div class="nav-actions">'+bell+'<button type="button" class="btn btn-ghost theme-toggle" data-action="cycle-theme">◐ '+esc(state.theme)+'</button>'+(u?htmlButton("Logout","logout","btn-secondary"):"")+'</div></div></div>'+content;}
function authView(){const roles=[["student","Student","Student services and applications"],["org","Organization Admin","Manage your organization"],["super","Super Admin","Manage organizations and admins"],["customer","Customer","Customer administration"]],cards=roles.map(r=>'<button type="button" class="role-card" data-action="choose-role:'+r[0]+'"><span class="role-symbol">'+(r[0]==="student"?"♙":r[0]==="org"?"▦":r[0]==="super"?"◈":"⌂")+'</span><strong>'+r[1]+'</strong><small>'+r[2]+'</small><span class="role-arrow">→</span></button>').join(""),picker=state.rolePickerOpen?'<section class="role-section"><div class="section-title"><h2>Choose your portal</h2><button type="button" class="btn btn-ghost" data-action="hide-login-roles">Close</button></div><div class="role-grid">'+cards+'</div></section>':"",faq='<section class="faq-section"><span class="eyebrow">HELP CENTRE</span><h2>Frequently asked questions</h2><div class="faq-grid"><details><summary>How do I sign in?</summary><p>Choose your portal, enter your email and verify the one-time code sent to your inbox.</p></details><details><summary>How can a new student join?</summary><p>Verify your email, enter the organization code or request access with your college portal ID. An administrator must approve the request.</p></details><details><summary>Where can I track applications?</summary><p>After signing in, open Applications to view your submissions and their status.</p></details></div></section>';return layout('<main class="home-page"><section class="home-hero"><div class="home-hero-copy"><img class="hero-logo" src="SmartCampusLOGO.png" alt="SmartCampus"><span class="eyebrow">SMART CAMPUS PLATFORM</span><h1>Campus services,<br><span>made simpler.</span></h1><p>One secure place for student requests, campus support and administration.</p><button type="button" class="btn btn-primary btn-large" data-action="show-login-roles">Login →</button></div><div class="hero-visual"><div class="hero-visual-card"><span class="visual-icon">⌂</span><strong>One connected campus</strong><p>Complaints · Applications · Notices · Services</p></div></div></section>'+picker+(state.loginMode?authCard():"")+faq+'</main>');}
function authCard(){const names={student:"Student",org:"Organization Admin",super:"Super Admin",customer:"Customer"};return '<section class="card auth-card email-auth-card"><div class="auth-head"><span class="eyebrow">SECURE SIGN IN</span><h2>'+esc(names[state.loginMode]||"Login")+' Portal</h2><p>Sign in with your verified email address. No password required.</p></div><div class="auth-body"><form id="emailLoginForm" class="form-grid"><div class="field"><label>Email address</label><input id="loginEmail" type="email" autocomplete="email" placeholder="name@example.com" required></div><button class="btn btn-primary" type="submit">Send one-time code</button>'+(state.loginMode==="student"?'<button type="button" class="btn btn-ghost" data-action="student-register">New Student? Register Here</button>':"")+'<button type="button" class="btn btn-ghost" data-action="hide-login-roles">Back to portals</button></form></div></section>';}
async function render() {
  readSession();
  if (state.user && REAL_MODE) {
    try { const r = await call("get_me"); state.user = r.user; state.customer = r.customer; state.organization = r.organization; const raw = JSON.parse(sessionStorage.getItem(sessionKey)); raw.user = r.user; raw.customer = r.customer; raw.organization = r.organization; sessionStorage.setItem(sessionKey, JSON.stringify(raw)); }
    catch { clearSession(); }
  }
  if (!state.user) { state.view="login"; document.getElementById("app").innerHTML=authView(); applyTheme(); bind(); return; }
  const n=await call("notifications_list").catch(()=>({notifications:[]}));state.unreadCount=(n.notifications||[]).filter(x=>!x.read).length;
  if (state.user.role === "STUDENT") document.getElementById("app").innerHTML = layout(await studentDashboard());
  else if (state.user.role === "ORG_ADMIN") document.getElementById("app").innerHTML = layout(await orgDashboard());
  else document.getElementById("app").innerHTML = layout(await superDashboard());
  applyTheme();bind();
  if (state.user.must_change_password) { setTimeout(()=>toast("Your account has a temporary/demo password. Please change it."), 200); }
}

async function populateAuthSelectors() {
  try {
    const r=await call("list_customers"); state.customers=r.customers||[];
    const c1=document.getElementById("loginCustomer"); const c2=document.getElementById("superCustomer");
    const opts=state.customers.map(c=>`<option value="${c.id}">${esc(c.name)} (${esc(c.code)}) • Customer ID ${esc(c.id)}</option>`).join("");
    if(c1){c1.innerHTML='<option value="">Select customer</option>'+opts;c1.addEventListener('change',()=>loadOrgsInto("loginOrg",c1.value));}
    if(c2){c2.innerHTML='<option value="">Select customer</option>'+opts; const preferred=state.pendingSuperLogin?.customerId != null ? String(state.pendingSuperLogin.customerId) : (state.selectedSuperCustomerId != null ? String(state.selectedSuperCustomerId) : (state.customers[0] ? String(state.customers[0].id) : "")); if(preferred) c2.value=preferred;}
    const su=document.getElementById("superUser"); if(su && state.pendingSuperLogin?.username) su.value=state.pendingSuperLogin.username;
    const sp=document.getElementById("superPass"); if(sp && state.pendingSuperLogin?.password) sp.value=state.pendingSuperLogin.password;
    if(c1 && state.customers[0]) { c1.value=state.customers[0].id; await loadOrgsInto("loginOrg",c1.value); }
  } catch(e) { toast(e.message); }
}
async function loadOrgsInto(selectId, customerId) {
  const s=document.getElementById(selectId); if(!s)return; s.innerHTML='<option value="">Loading...</option>'; if(!customerId){s.innerHTML='<option value="">Select customer first</option>';return;}
  try { const r=await call("list_organizations",{customer_id:Number(customerId)}); state.organizations=r.organizations||[]; s.innerHTML='<option value="">Select organization</option>'+state.organizations.map(o=>`<option value="${o.id}">${esc(o.name)} (${esc(o.code)})</option>`).join(""); } catch(e){s.innerHTML='<option value="">Unable to load</option>';toast(e.message);}
}

async function studentDashboard() {
  const complaints=await call("student_list_complaints").then(r=>r.complaints||[]).catch(()=>[]); const services=await call("student_list_services").then(r=>r.requests||[]).catch(()=>[]);
  return `<main class="page"><div class="container"><div class="dashboard-header"><div><h1>Welcome, ${esc(state.user.full_name)}</h1><p>${esc(state.organization?.name||"")} • Student Dashboard</p></div><div>${status(state.user.status)}</div></div><div class="stats"><div class="card stat"><small>My Complaints</small><strong>${complaints.length}</strong></div><div class="card stat"><small>Resolved</small><strong>${complaints.filter(x=>x.status==='Resolved').length}</strong></div><div class="card stat"><small>Service Requests</small><strong>${services.length}</strong></div><div class="card stat"><small>Pending</small><strong>${complaints.filter(x=>x.status==='Pending').length+services.filter(x=>x.status==='Pending').length}</strong></div></div><div class="menu-grid"><div class="card menu-card"><h3>My Profile</h3><p>View your name, username, organization and role.</p>${htmlButton("Open","profile")}</div><div class="card menu-card"><h3>Register Complaint</h3><p>Report Wi-Fi, classroom, cleanliness, electricity, water or other campus issues.</p>${htmlButton("Register Complaint","new-complaint","btn-primary")}</div><div class="card menu-card"><h3>My Complaints</h3><p>Track your submitted complaints and their status.</p>${htmlButton("View Complaints","student-complaints")}</div><div class="card menu-card"><h3>Service Request</h3><p>Request ID card replacement, bonafide certificate, transport pass or other services.</p>${htmlButton("Request Service","new-service","btn-primary")}</div><div class="card menu-card"><h3>My Service Requests</h3><p>Track service requests submitted by you.</p>${htmlButton("View Requests","student-services")}</div><div class="card menu-card priority-card"><h3>Applications Hub</h3><p>Apply online for leave, OD, bonafide certificates and permission letters.</p><div class="actions">${htmlButton("New Application","new-application","btn-primary")}${htmlButton("Track Applications","student-applications","btn-secondary btn-sm")}</div></div><div class="card menu-card priority-card"><h3>Campus Notice Board</h3><p>Read official digital notices, reminders and announcements.</p>${htmlButton("View Notices","student-notices")}</div><div class="card menu-card priority-card"><h3>Student-Admin Messages</h3><p>Contact your department or college admin directly.</p>${htmlButton("Open Messages","student-messages")}</div><div class="card menu-card"><h3>Feedback and Suggestions</h3><p>Share feedback to help improve campus services.</p>${htmlButton("Send Feedback","feedback")}</div><div class="card menu-card"><h3>FAQ and Help Centre</h3><p>Find answers to common campus questions.</p>${htmlButton("Open Help Centre","faqs")}</div><div class="card menu-card"><h3>Notifications</h3><p>View application updates, reminders and escalation alerts.</p>${htmlButton("View Notifications","notifications")}</div><div class="card menu-card"><h3>Change Password</h3><p>Replace a temporary/demo password with your own password.</p>${htmlButton("Change Password","change-password")}</div></div></div></main>`;
}
async function orgDashboard() {
  const [students, complaints, services]=await Promise.all([call("org_students"),call("org_complaints"),call("org_services")]);
  return `<main class="page"><div class="container"><div class="dashboard-header"><div><h1>${esc(state.organization?.name||"Organization")}</h1><p>Organization Admin Dashboard • ${esc(state.user.full_name)}</p></div>${status(state.user.status)}</div><div class="stats"><div class="card stat"><small>Students</small><strong>${students.students?.length||0}</strong></div><div class="card stat"><small>Complaints</small><strong>${complaints.complaints?.length||0}</strong></div><div class="card stat"><small>Pending Complaints</small><strong>${(complaints.complaints||[]).filter(x=>x.status==='Pending').length}</strong></div><div class="card stat"><small>Service Requests</small><strong>${services.requests?.length||0}</strong></div></div><div class="menu-grid"><div class="card menu-card"><h3>Students</h3><p>Activate or deactivate students in your organization.</p>${htmlButton("Manage Students","org-students")}</div><div class="card menu-card"><h3>Complaints</h3><p>Update complaint status or delete organization complaints.</p>${htmlButton("Manage Complaints","org-complaints","btn-primary")}</div><div class="card menu-card"><h3>Service Requests</h3><p>Update service-request status or delete requests.</p>${htmlButton("Manage Requests","org-services","btn-primary")}</div><div class="card menu-card priority-card"><h3>Applications</h3><p>Review leave, OD, bonafide and permission applications. Route them by department.</p>${htmlButton("Manage Applications","org-applications","btn-primary")}</div><div class="card menu-card priority-card"><h3>Digital Notice Board</h3><p>Publish notices and reminders for students.</p>${htmlButton("Publish Notice","new-notice","btn-primary")}</div><div class="card menu-card priority-card"><h3>Student Messages</h3><p>Read and answer student-admin conversations.</p>${htmlButton("Open Messages","org-messages","btn-primary")}</div><div class="card menu-card priority-card"><h3>Escalations</h3><p>Identify unresolved complaints and manage escalation.</p>${htmlButton("Review Complaints","org-complaints","btn-warning")}</div><div class="card menu-card"><h3>Feedback</h3><p>Review student feedback and suggestions.</p>${htmlButton("View Feedback","org-feedback")}</div><div class="card menu-card"><h3>FAQ and Help Centre</h3><p>Share common answers with students.</p>${htmlButton("View FAQs","faqs")}</div><div class="card menu-card"><h3>Complaint Summary</h3><p>See complaint totals by category and the students who reported each category.</p>${htmlButton("View Summary","org-summary")}</div><div class="card menu-card"><h3>Change Password</h3><p>Change your Organization Admin password.</p>${htmlButton("Change Password","change-password")}</div><div class="card menu-card"><h3>Refresh</h3><p>Reload the latest counts and data from the central database.</p>${htmlButton("Refresh Dashboard","refresh","btn-secondary")}</div></div></div></main>`;
}
async function superDashboard() {
  const [orgs,students,complaints,services]=await Promise.all([call("super_organizations"),call("super_students"),call("super_complaints"),call("super_services")]);
  return `<main class="page"><div class="container"><div class="dashboard-header"><div><h1>Super Admin Console</h1><p>${esc(state.customer?.name||"")} • Manage every organization in your customer</p></div>${status(state.user.status)}</div><div class="stats"><div class="card stat"><small>Organizations</small><strong>${orgs.organizations?.length||0}</strong></div><div class="card stat"><small>Students</small><strong>${students.students?.length||0}</strong></div><div class="card stat"><small>Complaints</small><strong>${complaints.complaints?.length||0}</strong></div><div class="card stat"><small>Service Requests</small><strong>${services.requests?.length||0}</strong></div></div><div class="menu-grid"><div class="card menu-card"><h3>Organizations</h3><p>View and activate/deactivate organizations under your customer.</p>${htmlButton("Manage Organizations","super-orgs")}</div><div class="card menu-card"><h3>Create Organization</h3><p>Add a new organization under this customer.</p>${htmlButton("Create Organization","create-org","btn-primary")}</div><div class="card menu-card"><h3>Organization Admins</h3><p>View admins, reset temporary passwords, and manage status.</p>${htmlButton("Manage Admins","super-admins")}</div><div class="card menu-card"><h3>Create Org Admin</h3><p>Create an Organization Admin for a selected organization.</p>${htmlButton("Create Admin","create-admin","btn-primary")}</div><div class="card menu-card"><h3>Students</h3><p>View all students across your customer's organizations.</p>${htmlButton("View Students","super-students")}</div><div class="card menu-card"><h3>Complaints</h3><p>View complaints from all or one organization.</p>${htmlButton("View Complaints","super-complaints")}</div><div class="card menu-card"><h3>Service Requests</h3><p>View service requests from all or one organization.</p>${htmlButton("View Requests","super-services")}</div><div class="card menu-card"><h3>Statistics</h3><p>Compare counts by organization without changing any underlying data.</p>${htmlButton("View Statistics","super-stats")}</div><div class="card menu-card"><h3>Change Password</h3><p>Change your Super Admin password.</p>${htmlButton("Change Password","change-password")}</div></div></div></main>`;
}

function renderRows(columns, rows) {
  const columnCount = Array.isArray(columns) ? columns.length : (rows?.[0]?.length || 0);
  if (!rows?.length) return `<tr><td colspan="${columnCount}" class="empty">No records found.</td></tr>`;
  return rows.map(row => {
    const cells = Array.isArray(row) ? row : [row];
    return `<tr>${cells.map(cell => {
      const value = typeof cell === "function" ? cell(row) : cell;
      return `<td>${value ?? ""}</td>`;
    }).join("")}</tr>`;
  }).join("");
}
function tableCard(title, head, rows) { return `<section class="section"><div class="section-title"><h2>${esc(title)}</h2></div><div class="card table-wrap"><table><thead><tr>${head.map(x=>`<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div></section>`; }

async function showStudentComplaints() { const r=await call("student_list_complaints"); modal(`<h2>My Complaints</h2>${tableCard("",["ID","Category","Description","Priority","Status","Date","Action"],renderRows([1,2,3,4,5,6,7],(r.complaints||[]).map(c=>[()=>c.id,()=>esc(c.category),()=>esc(c.description),()=>esc(c.priority),()=>status(c.status),()=>esc(c.complaint_date),()=>c.status!=="Resolved"?htmlButton(c.escalated?"Escalated":"Escalate",`escalate-complaint:${c.id}`,c.escalated?"btn-secondary btn-sm":"btn-warning btn-sm"):"—"])))}`); }
async function showStudentServices() { const r=await call("student_list_services"); modal(`<h2>My Service Requests</h2>${tableCard("",["ID","Service","Description","Status","Date"],renderRows([1,2,3,4,5],(r.requests||[]).map(x=>[()=>x.id,()=>esc(x.service),()=>esc(x.description),()=>status(x.status),()=>esc(x.request_date)])) )}`); }
function profileModal(){modal(`<h2>Edit Profile</h2><div class="form-grid"><div class="field"><label>Full name</label><input id="mProfileName" value="${esc(state.user.full_name)}" required></div><div class="field"><label>Email address</label><input id="mProfileEmail" type="email" value="${esc(state.userEmail||state.user.email||"")}" required></div><div class="notice">Email changes require verification. Organization and role assignments are managed by your administrator.</div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="send-profile-otp">Verify new email and save</button></div></div>`);}
function complaintForm() { modal(`<h2>Register Complaint</h2><div class="form-grid"><div class="notice">Submitting as <strong>${esc(state.user.full_name)}</strong> in <strong>${esc(state.organization.name)}</strong>.</div><div class="field"><label>Category</label><select id="mCategory"><option>Wi-Fi</option><option>Classroom</option><option>Cleanliness</option><option>Electricity</option><option>Water</option><option>Other</option></select></div><div class="field"><label>Description</label><textarea id="mDescription" required></textarea></div><div class="field"><label>Priority</label><select id="mPriority"><option>Low</option><option>Medium</option><option>High</option></select></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-complaint">Submit</button></div></div>`); }
function serviceForm() { modal(`<h2>Service Request</h2><div class="form-grid"><div class="notice">Submitting as <strong>${esc(state.user.full_name)}</strong> in <strong>${esc(state.organization.name)}</strong>.</div><div class="field"><label>Service</label><select id="mService"><option>ID Card Replacement</option><option>Bonafide Certificate</option><option>Transport Pass</option><option>Other</option></select></div><div class="field"><label>Description</label><textarea id="mDescription" required></textarea></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-service">Submit</button></div></div>`); }
function passwordModal() { modal(`<h2>Change Password</h2><div class="form-grid"><div class="field"><label>Current Password</label><input id="mCurrent" type="password"></div><div class="field"><label>New Password</label><input id="mNew" type="password"></div><div class="field"><label>Confirm New Password</label><input id="mConfirm" type="password"></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-password">Update Password</button></div></div>`); }
function setupModal(){state.pendingSetup=null;modal('<h2>First-time Customer + Super Admin Setup</h2><p class="muted">Create the first customer and its Super Admin. Verify the Super Admin email before the account is created.</p><div class="form-grid"><div class="field"><label>Customer Name</label><input id="mCustomerName" required></div><div class="field"><label>Customer Code</label><input id="mCustomerCode" placeholder="CUST001" required></div><div class="field"><label>Super Admin Full Name</label><input id="mFullName" required></div><div class="field"><label>Super Admin Email</label><input id="mSetupEmail" type="email" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="send-setup-otp">Send verification code</button></div></div>');}
async function sendSetupOtp(){const customer_name=formValue("mCustomerName"),customer_code=formValue("mCustomerCode").toUpperCase(),full_name=formValue("mFullName"),email=formValue("mSetupEmail").toLowerCase();if(!customer_name||!customer_code||!full_name||!email)throw new Error("Complete all setup fields.");const v=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:true}});if(v.error)throw new Error(v.error.message);state.pendingSetup={customer_name,customer_code,full_name,email};modal('<h2>Verify Super Admin Email</h2><p>A one-time code was sent to <strong>'+esc(email)+'</strong>.</p><div class="field"><label>Verification code</label><input id="mSetupOtp" inputmode="numeric" autocomplete="one-time-code" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="complete-setup">Verify and create</button></div>');}
async function sendLoginOtp(){const email=formValue("loginEmail").toLowerCase();if(!email||!email.includes("@"))throw new Error("Enter a valid email address.");const role=state.loginMode||"student";const r=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:role==="student"}});if(r.error)throw new Error(r.error.message);state.pendingOtp={email,role};modal('<h2>Verify your email</h2><p>We sent a one-time code to <strong>'+esc(email)+'</strong>.</p><div class="field"><label>Verification code</label><input id="mLoginOtp" inputmode="numeric" autocomplete="one-time-code" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="verify-login-otp">Verify and continue</button></div>');}
async function verifyLoginOtp(){const p=state.pendingOtp,otp=formValue("mLoginOtp");if(!p||!otp)throw new Error("Enter the verification code.");const v=await sb.auth.verifyOtp({email:p.email,token:otp,type:"email"});if(v.error||!v.data?.session)throw new Error(v.error?.message||"Email verification failed.");const st=await call("otp_status");if(st.verified){const r=await call("otp_login");setSession({...r,identity:{email:p.email}});state.userEmail=p.email;state.pendingOtp=null;closeModal();await render();return;}if(p.role==="student"){studentJoinModal(p.email);return;}if(p.role==="org"){const fullName=prompt("Enter your full name to accept the Organization Admin invitation:");if(!fullName)throw new Error("Full name is required.");await call("accept_org_invitation",{full_name:fullName});const r=await call("otp_login");setSession({...r,identity:{email:p.email}});state.userEmail=p.email;state.pendingOtp=null;closeModal();await render();return;}throw new Error("This email is not linked to an account. Use first-time setup or ask your Super Admin for an invitation.");}
function studentJoinModal(email){modal('<h2>Join your college portal</h2><p>Email verified: <strong>'+esc(email)+'</strong>. Your administrator must approve the request.</p><div class="field"><label>Full name</label><input id="mJoinName" required></div><div class="field"><label>Organization code</label><input id="mJoinCode" placeholder="Code shared by your college"></div><div class="field"><label>Or Organization Portal ID</label><input id="mJoinPortal" type="number" placeholder="Portal ID supplied by your college"></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="student-join-code">Request with code</button><button type="button" class="btn btn-secondary" data-action="student-join-portal">Request portal access</button></div>');}
async function submitStudentJoin(method){const full_name=formValue("mJoinName");if(!full_name)throw new Error("Enter your full name.");if(method==="CODE"){const organization_code=formValue("mJoinCode");if(!organization_code)throw new Error("Enter the organization code.");await call("student_join_request",{full_name,organization_code});}else{const organization_id=Number(formValue("mJoinPortal"));if(!organization_id)throw new Error("Enter the Organization Portal ID supplied by your college.");await call("student_portal_request",{full_name,organization_id});}state.pendingOtp=null;closeModal();await sb.auth.signOut();toast("Access request sent. Wait for administrator approval.");}
async function sendProfileOtp(){const email=formValue("mProfileEmail").toLowerCase();if(!email||!email.includes("@"))throw new Error("Enter a valid email.");const r=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:true}});if(r.error)throw new Error(r.error.message);state.profileEmailPending=email;modal('<h2>Verify new email</h2><p>Enter the code sent to <strong>'+esc(email)+'</strong>.</p><div class="field"><label>Verification code</label><input id="mProfileOtp" inputmode="numeric" autocomplete="one-time-code"></div><div class="modal-actions"><button type="button" class="btn btn-primary" data-action="save-profile">Verify and save</button></div>');}
async function saveProfile(){const email=state.profileEmailPending||state.userEmail,otp=formValue("mProfileOtp");if(state.profileEmailPending){const v=await sb.auth.verifyOtp({email,token:otp,type:"email"});if(v.error||!v.data?.session)throw new Error(v.error?.message||"Email verification failed.");}const full_name=formValue("mProfileName")||state.user.full_name;await call("update_profile",{full_name,email});state.user.full_name=full_name;state.user.email=email;state.userEmail=email;state.profileEmailPending=null;const raw=JSON.parse(sessionStorage.getItem(sessionKey));raw.user=state.user;sessionStorage.setItem(sessionKey,JSON.stringify(raw));closeModal();await render();toast("Profile updated.");}

async function submitRegister(){const orgId=Number(formValue('mOrg')),full_name=formValue('mFullName'),username=formValue('mUsername'),password=document.getElementById('mPassword').value,confirmPass=document.getElementById('mConfirm').value;if(!orgId||!full_name||!username||!password)throw new Error('Please fill all fields.');if(password.length<6)throw new Error('Password must be at least 6 characters.');if(password!==confirmPass)throw new Error('Passwords do not match.');await call('register_student',{organization_id:orgId,full_name,username,password});closeModal();toast('Account created. You can now log in.');}
async function submitComplaint(){const desc=formValue('mDescription');if(!desc)throw new Error('Please enter a description.');const r=await call('student_create_complaint',{category:formValue('mCategory'),description:desc,priority:formValue('mPriority')});closeModal();toast(`Complaint submitted. ID: ${r.id}`);await render();}
async function submitService(){const desc=formValue('mDescription');if(!desc)throw new Error('Please enter a description.');const r=await call('student_create_service',{service:formValue('mService'),description:desc});closeModal();toast(`Request sent. ID: ${r.id}`);await render();}
async function submitApplication(){const details=formValue('mDetails');if(!details||!formValue('mSubject'))throw new Error('Please complete the subject and details.');const r=await call('student_create_request',{request_type:formValue('mRequestType'),department:formValue('mDepartment'),subject:formValue('mSubject'),details,attachment_name:formValue('mAttachment')});closeModal();toast(`Application submitted. ID: ${r.id}`);await render();}
async function submitFeedback(){const message=formValue('mFeedback');if(!message)throw new Error('Please enter feedback.');await call('student_submit_feedback',{rating:Number(formValue('mRating')),message});closeModal();toast('Thank you for your feedback.');}
async function submitMessage(){const subject=formValue('mMessageSubject'),body=formValue('mMessageBody');if(!subject||!body)throw new Error('Please complete the subject and message.');const payload={subject,body};if(formValue('mStudentId'))payload.student_user_id=Number(formValue('mStudentId'));await call(formValue('mStudentId')?'org_send_message':'student_send_message',payload);closeModal();toast('Message sent.');}
async function submitNotice(){const title=formValue('mNoticeTitle'),body=formValue('mNoticeBody');if(!title||!body)throw new Error('Please complete the title and notice.');await call('org_create_notice',{title,body,audience:formValue('mNoticeAudience')});closeModal();toast('Notice published.');}
async function submitPassword(){const cur=document.getElementById('mCurrent').value,newp=document.getElementById('mNew').value,conf=document.getElementById('mConfirm').value;if(!cur||!newp)throw new Error('Please fill all fields.');if(newp.length<6)throw new Error('Password must be at least 6 characters.');if(newp!==conf)throw new Error('Passwords do not match.');await call('change_password',{current_password:cur,new_password:newp});state.user.must_change_password=false;const raw=JSON.parse(sessionStorage.getItem(sessionKey));raw.user.must_change_password=false;sessionStorage.setItem(sessionKey,JSON.stringify(raw));closeModal();toast('Password updated.');await render();}
async function submitCreateOrg(){const name=formValue('mOrgName'),code=formValue('mOrgCode'),statusV=formValue('mOrgStatus');if(!name||!code)throw new Error('Please fill all fields.');await call('super_create_organization',{name,code,status:statusV});closeModal();toast('Organization created.');await render();}
async function submitCreateAdmin(){const organization_id=Number(formValue('mOrg')),full_name=formValue('mFullName'),username=formValue('mUsername'),temp_password=document.getElementById('mPassword').value;if(!organization_id||!full_name||!username||temp_password.length<6)throw new Error('Please provide all fields; password must be at least 6 characters.');await call('super_create_org_admin',{organization_id,full_name,username,temp_password});closeModal();toast('Organization Admin created.');await render();}

(async()=>{
  await render();
})();
