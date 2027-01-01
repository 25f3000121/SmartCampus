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
  view: "login", loginMode: null, rolePickerOpen: false, pendingOtp: null, pendingSetup: null, pendingProfile: null, userEmail: "", unreadCount: 0, theme: localStorage.getItem("smartcampus.theme") || "system",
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

async function rawCall(action, payload = {}) {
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
async function call(action, payload = {}) {
  if (!REAL_MODE || !state.user) return rawCall(action,payload);
  const role = String(state.user.role || "").toUpperCase();
  const studentActions = new Set(["notification_mark_read","student_upload_application_file","student_create_request","student_send_message","student_submit_feedback","mark_notification_read","student_escalate_complaint","student_create_complaint","student_create_service","change_password"]);
  const sensitiveActions = new Set(["super_verify_organization","super_invite_org_admin","org_create_code","org_bulk_review_membership","org_review_membership","change_password","org_set_request_status","org_route_request","org_create_notice","org_set_student_status","org_set_complaint_status","org_delete_complaint","org_set_service_status","org_delete_service","super_create_organization","super_set_organization_status","super_create_org_admin","super_reset_org_admin_password","super_set_user_status"]);
  const required = role==="STUDENT" ? studentActions.has(action) : (role==="ORG_ADMIN"||role==="SUPER_ADMIN") ? sensitiveActions.has(action) : false;
  if (!required || payload.operation_challenge_id) return rawCall(action,payload);
  if (state.pendingOperationOtp) throw new Error("Complete or cancel the current OTP verification first.");
  const challenge = await rawCall("otp_operation_challenge",{target_action:action,operation_payload:payload});
  const email = String(state.userEmail || challenge.email || "").trim().toLowerCase();
  if (!email) throw new Error("No verified email is linked to this account. Update your verified email before continuing.");
  const sent = await sb.auth.signInWithOtp({email,options:{shouldCreateUser:false}});
  if (sent.error) throw new Error(sent.error.message || "Unable to send the operation verification code.");
  const challengeId = await new Promise((resolve,reject)=>{
    state.pendingOperationOtp={resolve,reject,challengeId:challenge.challenge_id,email};
    modal('<h2>Verify this operation</h2><p>Enter the one-time code sent to <strong>'+esc(email)+'</strong> to continue.</p><div class="field"><label>Email verification code</label><input id="mOperationOtp" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="cancel-operation-otp">Cancel</button><button type="button" class="btn btn-primary" data-action="verify-operation-otp">Verify and continue</button></div><p class="muted">This code is valid for this operation only and expires in five minutes.</p>');
  });
  return rawCall(action,{...payload,operation_challenge_id:challengeId});
}
async function verifyOperationOtp(){
  const pending=state.pendingOperationOtp;if(!pending)throw new Error("No operation is waiting for verification.");
  const code=formValue("mOperationOtp");if(!code)throw new Error("Enter the verification code.");
  const result=await sb.auth.verifyOtp({email:pending.email,token:code,type:"email"});
  if(result.error||!result.data?.session)throw new Error(result.error?.message||"Email verification failed.");
  state.pendingOperationOtp=null;closeModal();pending.resolve(pending.challengeId);
}
function cancelOperationOtp(){
  const pending=state.pendingOperationOtp;state.pendingOperationOtp=null;
  if(pending)pending.reject(new Error("Operation cancelled. OTP was not verified."));
  closeModal();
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

function layout(content, subtitle="") {
  const logged = state.user;
  return `<div class="topbar"><div class="container topbar-inner"><div class="brand"><img class="brand-logo" src="SmartCampusLOGO.png" alt="Smart Campus logo"><div class="brand-copy">SmartCampus<small>${logged ? esc(state.customer?.name || "") + (state.user?.role === "SUPER_ADMIN" && state.customer?.id ? ` • Customer ID ${esc(state.customer.id)}` : "") : "Complaint & Service Management System"}</small></div></div><div class="nav-actions">${logged ? htmlButton("Logout","logout","btn-secondary") : ""}</div></div></div>${content}`;
}
function authView(){const roles=[["student","Student"],["org","Organization Admin"],["super","Super Admin"]],cards=roles.map(r=>'<button type="button" class="role-card role-card--'+r[0]+'" data-action="choose-role:'+r[0]+'"><span class="role-card-orbit" aria-hidden="true"></span><strong>'+r[1]+'</strong><span>Continue →</span></button>').join(""),picker=state.rolePickerOpen?'<section class="role-section"><h2>Choose your portal</h2><div class="role-grid">'+cards+'</div></section>':"",faq='<section class="faq-section"><h2>Frequently asked questions</h2><details><summary>How do I sign in?</summary><p>Enter your email and verify the one-time code.</p></details><details><summary>How can a new student join?</summary><p>Verify your email, then use an organization code or portal access request.</p></details>';return layout('<main class="home-page"><section class="home-hero"><div><img class="hero-logo" src="SmartCampusLOGO.png" alt="SmartCampus"><h1>Campus services, made simpler.</h1><p>One secure place for student requests, campus support and administration.</p><button class="btn btn-primary btn-large" type="button" data-action="show-login-roles">Login</button></div><div class="hero-visual"><strong>One connected campus</strong><p>Complaints · Applications · Notices · Services</p></div></section>'+picker+(state.loginMode?authCard():"")+faq+'</main>');}
function authCard(){const names={student:"Student",org:"Organization Admin",super:"Super Admin",};return '<section class="card auth-card email-auth-card role-auth-card role-auth-card--'+esc(state.loginMode||"student")+'"><span class="role-auth-accent" aria-hidden="true"></span><h2>'+esc(names[state.loginMode]||"Login")+' Portal</h2><p>Sign in with your verified email address.</p><form id="emailLoginForm" class="form-grid"><div class="field"><label>Email address</label><input id="loginEmail" type="email" autocomplete="email" required></div><button class="btn btn-primary" type="submit">Send one-time code</button>'+(state.loginMode==="student"?'<button type="button" class="btn btn-ghost" data-action="student-register">New Student? Register Here</button>':"")+(state.loginMode==="super"?'<button type="button" class="btn btn-ghost" data-action="first-setup">First-time Customer + Super Admin Setup</button>':"")+'<button type="button" class="btn btn-ghost" data-action="hide-login-roles">Back</button></form></section>';}

function organizationLoginForm() {
  return `<form id="orgLoginForm" class="form-grid"><div class="form-grid two"><div class="field"><label>Customer</label><select id="loginCustomer"><option value="">Loading...</option></select></div><div class="field"><label>Organization</label><select id="loginOrg"><option value="">Select customer first</option></select></div></div><div class="field"><label>Username</label><input id="loginUser" autocomplete="username" required></div><div class="field"><label>Password</label><input id="loginPass" type="password" autocomplete="current-password" required></div><button class="btn btn-primary" type="submit">LOGIN</button><button class="btn btn-ghost" type="button" data-action="register">New Student? Register Here</button></form>`;
}
function superLoginForm() {
  return `<form id="superLoginForm" class="form-grid"><div class="field"><label>Customer</label><select id="superCustomer"><option value="">Loading...</option></select></div><div class="field"><label>Username</label><input id="superUser" required></div><div class="field"><label>Password</label><input id="superPass" type="password" required></div><button class="btn btn-primary" type="submit">LOGIN AS SUPER ADMIN</button><button class="btn btn-ghost" type="button" data-action="first-setup">First-time customer + Super Admin setup</button></form>`;
}

async function render() {
  readSession();
  window.smartCampusCurrentRole=state.user?.role||"";
  if (state.user && REAL_MODE) {
    try { const r = await call("get_me"); state.user = r.user; state.customer = r.customer; state.organization = r.organization; state.userEmail = r.user.email || state.userEmail; const raw = JSON.parse(sessionStorage.getItem(sessionKey)); raw.user = r.user; raw.customer = r.customer; raw.organization = r.organization; sessionStorage.setItem(sessionKey, JSON.stringify(raw)); }
    catch { clearSession(); }
  }
  if (!state.user) { state.view="login"; document.getElementById("app").innerHTML=authView(); await populateAuthSelectors(); applyTheme(); bind(); return; }
  const n=await call("notifications_list").catch(()=>({notifications:[]}));
  state.unreadCount=(n.notifications||[]).filter(x=>!x.read).length;
  if (state.user.role === "STUDENT") document.getElementById("app").innerHTML = layout(await studentDashboard());
  else if (state.user.role === "ORG_ADMIN") document.getElementById("app").innerHTML = layout(await orgDashboard());
  else document.getElementById("app").innerHTML = layout(await superDashboard());
  applyTheme();bind();mountDashboardWorkspace();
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
  return `<main class="page"><div class="container"><div class="dashboard-header"><div><h1>Welcome, ${esc(state.user.full_name)}</h1><p>${esc(state.organization?.name||"")} • Student Dashboard</p></div><div>${status(state.user.status)}</div></div><div class="stats"><div class="card stat"><small>My Complaints</small><strong>${complaints.length}</strong></div><div class="card stat"><small>Resolved</small><strong>${complaints.filter(x=>x.status==='Resolved').length}</strong></div><div class="card stat"><small>Service Requests</small><strong>${services.length}</strong></div><div class="card stat"><small>Pending</small><strong>${complaints.filter(x=>x.status==='Pending').length+services.filter(x=>x.status==='Pending').length}</strong></div></div><div class="menu-grid"><div class="card menu-card"><h3>My Profile</h3><p>Edit your name and verified email address.</p>${htmlButton("Open","profile")}</div><div class="card menu-card"><h3>Register Complaint</h3><p>Report Wi-Fi, classroom, cleanliness, electricity, water or other campus issues.</p>${htmlButton("Register Complaint","new-complaint","btn-primary")}</div><div class="card menu-card"><h3>My Complaints</h3><p>Track your submitted complaints and their status.</p>${htmlButton("View Complaints","student-complaints")}</div><div class="card menu-card"><h3>Service Request</h3><p>Request ID card replacement, bonafide certificate, transport pass or other services.</p>${htmlButton("Request Service","new-service","btn-primary")}</div><div class="card menu-card"><h3>My Service Requests</h3><p>Track service requests submitted by you.</p>${htmlButton("View Requests","student-services")}</div><div class="card menu-card priority-card"><h3>Applications Hub</h3><p>Apply online for leave, OD, bonafide certificates and permission letters.</p><div class="actions">${htmlButton("New Application","new-application","btn-primary")}${htmlButton("Track Applications","student-applications","btn-secondary btn-sm")}</div></div><div class="card menu-card priority-card"><h3>Campus Notice Board</h3><p>Read official digital notices, reminders and announcements.</p>${htmlButton("View Notices","student-notices")}</div><div class="card menu-card priority-card"><h3>Student-Admin Messages</h3><p>Contact your department or college admin directly.</p>${htmlButton("Open Messages","student-messages")}</div><div class="card menu-card"><h3>Feedback and Suggestions</h3><p>Share feedback to help improve campus services.</p>${htmlButton("Send Feedback","feedback")}</div><div class="card menu-card"><h3>FAQ and Help Centre</h3><p>Find answers to common campus questions.</p>${htmlButton("Open Help Centre","faqs")}</div><div class="card menu-card"><h3>Change Password</h3><p>Replace a temporary/demo password with your own password.</p>${htmlButton("Change Password","change-password")}</div></div></div></main>`;
}
async function orgDashboard() {
  const [students, complaints, services]=await Promise.all([call("org_students"),call("org_complaints"),call("org_services")]);
  return `<main class="page"><div class="container"><div class="dashboard-header"><div><h1>${esc(state.organization?.name||"Organization")}</h1><p>Organization Admin Dashboard • ${esc(state.user.full_name)} • Portal ID: ${esc(state.organization?.id||"")}</p></div>${status(state.user.status)}</div><div class="stats"><div class="card stat"><small>Students</small><strong>${students.students?.length||0}</strong></div><div class="card stat"><small>Complaints</small><strong>${complaints.complaints?.length||0}</strong></div><div class="card stat"><small>Pending Complaints</small><strong>${(complaints.complaints||[]).filter(x=>x.status==='Pending').length}</strong></div><div class="card stat"><small>Service Requests</small><strong>${services.requests?.length||0}</strong></div></div><div class="menu-grid"><div class="card menu-card"><h3>My Profile</h3><p>Edit your name and verified email address.</p>${htmlButton("Edit Profile","profile")}</div><div class="card menu-card"><h3>Student Join Code</h3><p>Generate a private organization code for student access requests.</p>${htmlButton("Create Join Code","new-org-code","btn-primary")}</div><div class="card menu-card"><h3>Membership Requests</h3><p>Approve or reject student portal requests individually or in bulk.</p>${htmlButton("Review Requests","org-membership-requests","btn-primary")}</div><div class="card menu-card"><h3>Students</h3><p>Activate or deactivate students in your organization.</p>${htmlButton("Manage Students","org-students")}</div><div class="card menu-card"><h3>Complaints</h3><p>Update complaint status or delete organization complaints.</p>${htmlButton("Manage Complaints","org-complaints","btn-primary")}</div><div class="card menu-card"><h3>Service Requests</h3><p>Update service-request status or delete requests.</p>${htmlButton("Manage Requests","org-services","btn-primary")}</div><div class="card menu-card priority-card"><h3>Applications</h3><p>Review leave, OD, bonafide and permission applications. Route them by department.</p>${htmlButton("Manage Applications","org-applications","btn-primary")}</div><div class="card menu-card priority-card"><h3>Digital Notice Board</h3><p>Publish notices and reminders for students.</p>${htmlButton("Publish Notice","new-notice","btn-primary")}</div><div class="card menu-card priority-card"><h3>Student Messages</h3><p>Read and answer student-admin conversations.</p>${htmlButton("Open Messages","org-messages","btn-primary")}</div><div class="card menu-card priority-card"><h3>Escalations</h3><p>Identify unresolved complaints and manage escalation.</p>${htmlButton("Review Complaints","org-complaints","btn-warning")}</div><div class="card menu-card"><h3>Feedback</h3><p>Review student feedback and suggestions.</p>${htmlButton("View Feedback","org-feedback")}</div><div class="card menu-card"><h3>FAQ and Help Centre</h3><p>Share common answers with students.</p>${htmlButton("View FAQs","faqs")}</div><div class="card menu-card"><h3>Complaint Summary</h3><p>See complaint totals by category and the students who reported each category.</p>${htmlButton("View Summary","org-summary")}</div><div class="card menu-card"><h3>Change Password</h3><p>Change your Organization Admin password.</p>${htmlButton("Change Password","change-password")}</div></div></div></main>`;
}
async function superDashboard() {
  const [orgs,students,complaints,services]=await Promise.all([call("super_organizations"),call("super_students"),call("super_complaints"),call("super_services")]);
  return `<main class="page"><div class="container"><div class="dashboard-header"><div><h1>Super Admin Console</h1><p>${esc(state.customer?.name||"")} • Manage every organization in your customer</p></div>${status(state.user.status)}</div><div class="stats"><div class="card stat"><small>Organizations</small><strong>${orgs.organizations?.length||0}</strong></div><div class="card stat"><small>Students</small><strong>${students.students?.length||0}</strong></div><div class="card stat"><small>Complaints</small><strong>${complaints.complaints?.length||0}</strong></div><div class="card stat"><small>Service Requests</small><strong>${services.requests?.length||0}</strong></div></div><div class="menu-grid"><div class="card menu-card"><h3>My Profile</h3><p>Edit your name and verified email address.</p>${htmlButton("Edit Profile","profile")}</div><div class="card menu-card"><h3>Organizations</h3><p>View and activate/deactivate organizations under your customer.</p>${htmlButton("Manage Organizations","super-orgs")}</div><div class="card menu-card"><h3>Create Organization</h3><p>Add a new organization under this customer.</p>${htmlButton("Create Organization","create-org","btn-primary")}</div><div class="card menu-card"><h3>Organization Admins</h3><p>View admins, reset temporary passwords, and manage status.</p>${htmlButton("Manage Admins","super-admins")}</div><div class="card menu-card"><h3>Create Org Admin</h3><p>Create an Organization Admin for a selected organization.</p>${htmlButton("Create Admin","create-admin","btn-primary")}</div><div class="card menu-card"><h3>Students</h3><p>View all students across your customer's organizations.</p>${htmlButton("View Students","super-students")}</div><div class="card menu-card"><h3>Complaints</h3><p>View complaints from all or one organization.</p>${htmlButton("View Complaints","super-complaints")}</div><div class="card menu-card"><h3>Service Requests</h3><p>View service requests from all or one organization.</p>${htmlButton("View Requests","super-services")}</div><div class="card menu-card"><h3>Statistics</h3><p>Compare counts by organization without changing any underlying data.</p>${htmlButton("View Statistics","super-stats")}</div><div class="card menu-card"><h3>Change Password</h3><p>Change your Super Admin password.</p>${htmlButton("Change Password","change-password")}</div></div></div></main>`;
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
function profileModal() { modal(`<h2>My Profile</h2><div class="form-grid"><div class="notice"><strong>Full Name</strong><br>${esc(state.user.full_name)}</div><div class="notice"><strong>Username</strong><br>${esc(state.user.username)}</div><div class="notice"><strong>Customer</strong><br>${esc(state.customer?.name||"")}</div><div class="notice"><strong>Organization</strong><br>${esc(state.organization?.name||"All Organizations")}</div><div class="notice"><strong>Role</strong><br>${esc(state.user.role)}</div></div>`); }
function complaintForm() { modal(`<h2>Register Complaint</h2><div class="form-grid"><div class="notice">Submitting as <strong>${esc(state.user.full_name)}</strong> in <strong>${esc(state.organization.name)}</strong>.</div><div class="field"><label>Category</label><select id="mCategory"><option>Wi-Fi</option><option>Classroom</option><option>Cleanliness</option><option>Electricity</option><option>Water</option><option>Other</option></select></div><div class="field"><label>Description</label><textarea id="mDescription" required></textarea></div><div class="field"><label>Priority</label><select id="mPriority"><option>Low</option><option>Medium</option><option>High</option></select></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-complaint">Submit</button></div></div>`); }
function serviceForm() { modal(`<h2>Service Request</h2><div class="form-grid"><div class="notice">Submitting as <strong>${esc(state.user.full_name)}</strong> in <strong>${esc(state.organization.name)}</strong>.</div><div class="field"><label>Service</label><select id="mService"><option>ID Card Replacement</option><option>Bonafide Certificate</option><option>Transport Pass</option><option>Other</option></select></div><div class="field"><label>Description</label><textarea id="mDescription" required></textarea></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-service">Submit</button></div></div>`); }
function passwordModal() { modal(`<h2>Change Password</h2><div class="form-grid"><div class="field"><label>Current Password</label><input id="mCurrent" type="password"></div><div class="field"><label>New Password</label><input id="mNew" type="password"></div><div class="field"><label>Confirm New Password</label><input id="mConfirm" type="password"></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-password">Update Password</button></div></div>`); }
function setupModal(){state.pendingSetup=null;modal('<h2>First-time Customer + Super Admin Setup</h2><p class="muted">Create the first customer and its Super Admin. Verify the Super Admin email before the account is created.</p><div class="form-grid"><div class="field"><label>Customer Name</label><input id="mCustomerName" required></div><div class="field"><label>Customer Code</label><input id="mCustomerCode" placeholder="CUST001" required></div><div class="field"><label>Super Admin Full Name</label><input id="mFullName" required></div><div class="field"><label>Super Admin Email</label><input id="mSetupEmail" type="email" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="send-setup-otp">Send verification code</button></div></div>');}
function registerModal() { modal(`<h2>Student Registration</h2><div class="form-grid"><div class="field"><label>Customer</label><select id="mCustomer"></select></div><div class="field"><label>Organization</label><select id="mOrg"></select></div><div class="field"><label>Full Name</label><input id="mFullName"></div><div class="field"><label>Username</label><input id="mUsername"></div><div class="field"><label>Password (minimum 6)</label><input id="mPassword" type="password"></div><div class="field"><label>Confirm Password</label><input id="mConfirm" type="password"></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-register">Create Account</button></div></div>`); setTimeout(async()=>{ const c=document.getElementById('mCustomer'); c.innerHTML=state.customers.map(x=>`<option value="${x.id}">${esc(x.name)} (${esc(x.code)})</option>`).join(''); if(state.customers[0])await fillModalOrgs(state.customers[0].id); c.addEventListener('change',()=>fillModalOrgs(c.value)); },0); }
async function fillModalOrgs(customerId){const s=document.getElementById('mOrg'); if(!s)return; const r=await call('list_organizations',{customer_id:Number(customerId)}); s.innerHTML=(r.organizations||[]).map(o=>`<option value="${o.id}">${esc(o.name)} (${esc(o.code)})</option>`).join('')||'<option value="">No active organizations</option>';}
function createOrgModal(){ modal(`<h2>Create Organization</h2><div class="form-grid"><div class="field"><label>Organization Name</label><input id="mOrgName"></div><div class="field"><label>Organization Code</label><input id="mOrgCode"></div><div class="field"><label>Status</label><select id="mOrgStatus"><option>ACTIVE</option><option>INACTIVE</option></select></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-create-org">Create Organization</button></div></div>`); }
async function createAdminModal(){const r=await call('super_organizations'); modal(`<h2>Create Organization Admin</h2><div class="form-grid"><div class="field"><label>Organization</label><select id="mOrg">${(r.organizations||[]).map(o=>`<option value="${o.id}">${esc(o.name)} (${esc(o.code)})</option>`).join('')}</select></div><div class="field"><label>Full Name</label><input id="mFullName"></div><div class="field"><label>Username</label><input id="mUsername"></div><div class="field"><label>Temporary Password (minimum 6)</label><input id="mPassword" type="password"></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-create-admin">Create Admin</button></div></div>`); }
function resetAdminModal(id){modal(`<h2>Reset Organization Admin Password</h2><div class="field"><label>Temporary Password (minimum 6)</label><input id="mPassword" type="password"></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-reset-admin" data-id="${id}">Reset Password</button></div>`);}

async function showOrgStudents(){const r=await call('org_students'); modal(`<h2>Students</h2>${tableCard('',["ID","Username","Full Name","Status","Action"],renderRows([1,2,3,4,5],(r.students||[]).map(s=>[()=>s.id,()=>esc(s.username),()=>esc(s.full_name),()=>status(s.status),()=>htmlButton(s.status==='ACTIVE'?'Deactivate':'Activate',`toggle-student:${s.id}:${s.status==='ACTIVE'?'INACTIVE':'ACTIVE'}`,s.status==='ACTIVE'?'btn-danger btn-sm':'btn-success btn-sm')])) )}`);}
async function showOrgComplaints(){const r=await call('org_complaints'); modal(`<h2>Complaints</h2>${tableCard('',["ID","Student","Category","Description","Priority","Status","Date","Action"],renderRows([1,2,3,4,5,6,7,8],(r.complaints||[]).map(c=>[()=>c.id,()=>esc(c.student_name),()=>esc(c.category),()=>esc(c.description),()=>esc(c.priority),()=>status(c.status),()=>esc(c.complaint_date),()=>`<div class="actions">${htmlButton('Pending',`set-complaint:${c.id}:Pending`,'btn-warning btn-sm')}${htmlButton('In Progress',`set-complaint:${c.id}:In Progress`,'btn-secondary btn-sm')}${htmlButton('Resolved',`set-complaint:${c.id}:Resolved`,'btn-success btn-sm')}${htmlButton('Delete',`delete-complaint:${c.id}`,'btn-danger btn-sm')}</div>`])) )}`); }
async function showOrgServices(){const r=await call('org_services'); modal(`<h2>Service Requests</h2>${tableCard('',["ID","Student","Service","Description","Status","Date","Action"],renderRows([1,2,3,4,5,6,7],(r.requests||[]).map(x=>[()=>x.id,()=>esc(x.student_name),()=>esc(x.service),()=>esc(x.description),()=>status(x.status),()=>esc(x.request_date),()=>`<div class="actions">${htmlButton('Pending',`set-service:${x.id}:Pending`,'btn-warning btn-sm')}${htmlButton('In Progress',`set-service:${x.id}:In Progress`,'btn-secondary btn-sm')}${htmlButton('Resolved',`set-service:${x.id}:Resolved`,'btn-success btn-sm')}${htmlButton('Delete',`delete-service:${x.id}`,'btn-danger btn-sm')}</div>`])) )}`); }
async function showOrgSummary(){const r=await call('org_summary'); modal(`<h2>Complaint Summary</h2>${tableCard('',["Category","Total Complaints","Students Who Reported It"],renderRows([1,2,3],(r.summary||[]).map(x=>[()=>esc(x.category),()=>x.total_complaints,()=>esc((x.students_who_reported||[]).join(', '))])) )}`); }
async function showSuperOrgs(){const r=await call('super_organizations'); modal(`<h2>Organizations</h2>${tableCard('',["ID","Code","Name","Status","Created","Action"],renderRows([1,2,3,4,5,6],(r.organizations||[]).map(o=>[()=>o.id,()=>esc(o.code),()=>esc(o.name),()=>status(o.status),()=>esc(o.created_at),()=>htmlButton(o.status==='ACTIVE'?'Deactivate':'Activate',`toggle-org:${o.id}:${o.status==='ACTIVE'?'INACTIVE':'ACTIVE'}`,o.status==='ACTIVE'?'btn-danger btn-sm':'btn-success btn-sm')])) )}`); }
async function showSuperAdmins(){const r=await call('super_org_admins'); modal(`<h2>Organization Admins</h2>${tableCard('',["ID","Organization","Username","Full Name","Status","Action"],renderRows([1,2,3,4,5,6],(r.admins||[]).map(a=>[()=>a.id,()=>esc(a.organization_name),()=>esc(a.username),()=>esc(a.full_name),()=>status(a.status),()=>`<div class="actions">${htmlButton('Reset Password',`reset-admin:${a.id}`,'btn-warning btn-sm')}${htmlButton(a.status==='ACTIVE'?'Deactivate':'Activate',`toggle-user:${a.id}:${a.status==='ACTIVE'?'INACTIVE':'ACTIVE'}`,a.status==='ACTIVE'?'btn-danger btn-sm':'btn-success btn-sm')}</div>`])) )}`); }
async function showSuperStudents(){const r=await call('super_students'); modal(`<h2>All Students</h2>${tableCard('',["ID","Organization","Username","Full Name","Status"],renderRows([1,2,3,4,5],(r.students||[]).map(s=>[()=>s.id,()=>esc(s.organization_name),()=>esc(s.username),()=>esc(s.full_name),()=>status(s.status)])))}`); }
async function showSuperComplaints(){const o=await call('super_organizations'); modal(`<h2>All Complaints</h2><div class="filter-row"><div class="field"><label>Organization filter</label><select id="mFilterOrg"><option value="">ALL ORGANIZATIONS</option>${(o.organizations||[]).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div></div><div id="mDynamic"></div>`); const s=document.getElementById('mFilterOrg'); const load=async()=>{const r=await call('super_complaints',{organization_id:s.value||null}); document.getElementById('mDynamic').innerHTML=tableCard('',["ID","Organization","Student","Category","Description","Priority","Status","Date"],renderRows([1,2,3,4,5,6,7,8],(r.complaints||[]).map(c=>[()=>c.id,()=>esc((o.organizations||[]).find(x=>x.id===c.organization_id)?.name||'?'),()=>esc(c.student_name),()=>esc(c.category),()=>esc(c.description),()=>esc(c.priority),()=>status(c.status),()=>esc(c.complaint_date)])));}; s.addEventListener('change',load); await load(); }
async function showSuperServices(){const o=await call('super_organizations'); modal(`<h2>All Service Requests</h2><div class="filter-row"><div class="field"><label>Organization filter</label><select id="mFilterOrg"><option value="">ALL ORGANIZATIONS</option>${(o.organizations||[]).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div></div><div id="mDynamic"></div>`); const s=document.getElementById('mFilterOrg'); const load=async()=>{const r=await call('super_services',{organization_id:s.value||null}); document.getElementById('mDynamic').innerHTML=tableCard('',["ID","Organization","Student","Service","Description","Status","Date"],renderRows([1,2,3,4,5,6,7],(r.requests||[]).map(x=>[()=>x.id,()=>esc((o.organizations||[]).find(y=>y.id===x.organization_id)?.name||'?'),()=>esc(x.student_name),()=>esc(x.service),()=>esc(x.description),()=>status(x.status),()=>esc(x.request_date)])));}; s.addEventListener('change',load); await load(); }
async function showSuperStats(){const r=await call('super_statistics'); modal(`<h2>Statistics</h2>${tableCard('',["Organization","Students","Complaints","Pending","Resolved","Service Requests"],renderRows([1,2,3,4,5,6],(r.stats||[]).map(x=>[()=>esc(x.organization),()=>x.students,()=>x.complaints,()=>x.pending,()=>x.resolved,()=>x.service_requests])))}`);}


function applicationForm() { modal(`<h2>Online Application</h2><div class="form-grid"><div class="notice">Applications are routed to the selected department for review.</div><div class="field"><label>Application Type</label><select id="mRequestType"><option>Leave Application</option><option>OD Application</option><option>Bonafide Certificate Request</option><option>Permission Letter Request</option></select></div><div class="field"><label>Department</label><select id="mDepartment"><option>Office</option><option>Academic Department</option><option>Examinations</option><option>Accounts</option><option>Student Affairs</option></select></div><div class="field"><label>Subject</label><input id="mSubject" required></div><div class="field"><label>Details</label><textarea id="mDetails" required></textarea></div><div class="field"><label>Supporting document name (optional)</label><input id="mAttachment" placeholder="example.pdf"></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-application">Submit Application</button></div></div>`); }
async function showStudentApplications(){const r=await call("student_list_requests");modal('<h2>My Applications</h2>'+tableCard("",["ID","Type","Department","Subject","Attachment","Status","Submitted"],renderRows([1,2,3,4,5,6,7],(r.requests||[]).map(x=>[()=>x.id,()=>esc(x.request_type),()=>esc(x.department),()=>esc(x.subject),()=>x.attachment_name?'<button type="button" class="btn btn-secondary btn-sm" data-action="open-application-file" data-id="'+x.id+'">View document</button>':"—",()=>status(x.status),()=>esc(x.submitted_at)]))));}
async function showNotices(){const r=await call('list_notices'); modal(`<h2>Digital Notice Board</h2><div class="notice-list">${(r.notices||[]).map(n=>`<article class="notice notice-card"><strong>${esc(n.title)}</strong><small>${esc(n.posted_at)}</small><p>${esc(n.body)}</p></article>`).join('')||'<div class="empty">No notices published yet.</div>'}</div>`);}
function messageForm(studentId=''){ modal(`<h2>Student-Admin Message</h2><div class="form-grid">${studentId?`<input type="hidden" id="mStudentId" value="${esc(studentId)}">`:''}<div class="field"><label>Subject</label><input id="mMessageSubject" required></div><div class="field"><label>Message</label><textarea id="mMessageBody" required></textarea></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="send-message">Send Message</button></div></div>`); }
async function showMessages(admin=false){const r=await call(admin?'org_messages':'student_list_messages'); modal(`<h2>Student-Admin Messages</h2>${admin?tableCard('',["ID","From","Subject","Message","Date","Action"],renderRows([1,2,3,4,5,6],(r.messages||[]).map(m=>[()=>m.id,()=>esc(m.from_name),()=>esc(m.subject),()=>esc(m.body),()=>esc(m.created_at),()=>htmlButton('Reply',`reply-message:${m.from_user_id}`,'btn-primary btn-sm')]))) : `${(r.messages||[]).map(m=>`<article class="notice"><strong>${esc(m.subject)}</strong><small>${esc(m.created_at)}</small><p>${esc(m.body)}</p></article>`).join('')||'<div class="empty">No messages yet.</div>'}${htmlButton('New Message','new-message','btn-primary')}`}`); }
function feedbackForm(){modal(`<h2>Feedback and Suggestions</h2><div class="form-grid"><div class="field"><label>Rating</label><select id="mRating"><option value="5">5 - Excellent</option><option value="4">4 - Good</option><option value="3">3 - Average</option><option value="2">2 - Needs improvement</option><option value="1">1 - Poor</option></select></div><div class="field"><label>Your feedback</label><textarea id="mFeedback" required></textarea></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-feedback">Send Feedback</button></div></div>`);}
async function showFaqs(){const r=await call('list_faqs');modal(`<h2>FAQ and Help Centre</h2>${(r.faqs||[]).map(f=>`<details class="faq"><summary>${esc(f.question)}</summary><p>${esc(f.answer)}</p></details>`).join('')}`);}
async function showNotifications(){const r=await call('student_notifications');modal(`<h2>Notifications and Reminders</h2>${(r.notifications||[]).map(n=>`<article class="notice ${n.read?'':'success'}"><strong>${esc(n.title)}</strong><small>${esc(n.created_at)}</small><p>${esc(n.body)}</p>${n.read?'':htmlButton('Mark read',`read-notification:${n.id}`,'btn-secondary btn-sm')}</article>`).join('')||'<div class="empty">No notifications yet.</div>'}`);}
async function showOrgApplications(){const r=await call("org_requests");modal('<h2>Applications</h2>'+tableCard("",["ID","Student","Type","Department","Details","Attachment","Status","Action"],renderRows([1,2,3,4,5,6,7,8],(r.requests||[]).map(x=>[()=>x.id,()=>esc(x.student_name),()=>esc(x.request_type),()=>esc(x.department),()=>esc(x.details),()=>x.attachment_name?'<button type="button" class="btn btn-secondary btn-sm" data-action="open-application-file" data-id="'+x.id+'">View document</button>':"—",()=>status(x.status),()=>'<div class="actions">'+htmlButton("Approve","set-request:"+x.id+":Approved","btn-success btn-sm")+htmlButton("In Progress","set-request:"+x.id+":In Progress","btn-secondary btn-sm")+htmlButton("Reject","set-request:"+x.id+":Rejected","btn-danger btn-sm")+htmlButton("Route","route-request:"+x.id,"btn-warning btn-sm")+'</div>']))));}
function noticeForm(){modal(`<h2>Publish Digital Notice</h2><div class="form-grid"><div class="field"><label>Title</label><input id="mNoticeTitle" required></div><div class="field"><label>Notice</label><textarea id="mNoticeBody" required></textarea></div><div class="field"><label>Audience</label><select id="mNoticeAudience"><option>ALL</option><option>STUDENT</option></select></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-notice">Publish Notice</button></div></div>`);}
async function showFeedback(){const r=await call('org_feedback');modal(`<h2>Feedback and Suggestions</h2>${tableCard('',["Student","Rating","Feedback","Date"],renderRows([1,2,3,4],(r.feedback||[]).map(f=>[()=>esc(f.student_name),()=>`${esc(f.rating)}/5`,()=>esc(f.message),()=>esc(f.created_at)])))}`);}

function bind() {
  if (!window.__smartCampusActionBound) {
    window.__smartCampusActionBound = true;
    document.addEventListener('click', async (event) => {
      const el = event.target.closest('[data-action]');
      if (!el) return;
      const a = el.dataset.action;
      try {
        if(a==='toggle-sidebar'){const shell=document.querySelector('.workspace-layout');if(shell){shell.classList.toggle('collapsed');localStorage.setItem('smartcampus.sidebar',shell.classList.contains('collapsed')?'collapsed':'expanded');}return;}
        if(a==='open-application-file'){const win=window.open('about:blank','_blank');try{const r=await call('application_signed_url',{request_id:Number(el.dataset.id)});if(win)win.location.href=r.url;else toast('Allow pop-ups to view the document.');}catch(e){if(win)win.close();throw e;}return;}
        if(a.startsWith('set-theme:')){setTheme(a.split(':')[1]);return;}
        if(a==='show-login-roles'){state.rolePickerOpen=true;document.getElementById('app').innerHTML=authView();applyTheme();bind();return;}
        if(a==='hide-login-roles'){state.rolePickerOpen=false;state.loginMode=null;document.getElementById('app').innerHTML=authView();applyTheme();bind();return;}
        if(a.startsWith('choose-role:')){state.loginMode=a.split(':')[1];state.rolePickerOpen=true;document.getElementById('app').innerHTML=authView();applyTheme();bind();return;}
        if(a==='verify-login-otp'){await verifyLoginOtp();return;}
        if(a==='verify-operation-otp'){await verifyOperationOtp();return;}
        if(a==='cancel-operation-otp'){cancelOperationOtp();return;}
        if(a==='student-join-code'){await submitStudentJoin('CODE');return;}
        if(a==='student-join-portal'){await submitStudentJoin('PORTAL');return;}
        if(a==='send-profile-otp'){await sendProfileOtp();return;}
        if(a==='save-profile'){await saveProfile();return;}
        if(a==='org-membership-requests'){await showMembershipRequests();return;}
        if(a==='new-org-code'){createJoinCodeModal();return;}
        if(a==='save-join-code'){await saveJoinCode();return;}
        if(a==='approve-selected-members'){await reviewSelectedMemberships('APPROVED');return;}
        if(a==='reject-selected-members'){await reviewSelectedMemberships('REJECTED');return;}
        if(a==='mark-notification-read'){await call('notification_mark_read',{notification_id:Number(el.dataset.id)});closeModal();await showNotifications();return;}
        if(a==='review-membership'){await call('org_review_membership',{request_id:el.dataset.id,status:'APPROVED'});closeModal();await showMembershipRequests();return;}
        if(a==='reject-membership'){await call('org_review_membership',{request_id:el.dataset.id,status:'REJECTED'});closeModal();await showMembershipRequests();return;}
        if(a==='student-register'){await sendLoginOtp();return;}
        if(a==='switch-login-org'){state.loginMode='organization';await render();return;}
        if(a==='switch-login-super'){state.loginMode='super';await render();return;}
        if(a==='register'){registerModal();return;}
        if(a==='first-setup'){setupModal();return;}
        if(a==='close-modal'){if(state.pendingOperationOtp)cancelOperationOtp();else closeModal();return;}
        if(a==='reset-demo'){if(confirm('Reset all Demo Mode data in this browser? This cannot be undone.')){localStorage.removeItem(DEMO_DB_KEY);sessionStorage.removeItem(sessionKey);state.selectedSuperCustomerId=null;state.pendingSuperLogin=null;state.loginMode='organization';state.user=null;state.customer=null;state.organization=null;await render();toast('Demo data reset.');}return;}
        if(a==='profile'){profileModal();return;}
        if(a==='new-complaint'){complaintForm();return;}
        if(a==='student-complaints'){await showStudentComplaints();return;}
        if(a==='new-service'){serviceForm();return;}
        if(a==='student-services'){await showStudentServices();return;}
        if(a==='new-application'){applicationForm();return;}
        if(a==='student-applications'){await showStudentApplications();return;}
        if(a==='student-notices'){await showNotices();return;}
        if(a==='student-messages'){await showMessages(false);return;}
        if(a==='new-message'){messageForm();return;}
        if(a==='feedback'){feedbackForm();return;}
        if(a==='faqs'){await showFaqs();return;}
        if(a==='notifications'){await showNotifications();return;}
        if(a==='org-applications'){await showOrgApplications();return;}
        if(a==='new-notice'){noticeForm();return;}
        if(a==='org-messages'){await showMessages(true);return;}
        if(a==='org-feedback'){await showFeedback();return;}
        if(a==='change-password'){passwordModal();return;}
        if(a==='logout'){await call('logout').catch(()=>{});if(sb)await sb.auth.signOut().catch(()=>{});clearSession();await render();return;}
        if(a==='refresh'){await render();return;}
        if(a==='org-students'){await showOrgStudents();return;}
        if(a==='org-complaints'){await showOrgComplaints();return;}
        if(a==='org-services'){await showOrgServices();return;}
        if(a==='org-summary'){await showOrgSummary();return;}
        if(a==='super-orgs'){await showSuperOrgs();return;}
        if(a==='create-org'){createOrgModal();return;}
        if(a==='super-admins'){await showSuperAdmins();return;}
        if(a==='create-admin'){await createAdminModal();return;}
        if(a==='super-students'){await showSuperStudents();return;}
        if(a==='super-complaints'){await showSuperComplaints();return;}
        if(a==='super-services'){await showSuperServices();return;}
        if(a==='super-stats'){await showSuperStats();return;}
        if(a==='send-setup-otp'){await sendSetupOtp();return;}
        if(a==='complete-setup'){await submitSetup();return;}
        if(a==='login-pending-super'){
          const p=state.pendingSuperLogin;
          if(!p) throw new Error('No newly created Super Admin is waiting to log in.');
          // Demo mode can safely create a local session from the just-created user.
          // Production mode must still authenticate through the Edge Function.
          const r=await call('login_super',{customer_id:Number(p.customerId),username:p.username,password:p.password});
          setSession(r);
          state.pendingSuperLogin=null;
          state.selectedSuperCustomerId=null;
          closeModal();
          await render();
          return;
        }
        if(a==='submit-register'){await submitRegister();return;}
        if(a==='submit-complaint'){await submitComplaint();return;}
        if(a==='submit-service'){await submitService();return;}
        if(a==='submit-password'){await submitPassword();return;}
        if(a==='submit-create-org'){await submitCreateOrg();return;}
        if(a==='submit-create-admin'){await submitCreateAdmin();return;}
        if(a.startsWith('toggle-student:')){const [_,id,st]=a.split(':');await call('org_set_student_status',{user_id:Number(id),status:st});closeModal();await showOrgStudents();toast('Student status updated.');return;}
        if(a.startsWith('escalate-complaint:')){const id=Number(a.split(':')[1]);await call('student_escalate_complaint',{complaint_id:id});closeModal();await showStudentComplaints();toast('Complaint escalated to the admin.');return;}
        if(a.startsWith('set-complaint:')){const [_,id,st]=a.split(':');await call('org_set_complaint_status',{complaint_id:Number(id),status:st});closeModal();await showOrgComplaints();toast('Complaint status updated.');return;}
        if(a.startsWith('delete-complaint:')){const id=Number(a.split(':')[1]);if(confirm(`Delete complaint ${id}?`)){await call('org_delete_complaint',{complaint_id:id});closeModal();await showOrgComplaints();toast('Complaint deleted.');}return;}
        if(a.startsWith('set-request:')){const [_,id,st]=a.split(':');await call('org_set_request_status',{request_id:Number(id),status:st});closeModal();await showOrgApplications();toast('Application status updated.');return;}
        if(a.startsWith('route-request:')){const id=Number(a.split(':')[1]);modal(`<h2>Route Application</h2><div class="field"><label>Department</label><select id="mRouteDepartment"><option>Office</option><option>Academic Department</option><option>Examinations</option><option>Accounts</option><option>Student Affairs</option></select></div><div class="modal-actions"><button type="button" class="btn btn-primary" data-action="confirm-route:${id}">Route Request</button></div>`);return;}
        if(a.startsWith('confirm-route:')){const id=Number(a.split(':')[1]);await call('org_route_request',{request_id:id,department:formValue('mRouteDepartment')});closeModal();await showOrgApplications();toast('Application routed.');return;}
        if(a.startsWith('read-notification:')){await call('mark_notification_read',{notification_id:Number(a.split(':')[1])});closeModal();await showNotifications();return;}
        if(a.startsWith('reply-message:')){messageForm(Number(a.split(':')[1]));return;}
        if(a==='submit-application'){await submitApplication();return;}
        if(a==='submit-feedback'){await submitFeedback();return;}
        if(a==='send-message'){await submitMessage();return;}
        if(a==='submit-notice'){await submitNotice();return;}
        if(a.startsWith('set-service:')){const [_,id,st]=a.split(':');await call('org_set_service_status',{request_id:Number(id),status:st});closeModal();await showOrgServices();toast('Service request status updated.');return;}
        if(a.startsWith('delete-service:')){const id=Number(a.split(':')[1]);if(confirm(`Delete service request ${id}?`)){await call('org_delete_service',{request_id:id});closeModal();await showOrgServices();toast('Service request deleted.');}return;}
        if(a.startsWith('toggle-org:')){const [_,id,st]=a.split(':');await call('super_set_organization_status',{organization_id:Number(id),status:st});closeModal();await showSuperOrgs();toast('Organization status updated.');return;}
        if(a.startsWith('toggle-user:')){const [_,id,st]=a.split(':');await call('super_set_user_status',{user_id:Number(id),status:st});closeModal();await showSuperAdmins();toast('User status updated.');return;}
        if(a.startsWith('reset-admin:')){resetAdminModal(Number(a.split(':')[1]));return;}
        if(a==='submit-reset-admin'){const id=Number(el.dataset.id); const pass=formValue('mPassword'); if(pass.length<6)throw new Error('Password must be at least 6 characters.'); await call('super_reset_org_admin_password',{user_id:id,temp_password:pass});closeModal();await showSuperAdmins();toast('Temporary password reset.');return;}
      } catch(e) { toast(e.message || 'Something went wrong.'); }
    });
  }

  document.getElementById('emailLoginForm')?.addEventListener('submit',async e=>{e.preventDefault();try{await sendLoginOtp();}catch(x){toast(x.message);}});
  document.getElementById('modal')?.addEventListener('keydown',async e=>{if(e.key==='Enter'&&e.target&&['mSetupOtp','mLoginOtp','mProfileOtp'].includes(e.target.id)){e.preventDefault();try{if(e.target.id==='mSetupOtp')await submitSetup();else if(e.target.id==='mLoginOtp')await verifyLoginOtp();else await saveProfile();}catch(x){toast(x.message);}}});
  // These forms are recreated by render(), so their submit handlers must be rebound each render.
  document.getElementById('orgLoginForm')?.addEventListener('submit', async e=>{
    e.preventDefault();
    try{const r=await call('login_org',{organization_id:Number(formValue('loginOrg')),username:formValue('loginUser'),password:document.getElementById('loginPass').value});setSession(r);await render();}
    catch(x){toast(x.message);}
  });
  document.getElementById('superLoginForm')?.addEventListener('submit', async e=>{
    e.preventDefault();
    try{
      const customerId=Number(formValue('superCustomer'));
      const username=formValue('superUser');
      const password=document.getElementById('superPass').value;
      if(!customerId) throw new Error('Please select a Customer.');
      if(!username) throw new Error('Please enter the Super Admin username.');
      if(!password) throw new Error('Please enter the password.');
      const r=await call('login_super',{customer_id:customerId,username,password});
      setSession(r); state.pendingSuperLogin=null; state.selectedSuperCustomerId=null; await render();
    }
    catch(x){toast(x.message);}
  });
}

async function submitSetup(){const p=state.pendingSetup,otp=formValue("mSetupOtp");if(!p||!otp)throw new Error("Enter the verification code.");const v=await sb.auth.verifyOtp({email:p.email,token:otp,type:"email"});if(v.error||!v.data?.session)throw new Error(v.error?.message||"Email verification failed.");const r=await call("setup_first_customer",{customer_name:p.customer_name,customer_code:p.customer_code,full_name:p.full_name,email:p.email});if(!r.token||!r.user)throw new Error("Setup did not return a valid Super Admin session.");setSession(r);state.userEmail=p.email;state.pendingSetup=null;closeModal();await render();toast("First customer and Super Admin created.");}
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


function applyTheme(){const mq=window.matchMedia("(prefers-color-scheme: dark)");const t=state.theme||"system";document.documentElement.dataset.theme=t==="system"?(mq.matches?"dark":"light"):t;if(!window.__smartCampusThemeListener){window.__smartCampusThemeListener=true;mq.addEventListener("change",()=>{if(state.theme==="system")applyTheme();});}}
function setTheme(theme){if(!["dark","light","system"].includes(theme))return;state.theme=theme;localStorage.setItem("smartcampus.theme",theme);applyTheme();const app=document.getElementById("app");if(app){const active=app.querySelectorAll(".theme-option");active.forEach(btn=>{const selected=btn.dataset.action==="set-theme:"+theme;btn.classList.toggle("active",selected);btn.setAttribute("aria-pressed",String(selected));});}toast("Theme: "+(theme==="system"?"System":theme.charAt(0).toUpperCase()+theme.slice(1)));}
async function populateAuthSelectors(){}
function layout(content,subtitle=""){const u=state.user,role=u?String(u.role).replaceAll("_"," "):"",line=u?'<strong>'+esc(u.full_name)+'</strong> · '+esc(role):"Campus services, connected",bell=u?'<button type="button" class="icon-button notification-bell" data-action="notifications" aria-label="Notifications">♧<span class="unread-count">'+(state.unreadCount||0)+'</span></button>':"";return '<div class="topbar"><div class="container topbar-inner"><div class="brand"><img class="brand-logo" src="SmartCampusLOGO.png" alt="SmartCampus logo"><div class="brand-copy">SmartCampus<small>'+line+'</small></div></div><div class="nav-actions">'+bell+'<div class="theme-controls" role="group" aria-label="Choose colour theme">'+["dark","light","system"].map(t=>'<button type="button" class="theme-option'+(state.theme===t?" active":"")+'" data-action="set-theme:'+t+'" aria-pressed="'+(state.theme===t)+'">'+(t==="dark"?"Dark":t==="light"?"Light":"System")+(t==="system"?" (device)":"") +'</button>').join("")+'</div>'+(u?htmlButton("Logout","logout","btn-secondary"):"")+'</div></div></div>'+content;}
function authView(){const roles=[["student","Student"],["org","Organization Admin"],["super","Super Admin"]],cards=roles.map(r=>'<button type="button" class="role-card" data-action="choose-role:'+r[0]+'"><strong>'+r[1]+'</strong><span>Continue →</span></button>').join(""),picker=state.rolePickerOpen?'<section class="role-section"><h2>Choose your portal</h2><div class="role-grid">'+cards+'</div></section>':"",faq='<section class="faq-section"><h2>Frequently asked questions</h2><details><summary>How do I sign in?</summary><p>Enter your email and verify the one-time code.</p></details><details><summary>How can a new student join?</summary><p>Verify your email, then use an organization code or portal access request.</p></details>';return layout('<main class="home-page"><section class="home-hero"><div><img class="hero-logo" src="SmartCampusLOGO.png" alt="SmartCampus"><h1>Campus services, made simpler.</h1><p>One secure place for student requests, campus support and administration.</p><button class="btn btn-primary btn-large" type="button" data-action="show-login-roles">Login</button></div><div class="hero-visual"><strong>One connected campus</strong><p>Complaints · Applications · Notices · Services</p></div></section>'+picker+(state.loginMode?authCard():"")+faq+'</main>');}
function authCard(){const names={student:"Student",org:"Organization Admin",super:"Super Admin",};return '<section class="card auth-card email-auth-card"><h2>'+esc(names[state.loginMode]||"Login")+' Portal</h2><p>Sign in with your verified email address.</p><form id="emailLoginForm" class="form-grid"><div class="field"><label>Email address</label><input id="loginEmail" type="email" autocomplete="email" required></div><button class="btn btn-primary" type="submit">Send one-time code</button>'+(state.loginMode==="student"?'<button type="button" class="btn btn-ghost" data-action="student-register">New Student? Register Here</button>':"")+(state.loginMode==="super"?'<button type="button" class="btn btn-ghost" data-action="first-setup">First-time Customer + Super Admin Setup</button>':"")+'<button type="button" class="btn btn-ghost" data-action="hide-login-roles">Back</button></form></section>';}

async function sendLoginOtp(){const email=formValue("loginEmail").toLowerCase();if(!email||!email.includes("@"))throw new Error("Enter a valid email address.");const role=state.loginMode||"student";const r=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:role==="student"}});if(r.error)throw new Error(r.error.message);state.pendingOtp={email,role};modal('<h2>Verify your email</h2><p>We sent a one-time code to <strong>'+esc(email)+'</strong>.</p><div class="field"><label>Verification code</label><input id="mLoginOtp" inputmode="numeric" autocomplete="one-time-code" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="verify-login-otp">Verify and continue</button></div>');}
async function verifyLoginOtp(){const p=state.pendingOtp,otp=formValue("mLoginOtp");if(!p||!otp)throw new Error("Enter the verification code.");const v=await sb.auth.verifyOtp({email:p.email,token:otp,type:"email"});if(v.error||!v.data?.session)throw new Error(v.error?.message||"Email verification failed.");const st=await call("otp_status");if(st.verified){const r=await call("otp_login");setSession({...r,identity:{email:p.email}});state.userEmail=p.email;state.pendingOtp=null;closeModal();await render();return;}if(p.role==="student"){studentJoinModal(p.email);return;}if(p.role==="org"){const fullName=prompt("Enter your full name to accept the Organization Admin invitation:");if(!fullName)throw new Error("Full name is required.");await call("accept_org_invitation",{full_name:fullName});const r=await call("otp_login");setSession({...r,identity:{email:p.email}});state.userEmail=p.email;state.pendingOtp=null;closeModal();await render();return;}throw new Error("This email is not linked to an account. Use first-time setup or ask your Super Admin for an invitation.");}
function studentJoinModal(email){modal('<h2>Join your college portal</h2><p>Email verified: <strong>'+esc(email)+'</strong>. Your administrator must approve the request.</p><div class="field"><label>Full name</label><input id="mJoinName" required></div><div class="field"><label>Organization code</label><input id="mJoinCode" placeholder="Code shared by your college"></div><div class="field"><label>Or Organization Portal ID</label><input id="mJoinPortal" type="number" placeholder="Portal ID supplied by your college"></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="student-join-code">Request with code</button><button type="button" class="btn btn-secondary" data-action="student-join-portal">Request portal access</button></div>');}
async function submitStudentJoin(method){const full_name=formValue("mJoinName");if(!full_name)throw new Error("Enter your full name.");if(method==="CODE"){const organization_code=formValue("mJoinCode");if(!organization_code)throw new Error("Enter the organization code.");await call("student_join_request",{full_name,organization_code});}else{const organization_id=Number(formValue("mJoinPortal"));if(!organization_id)throw new Error("Enter the Organization Portal ID supplied by your college.");await call("student_portal_request",{full_name,organization_id});}state.pendingOtp=null;closeModal();await sb.auth.signOut();toast("Access request sent. Wait for administrator approval.");}
function setupModal(){state.pendingSetup=null;modal('<h2>First-time Customer + Super Admin Setup</h2><p class="muted">Create the first customer and its Super Admin. Verify the Super Admin email before the account is created.</p><div class="form-grid"><div class="field"><label>Customer Name</label><input id="mCustomerName" required></div><div class="field"><label>Customer Code</label><input id="mCustomerCode" placeholder="CUST001" required></div><div class="field"><label>Super Admin Full Name</label><input id="mFullName" required></div><div class="field"><label>Super Admin Email</label><input id="mSetupEmail" type="email" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="send-setup-otp">Send verification code</button></div></div>');}
async function sendSetupOtp(){const customer_name=formValue("mCustomerName"),customer_code=formValue("mCustomerCode").toUpperCase(),full_name=formValue("mFullName"),email=formValue("mSetupEmail").toLowerCase();if(!customer_name||!customer_code||!full_name||!email)throw new Error("Complete all setup fields.");const v=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:true}});if(v.error)throw new Error(v.error.message);state.pendingSetup={customer_name,customer_code,full_name,email};modal('<h2>Verify Super Admin Email</h2><p>A one-time code was sent to <strong>'+esc(email)+'</strong>.</p><div class="field"><label>Verification code</label><input id="mSetupOtp" inputmode="numeric" autocomplete="one-time-code" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="complete-setup">Verify and create</button></div>');}
async function submitSetup(){const p=state.pendingSetup,otp=formValue("mSetupOtp");if(!p||!otp)throw new Error("Enter the verification code.");const v=await sb.auth.verifyOtp({email:p.email,token:otp,type:"email"});if(v.error||!v.data?.session)throw new Error(v.error?.message||"Email verification failed.");const r=await call("setup_first_customer",{customer_name:p.customer_name,customer_code:p.customer_code,full_name:p.full_name,email:p.email});if(!r.token||!r.user)throw new Error("Setup did not return a valid Super Admin session.");setSession(r);state.userEmail=p.email;state.pendingSetup=null;closeModal();await render();toast("First customer and Super Admin created.");}
function profileModal(){modal('<h2>Edit Profile</h2><div class="form-grid"><div class="field"><label>Full name</label><input id="mProfileName" value="'+esc(state.user.full_name)+'" required></div><div class="field"><label>Email address</label><input id="mProfileEmail" type="email" value="'+esc(state.userEmail||state.user.email||"")+'" required></div><div class="notice">Your current email remains active until the new email is verified. Organization and role assignments are managed by your administrator.</div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="send-profile-otp">Send email verification code</button></div></div>');}
async function sendProfileOtp(){const email=formValue("mProfileEmail").toLowerCase();const full_name=formValue("mProfileName")||state.user.full_name;if(!email||!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))throw new Error("Enter a valid email address.");if(!REAL_MODE||!sb)throw new Error("Email changes require the connected SmartCampus email service.");state.pendingProfile={email,full_name};const r=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:true}});if(r.error){state.pendingProfile=null;throw new Error(r.error.message);}modal('<h2>Verify new email</h2><p>Enter the one-time code sent to <strong>'+esc(email)+'</strong>. Your existing email remains unchanged until verification succeeds.</p><div class="field"><label>Verification code</label><input id="mProfileOtp" inputmode="numeric" autocomplete="one-time-code" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="save-profile">Verify and save</button></div>');}
async function saveProfile(){const pending=state.pendingProfile;if(!pending)throw new Error("Start an email change before verifying the code.");const otp=formValue("mProfileOtp");if(!otp)throw new Error("Enter the verification code.");const v=await sb.auth.verifyOtp({email:pending.email,token:otp,type:"email"});if(v.error||!v.data?.session)throw new Error(v.error?.message||"Email verification failed.");const result=await call("update_profile",{full_name:pending.full_name,email:pending.email});state.user.full_name=result.user?.full_name||pending.full_name;state.user.email=result.user?.email||pending.email;state.userEmail=state.user.email;state.pendingProfile=null;const raw=JSON.parse(sessionStorage.getItem(sessionKey)||"{}");raw.user=state.user;raw.identity={...(raw.identity||{}),email:state.userEmail};sessionStorage.setItem(sessionKey,JSON.stringify(raw));closeModal();await render();toast("Profile updated. Your new email is now verified.");}
async function showMembershipRequests(){const r=await call("org_membership_requests"),rows=(r.requests||[]).filter(x=>x.status==="PENDING").map(x=>'<tr><td><input type="checkbox" class="membership-select" value="'+esc(x.id)+'"></td><td>'+esc(x.full_name)+'</td><td>'+esc(x.email)+'</td><td>'+esc(x.join_method)+'</td><td>'+esc(x.requested_at)+'</td><td><button type="button" class="btn btn-primary btn-sm" data-action="review-membership" data-id="'+esc(x.id)+'">Approve</button> <button type="button" class="btn btn-secondary btn-sm" data-action="reject-membership" data-id="'+esc(x.id)+'">Reject</button></td></tr>').join("");modal('<h2>Student Membership Requests</h2><div class="actions"><button type="button" class="btn btn-primary" data-action="approve-selected-members">Approve selected</button><button type="button" class="btn btn-secondary" data-action="reject-selected-members">Reject selected</button></div><div class="table-wrap"><table><thead><tr><th>Select</th><th>Name</th><th>Email</th><th>Method</th><th>Requested</th><th>Actions</th></tr></thead><tbody>'+(rows||'<tr><td colspan="6">No pending requests.</td></tr>')+'</tbody></table></div>');}
async function reviewSelectedMemberships(status){const ids=[...document.querySelectorAll(".membership-select:checked")].map(x=>x.value);if(!ids.length)throw new Error("Select at least one pending request.");const r=await call("org_bulk_review_membership",{request_ids:ids,status});const failed=(r.results||[]).filter(x=>!x.success);closeModal();await showMembershipRequests();toast(failed.length?failed.length+" request(s) could not be processed.":"Selected requests "+status.toLowerCase()+".");}
async function showNotifications(){const r=await call("notifications_list");state.unreadCount=(r.notifications||[]).filter(x=>!x.read).length;const badge=document.querySelector(".unread-count");if(badge)badge.textContent=state.unreadCount;modal('<h2>Notifications</h2>'+tableCard("",["Notification","Date","Action"],renderRows([1,2,3],(r.notifications||[]).map(n=>[()=>'<strong>'+esc(n.title||"Notification")+'</strong><br>'+esc(n.message||n.body||""),()=>esc(n.created_at),()=>n.read?"Read":'<button type="button" class="btn btn-secondary btn-sm" data-action="mark-notification-read" data-id="'+n.id+'">Mark Read</button>']))));}
function applicationForm(){modal('<h2>Online Application</h2><div class="form-grid"><div class="notice">Attach the required supporting document. Files are stored privately and are not publicly accessible.</div><div class="field"><label>Application Type</label><select id="mRequestType"><option>Leave Application</option><option>OD Application</option><option>Bonafide Certificate Request</option><option>Permission Letter Request</option></select></div><div class="field"><label>Department</label><select id="mDepartment"><option>Office</option><option>Academic Department</option><option>Examinations</option><option>Accounts</option><option>Student Affairs</option></select></div><div class="field"><label>Subject</label><input id="mSubject" required></div><div class="field"><label>Details</label><textarea id="mDetails" required></textarea></div><div class="field"><label>Supporting document (PDF, DOC, DOCX, JPG, PNG, WEBP · max 10 MB)</label><input id="mAttachmentFile" type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" required></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-application">Submit Application</button></div></div>');}
async function submitApplication(){const details=formValue("mDetails"),subject=formValue("mSubject"),file=document.getElementById("mAttachmentFile")?.files?.[0];if(!details||!subject||!file)throw new Error("Complete the application and attach the required document.");if(file.size>10*1024*1024)throw new Error("File must be 10 MB or smaller.");const allowed=["application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","image/jpeg","image/png","image/webp"];if(!allowed.includes(file.type))throw new Error("Unsupported document type.");const up=await call("student_upload_application_file",{file_name:file.name,mime_type:file.type});const uploaded=await sb.storage.from("application-attachments").uploadToSignedUrl(up.path,up.token,file,{contentType:file.type,upsert:false});if(uploaded.error)throw new Error(uploaded.error.message);const r=await call("student_create_request",{request_type:formValue("mRequestType"),department:formValue("mDepartment"),subject,details,attachment_name:up.path});closeModal();toast("Application submitted. ID: "+r.id);await render();}
async function createAdminModal(){const r=await call("super_organizations");modal('<h2>Invite Organization Admin</h2><div class="form-grid"><div class="field"><label>Organization</label><select id="mOrg">'+(r.organizations||[]).filter(o=>o.status==="ACTIVE").map(o=>'<option value="'+o.id+'">'+esc(o.name)+' ('+esc(o.code)+')</option>').join("")+'</select></div><div class="field"><label>Admin email address</label><input id="mAdminEmail" type="email" required></div><div class="notice">The administrator must verify their email with OTP before portal access.</div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="submit-create-admin">Send invitation</button></div></div>');}
async function submitCreateAdmin(){const organization_id=Number(formValue("mOrg")),email=formValue("mAdminEmail").toLowerCase();if(!organization_id||!email||!email.includes("@"))throw new Error("Choose an organization and enter a valid admin email.");await call("super_invite_org_admin",{organization_id,email});closeModal();toast("Organization Admin invitation sent.");await render();}


