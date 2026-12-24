'use strict';
/* אתר התפריט השבועי — כל הלוגיקה כאן. נתונים נשמרים ב-localStorage ובשרת (/api/state). */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => n == null ? '—' : '₪' + Number(n).toFixed(2);
const todayIdx = () => new Date().getDay(); // 0=ראשון

const defaultState = () => ({
  revisedAt: '',
  profileName: '',
  settings: { budget: 610, household: 4, diet: 'regular', allergies: '', maxMinutes: 60, city: 'פתח תקווה', lat: 32.0840, lng: 34.8878, kcalGoal: 2000, proteinGoal: 90, kidsMode: false, shabbatMode: false, deliveryFee: 29, deliveryMin: 200, notifications: false },
  plan: {},            // "day-meal" -> recipeId
  favorites: [],
  checked: {},         // shopping item key -> true
  manualItems: [],     // {id,name,qty,unit,dept}
  pantry: [],          // {id,name,qty,unit}
  baskets: [],         // היסטוריית סלים
  receipts: [],
  watchlist: [],       // שמות מוצרים למעקב מבצעים
  pantryReviewDate: '',       // שמות מוצרים למעקב מבצעים
  leftovers: [],
  customRecipes: [],
  shoppingOverrides: {},
  shoppingImageFailed: [],
  favoriteShoppingProducts: [],
  shoppingTemplates: [],
  compare: null,       // תוצאת השוואה אחרונה
  onboarded: false,
  dog: {
    profile: { name:'', breed:'', birthDate:'', chip:'', license:'', allergies:'', meds:'', food:'', foodAmount:'' },
    monthlyBudget: 300,
    expenses: [],   // {id,date,category,amount,note,image}
    vaccines: [],   // {id,name,doneDate,nextDate,note}
    treatments: [], // {id,name,lastDate,nextDate,note}
    vetVisits: [],  // {id,date,reason,note,cost}
    weights: [],    // {id,date,kg}
    contacts: [],   // {id,role,name,phone,note}
  },
});
let state = defaultState();
let selectedDay = todayIdx();
let priceSort = 'cheapest';
let timerInt = null;
let shoppingVisibleCount = 15;
let shoppingSearchQuery = '';
let recipeLibrary = [];
let recipeFilter = 'all';
let recipeSearchQuery = '';
let recipeVisibleCount = 24;
let receiptParsedItems = [];
let catalogSearchResults = [];
let modalHistoryActive = false;
let supabaseClient = null;
let currentUser = null;
let accountAuthTab = 'signup';
let authGateActive = false;

const SUPER_MARKET_CATALOG = [
  ['חלב','l','מוצרי חלב וביצים'],['חלב טרי','l','מוצרי חלב וביצים'],['חלב 3%','l','מוצרי חלב וביצים'],
  ['גבינה לבנה','g','מוצרי חלב וביצים'],['יוגורט','g','מוצרי חלב וביצים'],['קוטג׳','g','מוצרי חלב וביצים'],
  ['גבינה צהובה','g','מוצרי חלב וביצים'],['גבינה בולגרית','g','מוצרי חלב וביצים'],['שמנת','ml','מוצרי חלב וביצים'],
  ['חמאה','g','מוצרי חלב וביצים'],['ביצים','unit','מוצרי חלב וביצים'],['חלב סויה','l','מוצרי חלב וביצים'],
  ['פסטה','g','מזווה'],['פסטה ספגטי','g','מזווה'],['פסטה פנה','g','מזווה'],['פסטה פוזילי','g','מזווה'],
  ['אורז','g','מזווה'],['אורז לבן','g','מזווה'],['אורז בסמטי','g','מזווה'],['בורגול','g','מזווה'],
  ['קוסקוס','g','מזווה'],['עדשים ירוקות','g','מזווה'],['עדשים אדומות','g','מזווה'],['חומוס יבש','g','מזווה'],
  ['שעועית לבנה','g','מזווה'],['שעועית אדומה','g','מזווה'],['קמח','g','חומרי אפייה'],['קמח כוסמין','g','חומרי אפייה'],
  ['סוכר','g','חומרי אפייה'],['סוכר חום','g','חומרי אפייה'],['דבש','g','חומרי אפייה'],['שמרים','g','חומרי אפייה'],
  ['אבקת אפייה','g','חומרי אפייה'],['סודה לשתייה','g','חומרי אפייה'],['שוקולד צ׳יפס','g','חומרי אפייה'],
  ['שוקולד מריר','g','חטיפים וממתקים'],['חטיף שוקולד','unit','חטיפים וממתקים'],['עוגיות','g','חטיפים וממתקים'],
  ['קרקרים','g','חטיפים וממתקים'],['בייגלה','g','חטיפים וממתקים'],['חומוס מוכן','g','מזווה'],
  ['טונה','unit','מזווה'],['מלפפון חמוץ','g','מזווה'],['זיתים','g','מזווה'],['רסק עגבניות','unit','מזווה'],
  ['עגבניות','kg','ירקות ופירות'],['מלפפון','kg','ירקות ופירות'],['בצל','kg','ירקות ופירות'],['בצל ירוק','unit','ירקות ופירות'],
  ['שום','g','ירקות ופירות'],['גזר','kg','ירקות ופירות'],['תפוח אדמה','kg','ירקות ופירות'],['בטטה','kg','ירקות ופירות'],
  ['פטריות','g','ירקות ופירות'],['ברוקולי','unit','ירקות ופירות'],['כרובית','unit','ירקות ופירות'],['קישוא','kg','ירקות ופירות'],
  ['פלפל אדום','kg','ירקות ופירות'],['פלפל ירוק','kg','ירקות ופירות'],['חסה','unit','ירקות ופירות'],['תרד','g','ירקות ופירות'],
  ['חציל','kg','ירקות ופירות'],['קישוא ירוק','kg','ירקות ופירות'],['לימון','unit','ירקות ופירות'],['תפוז','kg','ירקות ופירות'],
  ['תפוח','kg','ירקות ופירות'],['בננה','kg','ירקות ופירות'],['תותים','g','ירקות ופירות'],['ענבים','kg','ירקות ופירות'],
  ['אבוקדו','unit','ירקות ופירות'],['אננס','unit','ירקות ופירות'],['תאנים','g','ירקות ופירות'],['אוכמניות','g','ירקות ופירות'],
  ['חזה עוף','kg','בשר ועוף'],['עוף שלם','unit','בשר ועוף'],['שוקי עוף','kg','בשר ועוף'],['כנפיים','kg','בשר ועוף'],
  ['בקר טחון','kg','בשר ועוף'],['שייטל','kg','בשר ועוף'],['אנטריקוט','kg','בשר ועוף'],['סינטה','kg','בשר ועוף'],
  ['הודו טחון','kg','בשר ועוף'],['חזה הודו','kg','בשר ועוף'],['נקניקיות','g','בשר ועוף'],['שניצל','kg','בשר ועוף'],
  ['סלמון','kg','דגים ופירות ים'],['פילה דג','kg','דגים ופירות ים'],['טונה טרייה','kg','דגים ופירות ים'],['שרימפס','g','דגים ופירות ים'],
  ['לחם אחיד','unit','לחם ומאפים'],['לחם מלא','unit','לחם ומאפים'],['פיתות','unit','לחם ומאפים'],['לחמניות','unit','לחם ומאפים'],
  ['טורטיות','unit','לחם ומאפים'],['בצק עלים','unit','קפואים'],['פיצה קפואה','unit','קפואים'],['ירקות קפואים','g','קפואים'],
  ['תפוחי אדמה קפואים','g','קפואים'],['גלידה','l','קפואים'],['מים','l','שתייה'],['משקה מוגז','l','שתייה'],
  ['מיץ תפוזים','l','שתייה'],['קפה','g','שתייה'],['תה','unit','שתייה'],['בירה','l','שתייה'],['יין','l','שתייה'],
  ['שמפו','ml','שמפו וטיפוח'],['מרכך','ml','שמפו וטיפוח'],['סבון ידיים','ml','שמפו וטיפוח'],['סבון גוף','unit','שמפו וטיפוח'],
  ['קרם ידיים','ml','שמפו וטיפוח'],['משחת שיניים','ml','שמפו וטיפוח'],['דאודורנט','unit','שמפו וטיפוח'],['גביע גילוח','unit','שמפו וטיפוח'],
  ['נוזל כלים','l','ניקיון לבית'],['אקונומיקה','l','ניקיון לבית'],['אבקת כביסה','kg','ניקיון לבית'],['מרכך כביסה','l','ניקיון לבית'],
  ['מטליות','unit','ניקיון לבית'],['נייר טואלט','unit','ניקיון לבית'],['מגבות נייר','unit','ניקיון לבית'],['שקיות אשפה','unit','ניקיון לבית'],
  ['נייר אלומיניום','unit','חד פעמי'],['ניילון נצמד','unit','חד פעמי'],['מפות','unit','חד פעמי'],['צלחות חד פעמי','unit','חד פעמי'],
  ['כוסות חד פעמי','unit','חד פעמי'],['מגבונים','unit','מוצרי תינוקות'],['חיתולים','unit','מוצרי תינוקות'],['מזון לתינוק','g','מוצרי תינוקות'],
  ['בקבוק לתינוק','unit','מוצרי תינוקות'],['ויטמין','unit','מוצרי פארם'],['תחבושות','unit','מוצרי פארם'],['אלכוג׳ל','ml','מוצרי פארם'],
  ['אוכל לכלב','kg','בעלי חיים'],['חול חתולים','kg','בעלי חיים'],['חטיף לכלב','g','בעלי חיים'],['חטיף לחתול','g','בעלי חיים'],
];

function showLoading(text='טוען נתונים...') {
  const el = $('#loadingOverlay');
  if (!el) return;
  $('#loadingText').textContent = text;
  el.hidden = false;
}
function hideLoading() {
  const el = $('#loadingOverlay');
  if (el) el.hidden = true;
}

function updateAuthGate() {
  const screen = $('#authScreen');
  const appElements = document.querySelectorAll('.topbar, main, .bottom-nav');
  if (!screen) return;
  authGateActive = !currentUser;
  screen.hidden = !authGateActive;
  appElements.forEach(el => el.style.display = authGateActive ? 'none' : '');
  document.body.classList.toggle('auth-gate', authGateActive);
  if (authGateActive) setupAuthTabs();
  else {
    const rememberedTab = localStorage.getItem('authLastTab');
    if (rememberedTab) accountAuthTab = rememberedTab;
  }
}
function setupAuthTabs() {
  const tabs = document.querySelectorAll('#authTabs [data-auth-tab]');
  tabs.forEach(tab => {
    tab.classList.toggle('active', tab.dataset.authTab === accountAuthTab);
  });
  const signup = accountAuthTab === 'signup';
  $('#authNameField').hidden = !signup;
  $('#authDescription').textContent = signup
    ? 'יצירת חשבון לסנכרון כל הנתונים בין מכשירים.'
    : 'כניסה לחשבון הקיים שלך.';
  $('#authPassword').autocomplete = signup ? 'new-password' : 'current-password';
  $('#authSubmit').textContent = signup ? 'יצירת חשבון' : 'כניסה לחשבון';
  $('#forgotPasswordBtn').hidden = signup;
  const savedEmail = localStorage.getItem('rememberedEmail');
  if (savedEmail && $('#authEmail')) $('#authEmail').value = savedEmail;
  const remember = localStorage.getItem('rememberSupabaseSession') !== 'false';
  if ($('#rememberMe')) $('#rememberMe').checked = remember;
}
function setExternalAuthTab(tab) {
  accountAuthTab = tab;
  localStorage.setItem('authLastTab', tab);
  setupAuthTabs();
}
async function submitAuthScreen() {
  const email = $('#authEmail')?.value.trim();
  const password = $('#authPassword')?.value;
  const remember = $('#rememberMe')?.checked;
  if (!email || !password) return toast('מלא אימייל וסיסמה');
  localStorage.setItem('rememberSupabaseSession', remember ? 'true' : 'false');
  if (remember) localStorage.setItem('rememberedEmail', email);
  else localStorage.removeItem('rememberedEmail');
  if (accountAuthTab === 'signup') {
    const name = $('#authName')?.value.trim();
    if (!name) return toast('מלא שם מלא');
    await signUpWithEmail(name, email, password);
  } else {
    await signInWithEmailScreen(email, password);
  }
}

async function signUpWithEmail(name, email, password) {
  if (!supabaseClient) return toast('התחברות Supabase אינה מוגדרת');
  showLoading('יוצר חשבון...');
  const { data, error } = await supabaseClient.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: location.origin + location.pathname, data: { full_name: name } },
  });
  hideLoading();
  if (error) return toast(error.message);
  state.profileName = name;
  save();
  if (data?.session) {
    currentUser = data.session.user;
    updateAuthGate();
    renderAccountStatus();
  } else {
    toast('נשלח קישור אימות למייל');
  }
}
async function signInWithEmailScreen(email, password) {
  if (!supabaseClient) return toast('התחברות Supabase אינה מוגדרת');
  showLoading('מתחבר...');
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  hideLoading();
  if (error) return toast(error.message);
  currentUser = data?.session?.user || null;
  if (currentUser) {
    await loadUserState();
    updateAuthGate();
    renderAccountStatus();
  }
}

async function initSupabaseAuth() {
  try {
    let config = {};
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (res.ok) config = await res.json();
    } catch (_) {}
    if (!config.supabaseUrl || !config.supabaseAnonKey) {
      config.supabaseUrl = window.NEXT_PUBLIC_SUPABASE_URL || '';
      config.supabaseAnonKey = window.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    }
    if (!config.supabaseUrl || !config.supabaseAnonKey || !window.supabase) return;
    supabaseClient = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: localStorage.getItem('rememberSupabaseSession') === 'false' ? sessionStorage : localStorage,
      },
    });
    const { data } = await supabaseClient.auth.getSession();
    currentUser = data?.session?.user || null;
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      currentUser = session?.user || null;
      if (currentUser) loadUserState();
      renderAccountStatus();
      updateAuthGate();
    });
    if (currentUser) await loadUserState();
    renderAccountStatus();
    updateAuthGate();
  } catch (_) {
    supabaseClient = null;
  }
}

function greetingText() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'בוקר טוב';
  if (hour >= 12 && hour < 17) return 'צהריים טובים';
  if (hour >= 17 && hour < 22) return 'ערב טוב';
  return 'לילה טוב';
}
function accountDisplayName() {
  if (state.profileName?.trim()) return state.profileName.trim();
  const emailName = currentUser?.email?.split('@')[0]?.replace(/[._-]+/g,' ');
  const metaName = currentUser?.user_metadata?.full_name || currentUser?.user_metadata?.name;
  return metaName || emailName || '';
}
function renderAccountStatus() {
  const name = accountDisplayName();
  const greeting = $('#greetingLine');
  const dateLine = $('#todayLine');
  if (greeting) greeting.textContent = name ? greetingText() + ' ' + name : greetingText();
  if (dateLine) {
    dateLine.textContent = new Date().toLocaleDateString('he-IL', { weekday:'long', day:'numeric', month:'long' });
  }
  const accountButton = $('#accountHeaderBtn');
  if (accountButton) {
    accountButton.textContent = currentUser ? '👤 ' + (name || 'החשבון שלי') : '👤 כניסה';
  }
}
async function signInWithGoogle() {
  if (!supabaseClient) return toast('התחברות Supabase אינה מוגדרת');
  const remember = $('#rememberMe')?.checked !== false;
  localStorage.setItem('rememberSupabaseSession', remember ? 'true' : 'false');
  showLoading('פותח התחברות Google...');
  const redirectTo = location.origin + location.pathname;
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  });
  if (error) { hideLoading(); toast('כניסה נכשלה: ' + error.message); }
}
async function signInWithEmail(mode) {
  if (!supabaseClient) return toast('התחברות Supabase אינה מוגדרת');
  const email = $('#authEmail')?.value.trim();
  const password = $('#authPassword')?.value;
  const name = $('#authName')?.value.trim();
  const remember = $('#rememberMe')?.checked !== false;
  localStorage.setItem('rememberSupabaseSession', remember ? 'true' : 'false');
  if (!email || !password) return toast('מלא אימייל וסיסמה');
  if (mode === 'signup' && !name) return toast('מלא שם מלא');
  showLoading(mode === 'signup' ? 'יוצר חשבון...' : 'מתחבר...');
  const result = mode === 'signup'
    ? await supabaseClient.auth.signUp({ email, password, options: { emailRedirectTo: location.origin, data: { full_name: name } } })
    : await supabaseClient.auth.signInWithPassword({ email, password });
  hideLoading();
  if (result.error) return toast(result.error.message);
  if (mode === 'signup') {
    if (name) state.profileName = name;
    save();
    toast('נשלח אימות למייל או נוצר החשבון');
  } else {
    closeModal();
    renderAccountStatus();
    toast('התחברת בהצלחה');
  }
}
function setAccountAuthTab(tab) {
  accountAuthTab = tab;
  openAccount();
}
async function resetPassword() {
  if (!supabaseClient) return toast('התחברות Supabase אינה מוגדרת');
  const email = $('#authEmail')?.value.trim();
  if (!email) return toast('מלא אימייל לשחזור');
  showLoading('שולח קישור שחזור...');
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
  hideLoading();
  toast(error ? error.message : 'קישור שחזור נשלח לאימייל');
}
function openAccount() {
  const name = accountDisplayName();
  const email = currentUser?.email || '';
  if (currentUser) {
    openModal(`<h2>👤 החשבון שלי</h2>
      <label class="field">שם להצגה במעלה האתר<input type="text" id="profileName" value="${esc(state.profileName || name)}" placeholder="איך לפנות אליך?"></label>
      <p class="muted">${esc(email)}</p>
      <div class="row"><button class="btn" onclick="saveProfileName()">שמור שם</button><button class="btn ghost" onclick="confirmLogout()">התנתקות</button></div>
      <div class="modal-actions"><button class="btn ghost" onclick="closeModal()">סגור</button></div>`);
  } else {
    const signup = accountAuthTab === 'signup';
    openModal(`<h2>👤 החשבון שלי</h2>
      <div class="account-tabs">
        <button class="${signup?'active':''}" onclick="setAccountAuthTab('signup')">משתמש חדש</button>
        <button class="${!signup?'active':''}" onclick="setAccountAuthTab('signin')">משתמש קיים</button>
      </div>
      <p class="muted">${signup?'יצירת חשבון לסנכרון כל הנתונים בין מכשירים.':'כניסה לחשבון הקיים שלך.'}</p>
      <button class="btn google-btn" onclick="signInWithGoogle()">G כניסה באמצעות Google</button>
      <div class="auth-divider"><span>או באמצעות אימייל</span></div>
      ${signup?'<label class="field">שם מלא<input type="text" id="authName" autocomplete="name" placeholder="למשל: יונתן"></label>':''}
      <label class="field">אימייל<input type="email" id="authEmail" autocomplete="email" placeholder="name@example.com"></label>
      <label class="field">סיסמה<input type="password" id="authPassword" autocomplete="${signup?'new-password':'current-password'}" minlength="6" placeholder="לפחות 6 תווים"></label>
      <label class="remember-row"><input type="checkbox" id="rememberMe" checked><span>זכור אותי בכניסות הבאות</span></label>
      <button class="btn auth-submit" onclick="signInWithEmail('${signup?'signup':'signin'}')">${signup?'יצירת חשבון':'כניסה לחשבון'}</button>
      ${signup?'':`<button class="btn ghost auth-submit" onclick="resetPassword()">שכחתי סיסמה</button>`}
      <div class="modal-actions"><button class="btn ghost" onclick="closeModal()">סגור</button></div>`);
  }
}
function saveProfileName() {
  const name = $('#profileName')?.value.trim();
  if (!name) return toast('יש להזין שם');
  state.profileName = name;
  save();
  renderAccountStatus();
  closeModal();
  toast('השם עודכן');
}
function confirmLogout() {
  openModal(`<h2>התנתקות</h2>
    <p>האם אתה בטוח שאתה רוצה להתנתק מהחשבון?</p>
    <div class="row"><button class="btn" style="background:var(--red)" onclick="logoutAccount()">כן, להתנתק</button><button class="btn ghost" onclick="closeModal()">לא, להישאר מחובר</button></div>
    <div class="modal-actions"><button class="btn ghost" onclick="closeModal()">סגור</button></div>`);
}
async function logoutAccount() {
  if (supabaseClient) await supabaseClient.auth.signOut();
  currentUser = null;
  closeModal();
  renderAccountStatus();
  updateAuthGate();
  toast('התנתקת מהחשבון');
}

