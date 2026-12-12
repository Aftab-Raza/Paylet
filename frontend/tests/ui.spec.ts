import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const user = { id: "user-1", displayName: "Aftab", username: "aftab", email: "test@example.com", defaultCurrency: "INR", timezone: "Asia/Kolkata", avatarUrl: null, bio: null };
const initialExpense = { id: "expense-1", amount: "250.00", currency: "INR", purpose: "Lunch with friends", category: "Food", date: "2026-10-10", version: 1, voidedAt: null };

async function openExpenseActions(page: Page, purpose = "Lunch with friends") {
  const toggle = page.getByLabel("Actions for " + purpose, { exact: true }).first();
  if (!(await toggle.evaluate(el => el.parentElement?.hasAttribute("open")))) await toggle.click();
}

async function openPageAction(page: Page, name: string | RegExp) {
  const pageNavigation = page.getByRole("navigation", { name: "Page navigation", exact: true });
  const backAction = typeof name === "string" ? ["Dashboard", "Back to dashboard", "People"].includes(name) : name.test("Dashboard");
  if (backAction && await pageNavigation.getByRole("button", {name:"Back",exact:true}).isVisible()) {
    await pageNavigation.getByRole("button", { name: "Back", exact: true }).click();
    return;
  }

  const action = page.getByRole("button", { name, exact: typeof name === "string" });
  const menu = page.locator(".mobile-menu > summary:visible");
  await expect.poll(async () => await action.isVisible() || await menu.isVisible()).toBe(true);
  if (!await action.isVisible()) {
    await page.locator(".mobile-menu > summary:visible").click();
  }
  await action.click();
}

// Intercept every API request so these UI checks never touch a real database.
async function mockApi(page: Page, signedIn = true) {
  let expenses = [{ ...initialExpense }];
  const writes: { method: string; path: string; body: Record<string, unknown> }[] = [];
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api", "");
    const method = request.method();
    const body = request.postDataJSON() ?? {};
    if (method !== "GET") writes.push({ method, path, body });
    let data: unknown = {};
    let status = 200;
    if (path === "/auth/me") { data = signedIn ? { user } : { message: "Not signed in" }; status = signedIn ? 200 : 401; }
    else if (path === "/expenses/options") data = { currencies: ["INR", "USD"], categories: ["Food", "Travel", "Other"] };
    else if (path === "/expenses" && method === "GET") data = { expenses, count: expenses.filter((item) => !item.voidedAt).length, totals: [{ currency: "INR", amount: "250.00" }] };
    else if (path === "/expenses" && method === "POST") { expenses.push({ ...body, version: 1, voidedAt: null } as typeof initialExpense); data = {}; }
    else if (path === "/expenses/expense-1" && method === "PATCH") { expenses = expenses.map((item) => item.id === "expense-1" ? { ...item, ...body } : item); }
    else if (path.endsWith("/history")) data = { history: [{ id: "rev-1", action: "CREATED", createdAt: "2026-10-10T09:00:00Z", snapshot: initialExpense }] };
    else if (path === "/loans/summary") data = { totals: [] };
    else if (path === "/loans/people-summary") data = { summaries: [] };
    else if (path === "/groups/invitations") data = { invitations: [] };
    else if (path === "/groups/settlement-requests") data = { requests: [] };
    else if (path === "/groups") data = { viewerId: user.id, groups: [] };
    else if (path === "/contacts/link-requests") data = { requests: [] };
    else if (path === "/contacts/payment-requests") data = { requests: [] };
    else if (path === "/contacts/shared-entries") data = { entries: [] };
    else if (path === "/contacts") data = { contacts: [] };
    else if (path === "/profile") data = { user };
    else if (path === "/community/stats") data = { users: 1250 };
    else if (path === "/community/recent-users") data = { users: [] };
    else if (path === "/testimonials") data = { testimonials: [] };
    else if (path === "/testimonials/mine") data = { testimonial: null };
    else if (path.startsWith("/reports")) data = { month: "2026-10", name: "October 2026", count: 0, currencies: [], expenses: [] };
    else { status = 404; data = { message: `Unmocked endpoint: ${path}` }; }
    await route.fulfill({ status, json: data });
  });
  return writes;
}