function mountDashboardWorkspace(){
  const container=document.querySelector("#app main.page .container");
  const menu=container?.querySelector(".menu-grid");
  if(!container||!menu)return;
  const header=container.querySelector(".dashboard-header"),stats=container.querySelector(".stats");
  const home=(header?header.outerHTML:"")+(stats?stats.outerHTML:"")+'<div class="workspace-welcome"><span class="eyebrow">WORKSPACE</span><h2>Select an operation</h2><p>Choose an item from the left menu. The selected operation opens in this main workspace.</p></div>';
  state.workspaceHomeHtml=home;
  const shell=document.createElement("div");shell.className="workspace-layout";
  shell.innerHTML='<aside class="workspace-sidebar"><button type="button" class="sidebar-toggle" data-action="toggle-sidebar" aria-label="Expand or collapse menu">☰ <span class="sidebar-label">Menu</span></button><nav class="workspace-nav"></nav></aside><main class="workspace-main"><section id="operationPanel" class="operation-panel"></section></main>';
  const nav=shell.querySelector(".workspace-nav");
  const glyphs={profile:"◉","new-complaint":"⚠","student-complaints":"☷","new-service":"＋","student-services":"▤","new-application":"▣","student-applications":"▤","student-notices":"▧","student-messages":"✉",feedback:"☆",faqs:"?","notifications":"♧","new-org-code":"⌁","org-membership-requests":"♙","org-students":"♟","org-complaints":"⚑","org-services":"▤","org-applications":"▣","new-notice":"▧","org-messages":"✉","org-feedback":"☆","super-orgs":"▦","create-org":"＋","super-admins":"♙","create-admin":"＋","super-students":"♟","super-complaints":"⚑","super-services":"▤","super-stats":"▥"};
  menu.querySelectorAll(".menu-card").forEach((card,index)=>{
    const title=card.querySelector("h3")?.textContent?.trim()||"Operation";
    card.querySelectorAll("button[data-action]").forEach(source=>{
      const action=source.dataset.action,label=source.textContent.trim()||title,item=document.createElement("button");
      item.type="button";item.className="sidebar-link";item.dataset.action=action;
      if(source.dataset.id)item.dataset.id=source.dataset.id;
      item.innerHTML='<span class="sidebar-icon">'+(glyphs[action]||"▦")+'</span><span class="sidebar-label">'+esc(title==="Applications Hub"&&label!=="New Application"?label:title)+'</span>';
      item.title=title+" · "+label;nav.appendChild(item);
    });
  });
  const panel=shell.querySelector("#operationPanel");panel.innerHTML=home;
  if(header)header.remove();if(stats)stats.remove();menu.replaceWith(shell);
  if(localStorage.getItem("smartcampus.sidebar")==="collapsed")shell.classList.add("collapsed");
}
function modal(content){const panel=document.getElementById("operationPanel");if(state.user&&panel){const raw=String(content),h=raw.indexOf("<h2"),start=raw.indexOf(">",h)+1,end=raw.indexOf("</h2>",start);const heading=(h>=0&&start>0&&end>start?raw.slice(start,end):"operation").replace(/<[^>]+>/g,"");const operation=heading.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"operation";panel.dataset.operation=operation;panel.innerHTML='<div class="operation-toolbar"><span>Selected operation</span><button type="button" class="icon-button" data-action="close-modal" aria-label="Close operation">×</button></div><div class="operation-content">'+content+'</div>';panel.classList.add("has-operation");return;}const d=document.getElementById("modal");document.getElementById("modalContent").innerHTML=content;d.showModal();}
function closeModal(){const panel=document.getElementById("operationPanel");if(state.user&&panel){panel.innerHTML=state.workspaceHomeHtml||'<div class="workspace-welcome"><h2>Workspace</h2></div>';delete panel.dataset.operation;panel.classList.remove("has-operation");return;}const d=document.getElementById("modal");if(d.open)d.close();}


