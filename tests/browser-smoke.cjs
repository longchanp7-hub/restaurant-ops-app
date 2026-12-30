/* Runs against an isolated browser profile; never uses a real customer's storage. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createServer}=require('../scripts/serve.cjs');
const M=require('../ops-model.js');
const evidence=path.resolve(process.env.EVIDENCE_DIR||'test-results');

(async()=>{
  await fs.mkdir(evidence,{recursive:true});
  const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url=process.env.APP_URL||'http://127.0.0.1:'+server.address().port;
  let browser,page;const errors=[],checks=[],externalRequests=[];
  const check=(name)=>{checks.push(name);console.log('PASS '+name);};
  try{
    browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ja-JP',timezoneId:'Asia/Tokyo',acceptDownloads:true});
    const ids=['sales','shift','stock','staff','accounting','tasks','reports','alerts','booking','customers','menu','help','website','instagram','facebook','x','tiktok','ai','line','calendar','settings'];
    const layout={home:['menu',...ids.filter(x=>!['menu','facebook'].includes(x))],dock:[],hidden:['facebook']};
    await context.addInitScript(value=>{if(!localStorage.getItem('restaurantOpsHome.v3'))localStorage.setItem('restaurantOpsHome.v3',JSON.stringify(value));},layout);
    page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',msg=>{if(msg.type()==='error'&&!msg.text().includes('favicon'))errors.push(msg.text());});
    page.on('request',req=>{if(/^https?:/.test(req.url())&&new URL(req.url()).origin!==new URL(url).origin)externalRequests.push(req.url());});
    page.on('dialog',dialog=>dialog.dismiss());
    await page.goto(url);await page.locator('[data-id=sales]').waitFor();
    const black='rgb(0, 0, 0)';
    const verifyHomeBackground=async p=>{
      assert.equal(await p.locator('html').evaluate(n=>getComputedStyle(n).backgroundColor),black);
      assert.equal(await p.locator('.wallpaper').evaluate(n=>getComputedStyle(n).backgroundColor),black);
      for(const pseudo of [null,'::before','::after']){
        assert.equal(await p.locator('.wallpaper').evaluate((n,pseudo)=>getComputedStyle(n,pseudo).backgroundImage,pseudo),'none');
      }
      assert.equal(await p.locator('meta[name=theme-color]').getAttribute('content'),'#000000');
      assert.equal(await p.locator('.app-label').first().evaluate(n=>getComputedStyle(n).color),'rgb(255, 255, 255)');
    };
    await verifyHomeBackground(page);
    const desktopContext=await browser.newContext({viewport:{width:1280,height:900},locale:'ja-JP',timezoneId:'Asia/Tokyo'});
    try{
      const desktop=await desktopContext.newPage();await desktop.goto(url);await desktop.locator('[data-id=sales]').waitFor();
      await verifyHomeBackground(desktop);
      assert.equal(await desktop.locator('.app-shell').evaluate(n=>getComputedStyle(n).backgroundColor),black);
      assert.equal(await desktop.locator('.app-shell').evaluate(n=>getComputedStyle(n).backgroundImage),'none');
      assert.equal(await desktop.locator('.tile-grid').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),4);
      await desktop.screenshot({path:path.join(evidence,'05-home-desktop.png')});
      await desktop.locator('[data-id=sales] .tile-main').click();await desktop.locator('#bottomSheet').waitFor({state:'visible'});
      assert.equal(await desktop.locator('#bottomSheet').evaluate(n=>getComputedStyle(n).backgroundColor),black);
      assert.equal(await desktop.locator('.ops-sheet .sheet-head').evaluate(n=>getComputedStyle(n).backgroundColor),black);
      await desktop.screenshot({path:path.join(evidence,'06-sales-desktop.png'),animations:'disabled'});
    }finally{await desktopContext.close();}
    check('solid black home backgrounds on desktop/mobile, no wallpaper gradients, white labels and black desktop business surface');
    const visibleCount=await page.locator('.tile').count();assert.equal(visibleCount,20);assert.equal(await page.locator('.badge').count(),0);
    assert.equal(await page.locator('.tile').first().getAttribute('data-id'),'menu');
    assert.deepEqual(JSON.parse(await page.evaluate(()=>localStorage.getItem('restaurantOpsHome.v3'))),layout);
    assert.equal(await page.locator('.tile-grid').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),4);
    assert.match(await page.locator('#homeClock').innerText(),/^[0-9]{2}:[0-9]{2}$/);
    assert.ok((await page.locator('#homeDate').innerText()).length>0);
    assert.match(await page.locator('.module-icon').first().evaluate(n=>getComputedStyle(n,'::before').backgroundImage),/gradient/);
    await page.screenshot({path:path.join(evidence,'01-home-mobile.png')});check('existing four-column home, hidden icon and zero fake badges');
    const click=async name=>page.getByRole('button',{name,exact:true}).click();
    const close=async()=>{if(await page.locator('#bottomSheet').isVisible())await click('閉じる');};
    const open=async id=>{await close();await page.locator('[data-id='+id+'] .tile-main').click();await page.locator('#bottomSheet').waitFor({state:'visible'});};
    const fill=async(name,value)=>page.locator('[name="'+name+'"]').fill(String(value));
    const select=async(name,value)=>page.locator('[name="'+name+'"]').selectOption({label:value});
    const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')));
    const saved=async(type,count)=>{await click('保存');await page.waitForFunction(({type,count})=>JSON.parse(localStorage.getItem('restaurantOpsData.v1'))?.entities[type]?.length===count,{type,count});await page.waitForFunction(()=>!document.querySelector('.ops-form'));};
    const today=M.today();

    await open('settings');assert.equal(await page.locator('#bottomSheet').evaluate(n=>getComputedStyle(n).backgroundColor),black);assert.equal(await page.locator('.ops-sheet .sheet-head').evaluate(n=>getComputedStyle(n).backgroundColor),black);await page.screenshot({path:path.join(evidence,'07-settings-mobile.png'),animations:'disabled'});await fill('name','検証用食堂');await fill('seats',20);await fill('target',300000);await click('保存');await page.waitForFunction(()=>document.querySelector('#storeBtn strong').textContent==='検証用食堂');
    await open('staff');await click('スタッフを追加');await fill('name','テスト担当');await fill('wage',1200);await saved('staff',1);
    await open('menu');await click('商品を追加');await fill('name','テスト定食');await fill('price',1100);await fill('cost',400);await saved('menu',1);
    await open('customers');await click('顧客を追加');await fill('name','テスト顧客');await fill('phone','000-0000-0000');await saved('customers',1);
    check('settings, staff, menu and customer CRUD');

    await open('sales');await click('売上を追加');await select('customerId','テスト顧客');await fill('guests',2);
    await page.getByLabel('登録メニュー',{exact:true}).selectOption({label:'テスト定食'});
    await page.getByLabel('明細の数量',{exact:true}).fill('2');await fill('discount',200);
    await click('明細を追加');await page.getByLabel('明細の商品名',{exact:true}).nth(1).fill('サービスのお茶');await page.getByLabel('明細の数量',{exact:true}).nth(1).fill('2');
    assert.match(await page.locator('.ops-total').textContent(),/2,000/);await saved('sales',1);
    assert.match(await page.locator('.ops-records').textContent(),/2,000/);
    assert.equal((await state()).entities.sales[0].lines.length,2);
    await click('詳細・編集');await fill('discount',300);await click('保存');await page.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')).entities.sales[0].discount===300);
    await page.reload();await open('sales');assert.match(await page.locator('.ops-records').textContent(),/1,900/);
    await page.getByLabel('記録を検索').fill('見つからない名前');assert.match(await page.locator('.ops-empty').textContent(),/該当する記録/);await page.getByLabel('記録を検索').fill('');
    const csvDownloadPromise=page.waitForEvent('download');await click('表示対象をCSV保存');const csvDownload=await csvDownloadPromise;await csvDownload.saveAs(path.join(evidence,'sales-test.csv'));assert.match(await fs.readFile(path.join(evidence,'sales-test.csv'),'utf8'),/サービスのお茶/);
    check('multiple receipt lines, totals, edit, reload, filters and CSV export');

    await open('shift');await click('シフトを追加');await select('staffId','テスト担当');assert.equal(await page.locator('[name=wage]').inputValue(),'1200');
    await fill('start','22:00');await fill('end','06:00');await page.locator('[name=overnight]').check();await select('status','勤務済');await saved('shift',1);
    assert.match(await page.locator('.ops-records').textContent(),/420分/);
    await click('シフトを追加');await select('staffId','テスト担当');await fill('start','22:30');await fill('end','23:30');await fill('breakMinutes',0);await click('保存');
    await page.locator('.ops-error').waitFor({state:'visible'});assert.match(await page.locator('.ops-error').textContent(),/重複/);assert.equal((await state()).entities.shift.length,1);
    // Cancel is dismissed by default, so verify unsaved input stays before explicitly discarding.
    await click('閉じる');assert.equal(await page.locator('[name=start]').inputValue(),'22:30');
    page.removeAllListeners('dialog');page.on('dialog',d=>d.accept());await close();check('overnight shifts, actual attendance, overlap rejection and unsaved-input guard');

    await open('stock');await click('在庫品を追加');await fill('name','テスト米');await fill('unit','kg');await fill('opening',10);await fill('minimum',8);await saved('stock',1);
    await click('入出庫を記録');await select('kind','出庫');await fill('quantity',3);await saved('movements',1);assert.match(await page.locator('.ops-records').textContent(),/7 kg/);
    await click('入出庫を記録');await select('kind','出庫');await fill('quantity',8);await click('保存');await page.locator('.ops-error').waitFor({state:'visible'});assert.match(await page.locator('.ops-error').textContent(),/負数/);assert.equal((await state()).entities.movements.length,1);await close();check('stock ledger and negative-stock protection');

    await open('accounting');await click('経費を記録');await fill('name','テスト仕入');await fill('amount',500);await saved('expenses',1);assert.match(await page.locator('.ops-metrics').textContent(),/1,400/);
    await open('tasks');await click('タスクを追加');await fill('name','テスト発注');await saved('tasks',1);
    await open('booking');await click('予約を追加');await select('customerId','テスト顧客');await fill('start','18:00');await fill('end','20:00');await fill('guests',2);await fill('table','A1');await saved('booking',1);
    await click('予約を追加');await fill('name','重複の確認');await fill('start','19:00');await fill('end','20:00');await fill('table','A1');await click('保存');await page.locator('.ops-notice').waitFor({state:'visible'});assert.match(await page.locator('.ops-notice').textContent(),/同じ席/);assert.equal((await state()).entities.booking.length,1);await close();
    await open('customers');await click('来店履歴');assert.match(await page.locator('#sheetBody').textContent(),/1,900/);assert.match(await page.locator('#sheetBody').textContent(),/予約履歴/);
    await open('calendar');assert.match(await page.locator('#sheetBody').textContent(),/テスト担当/);assert.match(await page.locator('#sheetBody').textContent(),/テスト発注/);assert.match(await page.locator('#sheetBody').textContent(),/テスト顧客/);
    await click('予定を追加');await fill('name','テスト清掃');await saved('events',1);
    await open('reports');await click('日報を書く');await fill('name','テスト日報');await fill('notes','改善点を記録');await saved('reports',1);
    await page.screenshot({path:path.join(evidence,'02-report-mobile.png')});check('accounting, tasks, bookings, visit history, calendar aggregation and daily reports');

    await open('alerts');assert.match(await page.locator('#sheetBody').textContent(),/発注目安以下/);await click('すべて確認済みにする');await page.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')).acknowledged.length===3);await close();assert.equal(await page.locator('[data-id=alerts] .badge').count(),0);
    assert.equal(await page.locator('[data-id=booking] .badge').textContent(),'1');check('data-derived notifications and acknowledgement badges');

    // Restore the hidden Facebook icon through the established home customization.
    await click('編集');await click('機能を追加');await page.locator('.hidden-item').filter({hasText:'Facebook'}).getByRole('button',{name:'追加',exact:true}).click();await close();await click('完了');
    for(const channel of M.CHANNELS){
      await open(channel);assert.match(await page.locator('#sheetBody').textContent(),/自動連携なし/);
      await click('外部ページのURLを設定');await fill('url','https://example.com/'+channel);await click('保存');await page.getByRole('link',{name:'登録した接続先を開く'}).waitFor();
      assert.equal(await page.getByRole('link',{name:'登録した接続先を開く'}).getAttribute('rel'),'noopener noreferrer');
      await click('下書きを追加');await fill('name',channel+'テスト');await fill('body','<img src=x onerror=alert(1)> テスト本文');await saved('drafts',M.CHANNELS.indexOf(channel)+1);
    }
    const aiBefore=await state();
    const aiOffTopic='運営の改善案を整理（集計なし）',aiOnTopic='運営の改善案を整理（売上・経費のみ）';
    await open('ai');assert.equal(await page.locator('#f-include').isChecked(),false);
    await page.locator('#f-topic').fill(aiOffTopic);await click('相談文を作成して保存');await page.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')).entities.drafts.length===8);
    const aiOff=(await state()).entities.drafts.at(-1);assert.equal(aiOff.body,aiOffTopic);
    await open('ai');assert.equal(await page.locator('#f-include').isChecked(),false);
    await page.locator('#f-topic').fill(aiOnTopic);await page.locator('#f-include').check();await click('相談文を作成して保存');await page.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')).entities.drafts.length===9);
    const aiAfter=await state(),ai=aiAfter.entities.drafts.at(-1);
    const aiMonthFrom=today.slice(0,7)+'-01',aiMonthTo=today.slice(0,7)+'-'+new Date(Number(today.slice(0,4)),Number(today.slice(5,7)),0).getDate();
    assert.equal(aiBefore.entities.sales[0].guests,2); // Nonzero guest count must not be added by this option.
    assert.equal(ai.body,aiOnTopic+'\n\n期間: '+aiMonthFrom+'〜'+aiMonthTo+'\n税込売上: 1900円\n記録済み経費: 500円\n未入力の経費がある可能性があります。');
    assert.ok(!ai.body.includes('テスト顧客'));assert.deepEqual(aiAfter.entities.drafts.slice(0,8),[...aiBefore.entities.drafts,aiOff]);
    assert.deepEqual(aiAfter.entities.sales,aiBefore.entities.sales);assert.deepEqual(aiAfter.entities.expenses,aiBefore.entities.expenses);
    assert.equal(await page.locator('#sheetBody img').count(),0);check('all seven external hubs save links/drafts; AI draft checkbox defaults off and includes only selected sales/expenses, preserving existing drafts; HTML remains text');

    await open('settings');const downloadPromise=page.waitForEvent('download');await click('JSONバックアップを保存');const download=await downloadPromise;const backupPath=path.join(evidence,'backup-test.json');await download.saveAs(backupPath);const backup=M.parseBackup(await fs.readFile(backupPath,'utf8'));assert.equal(backup.data.entities.sales.length,1);
    const homeBefore=await page.evaluate(()=>localStorage.getItem('restaurantOpsHome.v3'));
    await fill('name','復元前の店舗');await click('保存');await page.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')).settings.name==='復元前の店舗');
    await page.getByLabel('バックアップJSONを選択').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{broken')});await page.locator('.ops-error').waitFor({state:'visible'});assert.equal((await state()).settings.name,'復元前の店舗');
    await page.getByLabel('バックアップJSONを選択').setInputFiles(backupPath);await page.getByText('復元内容の確認',{exact:true}).waitFor();await page.getByText('現在の業務データを、この内容に置き換える',{exact:true}).click();await click('確認したバックアップを復元');await page.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')).settings.name==='検証用食堂');
    assert.equal(await page.evaluate(()=>localStorage.getItem('restaurantOpsHome.v3')),homeBefore);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1.beforeRestore')).settings.name),'復元前の店舗');check('downloaded JSON, invalid-file rejection, previewed restore, safety copy and unchanged layout');

    // Simulate storage exhaustion only in this disposable page and restore the native API afterward.
    await open('tasks');await click('タスクを追加');await fill('name','保存失敗の入力');const beforeFailure=await page.evaluate(()=>localStorage.getItem('restaurantOpsData.v1'));
    await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='restaurantOpsData.v1')throw new DOMException('full','QuotaExceededError');return window.originalSetItem.call(this,k,v);};});
    await click('保存');await page.locator('.ops-error').waitFor({state:'visible'});assert.equal(await page.locator('[name=name]').inputValue(),'保存失敗の入力');assert.equal(await page.evaluate(()=>localStorage.getItem('restaurantOpsData.v1')),beforeFailure);
    await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem;});await close();check('quota failure keeps input and durable data');

    await open('menu');await click('原価計算');await click('材料・仕入価格');await click('材料を追加');await select('stockId','テスト米');await fill('name','原価テスト米');await fill('packPrice',3000);await fill('packQuantity',5);await select('packUnit','kg');await saved('ingredients',1);
    await open('menu');await click('原価計算');await click('原価計算を追加');await select('menuId','テスト定食');await fill('servings',4);await select('status','採用');await page.getByLabel('登録材料',{exact:true}).selectOption({label:'原価テスト米'});await page.getByLabel('明細の使用量',{exact:true}).fill('500');await page.getByLabel('明細の使用量単位',{exact:true}).selectOption('g');
    assert.match(await page.locator('.ops-cost-result').textContent(),/75.00円/);await page.screenshot({path:path.join(evidence,'04-costing-mobile.png')});await saved('recipes',1);
    await open('stock');await click('材料・仕入価格');await click('詳細・編集');await fill('packPrice',6000);await click('保存');await page.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')).entities.ingredients[0].packPrice===6000);
    await open('menu');await click('原価計算');assert.match(await page.locator('.ops-records').textContent(),/75.00円/);
    await open('sales');await click('売上を追加');await page.getByLabel('登録メニュー',{exact:true}).selectOption({label:'テスト定食'});assert.equal(await page.getByLabel('明細の1点原価',{exact:true}).inputValue(),'75');await saved('sales',2);
    await page.reload();await open('reports');assert.match(await page.locator('#sheetBody').textContent(),/原価未登録を含む伝票 1件/);assert.match(await page.locator('#sheetBody').textContent(),/75.00円/);
    await open('settings');const costDownloadPromise=page.waitForEvent('download');await click('JSONバックアップを保存');const costDownload=await costDownloadPromise;const costBackupPath=path.join(evidence,'cost-backup-test.json');await costDownload.saveAs(costBackupPath);const costBackup=M.parseBackup(await fs.readFile(costBackupPath,'utf8'));assert.equal(costBackup.data.entities.recipes[0].lines[0].packPrice,3000);await page.getByLabel('バックアップJSONを選択').setInputFiles(costBackupPath);await page.getByText('復元内容の確認',{exact:true}).waitFor();await page.getByText('現在の業務データを、この内容に置き換える',{exact:true}).click();await click('確認したバックアップを復元');await page.waitForFunction(()=>!document.querySelector('#sheetBody input[type=checkbox]'));assert.equal((await state()).entities.sales.at(-1).lines[0].unitCost,75);check('ingredient purchase units, recipe costing, immutable prices, sale cost snapshots and backup restore');

    // A second isolated tab on the same origin proves stale writes cannot replace newer data.
    const other=await context.newPage();await other.goto(url);await open('tasks');await click('タスクを追加');await fill('name','競合する入力');
    await other.locator('[data-id=tasks] .tile-main').click();await other.getByRole('button',{name:'タスクを追加',exact:true}).click();await other.locator('[name=name]').fill('別タブの記録');await other.getByRole('button',{name:'保存',exact:true}).click();await other.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')).entities.tasks.length===2);
    await click('保存');await page.locator('.ops-error').waitFor({state:'visible'});assert.match(await page.locator('.ops-error').textContent(),/別のタブ/);assert.equal((await state()).entities.tasks.length,2);await close();await other.close();await open('settings');await click('保存データを再読込');check('stale-tab conflict is rejected');

    // Standard backup must only describe the persisted snapshot that the current tab loaded.
    // A separate disposable profile shares storage across two tabs but has no customer data.
    const backupContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ja-JP',timezoneId:'Asia/Tokyo',acceptDownloads:true});
    try{
      const a=await backupContext.newPage(),b=await backupContext.newPage();
      await a.goto(url);await b.goto(url);
      const btn=(p,name)=>p.getByRole('button',{name,exact:true});
      const settingsB=()=>b.locator('[data-id=settings] .tile-main').click();
      await settingsB();
      const exportB=async(buttonName='JSONバックアップを保存')=>{
        const pending=b.waitForEvent('download');
        await btn(b,buttonName).click();const d=await pending;
        return fs.readFile(await d.path(),'utf8');
      };
      const blockedExport=async(expected)=>{
        const unexpected=b.waitForEvent('download',{timeout:600}).then(()=>true,e=>{if(e.name==='TimeoutError')return false;throw e;});
        await btn(b,'JSONバックアップを保存').click();
        await b.locator('.ops-error').filter({hasText:expected}).waitFor({state:'visible',timeout:3000});
        assert.equal(await unexpected,false,'standard backup must not download when persisted snapshot is unverified');
      };
      assert.equal(M.parseBackup(await exportB()).data.revision,0);
      await a.locator('[data-id=sales] .tile-main').click();await btn(a,'売上を追加').click();
      await a.locator('[name=name]').fill('架空バックアップ検証');
      await a.getByLabel('明細の商品名',{exact:true}).fill('検証用商品');
      await a.getByLabel('明細の単価',{exact:true}).fill('100');
      await btn(a,'保存').click();
      await a.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1'))?.revision===1);
      const persisted=await a.evaluate(()=>localStorage.getItem('restaurantOpsData.v1'));
      await blockedExport('別のタブなどでデータが変更されました');
      assert.equal(await b.evaluate(()=>localStorage.getItem('restaurantOpsData.v1')),persisted);
      await btn(b,'保存データを再読込').click();
      const currentBackup=M.parseBackup(await exportB()).data;
      assert.equal(currentBackup.revision,1);assert.equal(currentBackup.entities.sales.length,1);
      assert.equal(currentBackup.entities.sales[0].name,'架空バックアップ検証');

      await a.evaluate(()=>localStorage.setItem('restaurantOpsData.v1','{bad'));
      await blockedExport('別のタブなどでデータが変更されました');
      assert.equal(await b.evaluate(()=>localStorage.getItem('restaurantOpsData.v1')),'{bad');
      assert.equal(await exportB('現在の元データを書き出す'),'{bad');

      await a.evaluate(value=>localStorage.setItem('restaurantOpsData.v1',value),persisted);
      await btn(b,'保存データを再読込').click();
      await b.evaluate(()=>{window.backupTestGetItem=Storage.prototype.getItem;Storage.prototype.getItem=function(k){if(k==='restaurantOpsData.v1')throw new DOMException('blocked','SecurityError');return window.backupTestGetItem.call(this,k);};});
      await blockedExport('保存データを確認できません');
      await b.evaluate(()=>{Storage.prototype.getItem=window.backupTestGetItem;});
      assert.equal(await b.evaluate(()=>localStorage.getItem('restaurantOpsData.v1')),persisted);
      await btn(b,'保存データを再読込').click();
      assert.equal(M.parseBackup(await exportB()).data.entities.sales.length,1);
      check('standard JSON export rejects stale tabs, malformed bytes and read errors; reload and raw preservation work');
    }finally{await backupContext.close();}

    for(const width of [360,390,874,1280]){
      await page.setViewportSize({width,height:844});await open('sales');await click('売上を追加');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page overflow at '+width);
      assert.ok(await page.locator('#bottomSheet').evaluate(n=>n.scrollWidth<=n.clientWidth+1),'sheet overflow at '+width);
      await page.screenshot({path:path.join(evidence,'03-sale-form-'+width+'.png')});await close();
    }
    await page.setViewportSize({width:390,height:844});await open('help');assert.match(await page.locator('#sheetBody').textContent(),/バックアップと端末移行/);
    await page.locator('#closeSheet').focus();await page.keyboard.press('Shift+Tab');assert.equal(await page.evaluate(()=>document.activeElement.textContent),'設定・バックアップへ');await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'closeSheet');check('360/390/874/1280 layouts, helper content and modal keyboard focus');

    await close();await page.locator('[data-id=sales] .tile-main').scrollIntoViewIfNeeded();const salesBox=await page.locator('[data-id=sales] .tile-main').boundingBox();await page.mouse.move(salesBox.x+20,salesBox.y+20);await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();assert.equal(await page.locator('#editBtn').getAttribute('aria-pressed'),'true');
    const from=await page.locator('[data-id=stock] .tile-main').boundingBox(),to=await page.locator('[data-id=menu] .tile-main').boundingBox();await page.mouse.move(from.x+25,from.y+25);await page.mouse.down();await page.mouse.move(to.x+25,to.y+25,{steps:8});await page.mouse.up();
    assert.equal(await page.locator('.tile').first().getAttribute('data-id'),'stock');await page.waitForTimeout(600);await click('完了');await page.reload();assert.equal(await page.locator('.tile').first().getAttribute('data-id'),'stock');check('long press, drag reorder and persistent home layout');

    // Corrupt startup must preserve the exact bytes and permit an explicit valid restore.
    const goodRaw=await page.evaluate(()=>localStorage.getItem('restaurantOpsData.v1'));
    await page.evaluate(()=>localStorage.setItem('restaurantOpsData.v1','{bad'));await page.reload();await open('settings');assert.match(await page.locator('.ops-error').textContent(),/元データを保護/);assert.equal(await page.evaluate(()=>localStorage.getItem('restaurantOpsData.v1')),'{bad');
    await page.getByLabel('バックアップJSONを選択').setInputFiles(backupPath);await page.getByText('復元内容の確認',{exact:true}).waitFor();await page.getByText('現在の業務データを、この内容に置き換える',{exact:true}).click();await click('確認したバックアップを復元');await page.waitForFunction(()=>localStorage.getItem('restaurantOpsData.v1')!=='{bad');assert.equal(await page.evaluate(()=>localStorage.getItem('restaurantOpsData.v1.beforeRestore')),'{bad');
    assert.ok(goodRaw);check('corrupt startup is protected and can recover through explicit restore');

    // Check the actual reservation form with synthetic sequential bookings on an unused date.
    await open('settings');await fill('seats',8);await click('保存');await page.waitForFunction(()=>JSON.parse(localStorage.getItem('restaurantOpsData.v1')).settings.seats===8);
    await open('booking');
    const baselineBookings=(await state()).entities.booking.length;
    const addBooking=async(name,start,end,guests)=>{await click('予約を追加');await fill('name',name);await fill('date','2030-01-02');await fill('start',start);await fill('end',end);await fill('guests',guests);};
    await addBooking('検証A','18:00','19:00',4);await saved('booking',baselineBookings+1);
    await addBooking('検証B','19:00','20:00',4);await saved('booking',baselineBookings+2);
    await addBooking('検証C','18:30','19:30',3);await saved('booking',baselineBookings+3);
    await addBooking('検証D','18:45','19:15',2);await click('保存');await page.locator('.ops-notice').waitFor({state:'visible'});assert.match(await page.locator('.ops-notice').textContent(),/席数を超える/);assert.equal((await state()).entities.booking.length,baselineBookings+3);await close();
    check('sequential reservations do not overcount peak capacity; actual overload is still warned');

    assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);check('no JavaScript or console errors and no external API requests');
    await fs.writeFile(path.join(evidence,'browser-results.json'),JSON.stringify({url,checks,errors,completedAt:new Date().toISOString()},null,2));
    console.log('Browser checks complete: '+checks.length);
  }catch(error){if(page)await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});throw error;}
  finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