async function saveUserState() {
  if (!supabaseClient || !currentUser) return;
  await supabaseClient.from('user_state').upsert({
    user_id: currentUser.id,
    state,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
}

async function loadUserState() {
  if (!supabaseClient || !currentUser) return;
  const { data, error } = await supabaseClient
    .from('user_state')
    .select('state, updated_at')
    .eq('user_id', currentUser.id)
    .maybeSingle();
  if (error || !data?.state) return;
  const cloudRevised = new Date(data.state.revisedAt || data.updated_at || 0).getTime();
  const localRevised = new Date(state.revisedAt || 0).getTime();
  if (cloudRevised >= localRevised) {
    state = {
      ...defaultState(),
      ...data.state,
      settings: { ...defaultState().settings, ...(data.state.settings || {}) },
      dog: { ...defaultState().dog, ...(data.state.dog || {}), profile: { ...defaultState().dog.profile, ...((data.state.dog || {}).profile || {}) } },
    };
    localStorage.setItem('mealPlannerState', JSON.stringify(state));
    renderAll();
  } else {
    saveUserState();
  }
}

function save() {
  state.revisedAt = new Date().toISOString();
  try {
    localStorage.setItem('mealPlannerState', JSON.stringify(state));
  } catch (_) {
    toast('לא ניתן לשמור בדפדפן — ייתכן שהתמונות גדולות מדי');
  }
  fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(state) }).catch(() => {});
  saveUserState();
}
async function load() {
  try {
    const local = JSON.parse(localStorage.getItem('mealPlannerState') || 'null');
    if (local) {
      state = {
        ...defaultState(),
        ...local,
        settings: { ...defaultState().settings, ...(local.settings || {}) },
        dog: {
          ...defaultState().dog,
          ...(local.dog || {}),
          profile: { ...defaultState().dog.profile, ...((local.dog || {}).profile || {}) },
        },
      };
    }
  } catch (_) {}
  try {
    const res = await fetch('/api/state');
    const server = await res.json();
    if (server && Object.keys(server).length) {
      const localRevised = new Date(state.revisedAt || 0).getTime();
      const serverRevised = new Date(server.revisedAt || 0).getTime();
      if (!localRevised || serverRevised > localRevised) {
        state = {
          ...defaultState(),
          ...server,
          settings: { ...defaultState().settings, ...(server.settings || {}) },
          dog: { ...defaultState().dog, ...(server.dog || {}), profile: { ...defaultState().dog.profile, ...((server.dog || {}).profile || {}) } },
        };
        localStorage.setItem('mealPlannerState', JSON.stringify(state));
      } else if (localRevised) {
        fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(state) }).catch(() => {});
      }
    }
  } catch (_) {}
  if (!Object.keys(state.plan).length) generatePlan(false);
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, 2600);
}
function getAllRecipes() { return [...RECIPES, ...recipeLibrary, ...state.customRecipes]; }
function recipe(id) { return getAllRecipes().find(r => r.id === id); }
function planRecipe(day, meal) { return recipe(state.plan[day + '-' + meal]); }
function allowedRecipes(meal) {
  const s = state.settings;
  return RECIPES.filter(r => r.meal === meal)
    .filter(r => s.diet !== 'vegetarian' || r.vegetarian)
    .filter(r => s.diet !== 'vegan' || r.vegan)
    .filter(r => r.minutes <= s.maxMinutes || meal === 'lunch')
    .filter(r => !s.allergies || !s.allergies.split(',').map(x => x.trim()).filter(Boolean)
      .some(a => r.name.includes(a) || r.ingredients.some(i => i[0].includes(a))));
}
function generatePlan(announce = true) {
  const s = state.settings;
  const seed = Math.floor(Date.now() / 86400000);
  for (let day = 0; day < 7; day++) {
    for (const meal of ['breakfast', 'lunch', 'dinner']) {
      let pool = allowedRecipes(meal);
      if (s.shabbatMode && day >= 5) {
        const shab = pool.filter(r => r.shabbat);
        if (shab.length) pool = shab;
      }
      if (s.kidsMode) {
        const kids = pool.filter(r => r.kids);
        if (kids.length) pool = kids;
      }
      if (!pool.length) pool = RECIPES.filter(r => r.meal === meal);
      // בחירה מגוונת ויציבה, עם העדפה למתכונים זולים (פחות בשר) כשהתקציב נמוך
      const sorted = [...pool].sort((a, b) => costScore(a) - costScore(b));
      const cheapHalf = sorted.slice(0, Math.max(3, Math.ceil(sorted.length * (s.budget < 500 ? 0.5 : 0.85))));
      state.plan[day + '-' + meal] = cheapHalf[(seed + day * 3 + meal.length) % cheapHalf.length].id;
    }
  }
  state.checked = {};
  save();
  if (announce) toast('נבנה תפריט שבועי חדש 🎉');
}
function costScore(r) {
  // ציון עלות גס לפי סוג המרכיבים, רק לבחירת תפריט בתקציב — המחירים עצמם אמיתיים מהרשתות
  return r.ingredients.reduce((sum, i) => sum + (i[3] === 'בשר ועוף' ? 30 : i[3] === 'מוצרי חלב וביצים' ? 10 : 4), 0);
}
function swapMeal(day, meal) {
  const pool = allowedRecipes(meal).filter(r => r.id !== state.plan[day + '-' + meal]);
  if (!pool.length) return toast('אין עוד אפשרויות');
  state.plan[day + '-' + meal] = pool[Math.floor(Math.random() * pool.length)].id;
  save(); renderAll();
}
function shoppingItems() {
  const scale = state.settings.household / 4;
  const map = new Map();
  for (let day = 0; day < 7; day++) for (const meal of ['breakfast', 'lunch', 'dinner']) {
    const r = planRecipe(day, meal); if (!r) continue;
    for (const [name, qty, unit, dept, query] of r.ingredients) {
      const key = name + '|' + unit;
      if (!map.has(key)) map.set(key, { key, name, qty: 0, unit, dept, query });
      map.get(key).qty += qty * scale;
    }
  }
  for (const m of state.manualItems) {
    const key = 'manual-' + m.id;
    map.set(key, { key, name: m.name, qty: m.qty, unit: m.unit, dept: m.dept, query: m.name, manual: true });
  }
  // מלאי בית יורד מהרשימה
  const pantryNames = new Set(state.pantry.map(p => p.name));
  return [...map.values()].filter(i => !pantryNames.has(i.name))
    .map(i => {
      const override = state.shoppingOverrides[i.key];
      const qty = override?.qty != null ? Number(override.qty) : i.qty;
      let unit = override?.unit || i.unit;
      if (/עוף שלם|חסלט|תרנגול שלם/.test(i.name)) unit = 'unit';
      const dept = override?.dept || i.dept;
      const image = override?.image || i.image || null;
      return { ...i, qty: Math.round(Number(qty) * 100) / 100, unit, dept, image };
    });
}
function unitLabel(u) { return { kg: 'ק״ג', g: 'גרם', l: 'ליטר', ml: 'מ״ל', unit: 'יח׳' }[u] || u; }
function dayNutrition(day) {
  let kcal = 0, protein = 0;
  for (const meal of ['breakfast', 'lunch', 'dinner']) {
    const r = planRecipe(day, meal); if (r) { kcal += r.kcal; protein += r.protein; }
  }
  return { kcal, protein };
}
function recipePantryStatus(r) {
  const pantryNames = new Set(state.pantry.map(p => p.name.trim()).filter(Boolean));
  const missing = r.ingredients.filter(i => !pantryNames.has(i[0])).map(i => i[0]);
  const present = r.ingredients.length - missing.length;
  return { present, missing, total: r.ingredients.length };
}
function rankedRecipesForPantry(meal, limit = 3) {
  return getAllRecipes().filter(r => r.meal === meal).map(r => ({
    recipe: r,
    ...recipePantryStatus(r),
  })).sort((a, b) => {
    const aRatio = a.present / a.total;
    const bRatio = b.present / b.total;
    if (bRatio !== aRatio) return bRatio - aRatio;
    return a.missing.length - b.missing.length;
  }).slice(0, limit);
}
function mealCard(day, meal, big) {
  const r = planRecipe(day, meal); if (!r) return '';
  const fav = state.favorites.includes(r.id);
  const pantryStatus = recipePantryStatus(r);
  const pantryLabel = pantryStatus.missing.length
    ? `<span class="tag" style="background:#fff0ee;color:#b42d2d">חסרים ${pantryStatus.missing.length} מצרכים</span>`
    : '<span class="tag green">כל המצרכים בבית ✓</span>';
  return `<article class="card recipe-card" data-open-recipe="${esc(r.id)}" role="button" tabindex="0">
    <div class="meal-img ${r.color}">${r.emoji}</div>
    <p class="small muted">${MEAL_NAMES[meal]} · ⏱ ${r.minutes} דק׳ · ${r.kcal} קל׳ · ${r.protein} גרם חלבון</p>
    <h3>${esc(r.name)}</h3>
    <div class="tags">${r.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}${r.kids ? '<span class="tag green">ילדים אוהבים</span>' : ''}${pantryLabel}</div>
    <div class="row">
      <button class="btn ${big ? '' : 'small'}" onclick="openRecipe('${r.id}')">מתחילים לבשל</button>
      <button class="btn ghost small" onclick="swapMeal(${day},'${meal}')">🔀 החלפה</button>
      <button class="btn ghost small" onclick="toggleFav('${r.id}')">${fav ? '❤️' : '🤍'}</button>
    </div></article>`;
}
function toggleFav(id) {
  state.favorites = state.favorites.includes(id) ? state.favorites.filter(x => x !== id) : [...state.favorites, id];
  save(); renderAll();
}

/* ---------- מסך היום ---------- */
function renderToday() {
  const d = todayIdx();
  const dateStr = new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
  renderAccountStatus();
  const cmp = state.compare;
  const cheapest = cmp && cmp.chains.find(c => c.id === cmp.cheapestId);
  const spent = cheapest ? cheapest.total : null;
  const pct = spent ? Math.min(100, Math.round(spent / state.settings.budget * 100)) : 0;
  const nut = dayNutrition(d);
  $('#page-today').innerHTML = `
    <div class="hero">
      <h1>${dateStr}</h1>
      <p>הארוחה המומלצת לערב: <strong>${esc(planRecipe(d, 'dinner')?.name || '')}</strong></p>
      <div class="budget-row">
        <div><div class="small">תקציב שבועי</div><strong style="font-size:24px">${spent ? money(spent) + ' מתוך ' : ''}${money(state.settings.budget)}</strong></div>
        <button class="btn" onclick="goTab('prices')">${spent ? 'לראות השוואת מחירים' : 'לחשב סל זול'}</button>
      </div>
      <div class="progress"><div style="width:${pct}%"></div></div>
      ${spent && spent > state.settings.budget ? '<p style="margin-top:10px">⚠️ חרגנו מהתקציב — יש כפתור תקציב חכם בעמוד המחירים</p>' : ''}
    </div>
    <div class="kpi-row">
      <div class="kpi"><strong>${nut.kcal}</strong>קלוריות היום<br><span class="muted small">יעד ${state.settings.kcalGoal}</span></div>
      <div class="kpi"><strong>${nut.protein}g</strong>חלבון היום<br><span class="muted small">יעד ${state.settings.proteinGoal}g</span></div>
      <div class="kpi" role="button" tabindex="0" onclick="goTab('shopping')" onkeydown="if(event.key==='Enter')goTab('shopping')"><strong>${shoppingItems().length}</strong>פריטים ברשימת הקניות</div>
      <div class="kpi" role="button" tabindex="0" onclick="openSavedBaskets()" onkeydown="if(event.key==='Enter')openSavedBaskets()"><strong>${state.baskets.length}</strong>סלים שמורים</div>
    </div>
    <h2 class="section-title">הארוחות של היום</h2>
    <div class="grid">${['breakfast', 'lunch', 'dinner'].map(m => mealCard(d, m)).join('')}</div>
    <h2 class="section-title">מומלץ לפי מה שיש בבית</h2>
    <div class="grid">${['breakfast','lunch','dinner'].flatMap(meal =>
      rankedRecipesForPantry(meal, 1).map(({ recipe: r, present, missing, total }) => {
        const status = missing.length === 0 ? 'כל המצרכים בבית ✓' : present === 0 ? 'אין בבית כמעט מהמרכיבים' : `יש בבית ${present} מתוך ${total} — חסרים ${missing.length}`;
        const cls = missing.length === 0 ? 'green' : present === 0 ? '' : 'blue';
        return `<article class="card recipe-card" data-open-recipe="${esc(r.id)}" role="button" tabindex="0">
          <div class="meal-img ${r.color || ''}">${r.emoji || '🍽️'}</div>
          <p class="small muted">${MEAL_NAMES[meal]} · ⏱ ${r.minutes} דק׳</p>
          <h3>${esc(r.name)}</h3>
          <span class="tag ${cls}">${esc(status)}</span>
          ${missing.length ? `<p class="small muted">חסר: ${missing.slice(0,5).map(esc).join(' · ')}</p>` : ''}
          <div class="row" style="margin-top:10px"><button class="btn small" onclick="openRecipe('${r.id}')">למתכון</button>${missing.length?`<button class="btn ghost small" onclick="addMissingRecipeIngredients('${r.id}')">קנה מה שחסר</button>`:''}</div>
        </article>`;
      })
    ).join('')}</div>
    <h2 class="section-title">בקיצור</h2>
    <div class="feature-grid">
      <div class="feature" onclick="openAccount()"><span>👤</span>${currentUser?'החשבון שלי':'כניסה / הרשמה'}</div>
      <div class="feature" onclick="goTab('recipes')"><span>🍰</span>ספר מתכונים</div>
      <div class="feature" onclick="generatePlan();renderAll()"><span>🎲</span>תפריט חדש</div>
      <div class="feature" onclick="goTab('shopping')"><span>🛒</span>רשימת קניות</div>
      <div class="feature" onclick="goTab('prices');runCompare(false)"><span>🏷️</span>הסל הזול ביותר</div>
      <div class="feature" onclick="openPantry()"><span>🧺</span>מלאי בית</div>
      <div class="feature" onclick="openReceipt()"><span>🧾</span>סריקת קבלה</div>
      <div class="feature" onclick="openCookFromPantry()"><span>👨‍🍳</span>לבשל ממה שיש</div>
    </div>`;
}

/* ---------- תפריט ---------- */
function renderMenu() {
  const nut = dayNutrition(selectedDay);
  $('#page-menu').innerHTML = `
    <div class="row between"><h2 class="section-title" style="margin:0">התפריט השבועי</h2>
      <div class="row">
        <button class="btn ghost small" onclick="toggleShabbat()">${state.settings.shabbatMode ? '🕯️ מצב שבת פעיל' : '🕯️ מצב שבת'}</button>
        <button class="btn small" onclick="generatePlan();renderAll()">🎲 תפריט חדש</button>
      </div></div>
    <p class="muted">התפריט נבנה לפי תקציב ${money(state.settings.budget)}, ${state.settings.household} סועדים${state.settings.kidsMode ? ', מותאם לילדים' : ''}. לחיצה על החלפה מחליפה ארוחה.</p>
    <div class="day-strip">${DAY_NAMES.map((n, i) => `<button class="day-chip ${i === selectedDay ? 'active' : ''}" onclick="selectedDay=${i};renderMenu()">${n}${i === todayIdx() ? ' · היום' : ''}</button>`).join('')}</div>
    <p class="muted">יום ${DAY_NAMES[selectedDay]}: ${nut.kcal} קלוריות · ${nut.protein} גרם חלבון</p>
    <div class="grid">${['breakfast', 'lunch', 'dinner'].map(m => mealCard(selectedDay, m)).join('')}</div>
    <h2 class="section-title">חיפוש מתכון</h2>
    <div class="row" style="margin-bottom:10px">
      <button class="btn" onclick="openCustomRecipe()">➕ מתכון שלי</button>
      <span class="muted small">${state.customRecipes.length} מתכונים אישיים</span>
    </div>
    <input type="text" id="recipeSearch" placeholder="למשל: עוף, עדשים, פסטה..." oninput="searchRecipes(this.value)">
    <div id="searchResults" style="margin-top:12px">
      <div class="grid">${RECIPES.slice(0, 6).map(r => `<article class="card recipe-card" data-open-recipe="${esc(r.id)}" role="button" tabindex="0"><div class="meal-img ${r.color}">${r.emoji}</div><p class="small muted">${MEAL_NAMES[r.meal]} · ${r.minutes} דק׳</p><h3>${esc(r.name)}</h3><button class="btn small" onclick="openRecipe('${r.id}')">למתכון המלא</button></article>`).join('')}</div>
    </div>
    ${state.favorites.length ? `<h2 class="section-title">❤️ המועדפים שלי</h2><div class="grid">${state.favorites.map(id => { const r = recipe(id); return r ? `<article class="card recipe-card" data-open-recipe="${esc(r.id)}" role="button" tabindex="0"><div class="meal-img ${r.color}">${r.emoji}</div><h3>${esc(r.name)}</h3><button class="btn small" onclick="openRecipe('${r.id}')">למתכון</button></article>` : ''; }).join('')}</div>` : ''}`;
}
function searchRecipes(q) {
  q = q.trim();
  const box = $('#searchResults'); if (!box) return;
  const recipes = getAllRecipes();
  if (!q) {
    box.innerHTML = `<div class="grid">${recipes.slice(0, 9).map(r => `<article class="card recipe-card" data-open-recipe="${esc(r.id)}" role="button" tabindex="0"><div class="meal-img ${r.color || ''}">${r.emoji || '🍽️'}</div><p class="small muted">${MEAL_NAMES[r.meal] || r.category || 'מתכון'} · ${r.minutes} דק׳</p><h3>${esc(r.name)}</h3><button class="btn small" onclick="openRecipe('${r.id}')">למתכון המלא</button></article>`).join('')}</div>`;
    return;
  }
  let found = recipes.filter(r => r.name.includes(q) || r.ingredients.some(i => i[0].includes(q)));
  if (!found.length) {
    const tokens = q.split(/\s+/).filter(Boolean);
    found = recipes.map(r => {
      const text = (r.name + ' ' + r.ingredients.map(i=>i[0]).join(' ') + ' ' + (r.category||'')).toLowerCase();
      const score = tokens.reduce((sum,t)=>sum+(text.includes(t)?1:0),0);
      return { r, score };
    }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,12).map(x=>x.r);
  }
  box.innerHTML = found.length
    ? `<p class="muted small">${q === 'פסטה' ? 'תוצאות שמתאימות לחיפוש פסטה:' : 'תוצאות ומתכונים דומים:'}</p><div class="grid">${found.slice(0,24).map(r => `<article class="card recipe-card" data-open-recipe="${esc(r.id)}" role="button" tabindex="0">${r.image ? `<img class="recipe-photo" src="${esc(r.image)}" alt="${esc(r.name)}" loading="lazy">` : `<div class="meal-img ${r.color||''}">${r.emoji||'🍽️'}</div>`}<p class="small muted">${r.category||MEAL_NAMES[r.meal]||'מתכון'} · ${r.minutes||30} דק׳</p><h3>${esc(r.name)}</h3><div class="row"><button class="btn small" onclick="openRecipe('${r.id}')">למתכון</button><button class="btn ghost small" onclick="putInPlan('${r.id}')">שים בתפריט היום</button></div></article>`).join('')}</div>`
    : '<div class="card"><strong>לא נמצא תוצאה מדויקת</strong><p class="muted">נסו לחפש לפי סוג ארוחה או מצרך, למשל: עוף, עוגה, מרק, שייק.</p></div>';
}
function putInPlan(id) {
  const r = recipe(id); state.plan[selectedDay + '-' + r.meal] = id; save(); renderAll(); toast('המתכון נכנס לתפריט');
}
function toggleShabbat() {
  state.settings.shabbatMode = !state.settings.shabbatMode;
  generatePlan(false); save(); renderAll();
  toast(state.settings.shabbatMode ? 'מצב שבת: שישי־שבת בלי בישול בשבת, כמויות לאורחים בהגדרות' : 'מצב שבת כבוי');
}