function createJoinCodeModal(){const code=Array.from(crypto.getRandomValues(new Uint8Array(5))).map(x=>x.toString(16).padStart(2,"0")).join("").toUpperCase();state.generatedJoinCode=code;modal('<h2>Create student join code</h2><p>Share this code privately with students. Each code is tied to your organization and requires admin approval after a student requests access.</p><div class="field"><label>Organization join code</label><input id="mJoinAdminCode" value="'+code+'" readonly></div><div class="field"><label>Maximum uses (optional)</label><input id="mJoinMaxUses" type="number" min="1" placeholder="Unlimited"></div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button><button type="button" class="btn btn-primary" data-action="save-join-code">Create and share</button></div>');}
async function saveJoinCode(){const code=formValue("mJoinAdminCode")||state.generatedJoinCode,max_uses=formValue("mJoinMaxUses");const r=await call("org_create_code",{code,max_uses:max_uses?Number(max_uses):null});closeModal();modal('<h2>Join code created</h2><div class="notice success">Share this code with students who need to request access to your organization.</div><div class="field"><label>Organization join code</label><input value="'+esc(r.code)+'" readonly></div><div class="muted">Students must verify their email. Their membership remains pending until an administrator approves it.</div><div class="modal-actions"><button type="button" class="btn btn-primary" data-action="close-modal">Done</button></div>');}