test("dashboard shows four recent expenses and monthly logs group all records with existing actions", async ({ page }) => {
  await mockApi(page);
  await page.clock.install({time:new Date('2026-10-28T06:00:00Z')});
  const expenses=Array.from({length:12},(_,index)=>({...initialExpense,id:`log-${index}`,purpose:`Expense ${index+1}`,date:`2026-09-${String(1+Math.floor(index/2)).padStart(2,'0')}`,category:index%2?'Travel':'Food',voidedAt:index===0?'2026-09-10T00:00:00Z':null,...(index===11?{source:'SHARED',groupId:'group-1'}:{})}));
  await page.route('**/api/expenses?**',route=>route.fulfill({json:{expenses,totals:[{currency:'INR',amount:'2750.00'}],count:11}}));
  let edited:Record<string,unknown>|null=null;
  await page.route('**/api/expenses/log-2',async route=>{edited=route.request().postDataJSON(); await route.fulfill({json:{}});});
  await page.goto('/?view=dashboard');
  await page.getByLabel('Month',{exact:true}).fill('2026-09');
  await expect(page.locator('.expense-list .expense-row')).toHaveCount(4);
  await expect(page.getByText('Showing 4 recent entries')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Expense 3',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'View all transactions',exact:true}).click();
  await expect(page).toHaveURL(/screen=logs.*logMonth=2026-09/);
  await expect(page.getByRole('heading',{name:'Transactions',exact:true})).toBeVisible();
  await expect(page.locator('.expense-row')).toHaveCount(11);
  await expect(page.locator('.expense-date-heading')).toHaveCount(6);
  await expect(page.locator('.expense-date-heading time').first()).toHaveAttribute('datetime','2026-09-06');
  await expect(page.locator('.expense-date-heading time').last()).toHaveAttribute('datetime','2026-09-01');
  await expect(page.getByLabel('Month',{exact:true})).toHaveAttribute('type','month');
  await expect(page.locator('.summary-grid')).toHaveCount(0);
  await expect(page.locator('.quick-actions')).toHaveCount(0);
  const shared=page.locator('.expense-row').filter({hasText:'Expense 12'});
  await openExpenseActions(page, "Expense 12");
  await expect(shared.getByRole('button',{name:'Edit',exact:true})).toHaveCount(0);
  await expect(shared.getByRole('button',{name:'View in Groups',exact:true})).toBeVisible();
  await page.getByLabel('Show voided',{exact:true}).check();
  await expect(page.locator('.expense-row')).toHaveCount(12);
  await page.getByLabel('Show voided',{exact:true}).uncheck();
  await page.getByLabel('Search expenses',{exact:true}).fill('Expense 3');
  await expect(page.locator('.expense-row')).toHaveCount(1);
  await page.getByLabel('Search expenses',{exact:true}).fill('');
  await page.getByLabel('Filter by category',{exact:true}).selectOption('Travel');
  await expect(page.locator('.expense-row')).toHaveCount(6);
  await page.getByLabel('Filter by category',{exact:true}).selectOption('');
  const older=page.locator('.expense-row').filter({hasText:'Expense 3'});
  await openExpenseActions(page, "Expense 3");
  await older.getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('Amount',{exact:true}).fill('300.00');
  await page.getByRole('button',{name:'Save expense',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(edited).toMatchObject({version:1,amount:'300.00',date:'2026-09-02'});
  await openExpenseActions(page, "Expense 3");
  await older.getByRole('button',{name:'History',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Expense history'})).toContainText('CREATED');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>history.state?.payletModal??null)).toBeNull();
  for(const theme of ['light','dark']) {
    if(await page.locator('html').getAttribute('data-theme')!==theme) await page.getByRole('button',{name:`Switch to ${theme} mode`}).click();
    for(const width of [320,768,1440]) {
      await page.setViewportSize({width,height:960});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
    await page.screenshot({path:`test-results/monthly-logs-${theme}.png`,fullPage:true});
  }
  await openPageAction(page, "Back to dashboard");
  await expect(page.getByRole('heading',{name:/Overview/})).toBeVisible();
  await expect(page.locator('.expense-row')).toHaveCount(4);
});

test("monthly logs retain the selected month on reload and support phone Back", async ({ page }) => {
  await mockApi(page);
  await page.goto('/?view=dashboard');
  await page.getByLabel('Month',{exact:true}).fill('2026-09');
  await page.getByRole('button',{name:'View all transactions',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Transactions',exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Month',{exact:true})).toHaveValue('2026-09');
  await expect(page.getByRole('heading',{name:'Transactions',exact:true})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading',{name:/Overview/})).toBeVisible();
  await expect(page.locator('.overview-date')).toHaveCount(1);
});

test("expense modal saves the existing API contract and edit keeps the version", async ({ page }) => {
  const writes = await mockApi(page);
  await page.goto("/?view=dashboard");
  await page.getByRole("button", { name: "Add expense", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add expense", exact: true });
  await expect(dialog).toBeVisible();
  await expect(page.getByLabel("Amount", { exact: true })).toBeFocused();
  await page.getByLabel("Amount", { exact: true }).fill("125.50");
  await page.getByLabel("Description", { exact: true }).fill("Bus ticket");
  await page.getByLabel("Category", { exact: true }).selectOption("Travel");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Actions for Bus ticket").first()).toBeVisible();
  await expect(page.locator(".success-toast")).toContainText("Expense saved.");
  expect(writes[0]).toMatchObject({ method: "POST", path: "/expenses", body: { amount: "125.50", purpose: "Bus ticket", category: "Travel", currency: "INR" } });
  expect(writes[0].body.id).toEqual(expect.any(String));
  await openExpenseActions(page);
  await page.getByRole("dialog", { name: "Expense details" }).getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Amount", { exact: true }).fill("300");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(writes[1]).toMatchObject({ method: "PATCH", path: "/expenses/expense-1", body: { version: 1, amount: "300" } });
});

test("expense success toast counts down, pauses on hover, and resets for repeated saves", async ({ page }) => {
  await mockApi(page);
  await page.clock.install();
  await page.setViewportSize({width:360,height:800});
  await page.goto("/?view=dashboard");
  await openExpenseActions(page);
  await page.getByRole("button",{name:"Edit",exact:true}).click();
  await page.getByRole("button",{name:"Save expense"}).click();
  const toast=page.locator('.success-toast');
  await expect(toast).toContainText('Expense updated.');
  await expect(toast.getByRole('status')).toBeVisible();
  expect(await toast.locator('.success-toast-track > span').evaluate(el=>getComputedStyle(el).animationDuration)).toBe('3s');
  await page.mouse.move(0,0);
  await toast.hover();
  await expect(toast.locator('.success-toast-track > span')).toHaveCSS('animation-play-state','paused');
  await page.clock.fastForward(5000);
  await expect(toast).toBeVisible();
  await page.mouse.move(0,0);
  await openExpenseActions(page);
  await page.getByRole("button",{name:"Edit",exact:true}).click();
  await page.getByRole("button",{name:"Save expense"}).click();
  await expect(toast).toHaveCount(1);
  await page.clock.fastForward(1500);
  await expect(toast).toBeVisible();
  expect(await toast.evaluate(el=>el.getBoundingClientRect().right<=innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/success-toast-mobile.png'});
  await page.clock.fastForward(2000);
  await expect(toast).toHaveCount(0);
});

test("profile and contact actions use success toasts with manual dismissal", async ({ page }) => {
  await mockApi(page);
  let profile={...user,createdAt:'2026-01-01T00:00:00Z',googleConnected:false,hasPassword:true,communityPhotoConsent:false};
  await page.route('**/api/profile/options',route=>route.fulfill({json:{currencies:['INR'],timezones:['Asia/Kolkata']}}));
  await page.route('**/api/profile',async route=>{
    if(route.request().method()==='PATCH') profile={...profile,...route.request().postDataJSON()};
    await route.fulfill({json:{user:profile}});
  });
  let contact: Record<string,unknown> | null=null;
  await page.route('**/api/contacts',async route=>{
    if(route.request().method()==='POST') contact={...route.request().postDataJSON(),version:1,isArchived:false,linkedUser:null,linkRequest:null,createdAt:'2026-10-27T00:00:00Z',updatedAt:'2026-10-27T00:00:00Z'};
    await route.fulfill({json:route.request().method()==='GET'?{contacts:contact?[contact]:[]}:{}});
  });
  await page.route('**/api/contacts/*/archive',async route=>{ contact={...contact,isArchived:true}; await route.fulfill({json:{}}); });
  await page.goto('/?view=dashboard');
  await openPageAction(page, "My profile");
  await page.getByRole('button',{name:'Edit profile',exact:true}).click();
  await page.getByRole('button',{name:'Save changes'}).click();
  await expect(page.locator('.success-toast')).toContainText('Profile saved.');
  await page.getByRole('button',{name:'Dismiss notification'}).click();
  await expect(page.locator('.success-toast')).toHaveCount(0);
  await openPageAction(page, /Dashboard$/);
  await openPageAction(page, "People");
  await page.getByRole('button',{name:'Add person',exact:true}).click();
  await page.getByRole('dialog').getByLabel('Name',{exact:true}).fill('Alex');
  await page.getByRole('button',{name:'Save contact'}).click();
  await expect(page.locator('.success-toast')).toContainText('Contact added.');
  await page.getByRole('button',{name:/^Archive /}).click();
  await page.getByRole('dialog', { name: 'Archive contact?' }).getByRole('button', { name: 'No', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Archive contact?' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Archive Alex', exact: true })).toBeVisible();
  await page.getByRole('button',{name:/^Archive /}).click();
  await page.getByRole('dialog', { name: 'Archive contact?' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.locator('.success-toast')).toContainText('Contact archived.');
  await page.getByRole('button',{name:'Dismiss notification'}).click();
  await expect(page.locator('.success-toast')).toHaveCount(0);
});

test("daily and monthly amount cards separate currencies, exclude voids and use the account timezone", async ({ page }) => {
  await mockApi(page);
  await page.clock.install({time:new Date('2026-10-27T20:00:00Z')});
  const expenses=[
    {...initialExpense,id:'today-1',amount:'0.10',date:'2026-10-28'},
    {...initialExpense,id:'today-2',amount:'0.20',date:'2026-10-28',source:'SHARED'},
    {...initialExpense,id:'usd',amount:'1.99',currency:'USD',date:'2026-10-28'},
    {...initialExpense,id:'jpy',amount:'150',currency:'JPY',date:'2026-10-28'},
    {...initialExpense,id:'void',amount:'999.00',date:'2026-10-28',voidedAt:'2026-10-28T01:00:00Z'},
    {...initialExpense,id:'yesterday',amount:'9.00',date:'2026-10-27'},
  ];
  const requests:string[]=[];
  await page.route('**/api/expenses?**',route=>{
    const month=new URL(route.request().url()).searchParams.get('month')!;requests.push(month);
    const selected = month==='2026-10'?expenses:month==='2026-09'?[{...initialExpense,amount:'12.00',date:'2026-09-28'}]:[];
    return route.fulfill({json:{expenses:selected,totals:month==='2026-10'?[{currency:'INR',amount:'9.30'}]:month==='2026-09'?[{currency:'INR',amount:'12.00'}]:[],count:selected.length}});
  });
  await page.goto('/?view=dashboard');
  const today=page.locator('.today-expense-card');
  const monthly=page.locator('.month-expense-card');
  await expect(page.locator('.summary-grid .summary-card')).toHaveCount(2);
  await expect(today).toContainText('₹ 0.30');
  await expect(today).toContainText('USD 1.99');
  await expect(today).toContainText('JPY 150');
  await expect(today).not.toContainText('999');
  await expect(monthly).toContainText('₹ 9.30');
  const initialReadCount = requests.length;
  await page.getByLabel('Month',{exact:true}).fill('2026-09');
  await expect(monthly).toContainText('₹ 12.00');
  await expect(today).toContainText('₹ 12.00');
  await expect(today).toContainText('28 Sept expenses');
  await expect(today).not.toContainText('USD');
  await page.getByLabel('Month',{exact:true}).fill('2026-11');
  await expect(today).toContainText('₹ 0.00');
  await expect(today).toHaveAttribute('aria-label','Expenses on 2026-11-28');
  await page.getByLabel('Month',{exact:true}).fill('2026-10');
  await expect(today).toContainText('Today’s expenses');
  await expect(today).toContainText('₹ 0.30');
  expect(requests.slice(initialReadCount)).toEqual(['2026-09','2026-11','2026-10']);
  for(const theme of ['light','dark']) {
    if(await page.locator('html').getAttribute('data-theme')!==theme) await page.getByRole('button',{name:`Switch to ${theme} mode`}).click();
    await expect(today.locator('.expense-total').first()).toHaveCSS('color',theme==='light'?'rgb(0, 0, 0)':'rgb(255, 255, 255)');
    await expect(today).toHaveCSS('background-image','none');
    await expect(monthly.locator('.expense-total').first()).toHaveCSS('color','rgb(255, 255, 255)');
    await expect(monthly).toHaveCSS('background-image', /linear-gradient.*rgb\(0, 0, 238\)/);
    await page.setViewportSize({width:320,height:800});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.locator('.summary-grid').screenshot({path:`test-results/daily-monthly-${theme}.png`});
  }
});

test("daily expense date uses the last valid day for short months and leap years", async ({ page }) => {
  await mockApi(page);
  await page.clock.install({time:new Date('2026-03-31T00:00:00Z')});
  await page.route('**/api/expenses?**',route=>{
    const month=new URL(route.request().url()).searchParams.get('month');
    const date=month==='2026-02'?'2026-02-28':month==='2028-02'?'2028-02-29':'2026-03-31';
    return route.fulfill({json:{expenses:[{...initialExpense,date,amount:'8.00'}],totals:[{currency:'INR',amount:'8.00'}],count:1}});
  });
  await page.goto('/?view=dashboard');
  await expect(page.locator('.today-expense-card')).toContainText('Today’s expenses');
  for(const [month,date] of [['2026-02','2026-02-28'],['2028-02','2028-02-29']]) {
    await page.getByLabel('Month',{exact:true}).fill(month);
    await expect(page.locator('.today-expense-card')).toHaveAttribute('aria-label',`Expenses on ${date}`);
    await expect(page.locator('.today-expense-card')).toContainText('₹ 8.00');
  }
});

test("empty expense amount cards use the user's currency precision", async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/auth/me',route=>route.fulfill({json:{user:{...user,defaultCurrency:'JPY'}}}));
  await page.route('**/api/expenses?**',route=>route.fulfill({json:{expenses:[],totals:[],count:0}}));
  await page.goto('/?view=dashboard');
  await expect(page.locator('.today-expense-card .expense-total')).toHaveText('JPY 0');
  await expect(page.locator('.month-expense-card .expense-total')).toHaveText('JPY 0');
});

test("dialog traps focus, Escape closes, filters and history work", async ({ page }) => {
  await mockApi(page);
  await page.goto("/?view=dashboard");
  const add = page.getByRole("button", { name: "Add expense", exact: true }).first();
  await add.click();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("dialog"))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(add).toBeFocused();
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByLabel("Search expenses").fill("unmatched");
  await expect(page.getByText("No matching expenses")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await openExpenseActions(page);
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Expense history" })).toContainText("CREATED");
});

test("failed save stays in the dialog and retains the draft", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/expenses", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fulfill({ status: 503, json: { message: "Please try again." } });
  });
  await page.goto("/?view=dashboard");
  await page.getByRole("button", { name: "Add expense", exact: true }).first().click();
  await page.getByLabel("Amount", { exact: true }).fill("12");
  await page.getByLabel("Description", { exact: true }).fill("Keep this draft");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Please try again.");
  await expect(page.getByLabel("Description", { exact: true })).toHaveValue("Keep this draft");
});

test("invitation is a private-data-free signup link and opens registration", async ({ page, context }) => {
  const writes = await mockApi(page);
  await page.goto("/?view=dashboard");
  await page.getByRole("button", { name: "Invite a friend" }).click();
  const invite = await page.getByLabel("Invitation link").inputValue();
  expect(invite).toBe("http://127.0.0.1:5187/?join=paylet");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy invite link" }).click();
  await expect(page.getByRole("status")).toContainText("Invitation link copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(invite);
  expect(writes).toHaveLength(0);
  const recipient = await context.newPage();
  await mockApi(recipient, false);
  await recipient.goto(invite);
  await expect(recipient.getByLabel("Your name")).toBeVisible();
  await expect(recipient.getByRole("button", { name: "Create account", exact: true }).first()).toHaveAttribute("aria-pressed", "true");
});

test("void requires confirmation and keeps the version contract", async ({ page }) => {
  const writes = await mockApi(page);
  await page.route("**/api/expenses/expense-1/void", (route) => route.fulfill({ json: {} }));
  await page.goto("/?view=dashboard");
  await openExpenseActions(page);
  await page.getByRole("button", { name: "Void", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Lunch with friends");
  await page.getByRole("button", { name: "Keep expense" }).click();
  expect(writes).toHaveLength(0);
  await openExpenseActions(page);
  await page.getByRole("button", { name: "Void", exact: true }).click();
  const request = page.waitForRequest((item) => item.url().endsWith("/expense-1/void"));
  await page.getByRole("button", { name: "Void expense", exact: true }).click();
  expect((await request).postDataJSON()).toEqual({ version: 1 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("past money entries remain hidden until individually shared", async ({ page }) => {
  await mockApi(page);
  let shared = false;
  await page.route("**/api/contacts/shared-entries", (route) => route.fulfill({ json: {
    entries: shared ? [{ id: "entry-1", owner: { displayName: "Alex" }, direction: "BORROWED", kind: "REPAYMENT", amount: "100.00", currency: "INR", purpose: "Old repayment", date: "2026-10-01" }] : [],
  } }));
  await page.goto("/?view=dashboard");
  await openPageAction(page, "People");
  await expect(page.getByRole("heading", { name: "Shared with you" })).toHaveCount(0);
  await expect(page.getByText("Old repayment")).toHaveCount(0);
  shared = true;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("Old repayment")).toBeVisible();
  await expect(page.getByText("Shared repayment", { exact: true })).toBeVisible();
});

test("People still shows contacts when optional sharing requests fail", async ({ page }) => {
  await mockApi(page);
  const contacts = [{
    id: "contact-1", name: "Priya", nickname: null, notes: null,
    isArchived: false, version: 1, createdAt: "2026-10-01", updatedAt: "2026-10-01",
    linkedUser: null, linkRequest: null,
  }];
  await page.route("**/api/contacts", (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      contacts.push({ ...contacts[0], ...body, nickname: body.nickname || null, notes: body.notes || null });
      return route.fulfill({ status: 201, json: { contact: contacts.at(-1) } });
    }
    return route.fulfill({ json: { contacts } });
  });
  await page.route("**/api/contacts/link-requests", (route) => route.fulfill({ status: 503, json: { message: "Request failed. Please try again." } }));
  await page.route("**/api/contacts/shared-entries", (route) => route.fulfill({ status: 503, json: { message: "Request failed. Please try again." } }));
  await page.goto("/?view=dashboard");
  await openPageAction(page, "People");
  await expect(page.getByRole("heading", { name: "Priya" })).toBeVisible();
  await expect(page.getByText("Connection requests or shared entries are temporarily unavailable. Your contacts are still here.")).toHaveCount(0);
  await page.getByRole("button", { name: "Add person" }).click();
  await page.getByLabel("Name", { exact: true }).fill("New contact");
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(page.getByRole("heading", { name: "New contact" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Priya" })).toBeVisible();
});

test("People sends username requests and preserves the form after a failure", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/contacts", (route) => route.fulfill({ json: { contacts: [{ id: "contact-1", name: "Priya", nickname: null, notes: null, isArchived: false, version: 1, linkedUser: null, linkRequest: null }] } }));
  let fail = true;
  await page.route("**/api/contacts/contact-1/link-request", (route) => {
    expect(route.request().postDataJSON()).toEqual({ username: "@Priya_123" });
    return route.fulfill({ status: fail ? 409 : 201, json: { message: fail ? "No Paylet account has that username." : "Connection request sent." } });
  });
  await page.goto("/?view=dashboard");
  await openPageAction(page, "People");
  await page.getByRole("button", { name: "Connect to Paylet account" }).click();
  await page.getByLabel("Their exact Paylet username").fill("@Priya_123");
  await page.getByRole("button", { name: "Send connection request" }).click();
  await expect(page.getByRole("alert")).toHaveText("No Paylet account has that username.");
  await expect(page.getByLabel("Their exact Paylet username")).toHaveValue("@Priya_123");
  fail = false;
  await page.getByRole("button", { name: "Send connection request" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Connection request sent." })).toBeVisible();
});

for (const owner of [true, false]) {
  test(`group payer is self and other member bill deletion is ${owner ? "allowed for owner" : "hidden for member"}`, async ({ page }) => {
    await mockApi(page);
    const other = { id: "other-user", displayName: "Priya", username: "priya" };
    const members = [{ id: "self-member", userId: user.id, user }, { id: "other-member", userId: other.id, user: other }, { id: "offline-member", userId: null, user: { id: "", displayName: "Offline friend", username: "" } }];
    await page.route("**/api/groups", (route) => route.fulfill({ json: { viewerId: user.id, groups: [{ id: "group-1", name: "Weekend", ownerId: owner ? user.id : other.id, members }] } }));
    await page.route("**/api/groups/group-1/invitations", (route) => {
      if (route.request().method() === "POST") {
        if (route.request().postDataJSON().username === "unknown") return route.fulfill({ status: 404, json: { message: "No account has that exact username." } });
        expect(route.request().postDataJSON()).toEqual({ username: "priya" });
        return route.fulfill({ json: {} });
      }
      return route.fulfill({ json: { invitations: Array.from({ length: 10 }, (_, i) => ({ id: `invite-${i}`, status: "PENDING", recipient: { ...other, id: `guest-${i}`, displayName: `Friend ${i}` } })) } });
    });
    await page.route("**/api/contacts", (route) => route.fulfill({ json: { contacts: [{ id: "contact-a", name: "Anita", isArchived: false, linkedUser: null }, { id: "contact-b", name: "Rahul", isArchived: false, linkedUser: null }] } }));
    await page.route("**/api/groups/group-1", (route) => { expect(route.request().method()).toBe("PATCH"); return route.fulfill({ json: {} }); });
    let deleted = false;
    await page.route("**/api/groups/group-1/bills", (route) => {
      if (route.request().method() === "POST") {
        expect(route.request().postDataJSON().payerId).toBe("self-member");
        expect(route.request().postDataJSON().participants).toContainEqual({ memberId: "offline-member" });
        return route.fulfill({ status: 201, json: {} });
      }
      return route.fulfill({ json: { balances: [], bills: [{ ...initialExpense, id: "bill-1", creatorId: other.id, creator: other, payer: other, deletedAt: deleted ? "2026-10-12" : null, shares: [] }] } });
    });
    await page.route("**/api/groups/group-1/bills/bill-1", (route) => { expect(route.request().method()).toBe("DELETE"); deleted = true; return route.fulfill({ json: {} }); });
    await page.goto("/?view=dashboard");
    await openPageAction(page, "Groups");
    await page.getByLabel("Find a group").fill("missing group");
    await expect(page.getByRole("heading", { name: "No matching groups" })).toBeVisible();
    await page.getByLabel("Find a group").fill("week");
    await page.getByRole("button", { name: /Open group/ }).click();
    const memberToggle = page.getByRole("button", { name: /People in this group/ });
    await expect(memberToggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#pg-member-list")).toBeHidden();
    await memberToggle.click();
    await expect(page.locator("#pg-member-list")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Add member" })).toHaveCount(owner ? 1 : 0);
    await expect(page.getByRole("button", { name: "Group settings", exact: true })).toHaveCount(owner ? 1 : 0);
    await page.setViewportSize({ width: 320, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/group-detail-${owner ? "owner" : "member"}.png`, fullPage: true });

    const bill = page.getByRole("article").filter({ hasText: "Lunch with friends" });
    await expect(bill).toBeVisible();
    await expect(bill.getByRole("button", { name: "Delete", exact: true })).toHaveCount(owner ? 1 : 0);
    if (owner) {
      await page.locator(".pg-add-member > summary").click();
      await page.getByRole("button", { name: "From private People" }).click();
      await expect(page.getByLabel("Search private People")).toBeVisible();
      await page.getByLabel("Search private People").fill("ani");
      await expect(page.getByRole("option", { name: "Anita", exact: true })).toHaveCount(1);
      await expect(page.getByRole("option", { name: "Rahul", exact: true })).toHaveCount(0);

      await page.getByRole("button", { name: "Via username" }).click();
      await expect(page.getByLabel("Group name", { exact: true })).toBeHidden();
      await page.getByRole("button", { name: "Group settings", exact: true }).click();
      await expect(page.getByLabel("Group name", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Save name", exact: true }).click();
      await expect(page.locator(".success-toast-left")).toContainText("Group name saved.");
      await page.getByRole("button", { name: "Dismiss notification" }).click();

      await page.getByRole("button", { name: "Delete group", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Delete group?" })).toBeVisible();
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      const invitations = page.getByRole("region", { name: "Sent invitations" });
      await expect(invitations.getByText("Friend 9")).toHaveCount(1);
      expect(await invitations.evaluate((el) => el.scrollHeight > el.clientHeight && el.clientHeight <= 260)).toBe(true);
      await page.getByLabel("Exact Paylet username").fill("unknown");
      await page.getByRole("button", { name: "Send invitation" }).click();
      await expect(page.locator(".success-toast-error")).toContainText("No account has that exact username.");
      await expect(page.getByLabel("Exact Paylet username")).toHaveValue("unknown");
      await page.getByRole("button", { name: "Dismiss notification" }).click();
      await invitations.getByRole("button", { name: "Resend", exact: true }).first().click();
      await expect(page.locator(".success-toast-left")).toContainText("Invitation resent.");
      await page.getByRole("button", { name: "Dismiss notification" }).click();
      await page.getByLabel("Exact Paylet username").fill("priya");
      await page.getByRole("button", { name: "Send invitation" }).click();
      await expect(page.locator(".success-toast-left")).toContainText("Invitation sent.");
      await page.getByRole("button", { name: "Dismiss notification" }).click();
    }
    await page.getByRole("button", { name: "+ Add expense", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "New shared expense" })).toBeVisible();
    const expenseDialog = page.getByRole("dialog", { name: "New shared expense" });
    const dialogBox = await expenseDialog.boundingBox();
    expect(dialogBox!.x).toBeGreaterThanOrEqual(0);
    expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(320);
    await page.screenshot({ path: `test-results/group-expense-${owner ? "owner" : "member"}-light.png` });
    await page.evaluate(() => document.documentElement.dataset.theme = "dark");
    await page.screenshot({ path: `test-results/group-expense-${owner ? "owner" : "member"}-dark.png` });
    await page.evaluate(() => document.documentElement.dataset.theme = "light");

    await page.getByLabel("Total amount").fill("50");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "+ Add expense", exact: true }).click();

    await expect(page.getByLabel("Who paid?")).toHaveAttribute("readonly", "");
    await expect(page.getByLabel("Who paid?")).toHaveValue("Aftab (You)");
    await page.getByLabel("Total amount").fill("100");
    await page.getByLabel("Purpose", { exact: true }).fill("Dinner");
    await page.getByRole("button", { name: "Save shared expense" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".success-toast-left")).toContainText("Bill saved.");
    await expect(page.locator(".success-toast-left")).toHaveCount(0, { timeout: 5000 });
    if (owner) {
      await bill.getByRole("button", { name: "Delete", exact: true }).click();
      await page.getByRole("dialog").getByRole("button",{name:"Delete bill"}).click();
      await expect(bill).toHaveCount(0);
      await page.getByLabel("Show deleted bills").check();
      await expect(bill).toBeVisible();
      await expect(bill.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
    }
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Groups", exact: true })).toBeVisible();
    await page.goForward();
    await expect(page.getByRole("heading", { name: "Weekend", exact: true })).toBeVisible();
  });
}

test("public homepage opens login and registration and supports browser back", async ({ page }) => {
  await mockApi(page, false);
  await page.route("**/api/auth/login", (route) => route.fulfill({ json: { user } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Every expense in its place/ })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("About Paylet");
  await page.getByRole("button", { name: "Get started", exact: true }).click();
  await expect(page.getByLabel("Your name")).toBeVisible();
  await expect(page).toHaveURL(/view=register/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: /Every expense in its place/ })).toBeVisible();
  await page.getByRole("banner").getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByLabel("Email address").fill("test@example.com");
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Log in", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: /Overview/ })).toBeVisible();
  await expect(page).toHaveURL(/view=dashboard/);
  await page.reload();
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("logout requires confirmation, cancel preserves session, and failure can retry", async ({ page }) => {
  await mockApi(page);
  let logoutCalls = 0;
  await page.route("**/api/auth/logout", (route) => {
    logoutCalls++;
    return route.fulfill({ status: logoutCalls === 1 ? 503 : 200, json: { message: logoutCalls === 1 ? "Please try again." : "Logged out." } });
  });
  await page.goto("/");
  await openPageAction(page, "Log out");
  const dialog = page.getByRole("dialog", { name: "Log out of Paylet?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button")).toHaveCount(2);
  await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(logoutCalls).toBe(0);
  await page.getByRole("banner").getByRole("button", { name: "Dashboard", exact: true }).click();
  await openPageAction(page, "My profile");
  await openPageAction(page, "Log out");
  await dialog.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Please try again.");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Every expense in its place/ })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("button", { name: "Log in", exact: true })).toBeVisible();
  expect(logoutCalls).toBe(2);
});

test("Google error returns still open authentication instead of hiding on homepage", async ({ page }) => {
  await mockApi(page, false);
  await page.goto("/?google=expired");
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByText("Google sign-in expired. Please try again.")).toBeVisible();
});

for (const width of [320, 390, 1440]) {
  test(`lending balances are legible and homepage fits ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.route("**/api/loans/summary", (route) => route.fulfill({ json: { totals: [{ currency: "INR", minorUnit: 2, totalLent: "5000.00", repaymentsReceived: "1000.00", owedToYou: "4000.00", totalBorrowed: "3000.00", repaymentsMade: "500.00", youOwe: "2500.00" }] } }));
    await page.goto("/?view=dashboard");
    const outstanding = page.locator(".outstanding-line");
    await expect(outstanding).toContainText("You still owe");
    await expect(outstanding).toContainText("₹ 2500.00");
    const contrast = await outstanding.evaluate((element) => {
      const luminance = (color: string) => {
        const linear = color.match(/\d+/g)!.slice(0, 3).map(Number).map((value) => { const channel = value / 255; return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4; });
        return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
      };
      const text = luminance(getComputedStyle(element.querySelector("dt")!).color);
      const background = luminance(getComputedStyle(element.closest(".loan-summary-card")!).backgroundColor);
      return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await outstanding.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/lending-${width}.png`, fullPage: true });
    await page.goto("/");
    const hero = page.locator(".editorial-hero");
    await expect(hero).toBeVisible();
    const preview = page.locator(".landing-product");
    await preview.scrollIntoViewIfNeeded();
    await expect.poll(() => preview.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await page.evaluate(() => scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const nextSection = await page.locator("#about").boundingBox();
    expect(nextSection!.y).toBeLessThan((await hero.boundingBox())!.y + (await hero.boundingBox())!.height + 160);
    const copy = await page.locator(".editorial-hero-copy").boundingBox();
    const image = await hero.boundingBox();
    expect(copy!.y).toBeGreaterThanOrEqual(image!.y);
    expect(copy!.y + copy!.height).toBeLessThanOrEqual(image!.y + image!.height);
    const header = await page.getByRole("banner").boundingBox();
    const title = await page.locator("#landing-title").boundingBox();
    expect(header!.y + header!.height).toBeLessThanOrEqual(title!.y);
    await page.getByText("Do I need to connect my bank account?", { exact: true }).click();
    await expect(page.getByText("No. Paylet records the expenses and money entries you add.", { exact: false })).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `test-results/landing-${width}.png`, fullPage: true });
  });
}

test("cinematic hero fits short phones and wide screens with a visible next section", async ({ page }) => {
  await mockApi(page, false);
  for (const [width, height] of [[320, 568], [390, 844], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Get started", exact: true })).toBeVisible();
    const hero = await page.locator(".landing-hero").boundingBox();
    const title = await page.locator("#landing-title").boundingBox();
    const header = await page.getByRole("banner").boundingBox();
    const action = await page.getByRole("button", { name: "Get started", exact: true }).boundingBox();
    expect(header!.y + header!.height).toBeLessThanOrEqual(title!.y);
    expect(action!.y + action!.height).toBeLessThanOrEqual(hero!.y + hero!.height);
    expect(hero!.height).toBeLessThan(height * 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator(".hero-split")).toHaveCount(0);
    await expect(page.locator(".receipt-preview")).toBeVisible();
    await page.screenshot({ path: `test-results/cinematic-${width}-${height}.png` });
  }
});

test("theme preference persists and compact expense rows retain their actions", async ({ page }) => {
  await mockApi(page);
  await page.goto("/?view=dashboard");
  if (await page.locator("html").getAttribute("data-theme") === "dark") await page.getByRole("button", { name: "Switch to light mode" }).click();
  const expense = page.getByRole("article").filter({ hasText: "Lunch with friends" });
  await expect(expense).toBeVisible();
  expect(await expense.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(255, 255, 255)");
  await openExpenseActions(page);
  for (const name of ["Edit", "Void", "History"]) {
    const action = expense.getByRole("button", { name, exact: true });
    await expect(action).toBeVisible();
    await expect(action).toHaveAttribute("title", name);
    expect(await action.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { name: "Lunch with friends" })).toBeVisible();
  await page.screenshot({ path: "test-results/dashboard-dark.png", fullPage: true });
  await page.getByRole("button", { name: "Add expense", exact: true }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.getByRole("dialog").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(23, 23, 23)");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page.screenshot({ path: "test-results/dashboard-purple-light.png", fullPage: true });
});

test("phone Back closes an expense dialog before leaving the dashboard", async ({ page }) => {
  await mockApi(page);
  await page.goto("/?view=dashboard");
  await page.getByRole("button", { name: "Add expense", exact: true }).first().click();
  await expect(page.getByRole("dialog", { name: "Add expense", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Overview/ })).toBeVisible();
});

test("phone Back returns from a person's history to People and then dashboard", async ({ page }) => {
  await mockApi(page);
  const contact = { id: "contact-1", name: "Priya", nickname: null, notes: null, isArchived: false, version: 1, linkedUser: null, linkRequest: null };
  await page.route("**/api/contacts", (route) => route.fulfill({ json: { contacts: [contact] } }));
  await page.route(/\/api\/loans\?/, (route) => route.fulfill({ json: { contact, entries: [], totals: [] } }));
  await page.goto("/?view=dashboard");
  await openPageAction(page, "People");
  await expect(page).toHaveURL(/screen=people/);
  await page.getByRole("button", { name: /Open money history for/ }).click();
  await expect(page).toHaveURL(/person=contact-1/);
  await expect(page.getByRole("heading", { name: "Priya", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Priya", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: /Open money history for/ })).toBeVisible();
  await expect(page).not.toHaveURL(/person=/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: /Overview/ })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("button", { name: /Open money history for/ })).toBeVisible();
});

test("password recovery sends an email request, rejects mismatches, and submits a reset token", async ({ page }) => {
  await mockApi(page, false);
  await page.route("**/api/auth/forgot-password", (route) => {
    expect(route.request().postDataJSON()).toEqual({ email: "alex@example.com" });
    return route.fulfill({ json: { message: "If an account uses that email, you will receive a password-reset link." } });
  });
  const token = "a".repeat(64);
  let resets = 0;
  await page.route("**/api/auth/reset-password", (route) => { resets++; expect(route.request().postDataJSON()).toEqual({ token, password: "new-password-for-test" }); return route.fulfill({ json: { message: "Password updated. Sign in with your new password." } }); });
  await page.goto("/?view=login");
  await expect(page.getByRole("button", { name: "Sign in with Google" }).locator("svg")).toBeVisible();
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await page.getByLabel("Email address").fill("alex@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("If an account uses that email");
  await page.goto(`/?view=reset#token=${token}`);
  await page.getByLabel("New password", { exact: true }).fill("new-password-for-test");
  await page.getByLabel("Confirm new password").fill("a-different-password");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("alert")).toHaveText("The passwords do not match.");
  expect(resets).toBe(0);
  await page.getByLabel("Confirm new password").fill("new-password-for-test");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("status")).toContainText("Password updated");
  await expect(page).not.toHaveURL(/token=/);
  await page.getByRole("button", { name: "Back to log in" }).click();
  await expect(page.getByLabel("Email address")).toBeVisible();
  expect(resets).toBe(1);
});

test("AI text and photo previews require review and reuse the same ID on a failed save", async ({ page }) => {
  await mockApi(page);
  const draft = { intent: "EXPENSE", amount: "120.00", currency: "INR", date: "2026-10-25", purpose: "Canteen lunch", category: "Food", contactName: null, questions: [], defaultsUsed: [] };
  await page.route("**/api/ai/preview", (route) => { expect(route.request().postDataJSON()).toEqual({ text: "Spent 120 on canteen lunch" }); return route.fulfill({ json: { draft, matchedContactIds: [] } }); });
  await page.route("**/api/ai/receipt-preview", (route) => {
    expect(route.request().headers()["content-type"]).toContain("multipart/form-data");
    expect(route.request().postDataBuffer()?.toString()).toContain('name="bill"');
    return route.fulfill({ json: { draft, matchedContactIds: [] } });
  });
  const ids: string[] = [];
  await page.route("**/api/ai/confirm", (route) => { ids.push(route.request().postDataJSON().id); return route.fulfill({ status: ids.length === 1 ? 503 : 201, json: ids.length === 1 ? { message: "Try again." } : { receipt: { id: ids[0], type: "EXPENSE", contactId: null, alreadySaved: true } } }); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=dashboard&screen=ai");
  await expect(page).not.toHaveURL(/screen=ai/);
  await page.getByLabel("Describe an entry").fill("Spent 120 on canteen lunch");
  const trigger = page.getByRole("button", { name: "Review entry", exact: true });
  await trigger.click();
  const popup = page.getByRole("dialog", { name: /Quick Add|Review your entry/ });
  await expect(popup).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm and save" })).toBeDisabled();
  await page.getByLabel(/I checked the type/).check();
  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByRole("button", { name: "Retry same entry" })).toBeVisible();
  await page.getByRole("button", { name: "Retry same entry" }).click();
  await expect(popup.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
  await expect(popup).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByText("Entry already saved. No duplicate was added.")).toBeVisible();
  expect(ids).toHaveLength(2); expect(ids[0]).toBe(ids[1]);
  await page.setViewportSize({ width: 390, height: 844 });
  const camera = page.getByRole("button", { name: "Scan a receipt", exact: true });
  await camera.click();
  await expect(popup).toBeVisible();
  await expect(page.getByRole("button", { name: "Scan with camera" }).locator(".lucide-camera")).toBeVisible();
  await page.getByLabel("Bill photo", { exact: true }).setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=", "base64") });
  await expect(page.getByAltText("Selected bill to scan")).toBeVisible();
  await page.getByRole("button", { name: "Scan and review" }).click();
  await expect(page.getByLabel("Purpose (optional)")).toHaveValue("Canteen lunch");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/ai-photo-review-mobile.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const bounds = await popup.boundingBox();
  expect(bounds!.width).toBe(390);
  expect(Math.round(bounds!.y + bounds!.height)).toBe(844);
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(camera).toBeFocused();
});

for (const width of [320, 360, 390, 768, 1440]) {
  test(`layout and dialogs fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto("/?view=dashboard");
    await expect(page.getByRole("heading", { name: "Lunch with friends" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/dashboard-${width}.png`, fullPage: true });
    await page.getByRole("button", { name: "Add expense", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `test-results/expense-modal-${width}.png` });
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page.getByRole("button", { name: "Invite a friend" }).click();
    await page.screenshot({ path: `test-results/invite-${width}.png` });
    await page.keyboard.press("Escape");
    await openPageAction(page, "People");
    await page.getByRole("button", { name: "Add person", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Add a person" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.screenshot({ path: `test-results/people-${width}.png`, fullPage: true });
    await openPageAction(page, "Dashboard");
    await openPageAction(page, "Groups");
    await page.getByRole("button", { name: "Create group", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Create a group" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await page.screenshot({ path: `test-results/groups-${width}.png`, fullPage: true });
    const visitor = await page.context().newPage();
    await mockApi(visitor, false);
    await visitor.goto("/?join=paylet");
    await expect(visitor.getByLabel("Your name")).toBeVisible();
    expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await visitor.screenshot({ path: `test-results/signup-${width}.png`, fullPage: true });
  });
}
test("theme controls live inside page headers on desktop and mobile", async ({ page }) => {
  await mockApi(page, false);
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of ["?view=login", "?view=forgot"]) {
      await page.goto(`/${view}`);
      const toggle = page.getByRole("button", { name: /Switch to .* mode/ });
      await expect(toggle).toHaveCount(1);
      await expect(page.locator("header").getByRole("button", { name: /Switch to .* mode/ })).toBeVisible();
      await expect(page.locator(".theme-toolbar")).toHaveCount(0);
      await toggle.click();
      const theme = await page.locator("html").getAttribute("data-theme");
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme!);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.screenshot({ path: `test-results/navbar-theme-${width}.png`, fullPage: true });
  }
});
test("testimonials publish with consent, render as text, edit and delete on mobile", async ({ page }) => {
  await mockApi(page);
  let mine: { id: string; body: string; rating: number; createdAt: string; user: { displayName: string; memberSince: string } } | null = null;
  await page.route("**/api/testimonials**", async (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      const data = request.postDataJSON(); expect(data.consent).toBe(true);
      mine = { id: "review-1", body: data.body, rating: data.rating, createdAt: new Date().toISOString(), user: { displayName: "Alex", memberSince: "2026-01" } };
    }
    if (request.method() === "DELETE") mine = null;
    await route.fulfill({ json: request.url().endsWith("/mine") ? { testimonial: mine } : { testimonials: mine ? [mine] : [] } });
  });
  await page.setViewportSize({ width: 360, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Write a testimonial", exact: true }).click();
  await page.getByLabel("Your experience").fill("Paylet helps me track college expenses. <script>alert(1)</script>");
  await expect(page.getByRole("button", { name: "Publish testimonial" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /Publish my words/ }).check();
  await expect(page.getByRole("button", { name: "Publish testimonial" })).toBeDisabled();
  await page.getByRole("radio", { name: "4 out of 5 stars" }).check();
  await page.getByRole("button", { name: "Publish testimonial" }).click();
  await expect(page.locator(".testimonial-card blockquote")).toContainText("<script>alert(1)</script>");
  await expect(page.locator(".testimonial-card script")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "4 out of 5 stars" })).toBeVisible();
  await expect(page.getByText("User since January 2026")).toBeVisible();
  await page.locator("#testimonials").screenshot({ path: "test-results/testimonials-mobile.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Edit your testimonial", exact: true }).click();
  await expect(page.getByLabel("Your experience")).toContainText("college expenses");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete testimonial", exact: true }).click();
  await expect(page.getByText("No testimonials yet.", { exact: false })).toBeVisible();
});

test("public photos require opt-in, show in reviews and community, and fall back when unavailable", async ({ page }) => {
  await mockApi(page);
  let optedIn = false;
  const photo = "https://example.com/public-avatar.webp";
  await page.route("**/api/community/recent-users", (route) => route.fulfill({ json: { users: [{ displayName: "Alex", avatarUrl: photo }] } }));
  await page.route(photo, (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="purple"/></svg>' }));
  await page.route("**/api/testimonials**", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "PUT") { optedIn = route.request().postDataJSON().photoConsent; expect(optedIn).toBe(true); }
    const review = { id: "photo-review", body: "A helpful app for shared expenses", rating: 4, photoConsent: optedIn, createdAt: "2026-10-27T00:00:00Z", user: { displayName: "Alex", memberSince: "2026-01", avatarUrl: optedIn ? photo : null } };
    await route.fulfill({ json: url.pathname.endsWith("/community") ? { users: [{ displayName: "Alex", avatarUrl: photo }] } : url.pathname.endsWith("/mine") ? { testimonial: review } : { testimonials: [review] } });
  });
  await page.goto("/");
  await expect(page.locator(".community-faces img")).toBeVisible();
  await expect(page.locator(".testimonial-author img")).toHaveCount(0);
  await page.getByRole("button", { name: "Edit your testimonial", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /Also show my profile photo/ })).not.toBeChecked();
  await page.getByRole("checkbox", { name: /Also show my profile photo/ }).check();
  await page.getByRole("checkbox", { name: /Publish my words/ }).check();
  await page.getByRole("button", { name: "Publish testimonial" }).click();
  await expect(page.locator(".testimonial-author img")).toBeVisible();
  await expect(page.locator(".testimonial-author img")).toHaveAttribute("src", photo);
  await expect(page.locator(".review-stars .star-selected")).toHaveCount(4);
  await page.route(photo, (route) => route.abort());
  await page.reload();
  await expect(page.locator(".testimonial-author .public-avatar")).toBeAttached();
  await page.locator(".testimonials-section, #testimonials").first().scrollIntoViewIfNeeded();
  await expect(page.locator(".testimonial-author .public-avatar")).toHaveText("A");
  await expect(page.locator(".testimonial-author img")).toHaveCount(0);
});

test("profile community-photo preference saves independently of testimonials", async ({ page }) => {
  await mockApi(page);
  let profile = { ...user, createdAt: "2026-01-01T00:00:00Z", googleConnected: false, hasPassword: true, communityPhotoConsent: false };
  await page.route("**/api/profile/options", (route) => route.fulfill({ json: { currencies: ["INR", "USD"], timezones: ["Asia/Kolkata"] } }));
  await page.route("**/api/profile", async (route) => {
    if (route.request().method() === "PATCH") {
      const payload=route.request().postDataJSON();
      expect(payload.communityPhotoConsent).toBe(true);
      profile={...profile,...payload};
    }
    await route.fulfill({json:{user:profile}});
  });
  await page.goto("/?view=dashboard");
  await openPageAction(page, "My profile");
  await page.getByRole('button',{name:'Edit profile',exact:true}).click();
  const consent=page.getByRole("checkbox",{name:'Show my photo in the public community.',exact:true});
  await expect(consent).not.toBeChecked();
  await consent.check();
  await page.getByRole("button",{name:"Save changes"}).click();
  await expect(page.getByRole('dialog',{name:'Edit profile'})).toHaveCount(0);
  await expect(page.getByText('Visible when recently signed in',{exact:true})).toBeVisible();
  expect(profile.communityPhotoConsent).toBe(true);
});

test("profile editor preserves drafts on failure, saves in a modal and shows a top-right toast", async ({ page }) => {
  await mockApi(page);
  let profile={...user,createdAt:'2026-01-01T00:00:00Z',googleConnected:true,hasPassword:true,communityPhotoConsent:false};
  let saves=0;
  await page.route('**/api/profile/options',route=>route.fulfill({json:{currencies:['INR','USD'],timezones:['Asia/Kolkata','UTC']}}));
  await page.route('**/api/profile',async route=>{
    if(route.request().method()==='PATCH') {
      saves++;
      if(saves===1) {await route.fulfill({status:500,json:{message:'Save failed. Please retry.'}});return;}
      profile={...profile,...route.request().postDataJSON()};
    }
    await route.fulfill({json:{user:profile}});
  });
  await page.goto('/?view=dashboard');
  await openPageAction(page, "My profile");
  await expect(page.getByRole('button',{name:'Edit profile',exact:true})).toBeVisible();
  await expect(page.getByLabel('Display name',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Edit profile',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Edit profile',exact:true});
  await expect(dialog.getByLabel('Display name',{exact:true})).toBeFocused();
  await dialog.getByLabel('Display name',{exact:true}).fill('Alex Updated');
  await dialog.getByRole('button',{name:'Save changes'}).click();
  await expect(dialog.getByRole('alert')).toContainText('Save failed');
  await expect(dialog.getByLabel('Display name',{exact:true})).toHaveValue('Alex Updated');
  await expect(page.locator('.success-toast')).toHaveCount(0);
  await dialog.getByRole('button',{name:'Save changes'}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.profile-identity-card h2')).toHaveText('Alex Updated');
  const toast=page.locator('.success-toast-top');
  await expect(toast).toContainText('Profile saved.');
  expect((await toast.boundingBox())!.y).toBeLessThan(30);
  await page.getByRole('button',{name:'Dismiss notification'}).click();
  for(const theme of ['light','dark'] as const) {
    await page.emulateMedia({colorScheme:theme});
    await expect(page.getByRole('button',{name:/Switch to .* mode/})).toHaveCount(0);
    for(const width of [320,768,1440]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await expect(page.locator('.page-navigation').getByRole('button',{name:'Back',exact:true})).toBeVisible();
      await expect(page.locator('.page-navigation').getByRole('button',{name:'Forward',exact:true})).toHaveCount(0);
      await expect(page.getByRole('button',{name:'Log out',exact:true})).toBeVisible();
      await expect(page.locator('.mobile-menu')).toHaveCount(0);
    }
    await page.screenshot({path:`test-results/profile-overview-${theme}.png`});
    await page.getByRole('button',{name:'Edit profile',exact:true}).click();
    await page.setViewportSize({width:360,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`test-results/profile-editor-${theme}.png`});
    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading',{name:'My profile',exact:true})).toBeVisible();
  }
});

test("avatar camera opens the picker, previews before upload, retries failures and allows removal", async ({ page }) => {
  await mockApi(page);
  let profile: Omit<typeof user,'avatarUrl'> & {avatarUrl:string|null;createdAt:string;googleConnected:boolean;hasPassword:boolean}={...user,createdAt:'2026-01-01T00:00:00Z',googleConnected:true,hasPassword:true};
  let uploads=0;
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  await page.route('**/api/profile/options',route=>route.fulfill({json:{currencies:['INR'],timezones:['Asia/Kolkata']}}));
  await page.route('**/api/profile',route=>route.fulfill({json:{user:profile}}));
  await page.route('**/api/profile/avatar',async route=>{
    if(route.request().method()==='POST') {
      uploads++;
      expect(route.request().headers()['content-type']).toContain('multipart/form-data');
      expect(route.request().postDataBuffer()!.toString()).toContain('name="avatar"');
      if(uploads===1) {await route.fulfill({status:500,json:{message:'Upload failed. Please retry.'}});return;}
      profile={...profile,avatarUrl:`data:image/png;base64,${png.toString('base64')}`};
    } else profile={...profile,avatarUrl:null};
    await route.fulfill({json:{user:profile}});
  });
  await page.goto('/?view=dashboard');
  await openPageAction(page, "My profile");
  const picker=page.waitForEvent('filechooser');
  await expect(page.getByLabel('Profile photo file',{exact:true})).toBeHidden();
  await page.getByRole('button',{name:'Change profile photo',exact:true}).click();
  await (await picker).setFiles({name:'avatar.png',mimeType:'image/png',buffer:png});
  const dialog=page.getByRole('dialog',{name:'Save profile photo',exact:true});
  await expect(dialog.getByRole('img')).toBeVisible();
  expect(uploads).toBe(0);
  await dialog.getByRole('button',{name:'Save photo',exact:true}).click();
  await expect(dialog.getByRole('alert')).toContainText('Upload failed');
  await dialog.getByRole('button',{name:'Save photo',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.success-toast-top')).toContainText('Profile photo saved.');
  await expect(page.locator('.avatar-preview img')).toBeVisible();
  await page.getByRole('button',{name:'Dismiss notification'}).click();
  await page.getByRole('button',{name:'Remove photo',exact:true}).click();
  await page.getByRole("dialog",{name:"Remove profile photo?"}).getByRole("button",{name:"Remove photo"}).click();
  await expect(page.locator('.avatar-preview img')).toHaveCount(0);
  await expect(page.locator('.success-toast-top')).toContainText('Profile photo removed.');
  await page.getByRole('button',{name:'Dismiss notification'}).click();
  await page.getByLabel('Profile photo file',{exact:true}).setInputFiles({name:'too-large.png',mimeType:'image/png',buffer:Buffer.alloc(5*1024*1024+1)});
  await expect(page.getByRole('alert')).toContainText('smaller than 5 MB');
  expect(uploads).toBe(2);
});

test("visitors can read testimonials but must log in to write", async ({ page }) => {
  await mockApi(page, false);
  await page.goto("/");
  await page.getByRole("button", { name: "Log in to write", exact: true }).click();
  await expect(page.getByLabel("Email address")).toBeVisible();
});
test("hero shows the real aggregate count and omits unavailable counts", async ({ page }) => {
  await mockApi(page, false);
  await page.goto("/");
  await expect(page.locator(".landing-hero").getByText("1,250+ strong users", { exact: true })).toBeVisible();
  await page.route("**/api/community/stats", (route) => route.fulfill({ status: 503, json: { message: "Unavailable" } }));
  await page.reload();
  await expect(page.getByRole("heading", { name: /Every expense in its place/ })).toBeVisible();
  await expect(page.locator(".landing-community-count strong")).toHaveCount(0);
});
test("landing redesign separates sections and supports hover and reduced motion", async ({ page }) => {
  await mockApi(page, false);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const card = page.locator(".landing-example-strip article").first();
  await card.scrollIntoViewIfNeeded();
  await card.hover();
  await expect.poll(() => card.evaluate((element) => getComputedStyle(element).boxShadow)).toBe("none");
  const background = (selector: string) => page.locator(selector).evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(await background(".landing-feature-band")).not.toBe(await background(".landing-showcase"));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "test-results/landing-redesign-dark.png", fullPage: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => card.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe("0s");
  await page.setViewportSize({ width: 390, height: 844 });
  await card.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "test-results/landing-redesign-mobile.png", fullPage: true });
});

test("capture current Paylet dashboard for landing product preview", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/auth/me", (route) => route.fulfill({ json: { user: { ...user, displayName: "Alex", username: "alex" } } }));
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/?view=dashboard");
  if (await page.locator("html").getAttribute("data-theme") === "dark") await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.getByRole("heading", { name: "Lunch with friends" })).toBeVisible();
  await page.screenshot({ path: "test-results/paylet-preview-current.png" });
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await page.screenshot({ path: "test-results/paylet-preview-dark.png" });
});
test("workspace uses onyx while landing retains its own theme", async ({ page }) => {
  await mockApi(page);
  await page.goto("/?view=dashboard");
  if (await page.locator("html").getAttribute("data-theme") !== "dark") await page.getByRole("button", { name: "Switch to dark mode" }).click();
  expect(await page.locator("body").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(0, 0, 0)");
  await page.getByRole("button", { name: "Scan a receipt" }).click();
  await expect(page.getByRole("dialog", { name: "Quick Add" })).toHaveCSS("background-color", "rgb(23, 23, 23)");
  await page.goto("/");
  await expect(page.locator(".landing-page")).toHaveCSS("background-color", "rgb(16, 20, 16)");
  await expect(page.getByRole("button", { name: /Switch to .* mode/ })).toHaveCount(0);
  await page.goto("/?view=dashboard");
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
});
test("clean hero keeps the verified community count and respects reduced motion", async ({ page }) => {
  await mockApi(page, false);
  await page.goto("/");
  await expect(page.locator(".landing-hero h1")).toContainText("Every expense");
  await expect(page.locator(".hero-split")).toHaveCount(0);
  await expect(page.locator(".landing-hero").getByText("1,250+ strong users", { exact: true })).toBeVisible();
  await expect(page.locator(".receipt-preview")).toHaveAttribute("aria-label", /split equally between four friends/);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
  await page.goBack();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator(".editorial-hero-copy")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".receipt-share").first()).toHaveCSS("transition-duration", "0s");
  await expect(page.locator(".landing-hero").getByText("1,250+ strong users", { exact: true })).toBeVisible();
});

test("public dashboard preview loads at phone width under either saved preference", async ({ page }) => {
  await mockApi(page, false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  for (const preference of ["light", "dark"]) {
    await page.evaluate(theme => localStorage.setItem("paylet-theme", theme), preference);
    await page.reload();
    const image = page.locator(".landing-product");
    await expect(image).toHaveAttribute("src", "/paylet-preview-dark.png");
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(el => (el as HTMLImageElement).decode());
    await expect(page.locator(".editorial-hero")).toHaveCSS("background-color", "rgb(8, 11, 9)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
test("all testimonials page loads more and expands long reviews", async ({ page }) => {
  await mockApi(page, false);
  const review = (id: string) => ({ id, body: "My Paylet experience has been useful. ".repeat(10), rating: id === "old" ? null : 5, createdAt: "2026-10-26T00:00:00Z", user: { displayName: id, memberSince: "2026-01" } });
  await page.route("**/api/testimonials?**", (route) => {
    const url = new URL(route.request().url());
    return route.fulfill({ json: url.searchParams.has("cursor") ? { testimonials: [review("old")], nextCursor: null } : { testimonials: [review("Alex")], nextCursor: "next" } });
  });
  await page.goto("/");
  await page.getByRole("link", { name: "View all testimonials" }).click();
  await expect(page).toHaveURL(/view=testimonials/);
  await page.getByRole("button", { name: "Read more", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Show less", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Load more", exact: true }).click();
  await expect(page.locator(".testimonial-card")).toHaveCount(2);
  await expect(page.getByText("Not rated yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Load more", exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/testimonials-all-mobile.png", fullPage: true });
});
test("balance cards open People and horizontal contact cards show recorded and outstanding money", async ({ page }) => {
  await mockApi(page);
  const total = { currency: "INR", minorUnit: 2, totalLent: "500.00", repaymentsReceived: "100.00", owedToYou: "400.00", totalBorrowed: "200.00", repaymentsMade: "50.00", youOwe: "150.00" };
  await page.route("**/api/loans/summary", (route) => route.fulfill({ json: { totals: [total] } }));
  await page.route("**/api/contacts", (route) => route.fulfill({ json: { contacts: ["Priya", "Rahul"].map((name, index) => ({ id: `person-${index}`, name, nickname: null, notes: null, isArchived: false, version: 1, createdAt: "2026-10-01", updatedAt: "2026-10-01", linkedUser: null, linkRequest: null })) } }));
  await page.route("**/api/loans/people-summary", (route) => route.fulfill({ json: { summaries: [{ contactId: "person-0", totals: [total, { ...total, currency: "USD", owedToYou: "5.00" }] }] } }));
  await page.goto("/?view=dashboard");
  await page.getByRole("button", { name: "Owed to you ₹ 400.00. Open People" }).click();
  await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible();
  const card = page.locator(".person-card").filter({ hasText: "Priya" });
  await expect(card.locator(".person-recorded").first()).toContainText("They owe you400.00");
  await card.getByRole("button", { name: "Contact details for Priya" }).click();
  await expect(page.getByRole("dialog")).toContainText("400.00");
  await expect(page.getByRole("dialog")).toContainText("150.00");
  await page.keyboard.press("Escape");
  await expect(card).toContainText("USD");
  await expect(page.getByText("No money records", { exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/people-horizontal-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 360, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/people-horizontal-mobile.png", fullPage: true });
  if (await page.locator('html').getAttribute('data-theme') !== 'dark') await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await page.screenshot({path:'test-results/people-redesign-dark-mobile.png',fullPage:true});
  await page.setViewportSize({width:1440,height:960});
  await page.screenshot({path:'test-results/people-redesign-dark-desktop.png',fullPage:true});
  await openPageAction(page, "Dashboard");
  await page.getByRole("button", { name: "Total borrowed ₹ 200.00. Open People" }).click();
  await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible();
});
test("People shows latest ten profile cards, preserves older search and readable avatars in both themes", async ({ page }) => {
  await mockApi(page);
  const contacts = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter, i) => ({ id: `person-${i}`, name: `${letter} person`, nickname: null, notes: "Private notes", isArchived: false, version: 1, createdAt: `2026-10-${String(i + 1).padStart(2, "0")}`, linkedUser: i === 25 ? { id: "linked", displayName: "Z person", username: "zuser" } : null, linkRequest: null }));
  await page.route("**/api/contacts", route => route.fulfill({ json: { contacts } }));
  await page.goto("/?view=dashboard&screen=people");
  await expect(page.locator(".person-card")).toHaveCount(10);
  await expect(page.locator(".person-card").first()).toContainText("Z person");
  await expect(page.locator(".person-card").first()).toContainText("Connected · @zuser");
  await expect(page.getByRole("button", { name: "Money history", exact: true })).toHaveCount(0);
  await page.getByLabel("Search people").fill("A person");
  await expect(page.locator(".person-card")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "A person" })).toBeVisible();
  await page.getByRole("button", { name: "Contact details for A person" }).click();
  await expect(page.getByRole("dialog")).toContainText("Private notes");
  await page.keyboard.press("Escape");
  await page.getByLabel("Search people").fill("");
  let colors: string[] = [];
  for (const theme of ["light", "dark"]) {
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    const current = await page.locator(".alphabet-avatar").evaluateAll(elements => elements.map(el => getComputedStyle(el).backgroundColor));
    if (theme === "light") colors = current; else expect(current).toEqual(colors);
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/people-profile-${width}-${theme}.png`, fullPage: true });
    }
  }
});

test("Dashboard shortcuts use accessible blue accents in both themes", async ({ page }) => {
  await mockApi(page);
  await page.goto("/?view=dashboard");
  for (const theme of ["light", "dark"]) {
    if (await page.locator("html").getAttribute("data-theme") !== theme) await page.getByRole("button", { name: `Switch to ${theme} mode` }).click();
    const icons = page.locator(".quick-actions > button > svg");
    await expect(icons).toHaveCount(4);
    for (const icon of await icons.all()) {
      await expect(icon).toBeVisible();
      await expect(icon).toHaveCSS("color", theme === "dark" ? "rgb(191, 191, 251)" : "rgb(0, 0, 238)");
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.screenshot({ path: `test-results/dashboard-ivory-${theme}.png` });
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
test("solid logout dialog fits mobile under either system preference with only two buttons", async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/?view=dashboard&screen=profile");
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({colorScheme:theme});
    await expect(page.getByRole("button",{name:/Switch to .* mode/})).toHaveCount(0);
    await openPageAction(page, "Log out");
    const dialog = page.getByRole("dialog", { name: "Log out of Paylet?" });
    await expect(dialog.getByRole("button")).toHaveCount(2);
    expect(await dialog.evaluate((element) => getComputedStyle(element).backgroundImage)).toBe("none");
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    await dialog.screenshot({ path: `test-results/logout-simple-${theme}.png` });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  }
});
test("dashboard refresh uses solid expense rows and lending cards", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/loans/summary", (route) => route.fulfill({ json: { totals: [{ currency: "INR", minorUnit: 2, totalLent: "5000.00", repaymentsReceived: "1000.00", owedToYou: "4000.00", totalBorrowed: "3000.00", repaymentsMade: "500.00", youOwe: "2500.00" }] } }));
  await page.goto("/?view=dashboard");
  for (const theme of ["light", "dark"]) {
    if (await page.locator("html").getAttribute("data-theme") !== theme) await page.getByRole("button", { name: `Switch to ${theme} mode` }).click();
    for (const selector of [".lent-summary", ".borrowed-summary"]) {
      expect(await page.locator(selector).evaluate((element) => getComputedStyle(element).backgroundImage)).toBe("none");
    }
    await expect(page.locator(".expense-direction > svg")).toBeVisible();
    await expect(page.getByRole("button", { name: "Owed to you ₹ 4000.00. Open People" })).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 1080 });
    await page.screenshot({ path: `test-results/dashboard-refresh-${theme}.png`, fullPage: true });
    const listWidth = await page.locator(".expense-list").evaluate((element) => element.getBoundingClientRect().width);
    expect(listWidth).toBeLessThanOrEqual(await page.locator(".dashboard-page").evaluate(el => el.clientWidth));
    await page.setViewportSize({ width: 360, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/dashboard-refresh-mobile-${theme}.png`, fullPage: true });
  }
});
test("rupee labels preserve currency codes and floating expense control works while scrolled", async ({ page }) => {
  await mockApi(page);
  await page.goto("/?view=dashboard");
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await expect(page.locator(".expense-row-right > strong").first()).toContainText("₹ 250.00");
  const fab = page.locator(".dashboard-fab");
  await expect(fab).toBeEnabled();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const box = await fab.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(box!.y + box!.height).toBeLessThan(800);
    expect(await fab.evaluate((element) => getComputedStyle(element).position)).toBe("fixed");
  }
  await fab.click();
  const dialog = page.getByRole("dialog", { name: "Add expense", exact: true });
  await expect(dialog).toBeVisible(); await expect(fab).toBeHidden();
  const currency = dialog.getByLabel("Currency", { exact: true });
  await expect(currency).toHaveValue("INR");
  await expect(currency.locator('option[value="INR"]')).toHaveText("₹");
  await currency.selectOption("USD"); await expect(currency).toHaveValue("USD");
  await expect(currency.locator('option[value="USD"]')).toHaveText("USD");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(fab).toBeVisible(); await expect(fab).toBeFocused();
  expect(await page.locator(".dashboard-add-expense").evaluate((element) => getComputedStyle(element).backgroundImage)).toBe("none");
  await page.screenshot({ path: "test-results/dashboard-rupee-fab.png" });
});

for (const paidByViewer of [true, false]) {
  test(`compact purple group bills explain ${paidByViewer ? "receiving" : "paying"} and open history in a modal`, async ({ page }) => {
    await mockApi(page);
    const priya = { id: "priya", displayName: "Priya", username: "priya" };
    const people = [user, priya, { id: "rahul", displayName: "Rahul", username: "rahul" }, { id: "neha", displayName: "Neha", username: "neha" }];
    const members = people.map((person, i) => ({ id: `member-${i}`, userId: person.id, contactId: null, offline: false, user: person }));
    const payer = paidByViewer ? user : priya;
    const bill = { ...initialExpense, id: "shared-1", amount: "1000.00", creatorId: payer.id, creator: payer, payer, payerId: paidByViewer ? "member-0" : "member-1", splitMode: "EQUAL", deletedAt: null, shares: members.map((member) => ({ memberId: member.id, user: member.user, amount: "250.00" })) };
    await page.route("**/api/groups", (route) => route.fulfill({ json: { viewerId: user.id, groups: [{ id: "group-compact", name: "College friends", ownerId: priya.id, members }] } }));
    await page.route("**/api/groups/group-compact/bills", (route) => route.fulfill({ json: { bills: [bill], balances: [] } }));
    await page.route("**/api/groups/group-compact/bills/shared-1/history", (route) => route.fulfill({ json: { history: [{ id: "revision-1", action: "CREATED", createdAt: "2026-10-28T12:00:00Z", actor: payer, snapshot: bill }] } }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?view=dashboard&screen=groups&group=group-compact");
    const card = page.locator(".pg-transaction");
    await expect(card).toContainText(paidByViewer ? "Receive ₹ 250.00 from Priya · ₹ 250.00 from Rahul · ₹ 250.00 from Neha" : "Pay ₹ 250.00 to Priya");
    await expect(card).toContainText("Original split");
    await expect(card.getByText("Recorded by", { exact: false })).toBeHidden();
    await card.getByText("View split", { exact: true }).click();
    await expect(card.getByText(`Recorded by ${payer.displayName}`)).toBeVisible();
    await card.getByText("View split", { exact: true }).click();
    await page.screenshot({ path: `test-results/compact-bills-${paidByViewer ? "receive" : "pay"}.png`, fullPage: true });
    await card.getByRole("button", { name: "History", exact: true }).click();
    const history = page.getByRole("dialog", { name: "Bill history" });
    await expect(history).toBeVisible();
    await expect(history).toContainText(`CREATED · ${payer.displayName}`);
    await page.keyboard.press("Escape");
    await expect(history).toHaveCount(0);
    await expect(card.getByRole("button", { name: "History", exact: true })).toBeFocused();
    await page.evaluate(() => document.documentElement.dataset.theme = "dark");
    await page.setViewportSize({ width: 320, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/compact-bills-${paidByViewer ? "receive" : "pay"}-dark.png`, fullPage: true });
  });
}

test("Groups gallery keeps counts, instant search, layout choices and invitations on phones", async ({ page }) => {
  await mockApi(page);
  const friend = { id: "friend", displayName: "Priya", username: "priya" };
  const groups = ["College friends", "Roommates", "Weekend plans", "A very long shared group name for our college trip"].map((name, i) => ({ id: `gallery-${i}`, name, ownerId: i === 0 ? user.id : friend.id, members: [{ id: "member-1", userId: user.id, user }] }));
  await page.route("**/api/groups", (route) => route.fulfill({ json: { viewerId: user.id, groups } }));
  await page.route("**/api/groups/invitations", (route) => route.fulfill({ json: { invitations: [{ id: "invite-1", group: { id: "incoming", name: "Dinner", owner: friend } }] } }));
  await page.route("**/api/groups/invitations/invite-1/respond", (route) => route.fulfill({ json: {} }));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?view=dashboard&screen=groups");
  await expect(page.getByRole("button", { name: "Grid view" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".pg-gallery-item")).toHaveCount(4);
  await expect(page.locator(".pg-gallery-role.pg-owner")).toHaveCount(1);
  await expect(page.locator(".pg-stats")).toContainText("4Your groups");
  await expect(page.getByRole("button", { name: "Accept", exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/groups-gallery-desktop.png", fullPage: true });
  await page.getByLabel("Find a group").fill("room");
  await expect(page.getByRole("button", { name: "Open group Roommates", exact: true })).toBeVisible();
  await expect(page.locator(".pg-gallery-item")).toHaveCount(1);
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.locator(".pg-gallery-list")).toBeVisible();
  await page.getByLabel("Find a group").fill("");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((value) => document.documentElement.dataset.theme = value, theme);
      for (const layout of ["Grid view", "List view"]) {
        await page.getByRole("button", { name: layout }).click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: `test-results/groups-gallery-${width}-${theme}-${layout.split(" ")[0]}.png`, fullPage: true });
      }
    }
  }
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Create a group" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(page.getByText("Invitation declined.", { exact: true })).toBeVisible();
});

test("shared payments request confirmation without marking paid and owner can confirm or decline", async ({ page }) => {
  await mockApi(page);
  let status: string | null = null;
  let receiver = false;
  let writes = 0;
  const entry = { id: "shared-debt", owner: { displayName: "Priya" }, direction: "BORROWED", kind: "ADVANCE", amount: "500.00", currency: "INR", purpose: "Dinner", date: "2026-11-01" };
  await page.route("**/api/contacts/shared-entries", route => route.fulfill({ json: { entries: receiver ? [] : [{ ...entry, paymentStatus: status }, { ...entry, id: "lent", direction: "LENT", purpose: "I lent this" }, { ...entry, id: "repayment", kind: "REPAYMENT", purpose: "Repayment record" }] } }));
  await page.route("**/api/contacts/payment-requests", route => route.fulfill({ json: { requests: receiver && status === "PENDING" ? [{ id: entry.id, version: 1, name: "Aftab", amount: "500.00", currency: "INR", purpose: "Dinner", date: entry.date }] : [] } }));
  await page.route("**/api/contacts/shared-entries/shared-debt/paid", route => { writes++; status = "PENDING"; return route.fulfill({ json: { message: "Payment confirmation requested." } }); });
  await page.route("**/api/contacts/payment-requests/shared-debt/respond", route => { expect(route.request().postDataJSON().version).toBe(1); status = route.request().postDataJSON().action === "CONFIRM" ? "CONFIRMED" : "DECLINED"; return route.fulfill({ json: { message: "Payment updated." } }); });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/?view=dashboard&screen=people");
  await expect(page.getByRole("button", { name: "I’ve paid", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "I’ve paid", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("outside Paylet");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(writes).toBe(0);
  await page.getByRole("button", { name: "I’ve paid", exact: true }).click();
  await page.getByRole("button", { name: "Yes, I’ve paid", exact: true }).click();
  await expect(page.getByText("Awaiting confirmation", { exact: true })).toBeVisible();
  await expect(page.getByText("Payment confirmed", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "I’ve paid", exact: true })).toHaveCount(0);
  expect(writes).toBe(1);
  receiver = true;
  await page.reload();
  await page.getByRole("button", { name: "Not received", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Payment confirmations" })).toHaveCount(0);
  status = "PENDING";
  await page.reload();
  await page.getByRole("button", { name: "Confirm received", exact: true }).click();
  expect(status).toBe("CONFIRMED");
  receiver = false;
  await page.reload();
  await expect(page.getByText("Payment confirmed", { exact: true })).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/shared-payments-${theme}.png`, fullPage: true });
  }
});

test("mobile menu stays aligned and refresh tracks the pending request", async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 320, height: 800 });
  let release: (() => void) | undefined;
  let delay = false;
  await page.route("**/api/expenses?**", async route => {
    if (delay) await new Promise<void>(resolve => { release = resolve; });
    await route.fulfill({ json: { expenses: [initialExpense], count: 1, totals: [] } });
  });
  await page.goto("/?view=dashboard");
  const refresh = page.getByRole("button", { name: "Refresh expenses" });
  await expect(refresh).toBeEnabled();
  const brand = await page.getByRole("link", { name: "Paylet." }).boundingBox();
  const menu = page.locator(".mobile-menu > summary:visible");
  const bounds = await menu.boundingBox();
  expect(Math.abs(brand!.y - bounds!.y)).toBeLessThan(24);
  await menu.click();
  await expect(page.getByRole("button", { name: "My profile", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(page.locator(".mobile-menu")).not.toHaveAttribute("open", "");
  delay = true;
  await refresh.click();
  await expect(refresh).toBeDisabled();
  await expect(refresh).toHaveAttribute("aria-busy", "true");
  await expect(refresh.locator(".refresh-spinner")).toBeVisible();
  await expect.poll(() => Boolean(release)).toBe(true);
  delay = false;
  release!();
  await expect(refresh).toBeEnabled();
  await expect(refresh).toHaveAttribute("aria-busy", "false");
  await page.screenshot({ path: "test-results/app-mobile-light.png", fullPage: true });
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await page.screenshot({ path: "test-results/app-mobile-dark.png", fullPage: true });
});

test("midnight landing alternates sections, animates real app concepts and preserves the app palette", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.locator(".hero-ledger-art")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(".sharing-summary")).toContainText("Asha receives ₹ 900");
  await expect(page.getByRole("contentinfo")).toContainText("Raza.co");
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole("banner").getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
});

test("overview filters and personal repayments use live activity", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/contacts/payment-requests", route => route.fulfill({json:{requests:[{id:"p", name:"Meera Shah", amount:"800", currency:"INR", purpose:"Lunch"}]}}));
  await page.route("**/api/loans/summary", route => route.fulfill({json:{totals:[], recent:[{id:"loan",contactId:"ms",name:"Meera Shah",kind:"ADVANCE",direction:"LENT",amount:"800",currency:"INR",date:"2026-12-09"}]}}));
  await page.goto("/?view=dashboard");
  await expect(page.getByRole("heading",{name:"Recent transactions"})).toBeVisible();
  await expect(page.getByText("Spending by category")).toHaveCount(0);
  await expect(page.getByLabel("Search expenses")).toBeHidden();
  await page.getByRole("button",{name:"Filters"}).click();
  await expect(page.getByLabel("Filter by category")).toBeVisible();
  await page.getByLabel("Show voided").check();
  await page.getByRole("button",{name:"Reset",exact:true}).click();
  await expect(page.getByLabel("Show voided")).not.toBeChecked();
  await expect(page.locator(".money-activity")).toContainText("You lent · 9 Dec");
  await expect(page.locator(".money-activity strong")).toContainText("800");
  await expect(page.getByText("Refresh totals")).toHaveCount(0);
  await page.getByRole("button",{name:"1 repayment to review"}).click();
  await expect(page).toHaveURL(/screen=people/);
});

test("Add again opens an unsaved personal draft with fresh identity and today's date", async ({ page }) => {
  const writes = await mockApi(page);
  await page.goto("/?view=dashboard");
  await openExpenseActions(page);
  await page.getByRole("button", { name: "Add again: Lunch with friends", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add expense", exact: true });
  await expect(dialog.getByLabel("Amount", { exact: true })).toHaveValue("250.00");
  await expect(dialog.getByLabel("Description", { exact: true })).toHaveValue("Lunch with friends");
  expect(writes).toHaveLength(0);
  await dialog.getByRole("button", { name: "Save expense", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const saved = writes.find(write => write.method === "POST" && write.path === "/expenses")!;
  expect(saved.body.id).not.toBe(initialExpense.id);
  expect(saved.body.version).toBeUndefined();
  expect(saved.body.date).toBe(new Intl.DateTimeFormat("en-CA", { timeZone: user.timezone }).format(new Date()));
  expect(saved.body.amount).toBe("250.00");
});

test("notification inbox accepts invitations, reviews payments and handles partial failure", async ({ page }) => {
  await mockApi(page);
  let invitations = [{ id: "invite-1", group: { id: "group-1", name: "Weekend", owner: { displayName: "Priya", username: "priya" } } }];
  const actions: object[] = [];
  await page.route("**/api/groups/invitations", route => route.fulfill({ json: { invitations } }));
  await page.route("**/api/groups/invitations/invite-1/respond", async route => { actions.push(route.request().postDataJSON()); invitations = []; await route.fulfill({ json: {} }); });
  await page.route("**/api/contacts/payment-requests", route => route.fulfill({ json: { requests: [{ id: "pay-1", name: "Alex", purpose: "Lunch", currency: "INR", amount: "250.00" }] } }));
  await page.goto("/?view=dashboard");
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByLabel("Notifications, 2 pending", { exact: true }).click();
  const inbox = page.getByRole("region", { name: "Notification inbox" });
  await expect(inbox).toContainText("Invitation to Weekend");
  await inbox.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(inbox.getByText("Invitation to Weekend", { exact: true })).toHaveCount(0);
  expect(actions).toEqual([{ action: "ACCEPT" }]);
  await expect(inbox).toContainText("Alex says they’ve paid");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await inbox.screenshot({ path: "test-results/notifications-mobile.png" });
  await inbox.getByRole("button", { name: "Review in People", exact: true }).click();
  await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible();
  await openPageAction(page, "Dashboard");
  await page.route("**/api/contacts/link-requests", route => route.fulfill({ status: 503, json: { message: "Unavailable" } }));
  await page.getByLabel("Notifications, 1 pending", { exact: true }).click();
  await page.getByRole("button", { name: "Refresh notifications", exact: true }).click();
  await expect(page.getByRole("region", { name: "Notification inbox" }).getByRole("alert")).toContainText("Some updates could not load");
  await expect(page.getByRole("region", { name: "Notification inbox" })).toContainText("Alex says they’ve paid");
  await page.keyboard.press("Escape");
  await expect(page.locator(".notification-center")).not.toHaveAttribute("open", "");
});

test("phone dashboard menu stays compact and page arrows preserve back and forward history", async ({ page }) => {
  await mockApi(page);
  const contact = { id: "contact-1", name: "Priya", nickname: null, notes: null, isArchived: false, version: 1, linkedUser: null, linkRequest: null };
  await page.route("**/api/contacts", route => route.fulfill({ json: { contacts: [contact] } }));
  await page.route(/\/api\/loans\?/, route => route.fulfill({ json: { contact, entries: [], totals: [] } }));
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/?view=dashboard");
  await page.getByRole("button", { name: "Refresh expenses", exact: true }).waitFor();
  const toolbar = page.locator(".month-toolbar");
  const controls = await Promise.all([toolbar.getByRole("button", { name: "Previous month" }), toolbar.getByLabel("Month", { exact: true }), toolbar.getByRole("button", { name: "Next month" }), toolbar.getByRole("button", { name: "Refresh expenses" })].map(control => control.boundingBox()));
  const bottom = controls[0]!.y + controls[0]!.height;
  for (const box of controls) expect(Math.abs(box!.y + box!.height - bottom)).toBeLessThan(2);
  await page.getByLabel("Menu", { exact: true }).click();
  const menu = page.locator(".mobile-menu-panel");
  await expect(menu.getByRole("button")).toHaveCount(5);
  await expect(menu.getByText("Overview", { exact: true })).toHaveCount(0);
  await expect(menu.locator(".theme-toggle")).toHaveCount(0);
  const menuButtons = await menu.getByRole("button").all();
  const firstMenuButton = await menuButtons[0].boundingBox();
  for (const button of menuButtons) {
    const box = await button.boundingBox();
    expect(Math.abs(box!.x - firstMenuButton!.x)).toBeLessThan(2);
    expect(await button.evaluate(element => getComputedStyle(element).flexDirection)).toBe("row");
  }
  await page.screenshot({ path: "test-results/dashboard-menu-320.png" });
  await menu.getByRole("button", { name: "People", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Page navigation", exact: true });
  await expect(page.locator(".mobile-menu")).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "Forward", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: /Open money history for/ }).click();
  await expect(page.getByRole("heading", { name: "Priya", exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).not.toHaveURL(/person=/);
  await expect(nav.getByRole("button", { name: "Forward", exact: true })).toBeEnabled();
  await page.reload();
  await expect(nav.getByRole("button", { name: "Forward", exact: true })).toBeEnabled();
  await nav.getByRole("button", { name: "Forward", exact: true }).click();
  await expect(page).toHaveURL(/person=contact-1/);
  await nav.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).not.toHaveURL(/person=/);
  await nav.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await openPageAction(page, "Reports");
  await expect(nav.getByRole("button", { name: "Forward", exact: true })).toBeDisabled();
  await expect(page.locator(".mobile-menu")).toHaveCount(0);
  const month = await page.getByLabel("Month", { exact: true }).boundingBox();
  const refresh = await page.getByRole("button", { name: /Refresh.*report/i }).boundingBox();
  expect(Math.abs(month!.y + month!.height - refresh!.y - refresh!.height)).toBeLessThan(2);
  for (const theme of ["light", "dark"]) {
    if (await page.locator("html").getAttribute("data-theme") !== theme) await nav.getByRole("button", { name: `Switch to ${theme} mode` }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/page-arrows-${theme}-320.png` });
  }
  await nav.getByRole("button", { name: "Back", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByLabel("Menu", { exact: true })).toBeHidden();
  await expect(page.getByRole("navigation", {name:"Workspace"}).getByRole("button", { name: "People", exact: true })).toBeVisible();
});

test("custom category creation retries safely, reuses duplicates and persists in options", async ({ page }) => {
  const writes = await mockApi(page);
  const custom: string[] = [];
  let attempts = 0;
  await page.route("**/api/expenses/options", route => route.fulfill({ json: { currencies: ["INR", "USD"], categories: ["Food", "Travel", "Other", ...custom] } }));
  await page.route("**/api/expenses/categories", async route => {
    attempts++;
    if (attempts === 1) { await route.fulfill({ status: 503, json: { message: "Category unavailable. Please retry." } }); return; }
    expect(route.request().postDataJSON()).toEqual({ name: "Hostel fees" });
    custom.push("Hostel fees"); await route.fulfill({ json: { category: "Hostel fees" } });
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/?view=dashboard");
  await page.getByRole("button", { name: "Add expense", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add expense", exact: true });
  await dialog.getByLabel("Amount", { exact: true }).fill("12.50");
  await dialog.getByLabel("Description", { exact: true }).fill("Hostel payment");
  await dialog.getByRole("button", { name: "Add category", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Save expense", exact: true })).toBeDisabled();
  await dialog.getByLabel("New category name", { exact: true }).fill("  Hostel   fees  ");
  await dialog.getByRole("button", { name: "Save category", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Please retry");
  await expect(dialog.getByLabel("New category name", { exact: true })).toHaveValue("  Hostel   fees  ");
  await dialog.screenshot({ path: "test-results/custom-category-retry-mobile.png" });
  await dialog.getByRole("button", { name: "Save category", exact: true }).click();
  await expect(dialog.getByLabel("Category", { exact: true })).toHaveValue("Hostel fees");
  await expect(dialog.getByRole("button", { name: "Save expense", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "Save expense", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes.find(write => write.method === "POST" && write.path === "/expenses")?.body.category).toBe("Hostel fees");
  await page.getByRole("button", { name: "Add expense", exact: true }).first().click();
  await dialog.getByRole("button", { name: "Add category", exact: true }).click();
  await dialog.getByLabel("New category name", { exact: true }).fill("food");
  await dialog.getByRole("button", { name: "Save category", exact: true }).click();
  await expect(dialog.getByLabel("Category", { exact: true })).toHaveValue("Food");
  expect(attempts).toBe(2);
  await dialog.getByRole("button", { name: "Add category", exact: true }).click();
  await dialog.getByLabel("Expense type", { exact: true }).selectOption("shared");
  await dialog.getByLabel("Expense type", { exact: true }).selectOption("personal");
  await expect(dialog.getByRole("button", { name: "Save expense", exact: true })).toBeEnabled();

  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.reload();
  await expect(page.locator(".expense-list:visible")).toBeVisible();
  await page.getByRole("button", { name: "Add expense", exact: true }).first().click();
  await expect(dialog.getByLabel("Category", { exact: true }).locator('option[value="Hostel fees"]')).toHaveCount(1);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({colorScheme:theme});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  }
});

test("midnight groups show named members, separate currency balances and compact management", async ({ page }) => {
  await mockApi(page);
  const friend = { id: "friend", displayName: "Priya Sharma", username: "priya", avatarUrl: "https://example.com/group-avatar.png" };
  const members = [{ id: "self", userId: user.id, user }, { id: "friend-member", userId: friend.id, user: friend }, { id: "offline-member", userId: null, offline: true, user: { id: "", displayName: "Offline friend", username: "" } }];
  const group = { id: "midnight-group", name: "College shared expenses", ownerId: user.id, members };
  let net = "-250.00";
  await page.route("**/api/groups", route => route.fulfill({ json: { viewerId: user.id, groups: [group] } }));
  await page.route("**/api/groups/midnight-group/invitations", route => route.fulfill({ json: { invitations: [] } }));
  await page.route("**/api/groups/midnight-group/bills", route => route.fulfill({ json: { bills: [], balances: [{ memberId: "self", user, currency: "INR", net, paid: "0.00", share: "250.00" }, { memberId: "self", user, currency: "USD", net: "5.00", paid: "10.00", share: "5.00" }] } }));
  await page.route(friend.avatarUrl, route => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?view=dashboard&screen=groups");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.getByRole("button", { name: "Grid view", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".groups-refresh")).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await expect(page.locator(".pg-owner")).toHaveCSS("background-color", "rgb(37, 37, 69)");
  await page.getByRole("button", { name: "Open group College shared expenses", exact: true }).click();
  const balance = page.getByRole("region", { name: "Your group balance", exact: true });
  await expect(balance).toContainText("You owe₹ 250.00");
  await expect(balance).toContainText("To receiveUSD 5.00");
  const preview = page.getByRole("list", { name: "Member preview", exact: true });
  await expect(preview).toContainText("Priya Sharma");
  await expect(preview).toContainText("Not on Paylet");
  await expect(preview.locator("img")).toHaveCount(0);
  await expect(page.locator(".pg-add-member")).not.toHaveAttribute("open", "");
  await expect(page.getByRole("button", { name: "Via username", exact: true })).toBeHidden();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/groups-midnight-detail-${width}.png`, fullPage: true });
  }
  await page.getByRole("button", { name: "People in this group", exact: true }).click();
  await expect(page.locator("#pg-member-list")).toContainText("Not on Paylet yet");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("region", { name: "All group members", exact: true })).toBeFocused();
  net = "0.00";
  await page.getByRole("button", { name: "Refresh bills", exact: true }).click();
  await expect(balance).toContainText("Settled₹ 0.00");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator(".groups-refresh")).toHaveCSS("background-color", "rgb(239, 239, 239)");
  await page.getByRole("button", { name: "All groups", exact: true }).click();
  await page.getByRole("navigation", { name: "Page navigation" }).getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
});

test("spending chart reads the selected day and balances show outstanding amounts", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/loans/summary", route => route.fulfill({json:{totals:[{currency:"INR", minorUnit:2, owedToYou:"12.00", youOwe:"7.00", totalBorrowed:"20.00", repaymentsMade:"13.00", repaymentsReceived:"0.00"}]}}));
  await page.goto("/?view=dashboard&screen=logs&logMonth=2026-10");
  await page.goto("/?view=dashboard");
  await page.getByLabel("Month",{exact:true}).fill("2026-10");
  await expect(page.locator(".week-bars li")).toHaveCount(7);
  await expect(page.getByRole("button",{name:"Previous month"})).toHaveCount(0);
  await page.setViewportSize({width:1440,height:900});
  const transactions = await page.locator(".expense-list").boundingBox();
  const groups = await page.locator(".recent-groups").boundingBox();
  expect(Math.round(groups!.y - transactions!.y - transactions!.height)).toBe(16);
  await page.screenshot({path:"test-results/overview-desktop.png",fullPage:true});
  await page.setViewportSize({width:390,height:900});
  const cards = [".dashboard-add-expense",".quick-entry",".expense-list",".loan-summary-section"];
  const tops = await Promise.all(cards.map(async selector => (await page.locator(selector).boundingBox())!.y));
  expect(tops).toEqual([...tops].sort((a,b) => a-b));
  await page.screenshot({path:"test-results/overview-mobile.png",fullPage:true});
  await expect(page.locator(".balance-metric.outgoing")).toContainText("7.00");
  for(const width of [320,390,1440]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

for (const width of [360, 390, 768, 1024, 1440]) {
  test(`workspace routes fit the blueprint viewport at ${width}px`, async ({ page }) => {
    await mockApi(page);
    await page.setViewportSize({ width, height: 900 });
    for (const screen of ["dashboard", "logs", "groups", "people", "reports", "profile", "ai"]) {
      await page.goto(`/?view=dashboard&screen=${screen}`);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), { message: screen }).toBeLessThanOrEqual(1);
    }
  });
}

test("group section deep links retain navigation and restrict owner settings", async ({ page }) => {
  await mockApi(page);
  const group = { id: "g1", name: "Trip", ownerId: user.id, members: [{ id: "m1", userId: user.id, user }] };
  await page.route("**/api/groups", route => route.fulfill({ json: { groups: [group], viewerId: user.id } }));
  await page.route("**/api/groups/g1/bills", route => route.fulfill({ json: { bills: [], balances: [] } }));
  await page.route("**/api/groups/g1/invitations", route => route.fulfill({ json: { invitations: [] } }));
  await page.goto("/?view=dashboard&screen=groups&group=g1&groupSection=Members");
  const sections = page.getByRole("navigation", { name: "Group sections" });
  await expect(sections.getByRole("button", { name: "Members" })).toHaveAttribute("aria-pressed", "true");
  await sections.getByRole("button", { name: "Expenses" }).click();
  await page.reload();
  await expect(sections.getByRole("button", { name: "Expenses" })).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(page.getByRole("list", { name: "Member preview" })).toBeVisible();
  group.ownerId = "another-owner";
  await page.goto("/?view=dashboard&screen=groups&group=g1&groupSection=Settings");
  await expect(sections.getByRole("button", { name: "Overview" })).toHaveAttribute("aria-pressed", "true");
  await expect(sections.getByRole("button", { name: "Settings" })).toHaveCount(0);
});

test("person repayment filter persists on refresh and report bars use currency totals", async ({ page }) => {
  await mockApi(page);
  const contact = { id: "c1", name: "Priya", isArchived: false, version: 1 };
  await page.route("**/api/contacts", route => route.fulfill({ json: { contacts: [contact] } }));
  await page.route(/\/api\/loans\?/, route => route.fulfill({ json: { contact, entries: [], totals: [] } }));
  await page.goto("/?view=dashboard&screen=people&person=c1");
  const repayments = page.getByRole("navigation", { name: "Money history filters" }).getByRole("button", { name: "Repayments" });
  await repayments.click();
  await page.reload();
  await expect(repayments).toHaveAttribute("aria-pressed", "true");
  await page.route("**/api/reports/**", route => route.fulfill({ json: {
    month: "2026-10", name: "October", count: 2, expenses: [initialExpense],
    currencies: [{ currency: "INR", minorUnit: 2, total: "500.00", count: 2, categories: [
      { category: "Food", count: 1, total: "250.00" }, { category: "Travel", count: 1, total: "250.00" }
    ] }]
  } }));
  await page.goto("/?view=dashboard&screen=reports");
  const food = page.getByRole("progressbar", { name: "Food share of spending" });
  await expect(food).toHaveJSProperty("position", 0.5);
});

test("overview hands private Quick Add text to review without putting it in the URL", async ({ page }) => {
  const writes = await mockApi(page);
  await page.goto("/?view=dashboard");
  await page.getByLabel("Describe an entry").fill("Paid 240 for lunch");
  await page.locator(".quick-entry").getByRole("button", { name: "Review entry" }).click();
  await expect(page.locator("#ai-text")).toHaveValue("Paid 240 for lunch");
  expect(page.url()).not.toContain("240");
  expect(writes.filter(write => write.path === "/ai/confirm")).toHaveLength(0);
});

test("overview settlement shortcut opens the selected group repayment view", async ({ page }) => {
  await mockApi(page);
  const group = { id: "trip", ownerId: "other", name: "Trip", members: [{ id: "m1", userId: user.id, user }] };
  await page.route("**/api/groups", route => route.fulfill({ json: { viewerId: user.id, groups: [group] } }));
  await page.route("**/api/groups/trip/bills", route => route.fulfill({ json: { bills: [], balances: [] } }));
  await page.route("**/api/groups/trip/settlements", route => route.fulfill({ json: { debts: [], settlements: [] } }));
  await page.goto("/?view=dashboard");
  await page.getByRole("button", { name: "Settle up", exact: true }).click();
  await page.locator(".settle-picker").getByRole("button", { name: "Trip" }).click();
  await expect(page.getByText("No outstanding person-to-person amounts in this group.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toHaveCount(0);
});

test("monthly report keeps the month and shows success only after a refresh completes", async ({ page }) => {
  await mockApi(page);
  await page.goto("/?view=dashboard&screen=reports");
  const picker = page.getByLabel("Report month");
  await picker.fill("2025-09");
  await expect(page.locator(".month-picker")).toHaveText("September");
  const refresh = page.locator(".refresh-report");
  await expect(refresh).toHaveText("Refresh");
  const next = page.waitForRequest("**/api/reports/monthly?month=2025-09");
  await refresh.click();
  await next;
  await expect(refresh).toHaveText("Refreshing");
  await expect(refresh).toHaveText("Updated");
  await expect(picker).toHaveValue("2025-09");
  await page.route("**/api/reports/**", route => route.fulfill({status:503,json:{message:"Please try later"}}));
  await refresh.click();
  await expect(refresh).toHaveText("Retry");
  await expect(page.getByRole("alert")).toContainText("Please try later");
});

test("group Quick Add opens the current group bill form even from Members", async ({ page }) => {
  const writes = await mockApi(page);
  const group = { id:"g1", name:"Trip", ownerId:user.id, members:[{id:"m1",userId:user.id,user},
    {id:"m2",userId:"u2",user:{...user,id:"u2",displayName:"Mira"}}] };
  await page.route("**/api/groups",route=>route.fulfill({json:{groups:[group],viewerId:user.id}}));
  await page.route("**/api/groups/g1/bills",route=>route.fulfill({json:{bills:[],balances:[]}}));
  await page.route("**/api/groups/g1/invitations",route=>route.fulfill({json:{invitations:[]}}));
  await page.goto("/?view=dashboard&screen=groups&group=g1&groupSection=Members");
  await expect(page.locator(".pg-add-expense")).toBeEnabled();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog",{name:"New shared expense"});
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Trip");
  await expect(dialog.getByLabel("Who paid?")).toHaveValue("Aftab (You)");
  await dialog.getByLabel("Total amount").fill("250");
  await expect(dialog.getByText("Split preview")).toBeVisible();
  await expect(dialog).toContainText("125");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(writes).toHaveLength(0);
});

test("person Quick Add manual fallback carries the note and needs fresh review after edits", async ({ page })=>{
  const writes=await mockApi(page);
  const contact={id:"c1",name:"Priya",version:3,isArchived:false};
  await page.route("**/api/contacts",r=>r.fulfill({json:{contacts:[contact]}}));
  await page.route("**/api/loans?**",r=>r.fulfill({json:{contact,entries:[],totals:[],sharedEntryIds:[]}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/?view=dashboard&screen=people&person=c1");
  await page.locator(".bottom").getByRole("button",{name:"Quick Add"}).click();
  await page.locator("#ai-text").fill("Train fare");
  await page.getByRole("button",{name:"Add manually"}).click();
  const d=page.getByRole("dialog");
  await expect(d.getByLabel("Purpose (optional)")).toHaveValue("Train fare");
  await expect(d.getByRole("combobox",{name:"Person",exact:true})).toHaveValue("c1");
  const value=d.getByLabel("Amount",{exact:true});
  await value.fill("120");
  await d.getByRole("checkbox").check();
  const save=d.getByRole("button",{name:"Confirm and save"});
  await expect(save).toBeEnabled();
  await value.fill("130");
  await expect(save).toBeDisabled();
  expect(writes).toHaveLength(0);
});

for (const version of [1, 2]) {
  test("Quick Add undo checks expense version " + version, async ({ page }) => {
    await mockApi(page);
    let savedId = "";
    const voids: { path: string; version: number }[] = [];
    await page.route("**/api/ai/confirm", route => {
      savedId = route.request().postDataJSON().id;
      return route.fulfill({ json: { receipt: { id: savedId, type: "EXPENSE", alreadySaved: false, contactId: null } } });
    });
    await page.route("**/api/expenses?**", route => route.fulfill({ json: {
      expenses: savedId ? [{ ...initialExpense, id: savedId, version }] : [], totals: [], count: savedId ? 1 : 0
    } }));
    await page.route("**/api/expenses/*/void", route => {
      voids.push({ path: new URL(route.request().url()).pathname, version: route.request().postDataJSON().version });
      return route.fulfill({ json: {} });
    });
    await page.goto("/?view=dashboard");
    await expect(page.getByLabel("Describe an entry")).toBeVisible();
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Add manually" }).click();
    await dialog.getByLabel("Amount", { exact: true }).fill("10");
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Confirm and save" }).click();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    expect(voids).toHaveLength(0);
    await dialog.getByRole("button", { name: "Undo entry" }).click();
    if (version === 1) {
      await expect(page.getByText("Entry removed from totals.")).toBeVisible();
      expect(voids).toEqual([{ path: "/api/expenses/" + savedId + "/void", version: 1 }]);
    } else {
      await expect(dialog.getByRole("alert")).toContainText("This entry changed");
      expect(voids).toHaveLength(0);
    }
  });
}