/* ---------- מתכון + טיימר ---------- */
function openRecipe(id) {
  const r = recipe(id); if (!r) return;
  const scale = state.settings.household / 4;
  const status = recipePantryStatus(r);
  const pantryNames = new Set(state.pantry.map(p => p.name.trim()).filter(Boolean));
  openModal(`
    ${r.image ? `<img src="${r.image}" alt="${esc(r.name)}" style="width:100%;max-height:260px;object-fit:cover;border-radius:16px">` : `<div class="meal-img ${r.color}" style="height:150px">${r.emoji}</div>`}
    <h2>${esc(r.name)}</h2>
    <p class="muted">⏱ ${r.minutes} דקות · ${r.kcal} קלוריות · ${r.protein} גרם חלבון · ל-${state.settings.household} סועדים</p>
    <div class="tags">${r.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
    ${r.id.startsWith('custom-') ? `<div class="row no-print"><button class="btn ghost small" onclick="openCustomRecipeForEdit('${r.id}')">✏️ עריכת מתכון</button><button class="btn ghost small" style="color:var(--red)" onclick="deleteCustomRecipe('${r.id}')">מחק מתכון</button></div>` : ''}
    <div class="card" style="margin:12px 0;background:${status.missing.length ? '#fff7f5' : '#f1faf4'}">
      <strong>${status.missing.length ? `חסרים ${status.missing.length} מצרכים` : 'כל המצרכים בבית ✓'}</strong>
      ${status.missing.length ? `<p class="small muted">חסר: ${status.missing.map(esc).join(' · ')}</p>` : `<p class="small muted">יש בבית ${status.present} מתוך ${status.total} המצרכים.</p>`}
    </div>
    <h3>מצרכים</h3>
    <ul>${r.ingredients.map(i => `<li>${pantryNames.has(i[0]) ? '✅' : '🛒'} ${esc(i[0])} — ${Math.round(i[1] * scale * 100) / 100} ${unitLabel(i[2])}</li>`).join('')}</ul>
    <h3>שלבי הכנה מפורטים</h3>
    <ol>${r.steps.map((s, i) => `<li style="margin:8px 0"><strong>שלב ${i + 1}:</strong> ${esc(s)}</li>`).join('')}</ol>
    <h3>טיפים להכנה</h3>
    <ul><li>הוציאו את כל המצרכים מראש, שטפו וחתכו לפי הצורך.</li>
      <li>השוו בין הזמן בשלב והמצב במתכון: בסמוך לסיום החזקו אש נמוכה כדי למנוע שריפה.</li>
      <li>בדקו שהבשר והדגים מבושלים לחלוטין ושהאורז/קטניות רכים לפני הגשה.</li></ul>
    <div class="row">
      <button type="button" class="btn small" onclick="showSimilarRecipes('${r.id}')">🔎 עוד מתכונים דומים</button>
      ${status.missing.length ? '<button class="btn ghost small" onclick="addRecipeMissingToPantry(\'' + r.id + '\')">הוסף את החסרים לרשימה</button>' : ''}
    </div>
    <h3>טיימר בישול</h3>
    <div class="timer" id="timerDisplay">${r.minutes}:00</div>
    <div class="row" style="justify-content:center">
      <button class="btn" onclick="startTimer(${r.minutes})">▶ התחל</button>
      <button class="btn ghost" onclick="stopTimer()">עצור</button>
      <button class="btn secondary" onclick="addLeftover('${r.id}')">נשאר אוכל למחר</button>
    </div>
    <p class="row" style="margin-top:16px"><button class="btn ghost" onclick="closeModal()">סגור</button></p>`);
}
function showSimilarRecipes(id) {
  const r = recipe(id); if (!r) return;
  closeModal();
  goTab('menu');
  const query = r.ingredients.map(i => i[0]).find(name => name) || r.name;
  setTimeout(() => {
    const input = $('#recipeSearch');
    if (input) {
      input.value = query;
      searchRecipes(query);
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 0);
  toast('הוצגו מתכונים דומים לפי מצרכים');
}
function addRecipeMissingToPantry(id) {
  const r = recipe(id); if (!r) return;
  const pantryNames = new Set(state.pantry.map(p => p.name.trim()).filter(Boolean));
  let added = 0;
  r.ingredients.filter(i => !pantryNames.has(i[0])).forEach(i => {
    const exists = state.manualItems.some(m => m.name === i[0]);
    if (!exists) {
      state.manualItems.push({
        id: Date.now() + added,
        name: i[0],
        qty: i[1] * (state.settings.household / 4),
        unit: i[2],
        dept: i[3] || 'אחר',
      });
      added++;
    }
  });
  save();
  renderAll();
  toast(added ? added + ' מצרכים נוספו לרשימת הקניות' : 'כל המצרכים כבר נמצאים ברשימה');
}
function openCustomRecipe() {
  openCustomRecipeForEdit(null);
}
function openCustomRecipeForEdit(id) {
  const existing = id ? state.customRecipes.find(r => r.id === id) : null;
  const ingredientText = existing ? existing.ingredients.map(i => i[0] + ' - ' + i[1] + ' ' + unitLabel(i[2])).join('\n') : '';
  const stepsText = existing ? existing.steps.join('\n') : '';
  openModal(`<h2>${existing ? '✏️ עריכת מתכון אישי' : '➕ הוספת מתכון אישי'}</h2>
    <p class="muted">הכנס טקסט במפורש. ניתן לצרף תמונה לרפלקס; לצרכי OCR מלא/חליטה מתמונה דרוש AI חיצוני.</p>
    <label class="field">שם המתכון<input type="text" id="customName" value="${esc(existing?.name || '')}" placeholder="למשל: קוסקוס ירקות"></label>
    <label class="field">סוג ארוחה<select id="customMeal">${Object.entries(MEAL_NAMES).map(([k,v])=>`<option value="${k}" ${existing?.meal === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="field">זמן הכנה בדקות<input type="number" id="customMinutes" value="${existing?.minutes || 30}" min="1"></label>
    <label class="field">מצרכים <small>שורה לכל מצרך: שם - כמות יחידה</small><textarea id="customIngredients" rows="6" placeholder="ביצים - 4 יח׳&#10;קמח - 300 גרם&#10;עגבניות - 2 יח׳">${esc(ingredientText)}</textarea></label>
    <label class="field">שלבי הכנה <small>שורה לכל שלב</small><textarea id="customSteps" rows="7" placeholder="חמים את התנור ל-180 מעלות&#10;מערבבים את הקמח והביצים&#10;אופים עד זהוב">${esc(stepsText)}</textarea></label>
    <label class="field">תמונה של המתכון / רשימת המצרכים<input type="file" accept="image/*" capture="environment" id="customImage"></label>
    <p class="muted small">Gemini יכול לחלץ מצרכים ושלבים מטקסט או מתמונה. התמונה נשמרת עם המתכון.</p>
    <div class="row"><button type="button" class="btn ghost" onclick="parseRecipeWithGemini()">✨ נתח טקסט/תמונה עם Gemini</button></div>
    <div class="row"><button class="btn" onclick="saveCustomRecipe(${existing ? `'${existing.id}'` : 'null'})">שמור את המתכון</button>${existing ? `<button class="btn ghost" style="color:var(--red)" onclick="deleteCustomRecipe('${existing.id}')">מחק מתכון</button>` : ''}<button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
async function parseRecipeWithGemini() {
  const textParts = [
    $('#customName').value.trim(),
    $('#customIngredients').value.trim(),
    $('#customSteps').value.trim(),
  ].filter(Boolean);
  const file = $('#customImage').files[0];
  if (!textParts.length && !file) return toast('הוסף טקסט או תמונה לניתוח');
  toast('Gemini מנתח את המתכון...');
  showLoading('Gemini מנתח את המתכון...');
  const finish = async image => {
    try {
      const res = await fetch('/api/recipes/parse', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: textParts.join('\n'), image: image || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'הניתוח נכשל');
      if (data.name) $('#customName').value = data.name;
      if (data.meal) $('#customMeal').value = data.meal;
      if (data.minutes) $('#customMinutes').value = data.minutes;
      if (Array.isArray(data.ingredients)) $('#customIngredients').value = data.ingredients.join('\n');
      if (Array.isArray(data.steps)) $('#customSteps').value = data.steps.join('\n');
      toast('המתכון חולץ — בדוק ושמור');
    } catch (e) {
      toast('לא ניתן לנתח כרגע: ' + e.message);
    } finally {
      hideLoading();
    }
  };
  if (file) {
    if (file.size > 1_500_000) return toast('התמונה גדולה מדי — עד 1.5MB');
    const reader = new FileReader();
    reader.onload = () => finish(reader.result);
    reader.onerror = () => finish(null);
    reader.readAsDataURL(file);
  } else finish(null);
}
function deleteCustomRecipe(id) {
  if (!confirm('למחוק את המתכון האישי?')) return;
  state.customRecipes = state.customRecipes.filter(r => r.id !== id);
  for (const key of Object.keys(state.plan)) if (state.plan[key] === id) delete state.plan[key];
  save();
  closeModal();
  renderAll();
  toast('המתכון נמחק');
}
function parseCustomIngredient(line) {
  const clean = line.replace(/^[\d٠-٩]+[).:-]?\s*/, '').replace(/\u202c/g,'').trim();
  let name = clean, qty = 1, unit = 'unit';
  const parts = clean.split(/\s+(?:-|—)\s+|[:،]/);
  if (parts.length >= 2) name = parts[0].trim();
  const amountMatch = clean.match(/(?:-|—|:)?\s*([0-9]+(?:\.[0-9]+)?)\s*(ק"ג|קג|גרם|ג׳|g|ליטר|מ"ל|ml|יח׳|יחידות|unit)?/i);
  if (amountMatch) {
    qty = Number(amountMatch[1]) || 1;
    const u = (amountMatch[2] || '').toLowerCase();
    unit = /ק"ג|קג|גרם|g/i.test(u) ? (/ק"ג|קג/.test(u) ? 'kg' : 'g') : /ליטר|l/i.test(u) ? 'l' : /מ"ל|ml/i.test(u) ? 'ml' : 'unit';
  }
  if (!name) name = clean || 'מצרך';
  return [name, qty, unit, 'אחר', name];
}
function saveCustomRecipe(editId = null) {
  const name = $('#customName').value.trim();
  const ingredientsText = $('#customIngredients').value.trim();
  const stepsText = $('#customSteps').value.trim();
  if (!name || !ingredientsText || !stepsText) return toast('מלא שם, מצרכים ושלבי הכנה');
  const ingredients = ingredientsText.split(/\n|;/).map(x=>x.trim()).filter(Boolean).map(parseCustomIngredient);
  const steps = stepsText.split(/\n|;/).map(x=>x.trim().replace(/^[\d٠-٩]+[).:-]?\s*/, '')).filter(Boolean);
  const file = $('#customImage').files[0];
  const finish = image => {
    const recipeObject = {
      id: editId || 'custom-' + Date.now(),
      meal: $('#customMeal').value,
      name,
      emoji: '🍽️',
      color: '',
      minutes: Number($('#customMinutes').value) || 30,
      tags: ['מתכון אישי'],
      kcal: 0,
      protein: 0,
      kids: false,
      ingredients,
      steps,
      image: image || (editId ? (state.customRecipes.find(r => r.id === editId)?.image || null) : null),
      source: 'מתכון אישי',
    };
    if (editId) {
      state.customRecipes = state.customRecipes.map(r => r.id === editId ? recipeObject : r);
    } else {
      state.customRecipes.unshift(recipeObject);
    }
    save();
    closeModal();
    renderAll();
    toast(editId ? 'המתכון עודכן' : 'המתכון נשמר ונוסף לחיפוש');
  };
  if (file) {
    if (file.size > 1_500_000) return toast('התמונה גדולה מדי — בחר תמונה עד 1.5MB');
    const reader = new FileReader();
    reader.onload = () => finish(reader.result);
    reader.onerror = () => finish(null);
    reader.readAsDataURL(file);
  } else finish(null);
}
function startTimer(minutes) {
  stopTimer();
  let left = minutes * 60;
  const show = () => { const el = $('#timerDisplay'); if (el) el.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'); };
  show();
  timerInt = setInterval(() => {
    left--; show();
    if (left <= 0) { stopTimer(); toast('⏰ הזמן נגמר, בתיאבון!'); try { new AudioContext().createOscillator().start(); } catch (_) {} }
  }, 1000);
}
function stopTimer() { if (timerInt) clearInterval(timerInt); timerInt = null; }
function addLeftover(id) {
  state.leftovers.unshift({ id: Date.now(), recipeId: id, date: new Date().toISOString() });
  save(); toast('נשמר כשאריות — יוצע לארוחת מחר בעמוד עוד'); closeModal();
}

/* ---------- קניות ---------- */
function normalizedSearch(value) {
  return String(value || '').trim().toLowerCase()
    .replace(/[״׳"]/g,'')
    .replace(/יות$/,'')
    .replace(/ים$/,'');
}
function findCatalogMatches(query) {
  const normalized = normalizedSearch(query);
  if (!normalized) return [];
  let matches = SUPER_MARKET_CATALOG.map(([name, unit, dept]) => {
    const n = normalizedSearch(name);
    let score = n === normalized ? 100 : n.startsWith(normalized) ? 80 : n.includes(normalized) ? 60 : normalized.includes(n) ? 40 : 0;
    return { name, unit, dept, score };
  }).filter(x => x.score).sort((a,b) => b.score-a.score).slice(0,12);
  if (!matches.length && normalized.length >= 3) {
    matches = SUPER_MARKET_CATALOG.map(([name, unit, dept]) => {
      const n = normalizedSearch(name);
      const shared = [...normalized].filter((c, idx) => n[idx] === c).length;
      const score = normalized.length ? Math.round(shared / normalized.length * 50) : 0;
      return { name, unit, dept, score };
    }).filter(x => x.score >= 20).sort((a,b) => b.score-a.score).slice(0,12);
  }
  return matches;
}
function renderShopping() {
  const items = shoppingItems();
  const search = shoppingSearchQuery.trim();
  const filtered = search
    ? items.filter(i => normalizedSearch(i.name).includes(normalizedSearch(search)) || normalizedSearch(i.key).includes(normalizedSearch(search)))
    : items;
  const catalogMatches = search
    ? (catalogSearchResults.length ? catalogSearchResults : findCatalogMatches(search))
    : [];
  const doneCount = items.filter(i => state.checked[i.key]).length;
  const visible = filtered.slice(0, shoppingVisibleCount);
  const byDept = {};
  for (const i of visible) (byDept[i.dept] = byDept[i.dept] || []).push(i);
  $('#page-shopping').innerHTML = `
    <div class="row between"><h2 class="section-title" style="margin:0">רשימת קניות</h2>
      <div class="row no-print">
        <button class="btn ghost small" onclick="copyList()">📋 העתק</button>
        <button class="btn ghost small" onclick="shareList()">↗ שיתוף</button>
        <button class="btn ghost small" onclick="window.print()">🖨️ הדפסה</button>
      </div></div>
    <div class="shopping-toolbar no-print">
      <input type="search" id="shoppingSearch" value="${esc(search)}" placeholder="חיפוש מוצר, למשל חלב או נייר..." oninput="updateShoppingSearch(this.value)" aria-label="חיפוש מוצר">
      <div class="row" style="margin-top:8px">
      <button class="btn small" onclick="saveShoppingBasket()">💾 שמור סל קניות</button>
      <button class="btn ghost small" onclick="openSavedShoppingBaskets()">📚 סלים שמורים</button>
      </div>
      <div class="quick-shopping">${(state.favoriteShoppingProducts||[]).slice(0,6).map(p=>`<button class="quick-chip" onclick="addCatalogItem('${esc(p.name)}','${p.unit}','${esc(p.dept)}',${p.qty||1})">⭐ ${esc(p.name)}</button>`).join('')}<button class="quick-chip" onclick="openShoppingTemplates()">⚡ תבניות סל</button></div>
    </div>
    ${search ? `<div class="catalog-search card" style="margin:10px 0">
      <div class="row between"><strong>תוצאות מוצרי סופר</strong><span class="muted small">${catalogMatches.length} תוצאות</span></div>
      ${catalogMatches.length ? `<div class="catalog-grid">${catalogMatches.map(p=>`
        <article class="catalog-item">
          <span class="shopping-thumb catalog-thumb" data-catalog-name="${esc(p.name)}">🛒</span>
          <strong>${esc(p.name)}</strong>
          <span class="muted small">${esc(p.dept)}</span>
          ${p.price != null ? `<span class="muted small">₪${Number(p.price).toFixed(2)} · ${esc(p.chain||'')}</span>` : ''}
          <div class="row"><button class="btn small" onclick="addCatalogItem('${esc(p.name)}','${p.unit}','${esc(p.dept)}',${p.qty || 1})">+ הוסף לסל</button><button class="btn ghost small" onclick="toggleFavoriteProduct('${esc(p.name)}','${p.unit}','${esc(p.dept)}')">${state.favoriteShoppingProducts?.some(f=>f.name===p.name)?'★':'☆'}</button></div>
        </article>`).join('')}</div>` : '<p class="muted">אין מוצר מתאים. ניתן להוסיף מוצר ידנית למטה.</p>'}
    </div>` : ''}
    <p class="muted">מסודרת לפי מחלקות, בלי מה שכבר יש בבית. סומנו ${doneCount} מתוך ${items.length}.</p>
    <div class="progress" style="background:#eadfce"><div style="width:${items.length ? doneCount / items.length * 100 : 0}%"></div></div>
    <div class="card" style="margin-top:14px">
      ${DEPTS.filter(d => byDept[d]).map(d => `
        <div class="dept">${esc(d)}</div>
        ${byDept[d].map(i => shoppingItemCard(i)).join('')}`).join('') || '<p class="muted">לא נמצאו פריטים</p>'}
      <div id="shoppingLoadMore" style="height:1px"></div>
      ${visible.length < filtered.length ? '<p class="muted small" style="text-align:center">טוען יותר בגלילה...</p>' : ''}
    </div>
    <div class="card no-print" style="margin-top:14px">
      <h3>הוספת פריט ידנית</h3>
      <div class="row">
        <input type="text" id="manualName" placeholder="שם המוצר" style="flex:2">
        <input type="number" id="manualQty" value="1" min="0.1" step="0.1" style="flex:1">
        <select id="manualUnit" style="flex:1"><option value="unit">יח׳</option><option value="kg">ק״ג</option><option value="g">גרם</option><option value="l">ליטר</option><option value="ml">מ״ל</option></select>
        <select id="manualDept" style="flex:1">${DEPTS.map(d=>`<option>${esc(d)}</option>`).join('')}</select>
        <button class="btn" onclick="addManual()">הוסף</button>
      </div>
    </div>
    <p class="no-print" style="margin-top:14px"><button class="btn" style="width:100%" onclick="goTab('prices');runCompare(false)">🏷️ איפה הסל הזה הכי זול?</button></p>`;
  setupShoppingInfiniteScroll();
}
function addCatalogItem(name, unit, dept, qty) {
  const existing = state.manualItems.find(m => m.name === name);
  const addQty = Number(qty) || (unit === 'unit' ? 1 : unit === 'g' ? 500 : unit === 'ml' ? 500 : 1);
  if (existing) {
    existing.qty = (Number(existing.qty) || 0) + addQty;
  } else {
    state.manualItems.push({
      id: Date.now(),
      name,
      qty: addQty,
      unit,
      dept,
      catalog: true,
    });
  }
  shoppingSearchQuery = '';
  save();
  renderShopping();
  renderToday();
  toast(name + ' נוסף לסל');
}
function toggleFavoriteProduct(name, unit, dept) {
  state.favoriteShoppingProducts = state.favoriteShoppingProducts || [];
  const exists = state.favoriteShoppingProducts.find(p => p.name === name);
  state.favoriteShoppingProducts = exists
    ? state.favoriteShoppingProducts.filter(p => p.name !== name)
    : [{ name, unit, dept, qty: unit === 'unit' ? 1 : unit === 'g' ? 500 : unit === 'kg' ? 1 : unit === 'ml' ? 500 : 1 }, ...state.favoriteShoppingProducts].slice(0,20);
  save();
  renderShopping();
  toast(exists ? 'המוצר הוסר מהמועדפים' : 'המוצר נשמר כמוצר אהוב');
}
function openShoppingTemplates() {
  const templates = [
    { name:'סל בסיס שבועי', items:[['חלב','l','מוצרי חלב וביצים'],['לחם אחיד','unit','לחם ומאפים'],['ביצים','unit','מוצרי חלב וביצים'],['עגבניות','kg','ירקות ופירות'],['מלפפון','kg','ירקות ופירות']] },
    { name:'סל ניקיון', items:[['נוזל כלים','l','ניקיון לבית'],['אקונומיקה','l','ניקיון לבית'],['אבקת כביסה','kg','ניקיון לבית'],['נייר טואלט','unit','ניקיון לבית']] },
    { name:'סל בישול מהיר', items:[['פסטה','g','מזווה'],['רסק עגבניות','unit','מזווה'],['ביצים','unit','מוצרי חלב וביצים'],['גבינה צהובה','g','מוצרי חלב וביצים']] },
  ];
  openModal(`<h2>⚡ תבניות סל מהירות</h2><p class="muted">בחר תבנית מוכנה וערוך אותה לפני קנייה.</p>
    ${templates.map((t,idx)=>`<div class="card" style="margin:10px 0"><div class="row between"><strong>${esc(t.name)}</strong><button class="btn small" onclick="applyShoppingTemplate(${idx})">הוסף את הסל</button></div><p class="muted small">${t.items.map(i=>esc(i[0])).join(' · ')}</p></div>`).join('')}
    <div class="modal-actions"><button class="btn ghost" onclick="closeModal()">סגור</button></div>`);
}
function applyShoppingTemplate(idx) {
  const templates = [
    [['חלב','l','מוצרי חלב וביצים'],['לחם אחיד','unit','לחם ומאפים'],['ביצים','unit','מוצרי חלב וביצים'],['עגבניות','kg','ירקות ופירות'],['מלפפון','kg','ירקות ופירות']],
    [['נוזל כלים','l','ניקיון לבית'],['אקונומיקה','l','ניקיון לבית'],['אבקת כביסה','kg','ניקיון לבית'],['נייר טואלט','unit','ניקיון לבית']],
    [['פסטה','g','מזווה'],['רסק עגבניות','unit','מזווה'],['ביצים','unit','מוצרי חלב וביצים'],['גבינה צהובה','g','מוצרי חלב וביצים']],
  ];
  for (const [name,unit,dept] of (templates[idx]||[])) addCatalogItem(name,unit,dept,unit==='unit'?1:unit==='g'?500:unit==='kg'?1:1);
  closeModal();
  toast('תבנית הסל נוספה');
}
function shoppingItemCard(i) {
  const manualId = i.manual ? i.key.replace('manual-', '') : null;
  return `<div class="shopping-row ${state.checked[i.key] ? 'done' : ''}">
    <label class="shopping-check">
      <input type="checkbox" ${state.checked[i.key] ? 'checked' : ''} onchange="toggleChecked('${esc(i.key)}',this.checked)">
      <span class="shopping-thumb" id="thumb-${esc(i.key).replace(/[^a-zA-Z0-9_-]/g,'-')}">${i.image ? `<img src="${i.image}" alt="${esc(i.name)}">` : '🛒'}</span>
      <strong>${esc(i.name)}</strong>
    </label>
    <div class="quantity-control">
      <button type="button" class="qty-btn" aria-label="הפחת כמות" onclick="changeShoppingQty('${esc(i.key)}',-1)">−</button>
      <input type="number" min="0.01" step="${i.unit === 'unit' ? '1' : i.unit === 'g' ? '50' : i.unit === 'ml' ? '100' : '0.1'}" value="${esc(i.qty)}" onchange="setShoppingQty('${esc(i.key)}',this.value)" aria-label="כמות ${esc(i.name)}">
      <select onchange="setShoppingUnit('${esc(i.key)}',this.value)" aria-label="יחידה">
        <option value="unit" ${i.unit==='unit'?'selected':''}>יח׳</option>
        <option value="kg" ${i.unit==='kg'?'selected':''}>ק״ג</option>
        <option value="g" ${i.unit==='g'?'selected':''}>גרם</option>
        <option value="l" ${i.unit==='l'?'selected':''}>ליטר</option>
        <option value="ml" ${i.unit==='ml'?'selected':''}>מ״ל</option>
      </select>
      <button type="button" class="qty-btn" aria-label="הגדל כמות" onclick="changeShoppingQty('${esc(i.key)}',1)">+</button>
    </div>
    ${manualId ? `<div class="row"><button class="btn ghost small" onclick="editManual(${manualId})">ערוך</button><button class="btn ghost small" onclick="removeManual(${manualId})">מחק</button></div>` : ''}
  </div>`;
}
async function loadShoppingImage(item) {
  if (item.image || state.shoppingOverrides[item.key]?.image) return;
  if ((state.shoppingImageFailed || []).includes(item.key)) return;
  const thumbId = 'thumb-' + String(item.key).replace(/[^a-zA-Z0-9_-]/g, '-');
  try {
    const res = await fetch('/api/product/image?q=' + encodeURIComponent(item.name));
    const data = await res.json();
    if (!res.ok || !data.image) {
      state.shoppingImageFailed = [...new Set([...(state.shoppingImageFailed || []), item.key])];
      save();
      return;
    }
    state.shoppingOverrides[item.key] = { ...(state.shoppingOverrides[item.key] || {}), image: data.image };
    save();
    const thumb = $('#' + thumbId);
    if (thumb) thumb.innerHTML = `<img src="${esc(data.image)}" alt="${esc(item.name)}">`;
  } catch (_) {}
}
async function loadCatalogImage(name, thumb) {
  try {
    const res = await fetch('/api/product/image?q=' + encodeURIComponent(name));
    const data = await res.json();
    if (res.ok && data.image) thumb.innerHTML = `<img src="${esc(data.image)}" alt="${esc(name)}">`;
  } catch (_) {}
}
let catalogSearchTimer = null;
async function searchRealCatalog(query) {
  clearTimeout(catalogSearchTimer);
  const text = query.trim();
  if (text.length < 2) { catalogSearchResults = []; renderShopping(); return; }
  catalogSearchTimer = setTimeout(async () => {
    try {
      const res = await fetch('/api/catalog/search?q=' + encodeURIComponent(text));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'חיפוש המוצרים נכשל');
      catalogSearchResults = Array.isArray(data.products) ? data.products : [];
      if (!catalogSearchResults.length) {
        catalogSearchResults = findCatalogMatches(text).map(p => ({ name:p.name, unit:p.unit, dept:p.dept, qty:p.unit==='unit'?1:p.unit==='kg'?1:p.unit==='g'?500:p.unit==='l'?1:p.unit==='ml'?500:1, price:null, chain:'קטלוג כללית' }));
      }
      renderShopping();
    } catch (_) {
      catalogSearchResults = findCatalogMatches(text).map(p => ({ name:p.name, unit:p.unit, dept:p.dept, qty:1, price:null, chain:'קטלוג כללית' }));
      renderShopping();
    }
  }, 180);
}
function updateShoppingSearch(value) {
  shoppingSearchQuery = value;
  shoppingVisibleCount = 15;
  catalogSearchResults = [];
  searchRealCatalog(value);
  renderShopping();
  const input = $('#shoppingSearch');
  if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
}
function setupShoppingInfiniteScroll() {
  const target = $('#shoppingLoadMore');
  const visibleItems = shoppingItems().filter(i =>
    !shoppingSearchQuery.trim() || normalizedSearch(i.name).includes(normalizedSearch(shoppingSearchQuery)) || normalizedSearch(i.key).includes(normalizedSearch(shoppingSearchQuery))
  ).slice(0, shoppingVisibleCount);
  visibleItems.forEach((i, idx) => setTimeout(() => loadShoppingImage(i), idx * 60));
  document.querySelectorAll('[data-catalog-name]').forEach((thumb, idx) => {
    const name = thumb.dataset.catalogName;
    setTimeout(() => loadCatalogImage(name, thumb), idx * 80);
  });
  if (!target || window._shoppingScrollInstalled) return;
  window._shoppingScrollInstalled = true;
  let locked = false;
  window.addEventListener('scroll', () => {
    if (locked || !$('#page-shopping')?.classList.contains('active')) return;
    const nearBottom = window.scrollY + window.innerHeight >= document.body.scrollHeight - 350;
    const items = shoppingItems();
    const search = shoppingSearchQuery.trim();
    const filtered = search ? items.filter(i => normalizedSearch(i.name).includes(normalizedSearch(search)) || normalizedSearch(i.key).includes(normalizedSearch(search))) : items;
    if (!nearBottom || shoppingVisibleCount >= filtered.length) return;
    locked = true;
    shoppingVisibleCount += 15;
    renderShopping();
    setTimeout(() => { locked = false; }, 500);
  }, { passive: true });
}
function setShoppingQty(key, value) {
  const qty = Number(value);
  if (!Number.isFinite(qty) || qty <= 0) return toast('כמות חייבת להיות גדולה מאפס');
  state.shoppingOverrides[key] = { ...(state.shoppingOverrides[key] || {}), qty };
  save();
  renderShopping();
}
function changeShoppingQty(key, delta) {
  const item = shoppingItems().find(i => i.key === key);
  if (!item) return;
  const step = item.unit === 'unit' ? 1 : item.unit === 'g' ? 50 : item.unit === 'ml' ? 100 : 0.1;
  setShoppingQty(key, Math.max(step, Math.round((item.qty + delta * step) * 100) / 100));
}
function setShoppingUnit(key, unit) {
  state.shoppingOverrides[key] = { ...(state.shoppingOverrides[key] || {}), unit };
  save();
  renderShopping();
}
function saveShoppingBasket() {
  const items = shoppingItems();
  state.baskets.unshift({
    id: Date.now(),
    date: new Date().toISOString(),
    chain: 'רשימת קניות אישית',
    store: '',
    total: 0,
    bought: false,
    items: shoppingItemsForCompare(),
    lines: [],
  });
  save();
  renderMore();
  toast('הסל נשמר ותוכל לערוך אותו מאוחר יותר');
}
function openSavedBaskets() {
  goTab('more');
  setTimeout(() => {
    const title = [...document.querySelectorAll('#page-more .section-title')].find(el => el.textContent.includes('היסטוריית סלים'));
    title?.scrollIntoView({ behavior:'smooth', block:'start' });
  }, 50);
}
function openSavedShoppingBaskets() {
  goTab('more');
  toast('הסלים השמורים מופיעים בהיסטוריית סלים');
}
function toggleChecked(key, val) { state.checked[key] = val; save(); renderShopping(); }
function addManual() {
  const name = $('#manualName').value.trim(); if (!name) return toast('כתוב שם מוצר');
  state.manualItems.push({ id: Date.now(), name, qty: Number($('#manualQty').value) || 1, unit: $('#manualUnit').value, dept: $('#manualDept')?.value || 'אחר' });
  save(); renderAll();
}
function removeManual(id) { state.manualItems = state.manualItems.filter(m => m.id !== id); save(); renderAll(); }
function editManual(id) {
  const item = state.manualItems.find(m => m.id === id); if (!item) return;
  openModal(`<h2>עריכת פריט קניות</h2>
    <label class="field">שם המוצר<input type="text" id="editManualName" value="${esc(item.name)}"></label>
    <label class="field">כמות<input type="number" id="editManualQty" value="${esc(item.qty)}" min="0.1" step="0.1"></label>
    <label class="field">יחידה<select id="editManualUnit"><option value="unit" ${item.unit==='unit'?'selected':''}>יח׳</option><option value="kg" ${item.unit==='kg'?'selected':''}>ק״ג</option><option value="g" ${item.unit==='g'?'selected':''}>גרם</option><option value="l" ${item.unit==='l'?'selected':''}>ליטר</option><option value="ml" ${item.unit==='ml'?'selected':''}>מ״ל</option></select></label>
    <label class="field">מחלקה<select id="editManualDept">${DEPTS.map(d=>`<option ${item.dept===d?'selected':''}>${esc(d)}</option>`).join('')}</select></label>
    <div class="row"><button class="btn" onclick="saveManualEdit(${id})">שמור</button><button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveManualEdit(id) {
  const item = state.manualItems.find(m => m.id === id); if (!item) return;
  item.name = $('#editManualName').value.trim();
  item.qty = Number($('#editManualQty').value) || item.qty;
  item.unit = $('#editManualUnit').value;
  item.dept = $('#editManualDept')?.value || item.dept;
  if (!item.name) return toast('מלא שם מוצר');
  save(); closeModal(); renderAll();
}
function listText() {
  return 'רשימת קניות:\n' + shoppingItems().map(i => `• ${i.name} — ${i.qty} ${unitLabel(i.unit)}`).join('\n');
}
async function copyList() { try { await navigator.clipboard.writeText(listText()); toast('הרשימה הועתקה'); } catch (_) { toast('ההעתקה נכשלה'); } }
async function shareList() {
  if (navigator.share) { try { await navigator.share({ title: 'רשימת קניות', text: listText() }); } catch (_) {} }
  else copyList();
}

/* ---------- מחירים ---------- */
function locationObj() {
  return { city: state.settings.city, lat: state.settings.lat, lng: state.settings.lng };
}
function shoppingItemsForCompare() {
  return shoppingItems().filter(i => !state.checked[i.key]);
}
async function runCompare(force) {
  const box = $('#priceResults');
  showLoading('משווה מחירים אמיתיים...');
  if (box) box.innerHTML = '<div class="card"><p>⏳ מושך מחירים אמיתיים מהרשתות ומשווה את הסל... זה יכול לקחת חצי דקה בפעם הראשונה.</p></div>';
  try {
    const res = await fetch('/api/compare', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items: shoppingItemsForCompare(), location: locationObj(), forceRefresh: !!force }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'שגיאה');
    state.compare = data; save(); renderPrices(); renderToday();
    checkWatchlistDeals(data);
  } catch (e) {
    if (box) box.innerHTML = `<div class="card"><p>⚠️ לא הצלחנו למשוך מחירים כרגע (${esc(e.message)}). נסה שוב בעוד רגע.</p></div>`;
  } finally {
    hideLoading();
  }
}
function checkWatchlistDeals(cmp) {
  const deals = [];
  for (const c of cmp.chains.filter(x => x.available)) {
    for (const line of c.lines) {
      if (line.found && line.promo && state.watchlist.some(w => line.want.includes(w) || line.product.includes(w))) {
        deals.push(`${line.want} במבצע ב${c.name}`);
      }
    }
  }
  if (deals.length) toast('🔔 מבצע על מוצר במעקב: ' + deals[0]);
}
function sortedChains(cmp) {
  const avail = cmp.chains.filter(c => c.available);
  const unavail = cmp.chains.filter(c => !c.available);
  if (priceSort === 'cheapest') avail.sort((a, b) => (b.found - a.found) || (a.total - b.total));
  if (priceSort === 'nearest') avail.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
  if (priceSort === 'value') avail.sort((a, b) => (a.total + (a.distanceKm || 5) * 2.4) - (b.total + (b.distanceKm || 5) * 2.4));
  return [...avail, ...unavail];
}
function renderPrices() {
  const cmp = state.compare;
  const s = state.settings;
  let html = `
    <h2 class="section-title" style="margin-top:0">השוואת מחירים אמיתיים</h2>
    <p class="muted">המחירים נמשכים מקבצי שקיפות המחירים שהרשתות מפרסמות לפי חוק, כולל מבצעים פתוחים. רשת שלא עונה מוצגת כלא זמינה — בלי מחירים מומצאים.</p>
    <div class="card">
      <div class="row">
        <select id="citySelect" style="flex:2" onchange="setCity(this.value)">
          ${CITIES.map(c => `<option ${c.name === s.city ? 'selected' : ''}>${c.name}</option>`).join('')}
        </select>
        <button class="btn ghost" onclick="useMyLocation()">📍 המיקום שלי</button>
        <button class="btn" onclick="runCompare(true)">🔄 רענן מחירים</button>
      </div>
      <div class="row" style="margin-top:12px">
        ${[['cheapest', '💰 הכי זול'], ['nearest', '📍 הכי קרוב'], ['value', '⭐ הכי משתלם']].map(([k, label]) =>
          `<button class="btn small ${priceSort === k ? '' : 'ghost'}" onclick="priceSort='${k}';renderPrices()">${label}</button>`).join('')}
      </div>
    </div>
    <div id="priceResults" style="margin-top:14px">`;
  if (!cmp) {
    html += `<div class="card"><p>עוד לא חישבנו את הסל. לחיצה אחת והאתר משווה את כל הרשימה בכל הרשתות.</p>
      <button class="btn" onclick="runCompare(false)">חשב את הסל הזול ביותר</button></div>`;
  } else {
    const cheapest = cmp.chains.find(c => c.id === cmp.cheapestId);
    html += `<p class="muted small">עודכן: ${new Date(cmp.fetchedAt).toLocaleString('he-IL')}</p>`;
    if (cheapest && cheapest.total > s.budget) {
      html += `<div class="card" style="border:2px solid var(--orange)"><strong>⚠️ הסל הזול ביותר (${money(cheapest.total)}) מעל התקציב (${money(s.budget)}).</strong>
        <p class="muted">תקציב חכם יחליף ארוחות יקרות בזולות יותר ויבנה תפריט חדש.</p>
        <button class="btn" onclick="smartBudget()">תקציב חכם — חזור לתקציב</button></div>`;
    }
    if (cmp.split && cmp.split.savingVsCheapest > 15) {
      html += `<div class="card" style="margin-top:12px"><strong>🧩 פיצול בין חנויות יחסוך ${money(cmp.split.savingVsCheapest)}</strong>
        <p class="muted">סך הכול בפיצול: ${money(cmp.split.total)} (${Object.entries(cmp.split.byChain).map(([k, v]) => esc(k) + ' ' + money(v)).join(' · ')})</p></div>`;
    }
    html += '<div class="grid" style="margin-top:14px">' + sortedChains(cmp).map(c => chainCard(c, cmp)).join('') + '</div>';
    html += deliveryCard(cheapest);
  }
  html += '</div>';
  $('#page-prices').innerHTML = html;
}
function chainCard(c, cmp) {
  if (!c.available) {
    return `<article class="card chain-card"><h3>${esc(c.name)}</h3>
      <p class="muted">לא זמין כרגע — הפורטל של הרשת לא ענה. הרענון הבא ינסה שוב.</p>
      <p class="small muted">${esc(c.error || '')}</p></article>`;
  }
  const badges = [];
  if (c.id === cmp.cheapestId) badges.push('הכי זול');
  if (c.id === cmp.nearestId) badges.push('הכי קרוב');
  if (c.id === cmp.bestValueId && c.id !== cmp.cheapestId) badges.push('הכי משתלם');
  return `<article class="card chain-card ${c.id === cmp.cheapestId ? 'best' : ''}">
    ${badges.length ? `<span class="badge">${badges.join(' · ')}</span>` : ''}
    <h3>${esc(c.name)}</h3>
    <div class="price-big">${money(c.total)}</div>
    <p class="muted">${c.found} פריטים נמצאו${c.missing.length ? ` · חסרים: ${esc(c.missing.join(', '))}` : ' · כל הסל נמצא ✓'}</p>
    ${c.promoSaving > 0 ? `<p class="promo">חיסכון ממבצעים: ${money(c.promoSaving)}</p>` : ''}
    ${c.store ? `<p class="small muted">סניף: ${esc(c.store.name || '')} ${esc(c.store.city || '')}${c.distanceKm != null ? ` · ${c.distanceKm} ק״מ ממך` : ''}</p>` : ''}
    <p class="small muted">מקור: ${esc(c.source || '')}${c.stale ? ' · מחירים מהמטמון' : ''}</p>
    <details><summary>פירוט פריטים וחלופות זולות</summary>
      <table>${c.lines.map(l => l.found
        ? `<tr><td>${esc(l.want)}<br><span class="small muted">${esc(l.product)}${l.note ? ' · ' + esc(l.note) : ''}${l.promo ? ' · <span class="promo">מבצע</span>' : ''}</span>
           ${l.alternative ? `<br><span class="small promo">חלופה זולה: ${esc(l.alternative.product)} — חיסכון ${money(l.alternative.saving)}</span>` : ''}</td>
           <td style="white-space:nowrap">${money(l.cost)}</td></tr>`
        : `<tr><td>${esc(l.want)}</td><td class="muted">לא נמצא</td></tr>`).join('')}</table>
    </details>
    <div class="row" style="margin-top:12px">
      <button class="btn small" onclick="saveBasket('${c.id}',true)">✓ קניתי כאן</button>
      <button class="btn ghost small" onclick="saveBasket('${c.id}',false)">שמור סל</button>
    </div></article>`;
}
function deliveryCard(cheapest) {
  if (!cheapest) return '';
  const s = state.settings;
  const withDelivery = cheapest.total + s.deliveryFee;
  const travel = cheapest.distanceKm != null ? Math.round(cheapest.distanceKm * 2 * 1.2 * 100) / 100 : null;
  return `<div class="card" style="margin-top:14px"><h3>🚚 משלוח מול איסוף עצמי (${esc(cheapest.name)})</h3>
    <table>
      <tr><td>איסוף עצמי${travel != null ? ` (נסיעה משוערת ${money(travel)})` : ''}</td><td><strong>${money(cheapest.total + (travel || 0))}</strong></td></tr>
      <tr><td>משלוח (דמי משלוח ${money(s.deliveryFee)}${cheapest.total < s.deliveryMin ? ` · מתחת למינימום ${money(s.deliveryMin)}` : ''})</td><td><strong>${money(withDelivery)}</strong></td></tr>
    </table>
    <p class="muted small">דמי משלוח ומינימום ניתנים לעריכה בהגדרות.</p></div>`;
}
function setCity(name) {
  const c = CITIES.find(x => x.name === name);
  if (c) { state.settings.city = c.name; state.settings.lat = c.lat; state.settings.lng = c.lng; save(); toast('המיקום עודכן ל' + name); }
}
function useMyLocation() {
  if (!navigator.geolocation) return toast('הדפדפן לא תומך במיקום');
  navigator.geolocation.getCurrentPosition(pos => {
    state.settings.lat = pos.coords.latitude; state.settings.lng = pos.coords.longitude;
    state.settings.city = 'המיקום שלי'; save(); toast('המיקום נשמר 📍'); runCompare(true);
  }, () => toast('לא ניתנה הרשאת מיקום'));
}
function smartBudget() {
  state.settings.budget = Math.max(300, state.settings.budget);
  generatePlan(false); save(); renderAll(); goTab('prices'); runCompare(false);
  toast('נבנה תפריט זול יותר — מחשב מחדש');
}
function saveBasket(chainId, bought) {
  const c = state.compare && state.compare.chains.find(x => x.id === chainId);
  if (!c) return;
  state.baskets.unshift({
    id: Date.now(), date: new Date().toISOString(), chain: c.name,
    store: c.store ? (c.store.name + ' ' + (c.store.city || '')).trim() : '',
    total: c.total, bought: !!bought, items: shoppingItemsForCompare(),
    lines: c.lines.filter(l => l.found).map(l => ({ name: l.want, product: l.product, cost: l.cost })),
  });
  save(); toast(bought ? 'נשמר: קנית ב' + c.name + ' ✓' : 'הסל נשמר בהיסטוריה');
}

function basketHistoryAnalysis() {
  const bought = state.baskets.filter(b => b.bought).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  if (bought.length < 2) return '';
  const latest = bought[0];
  const previous = bought[1];
  const delta = (latest.total || 0) - (previous.total || 0);
  const latestNames = new Map((latest.items || []).map(i => [i.name, i]));
  const previousNames = new Map((previous.items || []).map(i => [i.name, i]));
  const removed = [...previousNames.keys()].filter(name => !latestNames.has(name));
  const added = [...latestNames.keys()].filter(name => !previousNames.has(name));
  const direction = delta < -0.01 ? 'ירד' : delta > 0.01 ? 'עלה' : 'לא השתנה';
  const cls = delta < -0.01 ? 'tag green' : delta > 0.01 ? 'tag' : 'tag blue';
  return `<div class="card" style="border:2px solid ${delta < -0.01 ? 'var(--green)' : delta > 0.01 ? 'var(--orange)' : 'var(--line)'}">
    <h3>ניתוח לעומת הקנייה הקודמת</h3>
    <div class="tags"><span class="${cls}">הסכום ${direction} ב-${money(Math.abs(delta))}</span></div>
    <p class="muted">${esc(previous.chain)} · ${new Date(previous.date).toLocaleDateString('he-IL')} → ${esc(latest.chain)} · ${new Date(latest.date).toLocaleDateString('he-IL')}</p>
    <div class="kpi-row">
      <div class="kpi"><strong>${(latest.items || []).length}</strong>פריטים עכשיו</div>
      <div class="kpi"><strong>${added.length}</strong>פריטים חדשים</div>
      <div class="kpi"><strong>${removed.length}</strong>פריטים ירדו</div>
    </div>
    ${added.length ? `<p><strong>נוסף:</strong> ${added.slice(0, 8).map(esc).join(' · ')}</p>` : ''}
    ${removed.length ? `<p><strong>לא נקנה שוב:</strong> ${removed.slice(0, 8).map(esc).join(' · ')}</p>` : ''}
  </div>`;
}

/* ---------- ספר מתכונים ---------- */
function renderRecipes() {
  const base = [...recipeLibrary, ...state.customRecipes];
  const categories = ['all','עוגות','עוגיות','קינוחים','מתוקים','ארוחות','צמחוני','טבעוני'];
  const filtered = base.filter(r =>
    (recipeFilter === 'all' || r.category === recipeFilter || r.tags?.includes(recipeFilter) ||
      (recipeFilter === 'טבעוני' && r.vegan) || (recipeFilter === 'צמחוני' && r.vegetarian))
    && (!recipeSearchQuery || (r.name + ' ' + r.ingredients.map(i=>i[0]).join(' ') + ' ' + (r.category||'')).includes(recipeSearchQuery))
  );
  const visible = filtered.slice(0, recipeVisibleCount);
  $('#page-recipes').innerHTML = `
    <div class="recipe-toolbar">
      <div class="row between"><div><h2 class="section-title" style="margin:0">ספר מתכונים</h2><p class="muted small" style="margin:4px 0">אלפי רעיונות מתוקים ומתכונים מעולים</p></div><button class="btn" onclick="openCustomRecipe()">➕ מתכון שלי</button></div>
      <input type="search" id="recipeLibrarySearch" value="${esc(recipeSearchQuery)}" placeholder="חיפוש מתכון או מצרך..." oninput="updateRecipeSearch(this.value)">
      <div class="recipe-filters" aria-label="פילטרים">${categories.map(c => `<button class="filter-chip ${recipeFilter===c?'active':''}" onclick="setRecipeFilter('${c}')">${c==='all'?'הכל':esc(c)}</button>`).join('')}</div>
    </div>
    <p class="muted" style="margin:12px 2px">נמצאו ${filtered.length} מתכונים · מוצגים ${visible.length}</p>
    <div class="grid" id="recipeLibraryGrid">${visible.map(r => `
      <article class="card recipe-card library-card" data-open-recipe="${esc(r.id)}" role="button" tabindex="0">
        ${r.image ? `<img class="recipe-photo" src="${esc(r.image)}" alt="${esc(r.name)}" loading="lazy">` : `<div class="meal-img ${r.color||''}">${r.emoji||'🍰'}</div>`}
        <p class="small muted">${esc(r.category||MEAL_NAMES[r.meal]||'מתכון')} · ⏱ ${r.minutes||30} דק׳</p>
        <h3>${esc(r.name)}</h3>
        <div class="tags">${(r.tags||[]).slice(0,3).map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div>
        <div class="row"><button class="btn small" onclick="openRecipe('${r.id}')">למתכון המלא</button><button class="btn ghost small" onclick="toggleFav('${r.id}')">${state.favorites.includes(r.id)?'❤️':'🤍'}</button></div>
      </article>`).join('')}</div>
    <div id="recipeLoadMore" style="height:1px"></div>`;
  setupRecipeInfiniteScroll();
}
function updateRecipeSearch(value) {
  recipeSearchQuery = value.trim();
  recipeVisibleCount = 24;
  renderRecipes();
  const input = $('#recipeLibrarySearch');
  if (input) { input.focus(); input.setSelectionRange(input.value.length,input.value.length); }
}
function setRecipeFilter(filter) {
  recipeFilter = filter;
  recipeVisibleCount = 24;
  renderRecipes();
}
function setupRecipeInfiniteScroll() {
  const target = $('#recipeLoadMore');
  if (!target || !('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver(entries => {
    if (!entries[0].isIntersecting) return;
    recipeVisibleCount += 24;
    observer.disconnect();
    renderRecipes();
  }, { rootMargin: '300px' });
  observer.observe(target);
}

/* ---------- עוד ---------- */
function renderMore() {
  const monthTotal = state.baskets.filter(b => b.bought && new Date(b.date).getMonth() === new Date().getMonth())
    .reduce((s, b) => s + (b.total || 0), 0);
  $('#page-more').innerHTML = `
    <h2 class="section-title" style="margin-top:0">עוד כלים</h2>
    <div class="feature-grid">
      <div class="feature" onclick="openPantry()"><span>🧺</span>מלאי בית</div>
      <div class="feature" onclick="openCookFromPantry()"><span>👨‍🍳</span>לבשל ממה שיש</div>
      <div class="feature" onclick="openReceipt()"><span>🧾</span>סריקת קבלה</div>
      <div class="feature" onclick="openMealPrep()"><span>🍱</span>Meal Prep</div>
      <div class="feature" onclick="openWatchlist()"><span>🔔</span>מעקב מבצעים</div>
      <div class="feature" onclick="openLeftovers()"><span>♻️</span>שאריות</div>
      <div class="feature" onclick="openSettings()"><span>⚙️</span>הגדרות</div>
      <div class="feature" onclick="exportData()"><span>⬇️</span>ייצוא נתונים</div>
    </div>
    <h2 class="section-title">היסטוריית סלים</h2>
    <div class="kpi-row">
      <div class="kpi"><strong>${money(monthTotal)}</strong>הוצאות קניות החודש</div>
      <div class="kpi"><strong>${state.baskets.filter(b => b.bought).length}</strong>קניות שבוצעו</div>
      <div class="kpi"><strong>${state.receipts.length}</strong>קבלות שמורות</div>
    </div>
    ${basketHistoryAnalysis()}
    ${state.baskets.length ? state.baskets.map(b => `
      <div class="card" style="margin-bottom:12px;cursor:pointer" onclick="openSavedBasketInShopping(${b.id},event)">
        <div class="row between"><strong>${esc(b.chain)}${b.store ? ' · ' + esc(b.store) : ''}</strong>
          <span class="price-big" style="font-size:22px">${money(b.total)}</span></div>
        <p class="muted">${new Date(b.date).toLocaleDateString('he-IL')} · ${b.bought ? '✓ נקנה כאן' : 'סל מתוכנן'} · ${(b.items || []).length} פריטים</p>
        ${b.items?.length ? `<details><summary>סימון פריטים שנקנו</summary>${b.items.map((i,idx)=>`<label class="list-item"><span><input type="checkbox" ${b.purchasedIndexes?.includes(idx)?'checked':''} onchange="markBasketItemPurchased(${b.id},${idx})"> ${esc(i.name)}</span><span class="muted">${i.qty} ${unitLabel(i.unit)}</span></label>`).join('')}</details>`:''}
        <div class="row">
          <button class="btn ghost small" onclick="editBasket(${b.id})">ערוך</button>
          <button class="btn ghost small" onclick="duplicateBasket(${b.id})">שכפל לשבוע חדש</button>
          <button class="btn ghost small" onclick="toggleBought(${b.id})">${b.bought ? 'סמן כלא נקנה' : 'סמן כנקנה'}</button>
          <button class="btn ghost small" onclick="deleteBasket(${b.id})">מחק</button>
        </div>
      </div>`).join('') : '<p class="muted">עוד אין סלים שמורים. בעמוד המחירים אפשר לשמור סל ולסמן איפה קנית.</p>'}
    ${state.receipts.length ? `<h2 class="section-title">קבלות</h2>` + state.receipts.map(r => `
      <div class="card" style="margin-bottom:12px"><div class="row between"><strong>${esc(r.store)}</strong><strong>${money(r.total)}</strong></div>
      <p class="muted">${new Date(r.date).toLocaleDateString('he-IL')}${r.note ? ' · ' + esc(r.note) : ''}</p>
      ${r.image ? `<img src="${r.image}" alt="קבלה" style="max-width:100%;border-radius:12px">` : ''}
      <div class="row" style="margin-top:10px"><button class="btn ghost small" onclick="editReceipt(${r.id})">ערוך</button><button class="btn ghost small" onclick="deleteReceipt(${r.id})">מחק</button></div></div>`).join('') : ''}`;
};
function openSavedBasketInShopping(id, evt) {
  if (evt?.target?.closest('button,input,details,summary')) return;
  const b = state.baskets.find(x=>x.id===id); if (!b) return;
  state.manualItems = (b.items||[]).map((i,idx)=>({id:Date.now()+idx,name:i.name,qty:i.qty,unit:i.unit,dept:i.dept||'אחר'}));
  shoppingSearchQuery = '';
  shoppingVisibleCount = 15;
  save(); goTab('shopping'); toast('הסל נפתח לעריכה');
}
function duplicateBasket(id) {
  const b = state.baskets.find(x => x.id === id); if (!b) return;
  state.manualItems = (b.items || []).map((i, idx) => ({ id: Date.now() + idx, name: i.name, qty: i.qty, unit: i.unit, dept: i.dept || 'אחר' }));
  save(); renderAll(); goTab('shopping'); toast('הסל שוכפל לרשימת הקניות');
}
function toggleBought(id) {
  const b = state.baskets.find(x => x.id === id); if (!b) return;
  b.bought = !b.bought;
  if (b.bought) addBasketItemsToPantry(b);
  save(); renderMore(); renderToday(); renderMenu();
  toast(b.bought ? 'המוצרים נקנו ונוספו למלאי הבית' : 'סומן כסל שלא נקנה');
}
function addBasketItemsToPantry(b) {
  for (const item of b.items || []) {
    const exists = state.pantry.find(p => p.name === item.name);
    if (exists) {
      exists.qty = (Number(exists.qty) || 0) + (Number(item.qty) || 1);
      exists.unit = item.unit || exists.unit;
      exists.addedAt = new Date().toISOString();
    } else {
      state.pantry.push({ id: Date.now() + state.pantry.length, name: item.name, qty: Number(item.qty) || 1, unit: item.unit || 'unit', addedAt: new Date().toISOString() });
    }
  }
}
function markBasketItemPurchased(basketId, itemIndex) {
  const b = state.baskets.find(x => x.id === basketId); if (!b) return;
  const item = b.items?.[itemIndex]; if (!item) return;
  b.purchasedIndexes = b.purchasedIndexes || [];
  if (b.purchasedIndexes.includes(itemIndex)) {
    b.purchasedIndexes = b.purchasedIndexes.filter(i => i !== itemIndex);
    const pantryItem = state.pantry.find(p => p.name === item.name);
    if (pantryItem) {
      pantryItem.qty = Math.max(0, (Number(pantryItem.qty) || 0) - (Number(item.qty) || 1));
      if (pantryItem.qty <= 0) state.pantry = state.pantry.filter(p => p.id !== pantryItem.id);
    }
  } else {
    b.purchasedIndexes.push(itemIndex);
    const exists = state.pantry.find(p => p.name === item.name);
    if (exists) {
      exists.qty = (Number(exists.qty) || 0) + (Number(item.qty) || 1);
      exists.unit = item.unit || exists.unit;
      exists.addedAt = new Date().toISOString();
    } else {
      state.pantry.push({ id: Date.now(), name: item.name, qty: Number(item.qty) || 1, unit: item.unit || 'unit', addedAt: new Date().toISOString() });
    }
  }
  b.bought = (b.purchasedIndexes.length > 0);
  save(); renderMore(); renderToday(); renderMenu();
  toast('המוצר עודכן במלאי הבית');
}
function deleteBasket(id) { state.baskets = state.baskets.filter(x => x.id !== id); save(); renderMore(); }
function editBasket(id) {
  const b = state.baskets.find(x => x.id === id); if (!b) return;
  const itemRows = (b.items || []).map((i, idx) => `
    <div class="shopping-row">
      <strong>${esc(i.name)}</strong>
      <div class="quantity-control">
        <input type="number" min="0.01" step="${i.unit==='unit'?'1':'0.1'}" value="${esc(i.qty)}" id="basketItemQty_${idx}">
        <select id="basketItemUnit_${idx}">
          ${['unit','kg','g','l','ml'].map(u=>`<option value="${u}" ${i.unit===u?'selected':''}>${unitLabel(u)}</option>`).join('')}
        </select>
        <button type="button" class="qty-btn" onclick="removeBasketItem(${id},${idx})" aria-label="מחק פריט">🗑️</button>
      </div>
    </div>`).join('');
  openModal(`<h2>עריכת סל קניות</h2>
    <label class="field">רשת / חנות<input type="text" id="editBasketChain" value="${esc(b.chain)}"></label>
    <label class="field">סניף<input type="text" id="editBasketStore" value="${esc(b.store || '')}"></label>
    <label class="field">סכום (₪)<input type="number" id="editBasketTotal" value="${esc(b.total)}" min="0" step="0.01"></label>
    <label class="field">תאריך<input type="date" id="editBasketDate" value="${b.date ? b.date.slice(0,10) : ''}"></label>
    <h3>פריטים בכמות</h3>
    ${itemRows || '<p class="muted">אין פריטים בסל</p>'}
    <div class="row"><button class="btn" onclick="saveBasketEdit(${id})">שמור</button><button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveBasketEdit(id) {
  const b = state.baskets.find(x => x.id === id); if (!b) return;
  b.chain = $('#editBasketChain').value.trim() || b.chain;
  b.store = $('#editBasketStore').value.trim();
  b.total = Number($('#editBasketTotal').value) || 0;
  if ($('#editBasketDate').value) b.date = new Date($('#editBasketDate').value).toISOString();
  b.items = (b.items || []).map((i, idx) => ({
    ...i,
    qty: Number($('#basketItemQty_' + idx)?.value) || i.qty,
    unit: $('#basketItemUnit_' + idx)?.value || i.unit,
  }));
  save(); closeModal(); renderMore(); toast('הסל עודכן');
}
function removeBasketItem(basketId, itemIndex) {
  const b = state.baskets.find(x => x.id === basketId); if (!b) return;
  b.items = (b.items || []).filter((_, idx) => idx !== itemIndex);
  save();
  editBasket(basketId);
}
function editReceipt(id) {
  const r = state.receipts.find(x => x.id === id); if (!r) return;
  openModal(`<h2>עריכת קבלה</h2>
    <label class="field">חנות<input type="text" id="editReceiptStore" value="${esc(r.store)}"></label>
    <label class="field">סכום (₪)<input type="number" id="editReceiptTotal" value="${esc(r.total)}" min="0" step="0.01"></label>
    <label class="field">תאריך<input type="date" id="editReceiptDate" value="${r.date ? r.date.slice(0,10) : ''}"></label>
    <label class="field">הערה<input type="text" id="editReceiptNote" value="${esc(r.note || '')}"></label>
    <div class="row"><button class="btn" onclick="saveReceiptEdit(${id})">שמור</button><button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveReceiptEdit(id) {
  const r = state.receipts.find(x => x.id === id); if (!r) return;
  r.store = $('#editReceiptStore').value.trim() || r.store;
  r.total = Number($('#editReceiptTotal').value) || 0;
  r.note = $('#editReceiptNote').value.trim();
  if ($('#editReceiptDate').value) r.date = new Date($('#editReceiptDate').value).toISOString();
  save(); closeModal(); renderMore(); toast('הקבלה עודכנה');
}
function deleteReceipt(id) {
  if (!confirm('למחוק את הקבלה?')) return;
  state.receipts = state.receipts.filter(r => r.id !== id);
  save(); renderMore(); toast('הקבלה נמחקה');
}
function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'meal-planner-data.json'; a.click(); URL.revokeObjectURL(a.href);
}

/* ---------- מודאלים ---------- */
function openModal(html) {
  if (!modalHistoryActive && $('#modalBackdrop').hidden) {
    history.pushState({ modal: true, tab: location.hash.slice(1) || 'today' }, '', location.href);
    modalHistoryActive = true;
  }
  $('#modalBox').innerHTML = '<button type="button" class="modal-close" data-modal-close aria-label="סגור חלון">×</button><button type="button" class="modal-fullscreen" onclick="toggleModalFullscreen()" aria-label="מסך מלא">⛶</button>' + html;
  $('#modalBox').scrollTop = 0;
  $('#modalBox [data-modal-close]').addEventListener('click', closeModal);
  $('#modalBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  document.body.classList.add('modal-open');
  const closeButton = $('#modalBox [data-modal-close]');
  (closeButton || $('#modalBox button') || $('#modalBackdrop')).focus();
}
function closeModal() {
  if (modalHistoryActive) {
    modalHistoryActive = false;
    history.back();
    return;
  }
  closeModalNow();
}
function closeModalNow() {
  stopTimer();
  modalHistoryActive = false;
  $('#modalBackdrop').hidden = true;
  $('#modalBackdrop').classList.remove('fullscreen');
  $('#modalBox').innerHTML = '';
  document.body.style.overflow = '';
  document.body.classList.remove('modal-open');
}
function toggleModalFullscreen() {
  $('#modalBackdrop').classList.toggle('fullscreen');
  const fs = $('#modalBackdrop').classList.contains('fullscreen');
  const btn = $('#modalBox .modal-fullscreen');
  if (btn) btn.textContent = fs ? '↙' : '⛶';
  $('#modalBox').scrollTop = 0;
}
$('#modalBackdrop').addEventListener('click', e => { if (e.target.id === 'modalBackdrop') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modalBackdrop').hidden) closeModal(); });

function openPantry() {
  openModal(`<h2>🧺 מלאי בית</h2>
    <p class="muted">מה שכבר יש בבית לא ייכנס לרשימת הקניות ולא יחושב בתקציב.</p>
    <div class="pantry-add-bar">
      <div class="row">
      <input type="text" id="pantryName" placeholder="למשל: אורז" style="flex:2">
      <button class="btn" onclick="addPantry()">הוסף</button>
      </div>
    </div>
    ${[...state.pantry].sort((a,b)=>new Date(b.addedAt||0)-new Date(a.addedAt||0)).map(p => `<div class="list-item"><span><strong>${esc(p.name)}</strong>${p.qty?` <span class="muted small">${esc(p.qty)} ${unitLabel(p.unit||'unit')}</span>`:''}</span>
      <span class="row"><button class="btn ghost small" onclick="editPantry(${p.id})">ערוך</button><button class="btn ghost small" onclick="removePantry(${p.id})">מחק</button></span></div>`).join('') || '<p class="muted">המלאי ריק</p>'}
    <div class="modal-actions"><button class="btn ghost" style="color:var(--red)" onclick="removeAllPantry()">הסר את כל מלאי הבית</button><button class="btn ghost" onclick="closeModal()">סגור</button></div>`);
}
function addPantry() {
  const name = $('#pantryName').value.trim(); if (!name) return;
  const existing = state.pantry.find(p => p.name === name);
  if (existing) {
    existing.qty = (Number(existing.qty)||0)+1;
    existing.addedAt = new Date().toISOString();
  } else {
    state.pantry.unshift({ id: Date.now(), name, qty: 1, unit: 'unit', addedAt: new Date().toISOString() });
  }
  save(); openPantry(); renderAll();
}
function removePantry(id) { state.pantry = state.pantry.filter(p => p.id !== id); save(); openPantry(); renderAll(); }
function editPantry(id) {
  const item = state.pantry.find(p => p.id === id); if (!item) return;
  openModal(`<h2>עריכת פריט במלאי</h2>
    <label class="field">שם המצרך<input type="text" id="editPantryName" value="${esc(item.name)}"></label>
    <div class="row"><button class="btn" onclick="savePantryEdit(${id})">שמור</button><button class="btn ghost" onclick="openPantry()">חזרה למלאי</button></div>`);
}
function savePantryEdit(id) {
  const name = $('#editPantryName').value.trim(); if (!name) return toast('מלא שם מצרך');
  const item = state.pantry.find(p => p.id === id); if (item) item.name = name;
  save(); openPantry(); renderAll();
}
function removeAllPantry() {
  if (!confirm('להסיר את כל המוצרים ממלאי הבית?')) return;
  state.pantry = [];
  save(); closeModal(); renderAll(); toast('מלאי הבית נוקה');
}
function checkWeeklyPantryReview() {
  if (state.pantryReviewDate && Date.now() - new Date(state.pantryReviewDate).getTime() < 7 * 86400000) return;
  const oldItems = state.pantry.filter(p => p.addedAt && Date.now() - new Date(p.addedAt).getTime() >= 7 * 86400000);
  if (!oldItems.length) return;
  openModal(`<h2>🧺 בדיקת מלאי אחרי שבוע</h2>
    <p class="muted">הפריטים האלה נמצאים במלאי מעל שבוע. סמנו את אלה שנשארו; השאר יישארו במלאי.</p>
    ${oldItems.map(p=>`<label class="field" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="keepPantry_${p.id}" checked style="width:auto"> ${esc(p.name)}</label>`).join('')}
    <div class="row" style="position:sticky;bottom:0;background:#fff;padding:12px 0">
      <button class="btn" onclick="finishPantryReview()">סיים סקירה</button>
      <button class="btn ghost" onclick="removeAllPantry()">הסר את הכל</button>
      <button class="btn ghost" onclick="closeModal()">לא עכשיו</button>
    </div>`);
  state.pantryReviewDate = new Date().toISOString();
  save();
}
function finishPantryReview() {
  const keepIds = new Set(state.pantry.filter(p => {
    const el = $('#keepPantry_' + p.id);
    return el ? el.checked : true;
  }).map(p => p.id));
  const oldItems = state.pantry.filter(p => p.addedAt && Date.now() - new Date(p.addedAt).getTime() >= 7 * 86400000);
  const removeIds = new Set(oldItems.filter(p => !keepIds.has(p.id)).map(p => p.id));
  state.pantry = state.pantry.filter(p => !removeIds.has(p.id));
  state.pantryReviewDate = new Date().toISOString();
  save(); closeModal(); renderAll(); toast('רשימת המלאי עודכנה');
}

function openCookFromPantry() {
  renderCookRecommendations('all','');
}
function addMissingRecipeIngredients(id) {
  addRecipeMissingToPantry(id);
  closeModal();
  goTab('shopping');
}
let cookFilter = 'all';
let cookSearch = '';
function renderCookRecommendations(filter='all', search='') {
  cookFilter = filter;
  cookSearch = search;
  const have = new Set(state.pantry.map(p => p.name.trim()).filter(Boolean));
  const scored = getAllRecipes().map(r => {
    const ing = r.ingredients || [];
    const haveCount = ing.filter(i => have.has(i[0])).length;
    const ratio = ing.length ? haveCount / ing.length : 0;
    const category = r.category || MEAL_NAMES[r.meal] || '';
    return { r, haveCount, total: ing.length, ratio, category };
  }).filter(x => {
    if (cookFilter === 'all') return true;
    if (cookFilter === 'צמחוני') return x.r.vegetarian;
    if (cookFilter === 'טבעוני') return x.r.vegan;
    if (cookFilter === 'בשרי') return x.r.ingredients.some(i=>i[3]==='בשר ועוף');
    if (cookFilter === 'מתוק') return /עוג|עוגי|קינוח|מתוק|בראוני|פודינג|מוס/.test(x.r.name) || x.category==='עוגות'||x.category==='עוגיות'||x.category==='קינוחים'||x.category==='מתוקים';
    if (cookFilter === 'קינוח') return x.category==='קינוחים'||x.category==='עוגות'||x.category==='עוגיות'||x.category==='מתוקים';
    if (cookFilter === 'שייק') return /שייק|סמודי/.test(x.r.name);
    return x.category===cookFilter || MEAL_NAMES[x.r.meal]===cookFilter;
  }).filter(x => !cookSearch || (x.r.name+' '+x.r.ingredients.map(i=>i[0]).join(' ')).includes(cookSearch))
    .sort((a,b)=>b.ratio-a.ratio || b.haveCount-a.haveCount || a.total-b.total);
  openModal(`<h2>👨‍🍳 לבשל ממה שיש</h2>
    <p class="muted">מומלץ קודם לפי אחוז המצרכים שיש לך בבית.</p>
    <input type="search" value="${esc(cookSearch)}" placeholder="חיפוש מתכון או מצרך..." oninput="renderCookRecommendations(cookFilter,this.value)">
    <div class="recipe-filters">${['all','כל המרכיבים','צמחוני','טבעוני','בשרי','מתוק','קינוח','שייק','בוקר','צהריים','ערב'].map(f=>{
      const label=f==='all'?'הכל':f==='כל המרכיבים'?'כל המרכיבים':f;
      const filterValue=f==='all'?'all':f==='כל המרכיבים'?'all':f;
      return `<button class="filter-chip ${(cookFilter===filterValue || (filterValue==='all'&&cookFilter==='all'))?'active':''}" onclick="renderCookRecommendations('${filterValue}','${esc(cookSearch)}')">${label}</button>`;
    }).join('')}</div>
    ${scored.length ? scored.slice(0,30).map(x=>{
      const label=x.haveCount===x.total?'יש לך את כל המצרכים ✓':x.haveCount===0?'אין לך כמעט מצרכים':'יש לך '+x.haveCount+' מתוך '+x.total+' מצרכים';
      const cls=x.haveCount===x.total?'green':x.haveCount===0?'':'blue';
      const image=x.r.image?`<img class="recipe-photo" src="${esc(x.r.image)}" alt="${esc(x.r.name)}" loading="lazy">`:`<div class="meal-img ${x.r.color||''}">${x.r.emoji||'🍽️'}</div>`;
      return `<article class="card recipe-card" data-open-recipe="${esc(x.r.id)}" role="button" tabindex="0" style="margin-top:10px">${image}<h3>${esc(x.r.name)}</h3><span class="tag ${cls}">${label}</span><div class="row" style="margin-top:10px"><button class="btn small" onclick="openRecipe('${x.r.id}')">למתכון</button><button class="btn ghost small" onclick="addMissingRecipeIngredients('${x.r.id}')">השלם לקנייה</button></div></article>`;
    }).join('') : '<p class="muted">לא נמצאו מתכונים תואמים.</p>'}
    <div class="modal-actions"><button class="btn" onclick="goTab('recipes');closeModal()">פתח ספר מתכונים</button><button class="btn ghost" onclick="closeModal()">סגור</button></div>`);
}

function openReceipt() {
  receiptParsedItems = [];
  openModal(`<h2>🧾 סריקת קבלה</h2>
    <p class="muted">צלם או העלה קבלה — Gemini יחלץ חנות, סכום ומוצרים ויעדכן את מלאי הבית.</p>
    <label class="field">תמונת קבלה<input type="file" accept="image/*" capture="environment" id="receiptFile"></label>
    <button type="button" class="btn" onclick="parseReceiptWithGemini()">✨ שלוף נתונים מהקבלה</button>
    <label class="field">חנות<input type="text" id="receiptStore" placeholder="למשל: רמי לוי פתח תקווה"></label>
    <label class="field">סכום ששולם (₪)<input type="number" id="receiptTotal" min="0" step="0.01"></label>
    <label class="field">הערה<input type="text" id="receiptNote" placeholder="אופציונלי"></label>
    <div id="receiptParsedItems"></div>
    <div class="row"><button class="btn" onclick="saveReceipt()">שמור קבלה</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
async function parseReceiptWithGemini() {
  const file = $('#receiptFile')?.files[0];
  if (!file) return toast('בחר תמונת קבלה');
  if (file.size > 1_500_000) return toast('התמונה גדולה מדי — עד 1.5MB');
  showLoading('Gemini קורא את הקבלה...');
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const res = await fetch('/api/receipts/parse', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image: reader.result }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'קריאת הקבלה נכשלה');
      receiptParsedItems = Array.isArray(data.items) ? data.items : [];
      if (data.store) $('#receiptStore').value = data.store;
      if (data.total != null) $('#receiptTotal').value = data.total;
      if (data.note) $('#receiptNote').value = data.note;
      if (data.date) $('#receiptDate')?.value && ($('#receiptDate').value = data.date);
      $('#receiptParsedItems').innerHTML = receiptParsedItems.length
        ? `<h3>מוצרים שנמצאו</h3>${receiptParsedItems.map(i=>`<div class="list-item"><span>${esc(i.name)}</span><span class="muted">${esc(i.qty||1)} ${unitLabel(i.unit||'unit')}</span></div>`).join('')}`
        : '<p class="muted">לא זוהו מוצרים בקבלה</p>';
      toast('הנתונים חולצו — בדוק ושמור');
    } catch (e) {
      toast('לא ניתן לקרוא קבלה: ' + e.message);
    } finally {
      hideLoading();
    }
  };
  reader.onerror = () => { hideLoading(); toast('קריאת התמונה נכשלה'); };
  reader.readAsDataURL(file);
}
function saveReceipt() {
  const store = $('#receiptStore').value.trim();
  const total = Number($('#receiptTotal').value);
  if (!store || !total) return toast('מלא חנות וסכום');
  const file = $('#receiptFile').files[0];
  const finish = image => {
    state.receipts.unshift({ id: Date.now(), date: new Date().toISOString(), store, total, note: $('#receiptNote').value.trim(), image: image || null });
    const receiptItems = receiptParsedItems.length ? receiptParsedItems.map(i=>({name:i.name,qty:Number(i.qty)||1,unit:i.unit||'unit',dept:'אחר'})) : shoppingItems();
    for (const item of receiptItems) {
      const exists = state.pantry.find(p=>p.name===item.name);
      if (exists) {
        exists.qty=(Number(exists.qty)||0)+(Number(item.qty)||1); exists.unit=item.unit||exists.unit; exists.addedAt=new Date().toISOString();
      } else {
        state.pantry.push({ id:Date.now()+state.pantry.length,name:item.name,qty:Number(item.qty)||1,unit:item.unit||'unit',addedAt:new Date().toISOString() });
      }
    }
    state.baskets.unshift({ id: Date.now() + 1, date: new Date().toISOString(), chain: store, store: '', total, bought: true, items: receiptItems, lines: [], purchasedIndexes: receiptItems.map((_,idx)=>idx) });
    save(); closeModal(); renderAll(); toast('הקבלה נשמרה בהיסטוריה 🧾');
  };
  if (file) {
    const reader = new FileReader();
    reader.onload = () => finish(reader.result);
    reader.onerror = () => finish(null);
    reader.readAsDataURL(file);
  } else finish(null);
}

function openMealPrep() {
  const lunches = [0, 1, 2, 3, 4].map(d => planRecipe(d, 'lunch')).filter(Boolean);
  const bases = {};
  for (const r of lunches) for (const i of r.ingredients) if (i[3] === 'מזווה') bases[i[0]] = (bases[i[0]] || 0) + i[1];
  openModal(`<h2>🍱 Meal Prep ליום ראשון</h2>
    <p class="muted">הכנה מראש אחת שמקצרת את הבישול באמצע השבוע:</p>
    <ol>
      <li>בשל בסיסים: ${Object.entries(bases).map(([k, v]) => esc(k) + ' (' + Math.round(v * 100) / 100 + ')').join(', ') || 'אורז ובורגול'}.</li>
      <li>חתוך ירקות קשים (גזר, בצל, פלפל) ושמור בקופסאות.</li>
      <li>הכן חלבון אחד גדול (עוף/הודו) ופרק למנות.</li>
      <li>ארוחות הצהריים השבוע: ${lunches.map(r => esc(r.name)).join(' · ')}.</li>
    </ol>
    <p><button class="btn ghost" onclick="closeModal()">סגור</button></p>`);
}

function openWatchlist() {
  openModal(`<h2>🔔 מעקב מבצעים</h2>
    <p class="muted">מוצרים שתוסיף כאן יסומנו כשהם במבצע בהשוואת המחירים הבאה.</p>
    ${state.watchlist.map(w => `<div class="list-item"><span>${esc(w)}</span>
      <button class="btn ghost small" onclick="removeWatch('${esc(w)}')">הסר</button></div>`).join('') || '<p class="muted">אין מוצרים במעקב</p>'}
    <div class="row" style="margin-top:14px"><input type="text" id="watchName" placeholder="למשל: חלב" style="flex:2">
      <button class="btn" onclick="addWatch()">הוסף</button></div>
    <p style="margin-top:16px"><button class="btn ghost" onclick="closeModal()">סגור</button></p>`);
}
function addWatch() { const v = $('#watchName').value.trim(); if (v) { state.watchlist.push(v); save(); openWatchlist(); } }
function removeWatch(w) { state.watchlist = state.watchlist.filter(x => x !== w); save(); openWatchlist(); }

function openLeftovers() {
  openModal(`<h2>♻️ שאריות</h2>
    <p class="muted">ארוחות שנשאר מהן אוכל — מושלמות לארוחת מחר בלי קנייה נוספת.</p>
    ${state.leftovers.map(l => { const r = recipe(l.recipeId); return r ? `<div class="list-item">
      <span>${r.emoji} ${esc(r.name)}<br><span class="small muted">${new Date(l.date).toLocaleDateString('he-IL')}</span></span>
      <span class="row"><button class="btn small" onclick="useLeftover(${l.id})">שים למחר</button>
      <button class="btn ghost small" onclick="removeLeftover(${l.id})">מחק</button></span></div>` : ''; }).join('') || '<p class="muted">אין שאריות שמורות</p>'}
    <p style="margin-top:16px"><button class="btn ghost" onclick="closeModal()">סגור</button></p>`);
}
function useLeftover(id) {
  const l = state.leftovers.find(x => x.id === id); if (!l) return;
  const r = recipe(l.recipeId);
  state.plan[((todayIdx() + 1) % 7) + '-' + r.meal] = r.id;
  state.leftovers = state.leftovers.filter(x => x.id !== id);
  save(); closeModal(); renderAll(); toast('השאריות נכנסו לתפריט מחר ♻️');
}
function removeLeftover(id) { state.leftovers = state.leftovers.filter(x => x.id !== id); save(); openLeftovers(); }

function openSettings() {
  const s = state.settings;
  openModal(`<h2>⚙️ הגדרות</h2>
    <label class="field">תקציב שבועי (₪)<input type="number" id="setBudget" value="${s.budget}" min="100"></label>
    <label class="field">מספר סועדים<input type="number" id="setHousehold" value="${s.household}" min="1" max="20"></label>
    <label class="field">העדפה תזונתית<select id="setDiet">
      <option value="regular" ${s.diet === 'regular' ? 'selected' : ''}>רגיל</option>
      <option value="vegetarian" ${s.diet === 'vegetarian' ? 'selected' : ''}>צמחוני</option>
      <option value="vegan" ${s.diet === 'vegan' ? 'selected' : ''}>טבעוני</option></select></label>
    <label class="field">אלרגיות / לא אוהבים <small>(מופרד בפסיקים)</small><input type="text" id="setAllergies" value="${esc(s.allergies)}"></label>
    <label class="field">זמן בישול מרבי לארוחה (דקות)<input type="number" id="setMinutes" value="${s.maxMinutes}" min="10"></label>
    <label class="field">יעד קלוריות יומי<input type="number" id="setKcal" value="${s.kcalGoal}"></label>
    <label class="field">יעד חלבון יומי (גרם)<input type="number" id="setProtein" value="${s.proteinGoal}"></label>
    <label class="field">דמי משלוח (₪)<input type="number" id="setDeliveryFee" value="${s.deliveryFee}"></label>
    <label class="field">מינימום הזמנת משלוח (₪)<input type="number" id="setDeliveryMin" value="${s.deliveryMin}"></label>
    <label class="field"><input type="checkbox" id="setKids" ${s.kidsMode ? 'checked' : ''} style="width:auto"> מצב ילדים ובררנים</label>
    <label class="field"><input type="checkbox" id="setShabbat" ${s.shabbatMode ? 'checked' : ''} style="width:auto"> מצב שבת</label>
    <p class="muted small">מצב שבת מעדיף מתכונים המסומנים לשבת ומגדיל אוויות האוכל שישמשו שישי־שבת, בהתאם להרגלים; אפשר לכבות אותו אם לא נדרש.</p>
    <label class="field"><input type="checkbox" id="setNotifications" ${s.notifications ? 'checked' : ''} style="width:auto"> התראות דפדפן לתזכורות הכלב ומבצעים</label>
    <div class="row"><span>אנשי קשר לכלב</span><button class="btn ghost small" type="button" onclick="openDogContact()">הוסף איש קשר</button></div>
    <div class="row"><button class="btn" onclick="saveSettings()">שמור ובנה תפריט</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveSettings() {
  const s = state.settings;
  s.budget = Number($('#setBudget').value) || s.budget;
  s.household = Number($('#setHousehold').value) || s.household;
  s.diet = $('#setDiet').value;
  s.allergies = $('#setAllergies').value;
  s.maxMinutes = Number($('#setMinutes').value) || s.maxMinutes;
  s.kcalGoal = Number($('#setKcal').value) || s.kcalGoal;
  s.proteinGoal = Number($('#setProtein').value) || s.proteinGoal;
  s.deliveryFee = Number($('#setDeliveryFee').value) || 0;
  s.deliveryMin = Number($('#setDeliveryMin').value) || 0;
  s.kidsMode = $('#setKids').checked;
  s.shabbatMode = $('#setShabbat').checked;
  s.notifications = $('#setNotifications').checked;
  if (s.notifications && 'Notification' in window && Notification.permission !== 'granted') {
    Notification.requestPermission().then(permission => {
      s.notifications = permission === 'granted';
      save();
      renderAll();
    });
  }
  generatePlan(false); save(); closeModal(); renderAll(); toast('ההגדרות נשמרו והתפריט התעדכן');
}


/* ---------- הכלב: מעקב כספי ובריאותי ---------- */
const DOG_CATS = ['אוכל','חיסונים','וטרינר','תג/שבב ורישיון','טיפוח/מספרה','צעצועים','מיטה/ציוד','תרופות','ביטוח','אחר'];
function dogAge() {
  const b = state.dog.profile.birthDate; if (!b) return '';
  const months = Math.floor((Date.now() - new Date(b)) / (30.44 * 86400000));
  if (months < 12) return months + ' חודשים';
  return Math.floor(months / 12) + ' שנים' + (months % 12 ? ' ו-' + (months % 12) + ' חודשים' : '');
}
function daysUntil(dateStr) {
  if (!dateStr) return null;
  return Math.ceil((new Date(dateStr) - new Date(new Date().toDateString())) / 86400000);
}
function dueLabel(dateStr) {
  const d = daysUntil(dateStr);
  if (d == null) return '';
  if (d < 0) return `<span style="color:var(--red);font-weight:800">באיחור של ${-d} ימים!</span>`;
  if (d === 0) return '<span style="color:var(--orange);font-weight:800">היום!</span>';
  if (d <= 30) return `<span style="color:var(--orange);font-weight:800">בעוד ${d} ימים</span>`;
  return `<span class="muted">בעוד ${d} ימים</span>`;
}
function renderDog() {
  const dog = state.dog, p = dog.profile;
  const now = new Date();
  const total = dog.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const monthExpenses = dog.expenses.filter(e => { const d = new Date(e.date); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
  const monthTotal = monthExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const yearTotal = dog.expenses.filter(e => new Date(e.date).getFullYear() === now.getFullYear())
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const byCat = DOG_CATS.map(c => [c, dog.expenses.filter(e => e.category === c).reduce((s, e) => s + (Number(e.amount) || 0), 0)])
    .filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const months = [...Array(12)].map((_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
    const sum = dog.expenses.filter(e => { const ed = new Date(e.date); return ed.getMonth() === d.getMonth() && ed.getFullYear() === d.getFullYear(); })
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
    return { label: d.toLocaleDateString('he-IL', { month: 'short' }), sum };
  });
  const maxMonth = Math.max(1, ...months.map(m => m.sum));
  const overBudget = dog.monthlyBudget > 0 && monthTotal > dog.monthlyBudget;
  const upcoming = [
    ...dog.vaccines.map(v => ({ kind: 'חיסון', name: v.name, date: v.nextDate })),
    ...dog.treatments.map(t => ({ kind: 'טיפול', name: t.name, date: t.nextDate })),
  ].filter(x => x.date && daysUntil(x.date) <= 30).sort((a, b) => a.date.localeCompare(b.date));
  const lastWeight = [...dog.weights].sort((a, b) => b.date.localeCompare(a.date))[0];

  $('#page-dog').innerHTML = `
    <div class="hero">
      <h1>🐶 ${esc(p.name || 'הכלב שלי')}</h1>
      <p>${[p.breed, dogAge(), lastWeight ? lastWeight.kg + ' ק״ג' : ''].filter(Boolean).map(esc).join(' · ') || 'מלא את פרטי הכלב כדי להתחיל'}</p>
      <div class="budget-row">
        <div><div class="small">הוצאות החודש</div>
          <strong style="font-size:24px">${money(monthTotal)} מתוך תקציב ${money(dog.monthlyBudget)}</strong></div>
        <button class="btn" onclick="openDogExpense()">➕ הוצאה</button>
      </div>
      <div class="progress"><div style="width:${dog.monthlyBudget ? Math.min(100, monthTotal / dog.monthlyBudget * 100) : 0}%;${overBudget ? 'background:var(--red)' : ''}"></div></div>
      ${overBudget ? '<p style="margin-top:10px">⚠️ חרגת מתקציב הכלב החודשי ב-' + money(monthTotal - dog.monthlyBudget) + '</p>' : ''}
    </div>
    ${upcoming.length ? `<div class="card" style="border:2px solid var(--orange);margin-bottom:14px">
      <strong>🔔 תזכורות קרובות</strong>
      ${upcoming.map(u => `<div class="list-item"><span>${esc(u.kind)}: ${esc(u.name)}</span><span>${new Date(u.date).toLocaleDateString('he-IL')} · ${dueLabel(u.date)}</span></div>`).join('')}
    </div>` : ''}
    <div class="kpi-row">
      <div class="kpi"><strong>${money(total)}</strong>סך הכול הוצאתי</div>
      <div class="kpi"><strong>${money(yearTotal)}</strong>השנה (${now.getFullYear()})</div>
      <div class="kpi"><strong>${money(monthTotal)}</strong>החודש</div>
      <div class="kpi"><strong>${dog.expenses.length}</strong>הוצאות רשומות</div>
    </div>
    <div class="feature-grid">
      <div class="feature" onclick="openDogProfile()"><span>🐾</span>פרטי הכלב</div>
      <div class="feature" onclick="openDogExpense()"><span>💸</span>הוצאה חדשה</div>
      <div class="feature" onclick="openDogVaccine()"><span>💉</span>חיסון</div>
      <div class="feature" onclick="openDogTreatment()"><span>🪲</span>טיפול קבוע</div>
      <div class="feature" onclick="openDogVet()"><span>🩺</span>ביקור וטרינר</div>
      <div class="feature" onclick="openDogWeight()"><span>⚖️</span>משקל</div>
      <div class="feature" onclick="openDogBudget()"><span>🎯</span>תקציב חודשי</div>
    </div>

    <h2 class="section-title">הוצאות לפי קטגוריה</h2>
    <div class="card">${byCat.length ? byCat.map(([c, v]) => `
      <div class="list-item"><span>${esc(c)}</span><strong>${money(v)}</strong></div>
      <div class="progress" style="background:#eadfce;margin:0 0 8px"><div style="width:${total ? v / total * 100 : 0}%"></div></div>`).join('')
      : '<p class="muted">עוד אין הוצאות. הוסף את הראשונה עם הכפתור למעלה.</p>'}</div>

    <h2 class="section-title">גרף חודשי (12 חודשים אחרונים)</h2>
    <div class="card"><div style="display:flex;align-items:flex-end;gap:6px;height:140px">
      ${months.map(m => `<div style="flex:1;text-align:center">
        <div class="small muted">${m.sum ? Math.round(m.sum) : ''}</div>
        <div style="background:linear-gradient(180deg,var(--orange2),var(--orange));border-radius:8px 8px 0 0;height:${Math.max(3, m.sum / maxMonth * 100)}px"></div>
        <div class="small muted">${esc(m.label)}</div></div>`).join('')}
    </div></div>

    <h2 class="section-title">פרטי הכלב</h2>
    <div class="card">
      ${[['שם', p.name], ['גזע', p.breed], ['גיל', dogAge()], ['משקל אחרון', lastWeight ? lastWeight.kg + ' ק״ג (' + new Date(lastWeight.date).toLocaleDateString('he-IL') + ')' : ''],
         ['מספר שבב/תג', p.chip], ['מספר רישיון', p.license], ['אלרגיות', p.allergies], ['תרופות', p.meds],
         ['אוכל מועדף', p.food], ['כמות אוכל', p.foodAmount]]
        .filter(([, v]) => v).map(([k, v]) => `<div class="list-item"><span class="muted">${k}</span><strong>${esc(v)}</strong></div>`).join('')
        || '<p class="muted">עוד לא מילאת פרטים.</p>'}
      <p style="margin-top:12px"><button class="btn ghost small" onclick="openDogProfile()">עריכת פרטים</button></p>
    </div>
    ${dog.weights.length ? `<h2 class="section-title">מעקב משקל</h2><div class="card">
      ${[...dog.weights].sort((a, b) => b.date.localeCompare(a.date)).map(w => `
        <div class="list-item"><span>${new Date(w.date).toLocaleDateString('he-IL')}</span>
        <span><strong>${w.kg} ק״ג</strong> <span class="row"><button class="btn ghost small" onclick="editDogItem('weights',${w.id})">ערוך</button><button class="btn ghost small" onclick="deleteDogItem('weights',${w.id})">מחק</button></span></span></div>`).join('')}</div>` : ''}

    <h2 class="section-title">חיסונים</h2>
    <div class="card">${dog.vaccines.length ? [...dog.vaccines].sort((a, b) => (a.nextDate || '').localeCompare(b.nextDate || '')).map(v => `
      <div class="list-item"><span><strong>${esc(v.name)}</strong><br>
        <span class="small muted">בוצע: ${v.doneDate ? new Date(v.doneDate).toLocaleDateString('he-IL') : '—'} · הבא: ${v.nextDate ? new Date(v.nextDate).toLocaleDateString('he-IL') : '—'} ${dueLabel(v.nextDate)}${v.note ? ' · ' + esc(v.note) : ''}</span></span>
        <span class="row"><button class="btn ghost small" onclick="editDogItem('vaccines',${v.id})">ערוך</button><button class="btn ghost small" onclick="deleteDogItem('vaccines',${v.id})">מחק</button></span></div>`).join('')
      : '<p class="muted">אין חיסונים רשומים.</p>'}</div>

    <h2 class="section-title">טיפולים קבועים</h2>
    <div class="card">${dog.treatments.length ? [...dog.treatments].sort((a, b) => (a.nextDate || '').localeCompare(b.nextDate || '')).map(t => `
      <div class="list-item"><span><strong>${esc(t.name)}</strong><br>
        <span class="small muted">אחרון: ${t.lastDate ? new Date(t.lastDate).toLocaleDateString('he-IL') : '—'} · הבא: ${t.nextDate ? new Date(t.nextDate).toLocaleDateString('he-IL') : '—'} ${dueLabel(t.nextDate)}${t.note ? ' · ' + esc(t.note) : ''}</span></span>
        <span class="row"><button class="btn ghost small" onclick="markTreatmentDone(${t.id})">בוצע היום</button><button class="btn ghost small" onclick="editDogItem('treatments',${t.id})">ערוך</button>
        <button class="btn ghost small" onclick="deleteDogItem('treatments',${t.id})">מחק</button></span></div>`).join('')
      : '<p class="muted">אין טיפולים רשומים (תילוע, נגד פרעושים/קרציות...).</p>'}</div>

    <h2 class="section-title">ביקורי וטרינר</h2>
    <div class="card">${dog.vetVisits.length ? [...dog.vetVisits].sort((a, b) => b.date.localeCompare(a.date)).map(v => `
      <div class="list-item"><span><strong>${esc(v.reason)}</strong><br>
        <span class="small muted">${new Date(v.date).toLocaleDateString('he-IL')}${v.note ? ' · ' + esc(v.note) : ''}</span></span>
        <span>${v.cost ? '<strong>' + money(v.cost) + '</strong> ' : ''}<span class="row"><button class="btn ghost small" onclick="editDogItem('vetVisits',${v.id})">ערוך</button><button class="btn ghost small" onclick="deleteDogItem('vetVisits',${v.id})">מחק</button></span></span></div>`).join('')
      : '<p class="muted">אין ביקורים רשומים.</p>'}</div>

    <h2 class="section-title">אנשי קשר</h2>
    <div class="card">${dog.contacts.length ? dog.contacts.map(c => `
      <div class="list-item"><span><strong>${esc(c.role)}: ${esc(c.name)}</strong><br>
        <span class="small muted">${esc(c.phone)}${c.note ? ' · ' + esc(c.note) : ''}</span></span>
        <span class="row">${c.phone ? `<a class="btn ghost small" href="tel:${esc(c.phone)}">חייג</a>` : ''}<button class="btn ghost small" onclick="editDogItem('contacts',${c.id})">ערוך</button>
        <button class="btn ghost small" onclick="deleteDogItem('contacts',${c.id})">מחק</button></span></div>`).join('')
      : '<p class="muted">הוסף וטרינר, מספרה ופנסיון.</p>'}</div>

    <h2 class="section-title">כל ההוצאות</h2>
    ${dog.expenses.length ? [...dog.expenses].sort((a, b) => b.date.localeCompare(a.date)).map(e => `
      <div class="card" style="margin-bottom:12px">
        <div class="row between"><strong>${esc(e.category)}</strong><strong>${money(e.amount)}</strong></div>
        <p class="muted">${new Date(e.date).toLocaleDateString('he-IL')}${e.note ? ' · ' + esc(e.note) : ''}</p>
        ${e.image ? `<img src="${e.image}" alt="קבלה" style="max-width:100%;border-radius:12px">` : ''}
        <p><span class="row"><button class="btn ghost small" onclick="editDogItem('expenses',${e.id})">ערוך</button><button class="btn ghost small" onclick="deleteDogItem('expenses',${e.id})">מחק הוצאה</button></span></p>
      </div>`).join('') : '<p class="muted">אין הוצאות עדיין.</p>'}`;
}
function deleteDogItem(kind, id) {
  state.dog[kind] = state.dog[kind].filter(x => x.id !== id);
  save(); renderDog();
}
function editDogItem(kind, id) {
  const item = state.dog[kind]?.find(x => x.id === id); if (!item) return;
  const labels = { name:'שם', category:'קטגוריה', amount:'סכום', date:'תאריך', note:'הערה', doneDate:'תאריך ביצוע', nextDate:'תאריך הבא', lastDate:'תאריך אחרון', reason:'סיבה', cost:'עלות', kg:'משקל (ק״ג)', role:'תפקיד', phone:'טלפון' };
  const fields = Object.keys(item).filter(k => !['id','image'].includes(k)).map(k => {
    const value = esc(item[k] ?? '');
    const numeric = ['amount','cost','kg'].includes(k);
    const date = k.toLower().includes('date');
    return `<label class="field">${labels[k] || k}<input type="${date?'date':numeric?'number':'text'}" id="editDog_${k}" value="${value}" ${numeric?'step="0.01"':''}></label>`;
  }).join('');
  openModal(`<h2>עריכת פריט לכלב</h2>${fields}<div class="row"><button class="btn" onclick="saveDogItemEdit('${kind}',${id})">שמור</button><button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveDogItemEdit(kind, id) {
  const item = state.dog[kind]?.find(x => x.id === id); if (!item) return;
  Object.keys(item).filter(k => !['id','image'].includes(k)).forEach(k => {
    const el = $('#editDog_' + k); if (!el) return;
    item[k] = ['amount','cost','kg'].includes(k) ? (Number(el.value) || 0) : el.value.trim();
  });
  save(); closeModal(); renderDog(); toast('הפריט עודכן');
}
function markTreatmentDone(id) {
  const t = state.dog.treatments.find(x => x.id === id); if (!t) return;
  const interval = t.lastDate && t.nextDate ? Math.max(1, Math.round((new Date(t.nextDate) - new Date(t.lastDate)) / 86400000)) : 30;
  t.lastDate = new Date().toISOString().slice(0, 10);
  t.nextDate = new Date(Date.now() + interval * 86400000).toISOString().slice(0, 10);
  save(); renderDog(); toast('הטיפול סומן כבוצע, הבא בעוד ' + interval + ' ימים');
}
const todayStr = () => new Date().toISOString().slice(0, 10);

function openDogProfile() {
  const p = state.dog.profile;
  openModal(`<h2>🐾 פרטי הכלב</h2>
    <label class="field">שם<input type="text" id="dogName" value="${esc(p.name)}"></label>
    <label class="field">גזע<input type="text" id="dogBreed" value="${esc(p.breed)}" placeholder="למשל: שיצו"></label>
    <label class="field">תאריך לידה<input type="date" id="dogBirth" value="${esc(p.birthDate)}"></label>
    <label class="field">מספר שבב/תג<input type="text" id="dogChip" value="${esc(p.chip)}"></label>
    <label class="field">מספר רישיון<input type="text" id="dogLicense" value="${esc(p.license)}"></label>
    <label class="field">אלרגיות<input type="text" id="dogAllergies" value="${esc(p.allergies)}"></label>
    <label class="field">תרופות קבועות<input type="text" id="dogMeds" value="${esc(p.meds)}"></label>
    <label class="field">אוכל מועדף<input type="text" id="dogFood" value="${esc(p.food)}"></label>
    <label class="field">כמות אוכל<input type="text" id="dogFoodAmount" value="${esc(p.foodAmount)}" placeholder="למשל: 120 גרם פעמיים ביום"></label>
    <div class="row"><button class="btn" onclick="saveDogProfile()">שמור</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveDogProfile() {
  const p = state.dog.profile;
  p.name = $('#dogName').value.trim(); p.breed = $('#dogBreed').value.trim();
  p.birthDate = $('#dogBirth').value; p.chip = $('#dogChip').value.trim();
  p.license = $('#dogLicense').value.trim(); p.allergies = $('#dogAllergies').value.trim();
  p.meds = $('#dogMeds').value.trim(); p.food = $('#dogFood').value.trim();
  p.foodAmount = $('#dogFoodAmount').value.trim();
  save(); closeModal(); renderDog(); updateDogNavigationLabel(); toast('פרטי ' + (p.name || 'הכלב') + ' נשמרו 🐶');
}
function openDogBudget() {
  openModal(`<h2>🎯 תקציב חודשי לכלב</h2>
    <label class="field">סכום חודשי (₪)<input type="number" id="dogBudget" value="${state.dog.monthlyBudget}" min="0"></label>
    <p class="muted">אם ההוצאות החודש יעברו את התקציב, תופיע התראה בראש עמוד הכלב.</p>
    <div class="row"><button class="btn" onclick="state.dog.monthlyBudget=Number(document.querySelector('#dogBudget').value)||0;save();closeModal();renderDog()">שמור</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function openDogExpense() {
  openModal(`<h2>💸 הוצאה על הכלב</h2>
    <label class="field">קטגוריה<select id="expCat">${DOG_CATS.map(c => `<option>${c}</option>`).join('')}</select></label>
    <label class="field">סכום (₪)<input type="number" id="expAmount" min="0" step="0.01"></label>
    <label class="field">תאריך<input type="date" id="expDate" value="${todayStr()}"></label>
    <label class="field">הערות<input type="text" id="expNote" placeholder="למשל: שק אוכל 3 ק״ג"></label>
    <label class="field">קבלה / תמונה<input type="file" accept="image/*" capture="environment" id="expFile"></label>
    <div class="row"><button class="btn" onclick="saveDogExpense()">שמור הוצאה</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveDogExpense() {
  const amount = Number($('#expAmount').value);
  if (!amount) return toast('מלא סכום');
  const base = { id: Date.now(), category: $('#expCat').value, amount, date: $('#expDate').value || todayStr(), note: $('#expNote').value.trim(), image: null };
  const file = $('#expFile').files[0];
  const finish = image => {
    state.dog.expenses.unshift({ ...base, image });
    save(); closeModal(); renderDog();
    const now = new Date();
    const monthTotal = state.dog.expenses.filter(e => { const d = new Date(e.date); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); })
      .reduce((s, e) => s + Number(e.amount), 0);
    toast(state.dog.monthlyBudget && monthTotal > state.dog.monthlyBudget
      ? '⚠️ ההוצאה נשמרה, אבל חרגת מתקציב הכלב החודשי'
      : 'ההוצאה נשמרה 💸');
  };
  if (file) { const r = new FileReader(); r.onload = () => finish(r.result); r.onerror = () => finish(null); r.readAsDataURL(file); }
  else finish(null);
}
function openDogVaccine() {
  openModal(`<h2>💉 חיסון</h2>
    <label class="field">שם החיסון<input type="text" id="vacName" placeholder="למשל: כלבת / משושה"></label>
    <label class="field">תאריך ביצוע<input type="date" id="vacDone" value="${todayStr()}"></label>
    <label class="field">תאריך החיסון הבא<input type="date" id="vacNext"></label>
    <label class="field">הערות<input type="text" id="vacNote"></label>
    <div class="row"><button class="btn" onclick="saveDogVaccine()">שמור</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveDogVaccine() {
  const name = $('#vacName').value.trim(); if (!name) return toast('מלא שם חיסון');
  state.dog.vaccines.unshift({ id: Date.now(), name, doneDate: $('#vacDone').value, nextDate: $('#vacNext').value, note: $('#vacNote').value.trim() });
  save(); closeModal(); renderDog(); toast('החיסון נשמר 💉');
}
function openDogTreatment() {
  openModal(`<h2>🪲 טיפול קבוע</h2>
    <label class="field">סוג טיפול<select id="trName">
      <option>תילוע</option><option>נגד פרעושים וקרציות</option><option>אחר</option></select></label>
    <label class="field">תאריך אחרון<input type="date" id="trLast" value="${todayStr()}"></label>
    <label class="field">כל כמה ימים<input type="number" id="trEvery" value="30" min="1"></label>
    <label class="field">הערות<input type="text" id="trNote" placeholder="שם התכשיר וכו׳"></label>
    <div class="row"><button class="btn" onclick="saveDogTreatment()">שמור</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveDogTreatment() {
  const last = $('#trLast').value || todayStr();
  const every = Number($('#trEvery').value) || 30;
  state.dog.treatments.unshift({
    id: Date.now(), name: $('#trName').value, lastDate: last,
    nextDate: new Date(new Date(last).getTime() + every * 86400000).toISOString().slice(0, 10),
    note: $('#trNote').value.trim(),
  });
  save(); closeModal(); renderDog(); toast('הטיפול נשמר, תזכורת תופיע לפני המועד הבא');
}
function openDogVet() {
  openModal(`<h2>🩺 ביקור וטרינר</h2>
    <label class="field">סיבה<input type="text" id="vetReason" placeholder="למשל: בדיקה שנתית"></label>
    <label class="field">תאריך<input type="date" id="vetDate" value="${todayStr()}"></label>
    <label class="field">עלות (₪)<input type="number" id="vetCost" min="0" step="0.01"></label>
    <label class="field">הערות<input type="text" id="vetNote"></label>
    <p class="muted small">אם מילאת עלות, היא תירשם גם כהוצאת וטרינר.</p>
    <div class="row"><button class="btn" onclick="saveDogVet()">שמור</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveDogVet() {
  const reason = $('#vetReason').value.trim(); if (!reason) return toast('מלא סיבה');
  const cost = Number($('#vetCost').value) || 0;
  const date = $('#vetDate').value || todayStr();
  state.dog.vetVisits.unshift({ id: Date.now(), reason, date, cost, note: $('#vetNote').value.trim() });
  if (cost) state.dog.expenses.unshift({ id: Date.now() + 1, category: 'וטרינר', amount: cost, date, note: reason, image: null });
  save(); closeModal(); renderDog(); toast('הביקור נשמר 🩺');
}
function openDogWeight() {
  openModal(`<h2>⚖️ שקילת הכלב</h2>
    <label class="field">משקל (ק״ג)<input type="number" id="dogKg" min="0" step="0.1"></label>
    <label class="field">תאריך<input type="date" id="dogKgDate" value="${todayStr()}"></label>
    <div class="row"><button class="btn" onclick="saveDogWeight()">שמור</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveDogWeight() {
  const kg = Number($('#dogKg').value); if (!kg) return toast('מלא משקל');
  state.dog.weights.unshift({ id: Date.now(), kg, date: $('#dogKgDate').value || todayStr() });
  save(); closeModal(); renderDog(); toast('המשקל נשמר ⚖️');
}
function openDogContact() {
  openModal(`<h2>📞 איש קשר לכלב</h2>
    <label class="field">סוג<select id="ctRole"><option>וטרינר</option><option>מספרה</option><option>פנסיון</option><option>אחר</option></select></label>
    <label class="field">שם<input type="text" id="ctName"></label>
    <label class="field">טלפון<input type="tel" id="ctPhone"></label>
    <label class="field">הערות<input type="text" id="ctNote" placeholder="כתובת, שעות פתיחה..."></label>
    <div class="row"><button class="btn" onclick="saveDogContact()">שמור</button>
    <button class="btn ghost" onclick="closeModal()">ביטול</button></div>`);
}
function saveDogContact() {
  const name = $('#ctName').value.trim(); if (!name) return toast('מלא שם');
  state.dog.contacts.unshift({ id: Date.now(), role: $('#ctRole').value, name, phone: $('#ctPhone').value.trim(), note: $('#ctNote').value.trim() });
  save(); closeModal(); renderDog(); toast('איש הקשר נשמר 📞');
}

/* ---------- ניווט ואתחול ---------- */
function goTab(tab, pushHistory = true) {
  if (!$('#modalBackdrop').hidden) {
    closeModalNow();
    modalHistoryActive = false;
    pushHistory = false;
  }
  document.querySelectorAll('.tab-page').forEach(p => p.classList.toggle('active', p.id === 'page-' + tab));
  document.querySelectorAll('#bottomNav button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (pushHistory && location.hash !== '#' + tab) history.pushState({ tab }, '', '#' + tab);
}
function renderAll() { renderToday(); renderMenu(); renderShopping(); renderPrices(); renderDog(); renderMore(); renderRecipes(); updateDogNavigationLabel(); }
function updateDogNavigationLabel() {
  const name = state.dog.profile.name.trim();
  const button = document.querySelector('#bottomNav button[data-tab="dog"]');
  if (button) button.innerHTML = '<span>🐶</span>' + esc(name || 'הכלב');
}
document.querySelectorAll('#bottomNav button').forEach(b => b.addEventListener('click', () => goTab(b.dataset.tab)));
$('#settingsBtn').addEventListener('click', openSettings);
document.addEventListener('click', event => {
  if (event.target.closest('button,a,input,select,textarea,label')) return;
  const card = event.target.closest('[data-open-recipe]');
  if (card) openRecipe(card.dataset.openRecipe);
});
document.addEventListener('keydown', event => {
  if ((event.key !== 'Enter' && event.key !== ' ') || event.target.tagName !== 'ARTICLE') return;
  const card = event.target.closest('[data-open-recipe]');
  if (card) { event.preventDefault(); openRecipe(card.dataset.openRecipe); }
});
window.addEventListener('beforeunload', save);
window.addEventListener('popstate', event => {
  if (!$('#modalBackdrop').hidden) {
    modalHistoryActive = false;
    closeModalNow();
    return;
  }
  goTab((event.state && event.state.tab) || location.hash.slice(1) || 'today', false);
});
window.addEventListener('storage', event => {
  if (event.key !== 'mealPlannerState' || !event.newValue) return;
  try {
    const incoming = JSON.parse(event.newValue);
    state = {
      ...defaultState(),
      ...incoming,
      settings: { ...defaultState().settings, ...(incoming.settings || {}) },
      dog: {
        ...defaultState().dog,
        ...(incoming.dog || {}),
        profile: { ...defaultState().dog.profile, ...((incoming.dog || {}).profile || {}) },
      },
    };
    renderAll();
  } catch (_) {}
});

(async function init() {
  await load();
  await initSupabaseAuth();
  updateAuthGate();
  document.querySelectorAll('#authTabs [data-auth-tab]').forEach(tab => {
    tab.addEventListener('click', () => setExternalAuthTab(tab.dataset.authTab));
  });
  try {
    showLoading('טוען את ספר המתכונים...');
    const res = await fetch('/recipe-library.json', { cache: 'no-cache' });
    if (res.ok) recipeLibrary = await res.json();
  } catch (_) {} finally { hideLoading(); }
  renderAll();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const initialTab = location.hash.slice(1);
  if (initialTab && document.querySelector('#page-' + initialTab)) goTab(initialTab, false);
  if (!authGateActive && !state.onboarded) {
    state.onboarded = true; save();
    openModal(`<h2>ברוך הבא 🍳</h2>
      <p>שלושה צעדים וזהו:</p>
      <ol><li>בחר תקציב ומספר סועדים בהגדרות ⚙️</li>
      <li>עבור על התפריט והחלף ארוחות שלא מתאימות</li>
      <li>בעמוד המחירים תראה איפה הסל הכי זול והכי קרוב אליך</li></ol>
      <button class="btn" style="width:100%" onclick="closeModal()">יאללה, מתחילים</button>`);
  }
  setTimeout(checkWeeklyPantryReview, state.onboarded ? 700 : 2500);
})();