/* SmartCampus animated network background.
   Vanilla JS canvas implementation; no React dependency. */
function initSmartCampusNetworkBackground(){
  if(document.querySelector(".smartcampus-background")) return;
  const host=document.createElement("div");
  host.className="smartcampus-background";
  host.setAttribute("aria-hidden","true");
  host.innerHTML='<canvas class="smartcampus-network-canvas"></canvas><span class="smartcampus-ambient smartcampus-ambient-cyan"></span><span class="smartcampus-ambient smartcampus-ambient-purple"></span>';
  document.body.prepend(host);
  const canvas=host.querySelector("canvas"),ctx=canvas.getContext("2d",{alpha:true});
  if(!ctx)return;
  const reducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)");
  const darkQuery=window.matchMedia("(prefers-color-scheme: dark)");
  let width=0,height=0,dpr=1,raf=0,visible=!document.hidden,particles=[];
  const palette=()=>document.documentElement.dataset.theme==="light"
    ? {node:"0,125,185",line:"0,145,205",strength:1.18}
    : {node:"0,220,250",line:"0,195,235",strength:1.12};
  const makeParticle=(initial=true)=>({x:Math.random()*width,y:initial?Math.random()*height:height+8,
    vx:(Math.random()-.5)*.22,vy:-(Math.random()*.24+.08),size:Math.random()*1.7+.8,
    alpha:Math.random()*.38+.32,phase:Math.random()*Math.PI*2,speed:Math.random()*.012+.004});
  function resize(){
    const oldW=width||window.innerWidth,oldH=height||window.innerHeight;
    width=window.innerWidth;height=window.innerHeight;dpr=Math.min(window.devicePixelRatio||1,1.7);
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    canvas.style.width=width+"px";canvas.style.height=height+"px";ctx.setTransform(dpr,0,0,dpr,0,0);
    const count=Math.max(18,Math.min(58,Math.floor(width/27)));
    particles=Array.from({length:count},()=>makeParticle(true));
    draw();
  }
  function draw(){
    if(!ctx)return;
    ctx.clearRect(0,0,width,height);
    const colors=palette();
    const maxDistance=window.innerWidth<600?108:148;
    for(let i=0;i<particles.length;i++){
      const p=particles[i];
      if(!reducedMotion.matches&&visible){
        p.x+=p.vx;p.y+=p.vy;p.phase+=p.speed;
        if(p.y<-12||p.x<-12||p.x>width+12){Object.assign(p,makeParticle(false));}
      }
      const alpha=(.34+(.34*(Math.sin(p.phase)+1)/2))*colors.strength;
      for(let j=i+1;j<particles.length;j++){
        const q=particles[j],dx=p.x-q.x,dy=p.y-q.y,dist=Math.hypot(dx,dy);
        if(dist<maxDistance){
          const a=(1-dist/maxDistance)*.34*colors.strength;
          ctx.strokeStyle=`rgba(${colors.line},${a})`;
          ctx.lineWidth=.85;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
        }
      }
      ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);
      ctx.fillStyle=`rgba(${colors.node},${alpha})`;ctx.shadowBlur=7*colors.strength;
      ctx.shadowColor=colors.strength>.8?"#00cdeB":"#287fa8";ctx.fill();ctx.shadowBlur=0;
    }
  }
  function loop(){if(!visible)return;draw();raf=requestAnimationFrame(loop);}
  function restart(){cancelAnimationFrame(raf);draw();if(visible&&!reducedMotion.matches)raf=requestAnimationFrame(loop);}
  function visibility(){visible=!document.hidden;restart();}
  resize();
  if(!reducedMotion.matches)restart();
  window.addEventListener("resize",resize,{passive:true});
  document.addEventListener("visibilitychange",visibility);
  reducedMotion.addEventListener?.("change",restart);
  darkQuery.addEventListener?.("change",()=>{if(document.documentElement.dataset.theme==="system")draw();});
  new MutationObserver(()=>draw()).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
}



/* Role-aware page, operation and pointer motion. This layer is visual-only. */
function initSmartCampusExperienceMotion(){
  if(window.__smartCampusExperienceMotionReady)return;
  window.__smartCampusExperienceMotionReady=true;
  const app=document.getElementById("app");
  if(!app)return;
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer=window.matchMedia("(hover: hover) and (pointer: fine)");
  const roleClasses={STUDENT:"student",ORG_ADMIN:"org-admin",SUPER_ADMIN:"super-admin"};
  const operationMotion={
    "my-profile":"profile","profile":"profile","register-complaint":"complaint","my-complaints":"complaint",
    "online-application":"application","my-applications":"application","service-request":"service",
    "my-service-requests":"service","student-admin-message":"message","student-messages":"message",
    "digital-notice-board":"notice","notifications":"notification","student-notices":"notice",
    "manage-complaints":"complaint","complaints":"complaint","manage-applications":"application",
    "applications":"application","manage-requests":"service","service-requests":"service",
    "publish-notice":"notice","open-messages":"message","student-messages":"message",
    "notifications":"notification","my-profile":"profile"
  };
  function animateIn(el,kind){
    if(!el||reduced.matches)return;
    const role=app.dataset.portalRole||"guest";
    if(window.gsap){
      let from=kind==="operation"?{autoAlpha:0,y:18,scale:.99,filter:"blur(5px)"}:{autoAlpha:0,y:14,filter:"blur(4px)"};
      if(kind==="page"&&el.classList.contains("dashboard-header")){
        from=role==="student"?{autoAlpha:0,y:26,filter:"blur(5px)"}:role==="org-admin"?{autoAlpha:0,x:-30,filter:"blur(4px)"}:role==="super-admin"?{autoAlpha:0,scale:.94,rotation:1.5,filter:"blur(5px)"}:{autoAlpha:0,y:14};
      }
      window.gsap.fromTo(el,from,{autoAlpha:1,x:0,y:0,scale:1,rotation:0,filter:"blur(0px)",duration:.76,ease:"power3.out",clearProps:"filter"});
    }else{
      el.classList.remove("sc-motion-enter");
      el.classList.toggle("sc-motion-enter--student",role==="student"&&el.classList.contains("dashboard-header"));
      el.classList.toggle("sc-motion-enter--admin",role==="org-admin"&&el.classList.contains("dashboard-header"));
      el.classList.toggle("sc-motion-enter--super",role==="super-admin"&&el.classList.contains("dashboard-header"));
      void el.offsetWidth;
      el.classList.add("sc-motion-enter");
    }
  }
  function decorate(){
    const role=String(window.smartCampusCurrentRole||"").toUpperCase();
    app.dataset.portalRole=roleClasses[role]||"guest";
    const picker=app.querySelector(".role-grid");
    if(picker)picker.querySelectorAll(".role-card").forEach((card,i)=>{
      card.dataset.roleMotion=["student","org-admin","super-admin"][i]||"student";
    });
    app.querySelectorAll(".dashboard-header,.stats,.workspace-sidebar,.workspace-welcome").forEach((el,i)=>{
      if(el.dataset.scEntrance)return;
      el.dataset.scEntrance="1";
      animateIn(el,"page");
    });
    const panel=app.querySelector("#operationPanel");
    if(panel&&panel.classList.contains("has-operation")&&panel.dataset.scAnimated!==panel.dataset.operation){
      panel.dataset.scAnimated=panel.dataset.operation||"operation";
      const key=panel.dataset.operation||"operation";
      const family=Object.keys(operationMotion).find(k=>key.includes(k));
      panel.dataset.operationMotion=family?operationMotion[family]:"general";
      animateIn(panel.querySelector(".operation-content")||panel,"operation");
      const icon=document.createElement("span");
      icon.className="operation-motion-mark";
      icon.setAttribute("aria-hidden","true");
      icon.textContent=({profile:"◉",complaint:"✳",application:"▤",service:"⌁",message:"✉",notice:"▧",notification:"♧"})[panel.dataset.operationMotion]||"✦";
      panel.querySelector(".operation-toolbar")?.prepend(icon);
    }
    app.querySelectorAll(".menu-card").forEach((el,i)=>{
      if(el.dataset.scCard)return;
      el.dataset.scCard="1";
      if(!reduced.matches&&window.gsap)window.gsap.fromTo(el,{autoAlpha:0,y:18},{autoAlpha:1,y:0,duration:.55,delay:Math.min(i,7)*.045,ease:"power2.out"});
    });
  }
  const roleObserver=new MutationObserver(decorate);
  roleObserver.observe(app,{childList:true,subtree:true});
  decorate();

  if(!finePointer.matches||reduced.matches)return;
  const cursor=document.createElement("span");
  cursor.className="smartcampus-cursor-glow";
  cursor.setAttribute("aria-hidden","true");
  document.body.appendChild(cursor);
  let pointerX=-100,pointerY=-100,frame=0;
  function move(event){
    pointerX=event.clientX;pointerY=event.clientY;
    if(!frame)frame=requestAnimationFrame(()=>{
      cursor.style.transform="translate3d("+(pointerX-16)+"px,"+(pointerY-16)+"px,0)";
      cursor.classList.add("is-visible");
      frame=0;
    });
    const targets=app.querySelectorAll(".sidebar-link,.role-card,.menu-card");
    targets.forEach(el=>{
      const rect=el.getBoundingClientRect();
      const cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
      const dx=pointerX-cx,dy=pointerY-cy;
      const distance=Math.hypot(dx,dy),reach=el.classList.contains("sidebar-link")?115:145;
      const proximity=Math.max(0,1-distance/reach);
      el.style.setProperty("--pointer-proximity",proximity.toFixed(3));
      if(el.classList.contains("sidebar-link")){
        el.style.setProperty("--pointer-x",(dx*.035*proximity).toFixed(2)+"px");
        el.style.setProperty("--pointer-y",(dy*.035*proximity).toFixed(2)+"px");
      }
    });
  }
  document.addEventListener("pointermove",move,{passive:true});
  document.addEventListener("pointerleave",()=>cursor.classList.remove("is-visible"));
  document.addEventListener("pointerdown",()=>cursor.classList.add("is-pressed"));
  document.addEventListener("pointerup",()=>cursor.classList.remove("is-pressed"));
}

/* GSAP futuristic motion layer.
   Progressive enhancement: the app remains fully usable if GSAP/CDN is unavailable. */
function initSmartCampusGsapMotion(){
  if(!window.gsap || window.__smartCampusGsapReady) return;
  window.__smartCampusGsapReady=true;
  const gsap=window.gsap;
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  if(gsap.registerPlugin && window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);
  if(reduced.matches) return;

  const animated=new WeakSet();
  let scanFrame=0;
  const selectors=[
    ".home-hero", ".home-hero > div", ".hero-visual", ".hero-logo",
    ".role-section", ".role-card", ".faq-section", ".faq-section details",
    ".auth-card", ".email-auth-card", ".dashboard-header", ".stats .stat",
    ".menu-grid .menu-card", ".workspace-welcome", ".workspace-sidebar",
    ".workspace-main", ".operation-panel", ".operation-content", ".notice-card",
    ".page > .container > .section"
  ].join(",");

  function animateContent(){
    scanFrame=0;
    const root=document.getElementById("app");
    if(!root)return;
    root.querySelectorAll(selectors).forEach((el,index)=>{
      if(animated.has(el) || el.closest("dialog:not([open])"))return;
      animated.add(el);
      const isHero=el.classList.contains("home-hero");
      gsap.fromTo(el,
        {autoAlpha:0,y:isHero?26:18,filter:"blur(6px)"},
        {autoAlpha:1,y:0,filter:"blur(0px)",duration:isHero?1.05:.72,
         ease:"power3.out",delay:Math.min(index%6,5)*.075,clearProps:"filter"});
    });

    root.querySelectorAll(".hero-visual").forEach(el=>{
      if(el.dataset.gsapFloatReady)return;
      el.dataset.gsapFloatReady="true";
      gsap.to(el,{y:-10,duration:2.8,repeat:-1,yoyo:true,ease:"sine.inOut"});
      gsap.to(el,{boxShadow:"0 0 34px rgba(0,210,255,.22)",duration:2.1,repeat:-1,yoyo:true,ease:"sine.inOut"});
    });
    root.querySelectorAll(".hero-logo").forEach(el=>{
      if(el.dataset.gsapLogoReady)return;
      el.dataset.gsapLogoReady="true";
      gsap.fromTo(el,{scale:.88,rotation:-5},{scale:1,rotation:0,duration:1.1,ease:"back.out(1.7)"});
    });
    root.querySelectorAll(".btn,.sidebar-link,.tab,.notification-bell,.role-card").forEach(el=>{
      if(el.dataset.gsapHoverReady)return;
      el.dataset.gsapHoverReady="true";
      el.addEventListener("pointerenter",()=>gsap.to(el,{y:-4,scale:1.025,duration:.22,ease:"power2.out",overwrite:true}));
      el.addEventListener("pointerleave",()=>gsap.to(el,{y:0,scale:1,duration:.26,ease:"power2.out",overwrite:true}));
    });
  }
  function scheduleScan(){if(!scanFrame)scanFrame=requestAnimationFrame(animateContent);}
  const app=document.getElementById("app");
  if(app){
    new MutationObserver(scheduleScan).observe(app,{childList:true,subtree:true});
    scheduleScan();
  }
  const modalContent=document.getElementById("modalContent");
  if(modalContent)new MutationObserver(scheduleScan).observe(modalContent,{childList:true,subtree:true});
  if(window.ScrollTrigger){
    gsap.utils.toArray("#app .role-section,#app .faq-section,#app .page .section").forEach(el=>{
      if(animated.has(el))return;
      gsap.fromTo(el,{y:24,autoAlpha:0},{y:0,autoAlpha:1,duration:.8,ease:"power2.out",
        scrollTrigger:{trigger:el,start:"top 90%",once:true}});
    });
  }
  reduced.addEventListener?.("change",event=>{
    if(event.matches){
      gsap.globalTimeline.clear();
      if(window.ScrollTrigger)window.ScrollTrigger.getAll().forEach(t=>t.kill());
    }
  });
}

(async()=>{
  initSmartCampusNetworkBackground();
  await render();
  window.smartCampusCurrentRole=state.user?.role||"";
  initSmartCampusGsapMotion();
  initSmartCampusExperienceMotion();
})();
