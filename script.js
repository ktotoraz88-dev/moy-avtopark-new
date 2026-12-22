(async () => {
  "use strict";
  const SUPABASE_URL = "https://tmojdzjbjdjsltpbbpbn.supabase.co";
  const SUPABASE_KEY = "sb_publishable_38HFD0PHkhVhTvSiYxMY4Q_AIi7ZNos";
  let ownerMode=false,refreshing=false;
  let cloud=window.supabase?.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,detectSessionInUrl:false,storageKey:"fleet-panel"}});
  const viewer=cloud;
  const deviceClient=()=>window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,detectSessionInUrl:false,storageKey:"fleet-trusted-device"}});
  let trusted;
  const ownerId="dc9d668e-57de-42e4-9e60-1eb4b0bed5bf";
  const el=id=>document.getElementById(id);
  const status=msg=>{el("gateStatus").textContent=msg;};
  if(!cloud){status("Не удалось подключиться. Обновите страницу.");return;}
  const SHARED_FLEET_ID = "00000000-0000-4000-8000-000000000001";
  const VEHICLES = ["М232ОТ716","М243ОТ716","М852ОХ716","М874ОХ716","М903ОХ716","Х033ТЕ716","Х561ТВ716"];
  const WHEEL_VEHICLES = ["М232ОТ716","М243ОТ716","М852ОХ716","М874ОХ716","М903ОХ716","Х033ТЕ716","Х561ТВ716"];
  const $ = id => document.getElementById(id);
  window.addEventListener("error",e=>{const el=document.getElementById("cloudStatus");if(el&&el.textContent.includes("Подключ"))el.textContent="Ошибка запуска JavaScript: "+(e.message||"неизвестная ошибка");});
  window.addEventListener("unhandledrejection",e=>{const el=document.getElementById("cloudStatus");if(el&&el.textContent.includes("Подключ"))el.textContent="Ошибка JavaScript Promise: "+(e.reason?.message||String(e.reason||"неизвестная ошибка"));});
  const money = n => new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2}).format(Number(n)||0) + " ₽";
  const qty = n => new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2}).format(Number(n)||0);
  const todayISO = () => new Date().toISOString().slice(0,10);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const blank = () => ({vehicles:VEHICLES.map(number=>({number,brand:"HOWO",type:"Самосвал",status:"Нет данных GPS",mileage:0})),fuel:[],fines:[],finance:[],drivers:[],repairs:[],trips:[],tripTotals:[],leasing:[],vehicleCosts:[],maintenancePlans:[],fuelNorms:{},monthlyMileage:{},depreciationRates:{}});
  let db;
  let selectedVehicle = VEHICLES[0];

  const DATA_ARRAYS=["vehicles","fuel","fines","finance","drivers","repairs","trips","leasing","vehicleCosts","maintenancePlans"];
  function recordKey(x){if(x&&x.id!=null)return "id:"+String(x.id);if(x&&x.number)return "vehicle:"+String(x.number);return "json:"+JSON.stringify(x);}
  function canonicalRecord(x){
    if(!x||typeof x!=="object")return JSON.stringify(x);
    const out={};
    for(const k of Object.keys(x).filter(k=>k!=="id").sort())out[k]=x[k];
    return JSON.stringify(out);
  }
  function fuelFingerprint(x){
    // sourceKey зависит от номера строки отчёта, поэтому одинаковая транзакция в другом отчёте могла пройти как новая.
    const norm=s=>String(s??"").toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ").trim();
    const num=(v,digits)=>{const n=Number(v);return Number.isFinite(n)?Number(n.toFixed(digits)):0;};
    return JSON.stringify([
      norm(x.vehicle),String(x.date||"").slice(0,10),norm(x.type||"fuel"),
      num(x.quantity,3),num(x.amount,2),norm(x.product||""),norm(x.description||x.station||"")
    ]);
  }
  function dedupeRecords(records,semanticFineDedup=false,preserveDistinctIds=false,isFuel=false){
    const out=[],seen=new Set();
    for(const x of Array.isArray(records)?records:[]){
      // Trips are separate work entries even when all visible fields match.
      // Fuel rows, unlike trips, represent a single refill and must not be
      // counted twice when local and cloud copies differ only in formatting.
      const k=preserveDistinctIds
        ? (x&&x.id!=null?"trip-id:"+String(x.id):"trip-without-id:"+out.length)
        : ((isFuel||x&&x.type==="fuel")?"fuel:"+fuelFingerprint(x)
          : semanticFineDedup&&x&&typeof x.amount!=="undefined"&&x.type
            ? "fine:"+fineFingerprint(x) : "record:"+canonicalRecord(x));
      if(!seen.has(k)){seen.add(k);out.push(x);}
    }
    return out;
  }
function dedupeVehicleSnapshots(records){
    const byNumber=new Map(),withoutNumber=[];
    for(const item of Array.isArray(records)?records:[]){
      const number=String(item?.number||"").trim();
      if(!number){withoutNumber.push(item);continue;}
      byNumber.set(number,item);
    }
    return [...byNumber.values(),...withoutNumber];
  }
    let cloudUpdatedAt="",busy=false,dirty=false,failed=false;
  function setCloudStatus(msg){
    $("cloudStatus").textContent=msg;
    $("saveState").textContent=msg;
  }
  async function readSnapshot(asOwner=ownerMode){
    const query=asOwner?cloud.from("fleet_app_data").select("data,updated_at").eq("user_id",SHARED_FLEET_ID):viewer.rpc("fleet_view_snapshot");
    const {data,error}=await query.single();
    if(error||!data?.updated_at||!Array.isArray(data.data?.vehicles)||!Array.isArray(data.data.trips))throw Error("Нет доступа к данным");
    return data;
  }
  function applySnapshot(row){
    db={...blank(),...row.data};
    for(const key of [...DATA_ARRAYS,"tripTotals"])if(!Array.isArray(db[key]))throw Error("Проверьте структуру данных");
    cloudUpdatedAt=row.updated_at;
    VEHICLES.splice(7);
    for(const v of db.vehicles)if(v.custom&&v.number&&!VEHICLES.includes(v.number))VEHICLES.push(v.number);
    if(!VEHICLES.includes(selectedVehicle))selectedVehicle=VEHICLES[0];
    for(const id of ["fuelVehicle","fineVehicle","manualFineVehicle","driverVehicle","repairVehicle","tripVehicle","maintenanceVehicle","unexpectedVehicle","leasingVehicle","vehicleCostVehicle","bulkDeleteVehicle","vehicleEarningsSelect","financeVehicleSelect"])options(id);
  }
  try{applySnapshot(await readSnapshot());}
  catch{el("gateTitle").textContent="Данные недоступны";status("Обновите страницу для повторного подключения. Запись отключена.");return;}
  function enableOwner(row){
    applySnapshot(row);
    ownerMode=true;
    cloud.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||session&&session.user.id!==ownerId)location.replace(location.pathname);
    });
    $("page-leasing").hidden=false;
    $("lockOwner").onclick=()=>{
      if(dirty||busy){toast("Сначала дождитесь сохранения данных.");return;}
      location.replace(location.pathname);
    };
    $("leaveOwner").onclick=async()=>{
      if((dirty||busy)&&!confirm("Есть несохранённые изменения. Выйти без сохранения?"))return;
      window.onbeforeunload=null;
      try{await cloud.auth.signOut({scope:"local"});}finally{location.replace(location.pathname);}
    };
    window.onbeforeunload=e=>{if(dirty||busy){e.preventDefault();e.returnValue="";}};
    filterHome.prepend(filter);
    filter.firstChild.textContent=filterTitle;
    document.querySelector('[data-page="vehicle-costs"]').innerHTML="<span>▣</span> Документы и амортизация";
    document.querySelector(".main .eyebrow").textContent="ПАНЕЛЬ УПРАВЛЕНИЯ";
    setLocks(false);
    document.documentElement.dataset.owner="1";
    for(const [page,label] of Object.entries({fleet:"Машины и выплаты",finance:"Расходы",gps:"Нормы топлива",trips:"Рейсы"})){
      const button=document.querySelector('[data-page="'+page+'"]');
      button.innerHTML="<span>+</span> "+label;
    }
    $("entryVehicle").onchange=()=>{selectedVehicle=$("entryVehicle").value;renderFleet();};
    navigate("fuel");
    renderAll();
    setCloudStatus("Вход выполнен");
  }
  const filter=$("fineVehicle").closest("label"),filterHome=filter.parentElement,filterTitle=filter.firstChild.textContent;
  {
    filter.firstChild.textContent="Машина";
    $("fineTable").closest(".panel").prepend(filter);
    $("page-fleet").querySelector("h2 + p").textContent="Нажмите на машину, чтобы раскрыть или свернуть её карточку.";
    $("page-fuel").querySelector("h2 + p").textContent="Заправки и расходы по группам техники.";
    $("page-trips").querySelector("h2 + p").textContent="История поездок и доходы по машинам.";
    document.querySelector('[data-page="vehicle-costs"]').innerHTML="<span>▣</span> Документы";
    document.querySelector(".main .eyebrow").textContent="ОБЗОР АВТОПАРКА";
  }
  function save(){
    if(!ownerMode)return;
    dirty=true;
    renderAll();
    if(!busy&&!failed)syncToCloud();
  }
  async function syncToCloud(){
    if(!ownerMode||busy||failed)return;
    busy=true;
    setCloudStatus("Сохраняем…");
    try{
      while(dirty){
        dirty=false;
        const updated_at=new Date(Math.max(Date.now(),Date.parse(cloudUpdatedAt)+1)).toISOString();
        const {data,error}=await cloud.from("fleet_app_data").update({data:structuredClone(db),updated_at})
          .eq("user_id",SHARED_FLEET_ID).eq("updated_at",cloudUpdatedAt).select("updated_at").single();
        if(error||!data?.updated_at)throw Error();
        cloudUpdatedAt=data.updated_at;
      }
      setCloudStatus("Сохранено в облаке");
    }catch{
      failed=dirty=true;
      setCloudStatus("Запись остановлена. Скачайте экспорт и обновите страницу.");
      alert("Не удалось сохранить данные. Возможны изменения в другой вкладке. Скачайте экспорт данных перед обновлением страницы.");
    }finally{busy=false;}
  }
  async function refreshCloudData(){
    if(ownerMode||refreshing||document.hidden)return;
    refreshing=true;
    try{
      const row=await readSnapshot();
      if(ownerMode)return;
      if(row.updated_at!==cloudUpdatedAt){applySnapshot(row);renderAll();}
      setCloudStatus("Только просмотр");
    }catch{if(!ownerMode)setCloudStatus("Не удалось обновить данные");}
    finally{refreshing=false;}
  }
  function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600);}
  function total(list,fn){return list.reduce((s,x)=>s+(Number(fn(x))||0),0);}
  function isDriverSalary(x){return String(x?.category||"").toLowerCase().includes("зарплат");}
  function financeExpenseRows(list){return (Array.isArray(list)?list:[]).filter(x=>x?.type==="expense"&&!isDriverSalary(x));}
  function vFuel(v){return db.fuel.filter(x=>x.vehicle===v);}
  function dumpTruck(v){return WHEEL_VEHICLES.includes(v)||db.vehicles.some(x=>x.number===v&&/самосвал/i.test(x.type||""));}
  function fuelGroupRows(){const g=$("fuelGroupFilter")?.value||"dump";return db.fuel.filter(x=>g==="all"||(g==="dump"?dumpTruck(x.vehicle):!dumpTruck(x.vehicle)));}
  function fleetFinanceRows(){return db.finance.filter(x=>VEHICLES.includes(x.vehicle));}
  function fleetRepairRows(){return db.repairs.filter(x=>VEHICLES.includes(x.vehicle));}
  function fleetLeasingRows(){return db.leasing.filter(x=>VEHICLES.includes(x.vehicle));}
  function fleetVehicleCostRows(){return db.vehicleCosts.filter(x=>VEHICLES.includes(x.vehicle));}
  const reportVehicles=()=>[...new Set([...VEHICLES,...db.trips.map(x=>x.vehicle).filter(Boolean)])];
  function fleetTripRevenueForMonth(m){return reportVehicles().reduce((n,v)=>n+tripRevenueForVehicleMonth(v,m),0);}
  function fleetTripRevenueForRange(r){return reportVehicles().reduce((n,v)=>n+tripRevenueForVehicleRange(v,r),0);}
  function fleetIncomeTotal(){return total(fleetFinanceRows().filter(x=>x.type==="income"),x=>x.amount)+tripRevenueTotal();}
  function vFines(v,type){return db.fines.filter(x=>x.vehicle===v&&(!type||x.type===type));}
  function vRepairs(v){return db.repairs.filter(x=>x.vehicle===v);}
  function vFinance(v,type){return db.finance.filter(x=>x.vehicle===v&&(!type||x.type===type));}
  // Driver entries mirror payments in finance. Count each ledger payment only once.
  let payroll=[];
  function paidSalaries(){
    return db.finance.filter(x=>x.type==="expense" && isDriverSalary(x) &&
      (x.salaryKind==="paid" || (!x.salaryKind && /фактическая выплата за \d{4}-\d{2}/i.test(x.description||""))));
  }
  function driverSalaryForVehicleMonth(v,month){
    return total(payroll.filter(x=>x.vehicle===v&&x.date.slice(0,7)===month),x=>x.amount);
  }
  function driverSalaryForVehicle(v){
    return total(payroll.filter(x=>x.vehicle===v),x=>x.amount);
  }
  function totalDriverSalary(){return VEHICLES.reduce((sum,v)=>sum+driverSalaryForVehicle(v),0);}
  function sumFuel(v){return total(vFuel(v),x=>x.amount);}
  function sumFine(v,type){return total(vFines(v,type),x=>x.amount);}
  function sumRepair(v){return total(vRepairs(v),x=>x.amount);}
  function sumFin(v,type){return total(vFinance(v,type),x=>x.amount);}
  const OVERHEAD_RATE=0.15;
  function isTripSummaryRow(x){const code=String(x?.objectCode||x?.object_code||"").trim().toUpperCase();return code==="ИТОГО";}
  function tripCityKey(city){const key=String(city||'').trim().toLowerCase();return ({'заинск':'zainsk','zainsk':'zainsk','альметьевск':'almetyevsk','almetyevsk':'almetyevsk','бугульма':'bugulma','bugulma':'bugulma','азнакаево':'aznakaevo','aznakaevo':'aznakaevo'})[key]||key;}
  // Keep the physical trips and mileage separate from the register accounting rows.
  let ledgerTrips=[];
  function registerEntries(x){
    if(x.inRegisterAlready || isTripSummaryRow(x))return [];
    const amount=Number(x.amount||0)+Number(x.registerDelta||0);
    if(!x.registerMonth)return [{...x,amount}];
    return [{...x,amount:x.octoberAmount},{...x,amount,date:x.registerMonth+"-15",mileage:0}];
  }
  function tripRevenueForVehicleMonth(vehicle,month){
    return total(ledgerTrips.filter(x=>!isTripSummaryRow(x)&&x.vehicle===vehicle&&String(x.date||'').slice(0,7)===String(month)),x=>x.amount);
  }
  function tripRevenueForMonth(month){
    return total(ledgerTrips.filter(x=>!isTripSummaryRow(x)&&String(x.date||'').slice(0,7)===String(month)),x=>x.amount);
  }
  function tripRevenueForVehicleRange(vehicle,r){
    return total(ledgerTrips.filter(x=>!isTripSummaryRow(x)&&x.vehicle===vehicle&&inReportRange(x,r)),x=>x.amount);
  }
  function tripRevenueForRange(r){
    return total(ledgerTrips.filter(x=>!isTripSummaryRow(x)&&inReportRange(x,r)),x=>x.amount);
  }
  function tripRevenueForVehicle(vehicle){return [...new Set([...ledgerTrips.map(x=>String(x.date||'').slice(0,7)),...(db.tripTotals||[]).map(x=>String(x.period))])].filter(month=>/^\d{4}-\d{2}$/.test(month)).reduce((sum,month)=>sum+tripRevenueForVehicleMonth(vehicle,month),0);}
  function tripRevenueTotal(){return total(ledgerTrips.filter(x=>!isTripSummaryRow(x)),x=>x.amount);}
  function revenueTotal(){return total(db.finance.filter(x=>x.type==='income'),x=>x.amount)+tripRevenueTotal();}
  function overheadTotal(){return revenueTotal()*OVERHEAD_RATE;}
  function sumLeasing(v){return total(db.leasing.filter(x=>x.vehicle===v),x=>x.amount);}
  function sumVehicleCosts(v){return total(db.vehicleCosts.filter(x=>x.vehicle===v),x=>x.amount);}
  function depreciationRate(v){return Math.max(0,Number(db.depreciationRates?.[v])||0);}
  function tripMileageForMonth(v,month){return total(db.trips.filter(x=>!isTripSummaryRow(x)&&x.vehicle===v&&String(x.date||"").slice(0,7)===month),x=>Math.max(0,Number(x.mileage)||0));}
  function depreciationForMonth(v,month){return tripMileageForMonth(v,month)*depreciationRate(v);}
  function depreciationForAll(v){return total(db.trips.filter(x=>!isTripSummaryRow(x)&&x.vehicle===v),x=>Math.max(0,Number(x.mileage)||0))*depreciationRate(v);}
  function totalDepreciationForMonth(month){return total(VEHICLES,v=>depreciationForMonth(v,month));}
  function totalDepreciationAll(){return total(VEHICLES,v=>depreciationForAll(v));}
  function vehicleCostsForMonth(month){return db.vehicleCosts.filter(x=>String(x.date||"").slice(0,7)===month);}
  function options(id){const el=$(id);if(!el||el.tagName!=="SELECT")return;const previous=el.value;el.innerHTML=VEHICLES.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");if(VEHICLES.includes(previous))el.value=previous;}
  function dateRu(d){if(!d)return "—";const x=new Date(d+"T00:00:00");return isNaN(x) ? esc(d) : x.toLocaleDateString("ru-RU");}
  function cardStat(label,value,note,icon){return `<div class="stat-card"><span class="stat-icon">${icon}</span><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></div>`;}
  function renderTransitcardStatus(){
    const root=$("transitcardStatus");if(!root)return;root.innerHTML='<div class="panel-head"><div><h3>TransitCard / ППР</h3><p>Автоматическая синхронизация отключена</p></div><span class="gps-updated">Отключено</span></div><p class="help">Новые данные ППР автоматически не загружаются. Ранее сохранённые записи не удалены.</p>';return;
    const meta=db.transitcard&&typeof db.transitcard==="object"?db.transitcard:null;
    if(!meta?.lastSyncAt){
      root.innerHTML='<div class="panel-head"><div><h3>TransitCard / ППР</h3><p>Автоматическая загрузка данных</p></div><span class="gps-updated">Нет подтверждённой синхронизации</span></div><p class="help">Пока нет сохранённого результата последней синхронизации. Данные вручную добавленного топлива сюда не засчитываются.</p>';
      return;
    }
    const importedFuel=db.fuel.filter(x=>String(x.id||"").startsWith("ppr-fuel-")).length;
    const importedFines=db.fines.filter(x=>String(x.id||"").startsWith("ppr-fine-")&&x.type==="fine").length;
    const importedCommissions=db.fines.filter(x=>String(x.id||"").startsWith("ppr-commission-")&&x.type==="commission").length;
    const stamp=new Date(meta.lastSyncAt);
    const when=isNaN(stamp)?"—":stamp.toLocaleString("ru-RU");
    root.innerHTML='<div class="panel-head"><div><h3>TransitCard / ППР</h3><p>Последняя успешная синхронизация: '+esc(when)+'</p></div><span class="gps-updated">Связь подтверждена</span></div>'+
      '<div class="stats-grid compact">'+
      cardStat("Транзакций получено",qty(meta.transactionsRead||0),"За период "+dateRu(meta.periodFrom)+" — "+dateRu(meta.periodTo),"↧")+
      cardStat("Штрафов получено",qty(meta.finesRead||0),importedFines+" привязано к машинам","₽")+
      cardStat("Штрафы загружены",qty(importedFines),"В записи автопарка","✓")+
      cardStat("Комиссии загружены",qty(importedCommissions),"В записи автопарка","₽")+
      '</div><p class="help">Заправки TransitCard: '+importedFuel+' записей в базе. Не привязано к машинам: транзакций '+qty(meta.skippedTransactionsWithoutVehicle||0)+', штрафов '+qty(meta.skippedFinesWithoutVehicle||0)+'.</p>';
  }
  let selectedDashboardGroup="Самосвалы";
  function dashboardVehicleGroups(){
    const groups=[
      ["Самосвалы",/самосвал/i],
      ["Краны и автокраны",/кран|клинцы|ивановец|галичанин/i],
      ["Бульдозеры",/бульдозер|zd160/i],
      ["Экскаваторы",/экскаватор/i],
      ["Погрузчики",/погрузчик/i],
      ["Тракторы",/трактор/i],
      ["Грейдеры",/грейдер/i]
    ];
    const result=new Map(groups.map(([label])=>[label,[]]));
    result.set("Другая техника",[]);
    for(const v of db.vehicles){
      const name=String(v.type||v.name||"");
      const match=groups.find(([,pattern])=>pattern.test(name));
      result.get(match?match[0]:"Другая техника").push(v.number);
    }
    return result;
  }
  function dashboardGroupTotals(vehicles,month){
    const set=new Set(vehicles),inMonth=x=>!month||String(x.date||"").slice(0,7)===month;
    const rows=(list)=>list.filter(x=>set.has(x.vehicle)&&inMonth(x));
    const income=total(rows(db.finance).filter(x=>x.type==="income"),x=>x.amount)+total(ledgerTrips.filter(x=>set.has(x.vehicle)&&inMonth(x)&&!isTripSummaryRow(x)),x=>x.amount);
    const salary=total(payroll.filter(x=>set.has(x.vehicle)&&inMonth(x)),x=>x.amount);
    const expenses=total(financeExpenseRows(rows(db.finance)),x=>x.amount)+salary+
      total(rows(db.fuel),x=>x.amount)+total(rows(db.fines),x=>x.amount)+
      total(rows(db.repairs),x=>x.amount)+total(rows(db.leasing),x=>x.amount)+
      total(rows(db.vehicleCosts),x=>x.amount)+
      (month?total(vehicles,v=>depreciationForMonth(v,month)):total(vehicles,v=>depreciationForAll(v)))+
      income*OVERHEAD_RATE;
    return {income,expenses,result:income-expenses};
  }
  function renderInsights(){
    const m=$("insightMonth"),previous=m.value;
    const dates=new Set([...db.trips,...db.finance,...db.fuel,...db.fines,...db.repairs,...db.leasing,...db.vehicleCosts,...payroll].map(x=>String(x.date||"").slice(0,7)).filter(x=>/^\d{4}-(0[1-9]|1[0-2])$/.test(x)));
    const months=[...dates].sort();
    const label=k=>new Date(k+"-01T12:00:00").toLocaleString("ru-RU",{month:"short",year:"numeric"}).replace(" г.","");
    m.innerHTML='<option value="">Всё время</option>'+months.slice().reverse().map(k=>'<option value="'+k+'">'+label(k)+'</option>').join("");
    m.value=dates.has(previous)?previous:"";
    const series=months.map(k=>{const a=dashboardGroupTotals(dashboardVehicleGroups().get(selectedDashboardGroup)||[],k);return [k,{income:a.income,expense:a.expenses}];});
    function draw(){
      const selected=m.value, r=series.find(([k])=>k===selected)?.[1];
      const groupMap=dashboardVehicleGroups();
      if(!groupMap.has(selectedDashboardGroup))selectedDashboardGroup="Самосвалы";
      const chosen=dashboardGroupTotals(groupMap.get(selectedDashboardGroup)||[],selected);
      const income=chosen.income;
      const sum=list=>total(list,x=>x.amount);
      const selectedVehicles=new Set(groupMap.get(selectedDashboardGroup)||[]);
      const selectedRows=list=>list.filter(x=>selectedVehicles.has(x.vehicle)&&(!selected||String(x.date||"").slice(0,7)===selected));
      const parts=[
        ["Лизинг",sum(selectedRows(db.leasing)),"#3466ef"],
        ["Зарплата",sum(payroll.filter(x=>selectedVehicles.has(x.vehicle)&&(!selected||String(x.date||"").slice(0,7)===selected))),"#19ae9b"],
        ["Топливо",sum(selectedRows(db.fuel)),"#f9a635"],
        ["Накладные",income*OVERHEAD_RATE,"#9172df"],
        ["Ремонт",sum(selectedRows(db.repairs)),"#ef7080"],
        ["Прочее",sum(financeExpenseRows(selectedRows(db.finance)))+sum(selectedRows(db.vehicleCosts))+sum(selectedRows(db.fines))+(selected?total([...selectedVehicles],v=>depreciationForMonth(v,selected)):total([...selectedVehicles],v=>depreciationForAll(v))),"#7993ad"]
      ].sort((a,b)=>b[1]-a[1]);
      const expenses=chosen.expenses,result=chosen.result;
      $("scopeLabel").textContent=selectedDashboardGroup+" · "+(selected?label(selected):"всё время");
      $("dashIncome").textContent=money(income);
      $("dashExpenses").textContent=money(expenses);
      $("dashProfit").textContent=money(result);
      const summary=$("dashboardStats")?.lastElementChild;if(summary){summary.querySelector(".stat-value").textContent=money(result);summary.querySelector(".stat-note").textContent=selectedDashboardGroup+" · "+(selected?label(selected):"всё время");}
      $("dashProfit").style.color=result<0?"#ffbb9a":"#86f3db";
      const short=n=>n>=1e6?(n/1e6).toLocaleString("ru-RU",{maximumFractionDigits:2})+" млн":money(n);
      const pct=n=>expenses?100*n/expenses:0;
      let offset=0;
      const arcs=parts.map(([name,value,color])=>{
        const arc='<circle cx="60" cy="60" r="49" pathLength="100" fill="none" stroke="'+color+'" stroke-width="15" stroke-dasharray="'+Math.max(0,pct(value)-.55)+' 100" stroke-dashoffset="'+(-offset)+'"><title>'+name+' · '+money(value)+'</title></circle>';
        offset+=pct(value);return arc;
      }).join("");
      const peak=Math.max(1,...series.flatMap(([,a])=>[a.income,a.expense]));
      const bars=series.map(([k,a])=>'<button type="button" class="pair" data-period="'+k+'" aria-pressed="'+(k===selected)+'" title="'+label(k)+' · Доходы '+money(a.income)+' · Расходы '+money(a.expense)+'"><span><i style="height:'+100*a.income/peak+'%"></i><i style="height:'+100*a.expense/peak+'%"></i></span>'+label(k).split(" ")[0]+(months[0].slice(0,4)!==months[months.length-1].slice(0,4)?" "+k.slice(2,4):"")+'</button>').join("");
      const ranking=[...selectedVehicles].map(v=>[v,(selected?tripRevenueForVehicleMonth(v,selected):tripRevenueForVehicle(v))+sum(vFinance(v,"income").filter(x=>!selected||x.date?.startsWith(selected)))]).filter(([v,n])=>n||WHEEL_VEHICLES.includes(v)).sort((a,b)=>b[1]-a[1]);
      const legend=parts.map(([title,n,color])=>'<div class="key"><i style="background:'+color+'"></i>'+title+'<strong>'+pct(n).toFixed(1).replace(".",",")+'%</strong></div>').join("");
      $("insights").innerHTML='<div class="visual-grid"><div class="panel"><h3>Доходы и расходы</h3><div class="plot-key"><i></i>Доходы <i></i>Расходы</div><div class="bar-plot">'+(bars||"Рейсов пока нет")+'</div><small>Выбери столбец для просмотра месяца</small></div>'+
      '<div class="panel"><h3>Структура расходов</h3><div class="parts"><div class="donut"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="49" fill="none" stroke="#edf2f8" stroke-width="15"/>'+arcs+'</svg><div><b>'+short(expenses)+'</b><small>Расходы, ₽</small></div></div><div>'+legend+'</div></div></div></div>'+
      '<div class="panel"><div class="panel-head"><h3>Доход по машинам</h3><button class="text-btn" data-goto="trips">Все рейсы →</button></div>'+ranking.map(([v,n])=>'<div class="rank"><b>'+esc(v)+'</b><span><i style="width:'+100*n/Math.max(1,ranking[0][1])+'%"></i></span><strong>'+money(n)+'</strong></div>').join("")+'</div>';
    }
    m.onchange=draw;
    $("insights").onclick=e=>{const b=e.target.closest("[data-period]");if(b){m.value=m.value===b.dataset.period?"":b.dataset.period;draw();}};
    draw();
  }
  function renderDashboard(){
    const fuel=total(db.fuel,x=>x.amount), fines=total(db.fines.filter(x=>x.type==="fine"),x=>x.amount), comm=total(db.fines.filter(x=>x.type==="commission"),x=>x.amount);
    const income=fleetIncomeTotal(), overhead=income*OVERHEAD_RATE, fleetFuel=total(db.fuel.filter(x=>VEHICLES.includes(x.vehicle)),x=>x.amount),fleetFines=total(db.fines.filter(x=>VEHICLES.includes(x.vehicle)),x=>x.amount), expenses=total(financeExpenseRows(fleetFinanceRows()),x=>x.amount)+totalDriverSalary()+fleetFuel+fleetFines+total(fleetRepairRows(),x=>x.amount)+total(fleetLeasingRows(),x=>x.amount)+total(fleetVehicleCostRows(),x=>x.amount)+totalDepreciationAll()+overhead;
    $("dashboardStats").innerHTML=[
      cardStat("Машин в автопарке",new Set(db.vehicles.map(v=>String(v?.number||"").trim()).filter(Boolean)).size,"Вся техника","▤"),
      cardStat("Топливо всей техники",money(fuel),"Самосвалы: "+money(total(db.fuel.filter(x=>dumpTruck(x.vehicle)),x=>x.amount))+" · Другая техника: "+money(total(db.fuel.filter(x=>!dumpTruck(x.vehicle)),x=>x.amount)),"⛽"),
      cardStat("Штрафы и комиссии",money(fines+comm),"Штрафы: "+money(fines)+" · комиссии: "+money(comm),"₽"),
      cardStat("Итог с лизингом",money(dashboardGroupTotals(dashboardVehicleGroups().get(selectedDashboardGroup)||[],$("insightMonth").value).result),esc(selectedDashboardGroup),"↗")
    ].join("");
    renderTransitcardStatus();
    const equipmentGroups=[
      {label:"Самосвалы",test:t=>/самосвал/i.test(t),icon:"🚛"},
      {label:"Краны и автокраны",test:t=>/кран|клинцы|ивановец|галичанин/i.test(t),icon:"🏗️"},
      {label:"Бульдозеры",test:t=>/бульдозер|zd160/i.test(t),icon:"🚜"},
      {label:"Экскаваторы",test:t=>/экскаватор/i.test(t),icon:"🦾"},
      {label:"Погрузчики",test:t=>!/экскаватор/i.test(t)&&/погрузчик/i.test(t),icon:"🏗️"},
      {label:"Тракторы",test:t=>/трактор/i.test(t),icon:"🚜"},
      {label:"Грейдеры",test:t=>/грейдер/i.test(t),icon:"🚧"}
    ];
    const pictograms=[
      "M3 9h23l-4 11H7z M26 13h7l5 7v5H4v-4h22z M9 26a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M28 26a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
      "M3 20h31v5H3z M6 20v-6h8v6 M12 14L34 3l1 2-20 12 M34 6v8q0 4-4 1 M7 26a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M25 26a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
      "M7 21h17a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8 M6 21V10h12l2 5h7v6 M8 10V6h9l1 4 M28 24h6 M33 16l2 12h4",
      "M5 22h15a3 3 0 0 1 0 6H5a3 3 0 0 1 0-6 M5 22V12h9l4 10 M17 18L25 5l9 15 M29 22l8-3v7h-5z"
    ];
    const mix=[];
    const categorized=new Set();
    const groupRows=equipmentGroups.map((g,i)=>{
      const count=db.vehicles.filter(x=>!categorized.has(x.number)&&g.test(String(x.type||x.name||""))).length;
      if(count)mix.push([g.label,count,i]);
      db.vehicles.filter(x=>g.test(String(x.type||x.name||""))).forEach(x=>categorized.add(x.number));
      return count?'<div class="mini-row"><div class="mini-left"><div class="truck-icon">'+g.icon+'</div><div><b>'+esc(g.label)+'</b><small>Категория техники</small></div></div><span class="amount">'+count+'</span></div>':'';
    }).filter(Boolean);
    const otherCount=db.vehicles.filter(x=>!categorized.has(x.number)).length;
    if(otherCount)groupRows.push('<div class="mini-row"><div class="mini-left"><div class="truck-icon">🚧</div><div><b>Другая техника</b><small>Не распознана категория</small></div></div><span class="amount">'+otherCount+'</span></div>');
    if(otherCount)mix.push(["Другая техника",otherCount,8]);
    $("fleetMix").innerHTML=mix.map(([name,count,i])=>'<button type="button" class="machine-badge" data-dashboard-group="'+esc(name)+'" aria-pressed="'+(selectedDashboardGroup===name)+'" title="Показать чистый итог: '+esc(name)+'"><svg viewBox="0 0 40 34" aria-hidden="true"><path d="'+(pictograms[i]||pictograms[2])+'"/></svg><div><b>'+count+'</b><small>'+esc(name)+'</small></div></button>').join("");
    $("fleetMix").onclick=e=>{
      const btn=e.target.closest("[data-dashboard-group]");
      if(!btn)return;
      selectedDashboardGroup=btn.dataset.dashboardGroup;
      renderDashboard();
      renderInsights();
    };
    $("dashboardFleet").innerHTML=groupRows.length?groupRows.join(""):'<div class="empty-state">Техника пока не добавлена.</div>';
    const recent=[...db.fuel.map(x=>({...x,label:"Топливо"})),...db.fines.map(x=>({...x,label:x.type==="fine"?"Штраф":"Комиссия"})),...db.finance.map(x=>({...x,label:x.type==="income"?"Доход":"Расход"})),...db.repairs.map(x=>({...x,label:"Ремонт"})),...db.leasing.map(x=>({...x,label:"Лизинг"})),...db.vehicleCosts.map(x=>({...x,label:x.category||"Расход по машине"}))].sort((a,b)=>(b.date||"").localeCompare(a.date||"")).slice(0,6);
    $("recentOperations").innerHTML=recent.length?recent.map(x=>`<div class="recent-item"><div><b>${esc(x.label)} · ${esc(x.vehicle)}</b><small>${dateRu(x.date)} · ${esc(x.description||x.category||x.title||"")}</small></div><span class="amount">${money(x.amount)}</span></div>`).join(""):'<div class="empty-state">Операций пока нет.</div>';
  }
  let expandedVehicle=null;
  function toggleVehicle(number){
    expandedVehicle=expandedVehicle===number?null:number;
    selectedVehicle=number;
    renderFleet();
    const card=Array.from($("vehicleGrid").querySelectorAll(".vehicle-card")).find(b=>b.dataset.vehicle===number);
    if(!card)return;
    card.focus({preventScroll:true});
    const box=card.getBoundingClientRect();
    if(box.top<0||box.bottom+(expandedVehicle?230:0)>window.innerHeight)
      card.scrollIntoView({block:expandedVehicle?"start":"nearest",behavior:"instant"});
  }
  function renderFleet(){
    const grid=$("vehicleGrid"),detail=$("vehicleDetail");
    if(detail.parentElement===grid)grid.after(detail);
    if(ownerMode||!VEHICLES.includes(expandedVehicle))expandedVehicle=null;
    detail.hidden=!ownerMode&&!expandedVehicle;
    if(ownerMode){options("entryVehicle");$("entryVehicle").value=selectedVehicle;}
    const v=expandedVehicle||selectedVehicle,vehicle=db.vehicles.find(x=>x.number===v)||{};
    const income=sumFin(v,"income")+tripRevenueForVehicle(v);
    const overhead=income*OVERHEAD_RATE;
    const financeExpenses=total(financeExpenseRows(vFinance(v)),x=>x.amount);
    const driverSalaryTotal=driverSalaryForVehicle(v);
    const depreciation=depreciationForAll(v);
    const categories=[
      ["Топливо",sumFuel(v)],["Штрафы",sumFine(v,"fine")],["Комиссии",sumFine(v,"commission")],
      ["Ремонты",sumRepair(v)],["Лизинг",sumLeasing(v)],["Документы и прочее",sumVehicleCosts(v)],
      ["Зарплата водителя",driverSalaryTotal],["Прочие финансовые расходы",financeExpenses],["Амортизация (оценка)",depreciation],["Накладные 15%",overhead]
    ];
    const expenseTotal=categories.reduce((a,x)=>a+x[1],0);
    const operations=[
      ...vFuel(v).map(x=>({...x,label:"Топливо",detail:(x.product||"ДТ")+(x.quantity!=null?" · "+qty(x.quantity)+" л":"")})),
      ...vFines(v).map(x=>({...x,label:x.type==="fine"?"Штраф":"Комиссия",detail:x.description||""})),
      ...vRepairs(v).map(x=>({...x,label:"Ремонт",detail:x.title||x.description||""})),
      ...db.leasing.filter(x=>x.vehicle===v).map(x=>({...x,label:"Лизинг",detail:x.description||"Лизинговый платёж"})),
      ...db.vehicleCosts.filter(x=>x.vehicle===v).map(x=>({...x,label:x.category||"Расход по машине",detail:x.description||""})),
      ...vFinance(v).filter(x=>!isDriverSalary(x)).map(x=>({...x,label:x.type==="income"?"Доход":"Расход",detail:[x.category,x.description].filter(Boolean).join(" · ")})),
      ...payroll.filter(x=>x.vehicle===v).map(x=>({...x,label:"Зарплата",detail:"Фактическая выплата"}))
    ].sort((a,b)=>(b.date||"").localeCompare(a.date||""));
    const opRows=operations.length?operations.slice(0,60).map(x=>'<div class="recent-item"><div><b>'+esc(x.label)+' · '+dateRu(x.date)+'</b><small>'+esc(x.detail||"—")+'</small></div><span class="amount">'+money(x.amount)+'</span></div>').join(""):'<p class="help">Операций по этой машине пока нет.</p>';
    $("vehicleGrid").innerHTML=VEHICLES.map(n=>{const vehicleItem=db.vehicles.find(x=>x.number===n)||{};return '<button class="vehicle-card '+(expandedVehicle===n?"selected":"")+'" aria-controls="vehicleDetail" aria-expanded="'+(expandedVehicle===n)+'" data-vehicle="'+esc(n)+'"><div class="truck-icon">🚛</div><strong>'+esc(vehicleItem.name||n)+'</strong><small>'+esc(n)+' · '+(esc(db.vehicles.find(x=>x.number===n)?.brand||"Техника")+' · '+esc(db.vehicles.find(x=>x.number===n)?.type||"Машина"))+'</small><div class="card-total">'+money(sumFuel(n)+sumFine(n)+sumRepair(n)+sumLeasing(n)+sumVehicleCosts(n)+total(financeExpenseRows(vFinance(n)),x=>x.amount)+driverSalaryForVehicle(n)+depreciationForAll(n)+((sumFin(n,"income")+tripRevenueForVehicle(n))*OVERHEAD_RATE))+'</div><small>Учтённые расходы</small></button>'}).join("");
    if(detail.hidden)return;
    if(expandedVehicle)grid.querySelector('[aria-expanded="true"]').after(detail);
    $("vehicleDetail").innerHTML='<div class="vehicle-detail-head"><div><div class="eyebrow">КАРТОЧКА МАШИНЫ</div><h3>'+esc(vehicle.name||v)+' · '+esc(v)+' · '+esc(vehicle.brand||"HOWO")+'</h3></div><button type="button" class="btn btn-ghost" id="collapseVehicle">Свернуть ↑</button></div><div class="detail-metrics">'+
      categories.map(x=>'<div class="detail-metric"><small>'+x[0]+'</small><b>'+money(x[1])+'</b></div>').join("")+
      '<div class="detail-metric"><small>Всего расходов</small><b>'+money(expenseTotal)+'</b></div><div class="detail-metric"><small>Доходы</small><b>'+money(income)+'</b></div><div class="detail-metric"><small>Результат</small><b>'+money(income-expenseTotal)+'</b></div>'+
      '<div class="detail-metric"><small>Пробег по GPS</small><b>'+((vehicle.mileage>0)?qty(vehicle.mileage)+" км":"—")+'</b></div><div class="detail-metric"><small>Уровень топлива по GPS</small><b>'+(vehicle.fuelLevel!=null?qty(vehicle.fuelLevel)+(vehicle.fuelUnit==="%"?" %":vehicle.fuelUnit==="л"?" л":""):"—")+'</b></div><div class="detail-metric"><small>Расход по датчику</small><b>'+(vehicle.fuelConsumption!=null?qty(vehicle.fuelConsumption)+" "+(vehicle.fuelConsumptionUnit||"л"):"Нет данных")+'</b></div><div class="detail-metric"><small>Зажигание</small><b>'+(typeof vehicle.ignitionOn==="boolean"?(vehicle.ignitionOn?"Включено":"Выключено"):"Нет данных датчика")+'</b></div></div>'+
      '<div class="section-toolbar" style="margin:18px 0 0"><p>Загрузить отчёт именно для '+esc(v)+'</p><div><button class="btn btn-ghost" id="vehicleFuelGo">Загрузить топливо</button> <button class="btn btn-ghost" id="vehicleFineGo">Загрузить штрафы</button></div></div>';
    if(!ownerMode){$("collapseVehicle").onclick=()=>toggleVehicle(v);$("vehicleFuelGo").closest(".section-toolbar").remove();return;}
    $("vehicleFuelGo").onclick=()=>{navigate("fuel");$("fuelVehicle").value=v;};
    $("vehicleFineGo").onclick=()=>{navigate("fines");$("fineVehicle").value=v;};
    $("vehicleDetail").insertAdjacentHTML("beforeend",'<div class="panel manual-panel" style="margin-top:16px"><h3>Зарплата водителя · '+esc(v)+'</h3><div class="form-grid"><label>Дата выплаты<input type="date" id="fleetSalaryDate" value="'+todayISO()+'"></label><label>Сумма, ₽<input type="number" min="0.01" step="0.01" id="fleetSalaryAmount" placeholder="Введите сумму"></label><label>Водитель / комментарий<input id="fleetSalaryDriver" placeholder="ФИО водителя"></label></div><button class="btn btn-primary" id="fleetAddSalary">Записать выплату</button><p class="help">Указывайте только выплаченную сумму. Если вы внесли её в разделе «Водители», повторно добавлять не нужно.</p></div>');
    $("fleetAddSalary").onclick=()=>{const amount=parseNum($("fleetSalaryAmount").value);if(amount<=0){toast("Введите сумму зарплаты больше нуля.");return;}db.finance.push({id:crypto.randomUUID(),vehicle:v,type:"expense",category:"Зарплата водителя",salaryKind:"paid",amount,date:$("fleetSalaryDate").value||todayISO(),description:$("fleetSalaryDriver").value.trim()||"Выплата зарплаты водителю"});save();toast("Зарплата "+money(amount)+" учтена как расход.");};
  }

  function renderTripTotals(){
    const month=$("tripTotalsMonth");if(!month)return;
    if(!month.value)month.value=new Date().toISOString().slice(0,7);
    const ids={zainsk:"tripTotalZainsk",almetyevsk:"tripTotalAlmetyevsk",bugulma:"tripTotalBugulma",aznakaevo:"tripTotalAznakaevo"};
    const current=(db.tripTotals||[]).filter(x=>x.period===month.value);
    for(const [city,id] of Object.entries(ids)){const item=current.find(x=>x.city===city);$(id).value=item?Number(item.amount):"";}
    const periods=[...new Set([...(db.tripTotals||[]).map(x=>x.period),...(db.trips||[]).map(x=>String(x.date||"").slice(0,7)).filter(x=>/^\d{4}-\d{2}$/.test(x))])].sort().reverse();
    $("tripTotalsTable").innerHTML=periods.map(period=>{const items=db.tripTotals.filter(x=>x.period===period),v=Object.fromEntries(items.map(x=>[x.city,Number(x.amount)||0])),km=total(db.trips.filter(x=>String(x.date||"").slice(0,7)===period),x=>Math.max(0,Number(x.mileage)||0));return '<tr><td>'+esc(period)+'</td><td>'+money(v.zainsk||0)+'</td><td>'+money(v.almetyevsk||0)+'</td><td>'+money(v.bugulma||0)+'</td><td>'+money(v.aznakaevo||0)+'</td><td><b>'+money(v.all??total(items,x=>x.amount))+'</b></td><td>'+qty(km)+' км</td><td><button class="text-btn" data-delete-trip-total="'+esc(period)+'" type="button">Удалить</button></td></tr>';}).join("")||'<tr><td colspan="8">Итоги пока не внесены</td></tr>';
  }
  function renderTables(){
    $("fuelTable").innerHTML=fuelGroupRows().slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr><td>${dateRu(x.date)}</td><td>${esc(x.vehicle)}</td><td>${esc(x.product||"ДТ")}</td><td>${qty(x.quantity)} л</td><td>${money(x.amount)}</td><td>${esc(x.station||"—")}</td><td><button class="text-btn" data-delete-record="fuel" data-record-index="${db.fuel.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="7">Пока нет записей</td></tr>';
    const selectedFineVehicle=$("fineVehicle")?.value||VEHICLES[0]; const selectedFineRecords=db.fines.filter(x=>x.vehicle===selectedFineVehicle).slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")); $("fineTable").innerHTML=selectedFineRecords.map(x=>`<tr><td>${dateRu(x.date)}</td><td>${esc(x.vehicle)}</td><td><span class="fine-type ${x.type==="commission"?"commission":"fine"}">${x.type==="fine"?"Штраф":"Комиссия"}</span></td><td>${money(x.amount)}</td><td>${esc(x.description||"—")}</td><td><button class="text-btn" data-delete-record="fines" data-record-index="${db.fines.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="6">Для выбранной машины записей пока нет</td></tr>';
    $("financeTable").innerHTML=db.finance.filter(x=>!isDriverSalary(x)).slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr><td>${dateRu(x.date)}</td><td>${esc(x.vehicle)}</td><td>${x.type==="income"?"Доход":"Расход"}</td><td>${esc(x.category)}</td><td>${money(x.amount)}</td><td>${esc(x.description||"—")}</td><td><button class="text-btn" data-delete-record="finance" data-record-index="${db.finance.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="7">Пока нет операций</td></tr>';
    $("leasingTable").innerHTML=db.leasing.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>"<tr><td>"+dateRu(x.date)+"</td><td>"+esc(x.vehicle)+"</td><td>"+money(x.amount)+"</td><td>"+esc(x.description||"—")+"</td><td><button class=\"text-btn\" data-delete-record=\"leasing\" data-record-index=\""+db.leasing.indexOf(x)+"\">Удалить</button></td></tr>").join("")||"<tr><td colspan=\"5\">Лизинговых платежей пока нет</td></tr>";
    $("repairTable").innerHTML=db.repairs.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr><td>${dateRu(x.date)}</td><td>${esc(x.vehicle)}</td><td>${esc(x.title)}</td><td>${money(x.amount)}</td><td>${esc(x.description||"—")}</td><td><button class="text-btn" data-delete-record="repairs" data-record-index="${db.repairs.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="6">Пока нет ремонтов</td></tr>';
    const wheelRecords=db.repairs.filter(x=>x.category==="Колёса"||x.type==="wheel").slice().sort((a,b)=>(b.date||"").localeCompare(a.date||""));
    $("wheelsTable").innerHTML=wheelRecords.map(x=>`<tr><td>${dateRu(x.date)}</td><td>${esc(x.vehicle)}</td><td>${money(x.amount)}</td><td>${esc(x.description||x.title||"—")}</td><td><button class="text-btn" data-delete-record="repairs" data-record-index="${db.repairs.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="5">Расходов на колёса пока нет</td></tr>';
    renderWheelsAllocationPreview();
    $("driverNameList").innerHTML=[...new Set(db.drivers.map(x=>String(x.name||"").trim()).filter(Boolean))].map(n=>'<option value="'+esc(n)+'"></option>').join("");
    $("driverTable").innerHTML=db.drivers.map((x,i)=>'<tr><td>'+esc(x.name)+'</td><td>'+esc(x.vehicle)+'</td><td>'+esc(x.phone||"—")+'</td><td>'+esc(x.period||"—")+'</td><td>'+(Number(x.amount)>0?money(x.amount):"—")+'</td><td>'+esc(x.status)+'</td><td><button class="text-btn" data-delete-driver="'+i+'">Удалить</button></td></tr>').join("")||'<tr><td colspan="7">Водители ещё не добавлены</td></tr>';
    $("maintenanceTable").innerHTML=db.maintenancePlans.map((p,i)=>{const mileage=Number(db.vehicles.find(v=>v.number===p.vehicle)?.mileage)||0,due=Number(p.lastKm)+Number(p.intervalKm),left=due-mileage,state=mileage<=0?"Нет пробега":left<=0?"Просрочено":left<=500?"Скоро":"В норме";return '<tr><td>'+esc(p.vehicle)+'</td><td>'+esc(p.title)+'</td><td>'+qty(due)+'</td><td>'+ (mileage>0?qty(left):"—")+'</td><td>'+state+'</td><td><button class="text-btn" data-delete-maintenance="'+i+'">Удалить</button></td></tr>';}).join("")||'<tr><td colspan="6">График ТО ещё не задан</td></tr>';
    const tripDriver=$("tripDriver"),selectedTripDriver=tripDriver?.value||"";if(tripDriver){const names=[...new Set(db.drivers.map(d=>String(d.name||"").trim()).filter(Boolean))];tripDriver.innerHTML='<option value="">Не выбран</option>'+names.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join("");if(names.includes(selectedTripDriver))tripDriver.value=selectedTripDriver;}
    const repeat=db.trips.filter(x=>x.registerMonth);
    $("registerReview").textContent="Сумма реестров с НДС без М202ЕА. В двух реестрах встречается "+repeat.length+" рейс(ов). Обе суммы учтены, пробег учтён один раз. Для октябрьских рейсов в реестре 1–15 ноября дата начисления — 15 ноября. Ручные записи из прежней сверки не прибавлены повторно.";
    $("byTruck").innerHTML=reportVehicles().map(v=>{
      const list=db.trips.filter(x=>x.vehicle===v&&!isTripSummaryRow(x));
      return '<tr><td>'+esc(v)+(v==="М202ЕА"?" · отдельно":"")+'</td><td>'+list.length+'</td><td>'+money(tripRevenueForVehicle(v))+'</td><td>'+list.filter(x=>x.registerMonth).length+'</td></tr>';
    }).join("");
    $("tripTable").innerHTML=db.trips.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr data-trip-row="${esc(x.id)}"><td>${x.inRegisterAlready?"<b>Вне итога</b><br>":x.registerMonth?"<b>Два реестра</b><br>":""}${ownerMode?`<input type="date" aria-label="Изменить дату рейса" title="Изменить дату рейса" value="${esc(String(x.date||"").slice(0,10))}" data-edit-trip-date="${esc(x.id)}" style="min-width:132px;padding:6px;border:1px solid var(--border,#ccc);border-radius:6px">`:esc(dateRu(x.date))}</td><td><b>${esc(x.vehicle)}</b></td><td>${esc(x.driver||"—")}</td><td>${esc(x.from||"—")}</td><td>${x.quantityUnit==="hours"?qty(Number(x.hours)||0)+" ч":qty(Number(x.mileage)||0)}</td><td>${money(x.amount)}</td><td><button class="text-btn" data-delete-trip="${esc(x.id)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="7">Рейсов пока нет.</td></tr>';
    $("tripStats").innerHTML=[cardStat("Всего рейсов",db.trips.length,"Все внесённые поездки","⇄"),cardStat("КМ за все рейсы",qty(total(db.trips,x=>x.mileage))+" км","Общий пробег по внесённым рейсам","↗"),cardStat("Общий доход от рейсов",money(tripRevenueTotal()),"По итогам реестров с НДС","₽")].join("");
    const cityNames=["Альметьевск","Заинск","Бугульма","Азнакаево"];
    $("tripCityStats").innerHTML=cityNames.map(city=>cardStat(city,money(total(ledgerTrips.filter(x=>x.city===city),x=>x.amount)),db.trips.filter(x=>x.city===city).length+" записей из Excel","▦")).join("");
  }
  function currentMonth(){return new Date().toISOString().slice(0,7);}
  function monthFuelLiters(vehicle,month){return total(vFuel(vehicle).filter(x=>String(x.date||"").slice(0,7)===month),x=>x.quantity);}
  function renderFuelControl(){
    const monthInput=$("fuelControlMonth");
    if(!monthInput.value) monthInput.value=currentMonth();
    const month=monthInput.value;
    $("fuelControlTable").innerHTML=VEHICLES.map(v=>{
      const liters=monthFuelLiters(v,month), km=Number(db.monthlyMileage[month]?.[v]||0), norm=Number(db.fuelNorms[v]||0);
      const avg=km>0&&liters>0?liters/km*100:0;
      let status='<span class="fuel-status neutral">Нет данных</span>';
      if(km>0&&liters>0&&norm>0){const diff=(avg/norm-1)*100;status=diff>0.5?`<span class="fuel-status warning">Выше нормы на ${qty(diff)}%</span>`:`<span class="fuel-status good">В норме</span>`;}
      else if(km>0&&liters>0&&!norm)status='<span class="fuel-status neutral">Задайте норму</span>';
      else if(!liters)status='<span class="fuel-status neutral">Нет заправок</span>';
      return `<tr><td><b>${esc(v)}</b></td><td><input class="compact-input" type="number" min="0" step="0.1" placeholder="Например, 38" data-fuel-norm="${esc(v)}" value="${norm||""}"></td><td><input class="compact-input" type="number" min="0" step="1" placeholder="Пробег, км" data-month-mileage="${esc(v)}" value="${km||""}"></td><td>${qty(liters)} л</td><td>${avg?qty(avg)+" л / 100 км":"—"}</td><td>${status}</td><td><button class="btn btn-ghost btn-small" data-save-fuel-control="${esc(v)}">Сохранить</button></td></tr>`;
    }).join("");
  }
  function saveFuelControl(vehicle){
    const month=$("fuelControlMonth").value||currentMonth();
    const normInput=document.querySelector(`[data-fuel-norm="${vehicle}"]`);
    const kmInput=document.querySelector(`[data-month-mileage="${vehicle}"]`);
    const norm=Number(normInput?.value||0),km=Number(kmInput?.value||0);
    if(norm<0||km<0||!Number.isFinite(norm)||!Number.isFinite(km)){toast("Проверьте норму и пробег.");return;}
    if(norm>0)db.fuelNorms[vehicle]=norm;else delete db.fuelNorms[vehicle];
    if(!db.monthlyMileage[month])db.monthlyMileage[month]={};
    if(km>0)db.monthlyMileage[month][vehicle]=km;else delete db.monthlyMileage[month][vehicle];
    save();
    $("fuelControlMessage").textContent=`Сохранено: ${vehicle}, ${month}.`;
  }
  function renderVehicleCostsPage(){
    const monthInput=$("depreciationMonth");
    const month=monthInput?.value||currentMonth();
    if(monthInput&&!monthInput.value)monthInput.value=month;
    const costTable=$("vehicleCostTable");
    if(costTable)costTable.innerHTML=db.vehicleCosts.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr><td>${dateRu(x.date)}</td><td><b>${esc(x.vehicle)}</b></td><td>${esc(x.category)}</td><td>${money(x.amount)}</td><td>${x.validUntil?dateRu(x.validUntil):"—"}</td><td>${esc(x.description||"—")}</td><td><button class="text-btn" data-delete-record="vehicleCosts" data-record-index="${db.vehicleCosts.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="7">Пока нет записей</td></tr>';
    const depreciationTable=$("depreciationTable");
    if(depreciationTable)depreciationTable.innerHTML=VEHICLES.map(v=>{
      const rate=depreciationRate(v),km=tripMileageForMonth(v,month);
      return `<tr><td><b>${esc(v)}</b></td><td><input class="compact-input" type="number" min="0" step="0.01" data-depreciation-rate="${esc(v)}" value="${rate||""}" placeholder="₽ за 1 км"></td><td>${qty(km)} км (из рейсов)</td><td>${money(rate*km)}</td><td><button class="btn btn-ghost btn-small" data-save-depreciation="${esc(v)}">Сохранить ставку</button></td></tr>`;
    }).join("");
  }
  function saveDepreciation(vehicle){
    const month=$("depreciationMonth").value||currentMonth();
    const rateInput=document.querySelector(`[data-depreciation-rate="${vehicle}"]`);
    const rate=Number(rateInput?.value||0),km=tripMileageForMonth(vehicle,month);
    if(!Number.isFinite(rate)||rate<0){toast("Ставка не может быть отрицательной.");return;}
    if(rate>0)db.depreciationRates[vehicle]=rate;else delete db.depreciationRates[vehicle];
    save();
    $("depreciationMessage").textContent=`Ставка сохранена: ${vehicle}. Пробег из рейсов за ${month}: ${qty(km)} км. Амортизация: ${money(rate*km)}.`;
  }
  function renderSummaries(){
    const selectedFuelVehicle=$("fuelVehicle")?.value||VEHICLES[0], selectedFineVehicle=$("fineVehicle")?.value||VEHICLES[0];
    const vehicleFuel=fuelGroupRows(), vehicleFines=db.fines.filter(x=>x.vehicle===selectedFineVehicle), vehicleFineOnly=vehicleFines.filter(x=>x.type==="fine"), vehicleCommissions=vehicleFines.filter(x=>x.type==="commission");
    const liters=total(vehicleFuel,x=>x.quantity),fuel=total(vehicleFuel,x=>x.amount);
    const fines=total(vehicleFineOnly,x=>x.amount),comm=total(vehicleCommissions,x=>x.amount);
    const localDate=new Date(),today=localDate.getFullYear()+"-"+String(localDate.getMonth()+1).padStart(2,"0")+"-"+String(localDate.getDate()).padStart(2,"0");
    const todayFuel=fuelGroupRows().filter(x=>String(x.date||"").slice(0,10)===today);
    const todayFuelTotal=total(todayFuel,x=>x.amount);
    const fuelGroupLabel=($("fuelGroupFilter")?.value||"dump")==="dump"?"Самосвалы":($("fuelGroupFilter")?.value==="other"?"Другая техника":"Вся техника");
    $("fuelStats").innerHTML=[cardStat("Топливо · "+fuelGroupLabel,qty(liters)+" л","По выбранной группе","⛽"),cardStat("Сумма топлива",money(fuel),"С учётом скидок","₽"),cardStat("Сегодня",money(todayFuelTotal),todayFuel.length+" записей за "+localDate.toLocaleDateString("ru-RU"),"📅"),cardStat("Количество операций",vehicleFuel.length,"В выбранной группе","▤")].join("");
    $("fuelTodayDate").textContent=localDate.toLocaleDateString("ru-RU");
    const todayByVehicle=[...new Set(todayFuel.map(x=>x.vehicle))].sort();$("fuelTodayStats").innerHTML=[cardStat("Всего за сегодня",money(todayFuelTotal),todayFuel.length+" записей · "+fuelGroupLabel,"₽"),...todayByVehicle.map(v=>cardStat(esc(v),money(total(todayFuel.filter(x=>x.vehicle===v),x=>x.amount)),todayFuel.filter(x=>x.vehicle===v).length+" заправок","⛽"))].join("");const fg=$("fuelGroupFilter");if(fg&&!fg.dataset.bound){fg.dataset.bound="1";fg.addEventListener("change",()=>{renderSummaries();renderTables();});}
    $("fineStats").innerHTML=[cardStat("Штрафы · "+selectedFineVehicle,money(fines),vehicleFineOnly.length+" записей по машине","!"),cardStat("Комиссии · "+selectedFineVehicle,money(comm),vehicleCommissions.length+" записей по машине","₽"),cardStat("Всего записей",vehicleFines.length,"Штрафы "+vehicleFineOnly.length+" · комиссии "+vehicleCommissions.length,"▤")].join("");
    const income=revenueTotal();
    const expenses=total(financeExpenseRows(db.finance),x=>x.amount)+overheadTotal()+total(db.leasing,x=>x.amount)+total(db.fuel,x=>x.amount)+total(db.fines,x=>x.amount)+total(db.repairs,x=>x.amount)+total(db.vehicleCosts,x=>x.amount)+totalDepreciationAll();
    // Финансовые карточки выводятся отдельным безопасным рендерером ниже.
    renderFuelControl();
    renderVehicleCostsPage();
    $("reportTable").innerHTML=reportVehicles().map(v=>{
      const trips=db.trips.filter(x=>x.vehicle===v&&!isTripSummaryRow(x)),inc=sumFin(v,"income")+tripRevenueForVehicle(v);
      const exp=total(financeExpenseRows(vFinance(v)),x=>x.amount)+driverSalaryForVehicle(v),fuelCost=sumFuel(v),fine=sumFine(v,"fine"),commission=sumFine(v,"commission");
      const repair=sumRepair(v),leasing=sumLeasing(v),vehicleCosts=sumVehicleCosts(v),depreciation=depreciationForAll(v);
      const overhead=inc*OVERHEAD_RATE,allExp=exp+fuelCost+fine+commission+repair+leasing+vehicleCosts+depreciation+overhead;
      return `<tr><td><b>${esc(v)}</b></td><td>${qty(total(vFuel(v),x=>x.quantity))}</td><td>${money(fuelCost)}</td><td>${money(fine)}</td><td>${money(commission)}</td><td>${money(repair)}</td><td>${money(vehicleCosts)}</td><td>${money(leasing)}</td><td>${money(depreciation)}</td><td>${money(overhead)}</td><td>${money(inc)}</td><td>${money(allExp)}</td><td class="${inc-allExp>=0?"positive":"negative"}">${money(inc-allExp)}</td></tr>`;
    }).join("");
  }
  function renderFleetAlerts(){
    const alerts=[];
    for(const v of db.vehicles){
      if(v.status==="Нет связи GPS")alerts.push({title:v.number+" · нет связи GPS",detail:"Проверьте передачу данных терминала."});
    }
    for(const p of db.maintenancePlans){
      const mileage=Number(db.vehicles.find(v=>v.number===p.vehicle)?.mileage)||0;
      if(mileage>0){const left=Number(p.lastKm)+Number(p.intervalKm)-mileage;if(left<=500)alerts.push({title:p.vehicle+" · ТО: "+p.title,detail:left<=0?"Пробег обслуживания превышен на "+qty(-left)+" км.":"До обслуживания осталось "+qty(left)+" км."});}
    }
    for(const item of db.vehicleCosts){
      if(!item.validUntil)continue;
      const end=new Date(item.validUntil+"T00:00:00"),now=new Date(todayISO()+"T00:00:00");
      if(isNaN(end))continue;
      const days=Math.ceil((end-now)/86400000);
      if(days<0)alerts.push({title:item.vehicle+" · истёк срок: "+item.category,detail:"Срок действия закончился "+dateRu(item.validUntil)+"."});
      else if(days<=30)alerts.push({title:item.vehicle+" · скоро срок: "+item.category,detail:"Осталось дней: "+days+" · до "+dateRu(item.validUntil)+"."});
    }
    const el=$("fleetAlerts");if(el)el.innerHTML=alerts.length?alerts.map(a=>'<div class="recent-item"><div><b>'+esc(a.title)+'</b><small>'+esc(a.detail)+'</small></div></div>').join(""):'<div class="empty-state">Срочных уведомлений нет.</div>';
    const count=$("fleetAlertCount");if(count)count.textContent="Уведомлений: "+alerts.length;
  }

  function reportRange(){
    const mode=$("reportPeriodSelect")?.value||"all",today=todayISO();
    let from="0001-01-01",to="9999-12-31";
    if(mode==="year"){
      const raw=String($("reportYear")?.value||new Date().getFullYear());
      const year=Math.max(2000,Math.min(2100,Number(raw)||new Date().getFullYear()));
      from=String(year)+"-01-01";to=String(year)+"-12-31";
    }else if(mode==="month"){
      const raw=$("reportMonth")?.value||currentMonth();
      const m=/^\d{4}-\d{2}$/.test(raw)?raw:currentMonth();
      from=m+"-01";
      to=m+"-"+String(new Date(Number(m.slice(0,4)),Number(m.slice(5,7)),0).getDate()).padStart(2,"0");
    }else if(mode==="day"){
      from=to=$("reportDay")?.value||today;
    }else if(mode==="custom"){
      from=$("reportFrom")?.value||"0001-01-01";
      to=$("reportTo")?.value||today;
    }
    return {from,to,mode,invalid:from>to};
  }
  function inReportRange(x,r){
    const d=String(x.date||"").slice(0,10);
    return !r.invalid&&d.length===10&&d>=r.from&&d<=r.to;
  }
  function renderVehicleMonthlyEarnings(){
    const month=$("vehicleEarningsMonth")?.value||currentMonth(),vehicle=$("vehicleEarningsSelect")?.value||WHEEL_VEHICLES[0];
    const trips=db.trips.filter(x=>!isTripSummaryRow(x)&&x.vehicle===vehicle&&String(x.date||"").slice(0,7)===month);
    const tripIncome=tripRevenueForVehicleMonth(vehicle,month);
    const otherIncome=total(db.finance.filter(x=>x.vehicle===vehicle&&x.type==="income"&&String(x.date||"").slice(0,7)===month),x=>x.amount);
    const income=tripIncome+otherIncome,target=$("vehicleEarningsStats");if(!target)return;
    target.innerHTML=[cardStat("Заработок за месяц",money(income),esc(vehicle)+" · "+month,"₽"),cardStat("Доход по рейсам",money(tripIncome),trips.length+" записей о рейсах","↗"),cardStat("Прочие поступления",money(otherIncome),"Доходы из раздела «Финансы»","＋")].join("");
  }
  function driverSalaryForRange(vehicle,r){
    return total(payroll.filter(x=>x.vehicle===vehicle&&inReportRange(x,r)),x=>x.amount);
  }
  function renderReportRange(){
    const r=reportRange();
    for(const [id,show] of [["reportYearWrap",r.mode==="year"],["reportMonthWrap",r.mode==="month"],["reportDayWrap",r.mode==="day"],["reportFromWrap",r.mode==="custom"],["reportToWrap",r.mode==="custom"]]){
      const el=$(id);if(el)el.hidden=!show;
    }
    const body=$("reportTable");if(!body)return;
    if(r.invalid){
      $("netBars").innerHTML="";
      body.innerHTML='<tr><td colspan="15">Проверьте даты: начальная дата позже конечной.</td></tr>';
      const stats=$("reportStats");if(stats)stats.innerHTML=cardStat("Некорректный период","—","Исправьте даты","!");
      return;
    }
    const pick=a=>a.filter(x=>inReportRange(x,r));
    const trips=pick(db.trips).filter(x=>!isTripSummaryRow(x)),fuel=pick(db.fuel.filter(x=>VEHICLES.includes(x.vehicle))),fines=pick(db.fines.filter(x=>VEHICLES.includes(x.vehicle))),fin=pick(fleetFinanceRows()),repairs=pick(fleetRepairRows()),leasing=pick(fleetLeasingRows()),costs=pick(fleetVehicleCostRows());
    const income=total(fin.filter(x=>x.type==="income"),x=>x.amount)+fleetTripRevenueForRange(r);
    const fuelCost=total(fuel,x=>x.amount),fine=total(fines.filter(x=>x.type==="fine"),x=>x.amount),commission=total(fines.filter(x=>x.type==="commission"),x=>x.amount);
    const repair=total(repairs,x=>x.amount),lease=total(leasing,x=>x.amount),other=total(costs,x=>x.amount);
    const depreciation=total(trips,x=>Math.max(0,Number(x.mileage)||0)*depreciationRate(x.vehicle));
    const overhead=income*OVERHEAD_RATE,salary=total(VEHICLES,v=>driverSalaryForRange(v,r));
    const expenses=total(financeExpenseRows(fin),x=>x.amount)+fuelCost+fine+commission+salary+repair+lease+other+depreciation+overhead;
    const stats=$("reportStats");
    if(stats)stats.innerHTML=[
      cardStat("Доходы",money(income),"За выбранный период","↗"),
      cardStat("Расходы",money(expenses),"За выбранный период","₽"),
      cardStat("Результат с лизингом",money(income-expenses),"Все расходы, включая лизинговые платежи","✓"),
      cardStat("Результат без лизинга",money(income-(expenses-lease)),"Расходы без лизинговых платежей","↗"),
      cardStat("Топливо",money(fuelCost),qty(total(fuel,x=>x.quantity))+" л","⛽")
    ].join("");
    const nets=[];
    body.innerHTML=reportVehicles().map(v=>{
      const byVehicle=a=>a.filter(x=>x.vehicle===v);
      const vt=byVehicle(trips),vf=byVehicle(fuel),vfi=byVehicle(fines),vfin=byVehicle(fin),vr=byVehicle(repairs),vl=byVehicle(leasing),vc=byVehicle(costs);
      const inc=total(vfin.filter(x=>x.type==="income"),x=>x.amount)+tripRevenueForVehicleRange(v,r);
      const fc=total(vf,x=>x.amount),ff=total(vfi.filter(x=>x.type==="fine"),x=>x.amount),cm=total(vfi.filter(x=>x.type==="commission"),x=>x.amount);
      const rc=total(vr,x=>x.amount),lc=total(vl,x=>x.amount),oc=total(vc,x=>x.amount),dep=total(vt,x=>Math.max(0,Number(x.mileage)||0)*depreciationRate(v));
      const oh=inc*OVERHEAD_RATE,salary=driverSalaryForRange(v,r),ex=total(financeExpenseRows(vfin),x=>x.amount)+total(vf,x=>x.amount)+total(vfi,x=>x.amount)+salary+rc+lc+oc+dep+oh;
      if(inc||ex)nets.push([v,inc-ex]);
      return '<tr><td><b>'+esc(v)+'</b></td><td>'+qty(total(vf,x=>x.quantity))+'</td><td>'+money(fc)+'</td><td>'+money(ff)+'</td><td>'+money(cm)+'</td><td>'+money(rc)+'</td><td>'+money(oc)+'</td><td>'+money(lc)+'</td><td>'+money(dep)+'</td><td>'+money(oh)+'</td><td>'+money(salary)+'</td><td>'+money(total(financeExpenseRows(vfin),x=>x.amount))+'</td><td>'+money(inc)+'</td><td>'+money(ex)+'</td><td class="'+(inc-ex>=0?"positive":"negative")+'">'+money(inc-ex)+'</td></tr>';
    }).join("");
    const maximum=Math.max(1,...nets.map(([,n])=>Math.abs(n)));
    $("netBars").innerHTML=nets.sort((a,b)=>b[1]-a[1]).map(([v,n])=>'<div class="net-row '+(n<0?'minus':'plus')+'"><b>'+esc(v)+'</b><span><i style="width:'+Math.abs(n)*50/maximum+'%"></i></span><strong>'+(n>0?'+':'')+money(n)+'</strong></div>').join("")||'<p class="help">За этот период операций нет.</p>';
  }
  function renderDailyReport(){
    const date=$("dailyReportDate")?.value||todayISO();
    const trips=db.trips.filter(x=>!isTripSummaryRow(x)&&x.date===date),fuel=db.fuel.filter(x=>x.date===date&&VEHICLES.includes(x.vehicle)),fines=db.fines.filter(x=>x.date===date&&VEHICLES.includes(x.vehicle));
    const finance=db.finance.filter(x=>x.date===date&&VEHICLES.includes(x.vehicle)),repairs=db.repairs.filter(x=>x.date===date&&VEHICLES.includes(x.vehicle)),leasing=db.leasing.filter(x=>x.date===date&&VEHICLES.includes(x.vehicle));
    const vehicleCosts=db.vehicleCosts.filter(x=>x.date===date&&VEHICLES.includes(x.vehicle));
    const income=total(finance.filter(x=>x.type==="income"),x=>x.amount)+total(ledgerTrips.filter(x=>x.date===date),x=>x.amount);
    const dailyDepreciation=total(trips,x=>Math.max(0,Number(x.mileage)||0)*depreciationRate(x.vehicle));
    const expense=total(payroll.filter(x=>x.date===date),x=>x.amount)+total(financeExpenseRows(finance),x=>x.amount)+total(fuel,x=>x.amount)+total(fines,x=>x.amount)+total(repairs,x=>x.amount)+total(leasing,x=>x.amount)+total(vehicleCosts,x=>x.amount)+dailyDepreciation+income*OVERHEAD_RATE;
    const stats=$("dailyReportStats");
    if(stats)stats.innerHTML=bigFinanceCards(income,expense,"За "+dateRu(date))+[cardStat("Рейсы",trips.length,"За выбранный день","⇄"),cardStat("Пробег по рейсам",qty(total(trips,x=>x.mileage))+" км","Внесённый пробег","↗"),cardStat("Топливо",money(total(fuel,x=>x.amount)),qty(total(fuel,x=>x.quantity))+" л","⛽")].join("");
    const details=$("dailyReportDetails");
    if(details)details.innerHTML='<div class="recent-item"><div><b>Операции за '+dateRu(date)+'</b><small>Штрафы и комиссии: '+fines.length+' · ремонты: '+repairs.length+' · страховки/тахограф/прочее: '+vehicleCosts.length+' · амортизация по пробегу рейсов: '+money(dailyDepreciation)+'</small></div></div>';
  }
  function bigFinanceCards(income,expense,note){return '<div class="finance-big-grid"><div class="finance-big-card"><span>Доход</span><strong>'+money(income)+'</strong><small>'+note+'</small></div><div class="finance-big-card"><span>Расход</span><strong>'+money(expense)+'</strong><small>Все учтённые затраты и расчётная амортизация</small></div><div class="finance-big-card profit"><span>Чистая прибыль</span><strong>'+money(income-expense)+'</strong><small>Доход минус расход</small></div></div>';}
  function reportPeriod(month){
    const leasing=db.leasing.filter(x=>VEHICLES.includes(x.vehicle)&&String(x.date||"").slice(0,7)===month),trips=db.trips.filter(x=>!isTripSummaryRow(x)&&String(x.date||"").slice(0,7)===month);
    const fuel=db.fuel.filter(x=>String(x.date||"").slice(0,7)===month&&VEHICLES.includes(x.vehicle)),fines=db.fines.filter(x=>String(x.date||"").slice(0,7)===month&&VEHICLES.includes(x.vehicle));
    const finance=db.finance.filter(x=>VEHICLES.includes(x.vehicle)&&String(x.date||"").slice(0,7)===month&&!isDriverSalary(x)),repairs=db.repairs.filter(x=>VEHICLES.includes(x.vehicle)&&String(x.date||"").slice(0,7)===month),vehicleCosts=vehicleCostsForMonth(month).filter(x=>VEHICLES.includes(x.vehicle));
    const salary=VEHICLES.reduce((sum,v)=>sum+driverSalaryForVehicleMonth(v,month),0);
    const income=total(finance.filter(x=>x.type==="income"),x=>x.amount)+fleetTripRevenueForMonth(month),overhead=income*OVERHEAD_RATE,depreciation=totalDepreciationForMonth(month);
    const expense=total(financeExpenseRows(finance),x=>x.amount)+total(fuel,x=>x.amount)+total(fines,x=>x.amount)+salary+total(repairs,x=>x.amount)+total(leasing,x=>x.amount)+total(vehicleCosts,x=>x.amount)+depreciation+overhead;
    return {income,expense,salary,overhead,depreciation,leasing,trips,fuel,fines,finance,repairs,vehicleCosts};
  }
  function renderMonthlyReport(){
    const month=$("monthlyReportMonth")?.value||currentMonth(),r=reportPeriod(month),el=$("monthlyReportStats");if(!el)return;
    const profit=r.income-r.expense,leaseTotal=total(r.leasing,x=>x.amount),profitWithoutLease=profit+leaseTotal,fmt=money;
    el.innerHTML='<div class="monthly-kpis"><div class="monthly-kpi income"><span>ОБЩИЙ ДОХОД</span><strong>'+fmt(r.income)+'</strong><small>Поступления и оплаченные рейсы</small></div><div class="monthly-kpi expense"><span>ОБЩИЙ РАСХОД</span><strong>'+fmt(r.expense)+'</strong><small>Документы и расчётная амортизация включены</small></div><div class="monthly-kpi profit"><span>РЕЗУЛЬТАТ С ЛИЗИНГОМ</span><strong>'+fmt(profit)+'</strong><small>'+(profit>=0?'Положительный итог месяца':'Расходы выше доходов')+'</small></div><div class="monthly-kpi profit"><span>РЕЗУЛЬТАТ БЕЗ ЛИЗИНГА</span><strong>'+fmt(profitWithoutLease)+'</strong><small>Лизинговые платежи исключены</small></div></div>';
    const cats=[{name:"Топливо",v:total(r.fuel,x=>x.amount)},{name:"Штрафы и комиссии",v:total(r.fines,x=>x.amount)},{name:"Ремонт",v:total(r.repairs,x=>x.amount)},{name:"Лизинг",v:total(r.leasing,x=>x.amount)},{name:"Страховка, тахограф и документы",v:total(r.vehicleCosts,x=>x.amount)},{name:"Амортизация (оценка)",v:r.depreciation},{name:"Зарплата",v:r.salary},{name:"Накладные расходы 15%",v:r.overhead},{name:"Прочие расходы",v:total(financeExpenseRows(r.finance),x=>x.amount)}].filter(x=>x.v>0);
    const chart=$("monthlyExpenseChart");if(chart){const max=Math.max(1,...cats.map(x=>x.v));chart.innerHTML=cats.length?cats.map(x=>'<div class="expense-row"><div class="expense-label"><span>'+x.name+'</span><b>'+fmt(x.v)+'</b></div><div class="expense-track"><i style="width:'+Math.max(3,x.v/max*100)+'%"></i></div></div>').join(""):'<p class="monthly-empty">Расходов за выбранный месяц пока нет.</p>';}
    const body=$("monthlyVehicleRows");if(body)body.innerHTML=reportVehicles().map(n=>{
      const trips=r.trips.filter(x=>x.vehicle===n),fin=r.finance.filter(x=>x.vehicle===n),fuel=r.fuel.filter(x=>x.vehicle===n),fines=r.fines.filter(x=>x.vehicle===n),repairs=r.repairs.filter(x=>x.vehicle===n),costs=r.vehicleCosts.filter(x=>x.vehicle===n);
      const inc=total(fin.filter(x=>x.type==="income"),x=>x.amount)+tripRevenueForVehicleMonth(n,month);
      const exp=total(financeExpenseRows(fin),x=>x.amount)+total(fuel,x=>x.amount)+total(fines,x=>x.amount)+total(repairs,x=>x.amount)+total(costs,x=>x.amount)+total(r.leasing.filter(x=>x.vehicle===n),x=>x.amount)+driverSalaryForVehicleMonth(n,month)+depreciationForMonth(n,month)+inc*OVERHEAD_RATE;
      return '<tr><td><strong>'+esc(n)+'</strong></td><td>'+fmt(inc)+'</td><td>'+fmt(exp)+'</td><td class="'+(inc-exp>=0?"positive":"negative")+'">'+fmt(inc-exp)+'</td></tr>';
    }).join("");
  }
  function exportMonthlyReport(){
    const month=$("monthlyReportMonth")?.value||currentMonth(),r=reportPeriod(month),rows=[["Раздел","Машина","Описание","Количество","Сумма, ₽"]];
    for(const x of r.trips)rows.push(["Рейс",x.vehicle,(x.from||"")+" — "+(x.to||""),x.mileage,x.amount]);
    for(const x of r.fuel)rows.push(["Топливо",x.vehicle,x.product,x.quantity,x.amount]);
    for(const x of r.fines)rows.push([x.type==="fine"?"Штраф":"Комиссия",x.vehicle,x.description,"",x.amount]);
    for(const x of r.finance)rows.push([x.type==="income"?"Доход":"Расход",x.vehicle,x.category,"",x.amount]);
    for(const v of VEHICLES){const salary=driverSalaryForVehicleMonth(v,month);if(salary>0)rows.push(["Зарплата",v,"","",salary]);}
    for(const x of r.repairs)rows.push(["Ремонт",x.vehicle,x.title,"",x.amount]);
    for(const x of r.vehicleCosts)rows.push([x.category,x.vehicle,x.description,x.validUntil||"",x.amount]);
    for(const x of r.leasing)rows.push(["Лизинг",x.vehicle,x.description,"",x.amount]);
    for(const v of VEHICLES){const km=tripMileageForMonth(v,month),amount=depreciationForMonth(v,month);if(amount>0)rows.push(["Амортизация (оценка)",v,qty(km)+" км × "+money(depreciationRate(v))+"/км",km,amount]);}
    rows.push(["Накладные расходы 15%","Все машины","15% от доходов","",r.overhead]);downloadCSV("otchet-"+month+".csv",rows);
  }
  function exportDailyReport(){
    const date=$("dailyReportDate").value||todayISO(),rows=[["Раздел","Машина","Описание","Количество","Сумма, ₽"]];
    const trips=db.trips.filter(x=>x.date===date&&!isTripSummaryRow(x)),dayIncome=total(db.finance.filter(x=>x.date===date&&x.type==="income"),x=>x.amount)+total(ledgerTrips.filter(x=>x.date===date),x=>x.amount);
    for(const x of trips)rows.push(["Рейс",x.vehicle,(x.from||"")+" — "+(x.to||""),x.mileage,x.amount]);
    for(const x of db.fuel.filter(x=>x.date===date&&VEHICLES.includes(x.vehicle)))rows.push(["Топливо",x.vehicle,x.product,x.quantity,x.amount]);
    for(const x of db.fines.filter(x=>x.date===date&&VEHICLES.includes(x.vehicle)))rows.push([x.type==="fine"?"Штраф":"Комиссия",x.vehicle,x.description,"",x.amount]);
    for(const x of payroll.filter(x=>x.date===date))rows.push(["Зарплата",x.vehicle,"Фактическая выплата","",x.amount]);
    for(const x of db.finance.filter(x=>x.date===date&&!isDriverSalary(x)))rows.push([x.type==="income"?"Доход":"Расход",x.vehicle,x.category,"",x.amount]);
    for(const x of db.repairs.filter(x=>x.date===date))rows.push(["Ремонт",x.vehicle,x.title,"",x.amount]);
    for(const x of db.leasing.filter(x=>x.date===date))rows.push(["Лизинг",x.vehicle,x.description,"",x.amount]);
    for(const x of db.vehicleCosts.filter(x=>x.date===date))rows.push([x.category,x.vehicle,x.description||"",x.validUntil||"",x.amount]);
    for(const v of VEHICLES){const km=total(trips.filter(x=>x.vehicle===v),x=>Math.max(0,Number(x.mileage)||0)),amount=km*depreciationRate(v);if(amount>0)rows.push(["Амортизация (оценка)",v,qty(km)+" км × "+money(depreciationRate(v))+"/км",km,amount]);}
    rows.push(["Накладные расходы 15%","Все машины","15% от доходов за день","",dayIncome*OVERHEAD_RATE]);downloadCSV("otchet-"+date+".csv",rows);
  }
  function renderFinanceBreakdownUnsafe(){
    const cats=["Топливо","Штрафы и комиссии","Финансовые расходы","Зарплата (выплачено)","Ремонты","Лизинг","Документы и прочее","Амортизация (расчёт)","Накладные 15%"];
    const vals={"Топливо":total(db.fuel.filter(x=>VEHICLES.includes(x.vehicle)),x=>x.amount),"Штрафы и комиссии":total(db.fines.filter(x=>VEHICLES.includes(x.vehicle)),x=>x.amount),"Финансовые расходы":total(financeExpenseRows(fleetFinanceRows()),x=>x.amount),"Зарплата (выплачено)":totalDriverSalary(),"Ремонты":total(fleetRepairRows(),x=>x.amount),"Лизинг":total(fleetLeasingRows(),x=>x.amount),"Документы и прочее":total(fleetVehicleCostRows(),x=>x.amount),"Амортизация (расчёт)":totalDepreciationAll(),"Накладные 15%":fleetIncomeTotal()*OVERHEAD_RATE};
    const totalExpenses=Object.values(vals).reduce((a,b)=>a+b,0);
    $("financeBreakdownCategories").innerHTML=cats.map(c=>'<tr><td>'+esc(c)+'</td><td><b>'+money(vals[c]||0)+'</b></td></tr>').join("")+'<tr><th>ИТОГО РАСХОДЫ</th><th>'+money(totalExpenses)+'</th></tr><tr><th>ФИНАНСОВЫЙ РЕЗУЛЬТАТ</th><th>'+money(fleetIncomeTotal()-totalExpenses)+'</th></tr><tr><th>РЕЗУЛЬТАТ БЕЗ ЛИЗИНГА</th><th>'+money(fleetIncomeTotal()-totalExpenses+(vals["Лизинг"]||0))+'</th></tr>';
    const calc=v=>{const fuel=sumFuel(v),fines=sumFine(v),fin=total(financeExpenseRows(vFinance(v)),x=>x.amount),salary=driverSalaryForVehicle(v),rep=sumRepair(v),lease=sumLeasing(v),cost=sumVehicleCosts(v),dep=depreciationForAll(v),inc=sumFin(v,"income")+tripRevenueForVehicle(v),oh=inc*OVERHEAD_RATE;return {fuel,fines,fin,salary,rep,lease,cost,dep,oh,inc,exp:fuel+fines+fin+salary+rep+lease+cost+dep+oh,expWithoutLease:fuel+fines+fin+salary+rep+cost+dep+oh};};
    $("financeBreakdownVehicles").innerHTML=reportVehicles().map(v=>{const x=calc(v),result=x.inc-x.exp,resultNoLease=x.inc-x.expWithoutLease;return '<tr><td><b>'+esc(v)+'</b></td><td>'+money(x.fuel)+'</td><td>'+money(x.fines)+'</td><td>'+money(x.fin)+'</td><td>'+money(x.salary)+'</td><td>'+money(x.rep)+'</td><td>'+money(x.lease)+'</td><td>'+money(x.cost)+'</td><td>'+money(x.dep)+'</td><td>'+money(x.oh)+'</td><td><b>'+money(x.exp)+'</b></td><td class="'+(result>=0?"positive":"negative")+'">'+money(result)+'</td><td class="'+(resultNoLease>=0?"positive":"negative")+'">'+money(resultNoLease)+'</td></tr>';}).join("");
    const picker=$("financeVehicleSelect");
    const renderVehicleDetail=()=>{
      const v=picker?.value||VEHICLES[0],x=calc(v),result=x.inc-x.exp,resultNoLease=x.inc-x.expWithoutLease;
      const panel=$("financeVehicleResult");
      if(panel)panel.innerHTML='<div class="finance-big-card"><span>МАШИНА '+esc(v)+'</span><strong>'+money(result)+'</strong><small>Результат с лизингом</small></div><div class="finance-big-card '+(resultNoLease>=0?"profit":"loss")+'"><span>БЕЗ ЛИЗИНГА</span><strong>'+money(resultNoLease)+'</strong><small>'+(resultNoLease>=0?'Прибыль':'Убыток')+'</small></div><div class="finance-mini-grid"><div><span>Доходы</span><b>'+money(x.inc)+'</b></div><div><span>Расходы с лизингом</span><b>'+money(x.exp)+'</b></div></div>';
      const cats=[["Доходы",x.inc],["Топливо",x.fuel],["Штрафы и комиссии",x.fines],["Финансовые расходы",x.fin],["Зарплата (выплачено)",x.salary],["Ремонты",x.rep],["Лизинг",x.lease],["Документы и прочее",x.cost],["Амортизация",x.dep],["Накладные 15%",x.oh],["Финансовый результат без лизинга",resultNoLease]];
      const body=$("financeVehicleCategories");
      if(body)body.innerHTML=cats.map(([name,value])=>'<tr><td>'+name+'</td><td><b>'+money(value)+'</b></td></tr>').join("")+'<tr><th>Чистый результат</th><th class="'+(result>=0?'positive':'negative')+'">'+money(result)+'</th></tr>';
    };
    if(picker)picker.onchange=renderVehicleDetail;
    renderVehicleDetail();
    const vehicleResults=reportVehicles().map(v=>({vehicle:v,...calc(v),result:calc(v).inc-calc(v).exp}));
    const profitRows=vehicleResults.filter(x=>x.result>0).sort((a,b)=>b.result-a.result);
    const lossRows=vehicleResults.filter(x=>x.result<0).sort((a,b)=>a.result-b.result);
    const summaryRow=x=>'<tr><td><b>'+esc(x.vehicle)+'</b></td><td>'+money(x.inc)+'</td><td>'+money(x.exp)+'</td><td class="' +(x.result>=0?"positive":"negative")+'"><b>'+money(x.result)+'</b></td></tr>';
    $("financeProfitVehicles").innerHTML=profitRows.map(summaryRow).join("")||'<tr><td colspan="4">Пока нет машин с положительным результатом.</td></tr>';
    $("financeLossVehicles").innerHTML=lossRows.map(summaryRow).join("")||'<tr><td colspan="4">Убыточных машин нет.</td></tr>';
    const rows=[];
    for(const x of db.fuel.filter(x=>VEHICLES.includes(x.vehicle)))rows.push([x.date,x.vehicle,"Топливо",(x.product||"ДТ")+" · "+(x.station||""),x.amount]);
    for(const x of db.fines.filter(x=>VEHICLES.includes(x.vehicle)))rows.push([x.date,x.vehicle,x.type==="fine"?"Штраф":"Комиссия",x.description||"",x.amount]);
    for(const x of payroll)rows.push([x.date,x.vehicle,"Зарплата","Фактическая выплата",x.amount]);
    for(const x of financeExpenseRows(fleetFinanceRows()))rows.push([x.date,x.vehicle,"Финансы",x.category+" · "+(x.description||""),x.amount]);
    for(const x of fleetRepairRows())rows.push([x.date,x.vehicle,"Ремонт",(x.title||"")+" · "+(x.description||""),x.amount]);
    for(const x of fleetLeasingRows())rows.push([x.date,x.vehicle,"Лизинг",x.description||"Платёж",x.amount]);
    for(const x of fleetVehicleCostRows())rows.push([x.date,x.vehicle,"Документы/прочее",(x.category||"")+" · "+(x.description||""),x.amount]);
    for(const v of VEHICLES){for(const x of db.trips.filter(x=>x.vehicle===v&&!isTripSummaryRow(x)&&Number(x.mileage)>0)){const a=Number(x.mileage)*depreciationRate(v);if(a>0)rows.push([x.date,v,"Амортизация (расчёт)",qty(x.mileage)+" км × "+money(depreciationRate(v))+"/км",a]);}const inc=sumFin(v,"income")+tripRevenueForVehicle(v),oh=inc*OVERHEAD_RATE;if(oh>0)rows.push(["—",v,"Накладные (расчёт)","15% от доходов машины",oh]);}
    rows.sort((a,b)=>String(b[0]).localeCompare(String(a[0])));
    $("financeBreakdownOperations").innerHTML=rows.map(x=>'<tr><td>'+dateRu(x[0])+'</td><td>'+esc(x[1])+'</td><td>'+esc(x[2])+'</td><td>'+esc(x[3])+'</td><td>'+money(x[4])+'</td></tr>').join("")||'<tr><td colspan="5">Расходных записей пока нет</td></tr>';
    $("financeBreakdownExport").onclick=()=>downloadCSV("finance-breakdown.csv",[["Дата","Машина","Раздел","Статья/описание","Сумма"],...rows]);
  }
  function renderFinanceStats(){
    const income=fleetIncomeTotal();
    const leasing=total(fleetLeasingRows(),x=>x.amount);
    const salary=totalDriverSalary();
    const expenses=total(financeExpenseRows(fleetFinanceRows()),x=>x.amount)+total(db.fuel.filter(x=>VEHICLES.includes(x.vehicle)),x=>x.amount)+total(db.fines.filter(x=>VEHICLES.includes(x.vehicle)),x=>x.amount)+salary+income*OVERHEAD_RATE+leasing+total(fleetRepairRows(),x=>x.amount)+total(fleetVehicleCostRows(),x=>x.amount)+totalDepreciationAll();
    const result=income-expenses,resultWithoutLeasing=result+leasing;
    const headline=$("financeHeadline");
    if(headline)headline.innerHTML='<div class="finance-big-card"><span>ДОХОДЫ АВТОПАРКА</span><strong>'+money(income)+'</strong><small>По данным рейсов и поступлений</small></div><div class="finance-big-card"><span>РАСХОДЫ АВТОПАРКА</span><strong>'+money(expenses)+'</strong><small>Финансовые расходы, ремонты, лизинг и прочие затраты</small></div><div class="finance-big-card '+(result>=0?"profit":"loss")+'"><span>ПРИБЫЛЬ / УБЫТОК АВТОПАРКА</span><strong>'+money(result)+'</strong><small>С учётом лизинга</small></div><div class="finance-big-card '+(resultWithoutLeasing>=0?"profit":"loss")+'"><span>ФИНАНСОВЫЙ РЕЗУЛЬТАТ БЕЗ ЛИЗИНГА</span><strong>'+money(resultWithoutLeasing)+'</strong><small>Доходы минус расходы, кроме лизинга</small></div>';
    const el=$("financeStats");
    if(el)el.innerHTML=[cardStat("Рейсы",db.trips.length,"Учтено рейсов","⇄"),cardStat("Финансовые операции",db.finance.filter(x=>!isDriverSalary(x)).length,"Поступления и расходы","▤"),cardStat("Амортизация",money(totalDepreciationAll()),"Расчёт по пробегу","↘")].join("");
    const status=$("financeRenderStatus");
    if(status)status.textContent="Финансовая сводка по рейсам и операциям. Топливо и расходы другой техники сюда не входят.";
  }
  function renderFinanceBreakdown(){
    const status=$("financeRenderStatus");
    try{
      renderFinanceBreakdownUnsafe();
      if(status)status.textContent="Финансы обновлены · операции, расходы и результат по машинам рассчитаны.";
    }catch(e){
      const message="Не удалось построить детализацию финансов: "+(e?.message||String(e));
      if(status)status.textContent=message;
      for(const id of ["financeBreakdownCategories","financeBreakdownVehicles","financeProfitVehicles","financeLossVehicles","financeBreakdownOperations"]){
        const el=$(id);if(el)el.innerHTML='<tr><td colspan="12">'+esc(message)+'</td></tr>';
      }
      window.console?.error?.(message,e);
    }
  }
  function safeRender(label,fn){
    try{fn();}catch(e){const status=$("cloudStatus");if(status)status.textContent="Ошибка раздела "+label+": "+(e?.message||String(e));window.console?.error?.("Render "+label,e);}
  }
  function renderAll(){
    ledgerTrips=db.trips.flatMap(registerEntries);
    payroll=paidSalaries();
    safeRender("главная",renderDashboard);
    if(!ownerMode)safeRender("аналитика",renderInsights);
    safeRender("автопарк",renderFleet);
    safeRender("таблицы",renderTables);
    safeRender("итоги рейсов",renderTripTotals);
    safeRender("сводки",renderSummaries);
    safeRender("финансы",renderFinanceStats);
    safeRender("детализация финансов",renderFinanceBreakdown);
    safeRender("уведомления",renderFleetAlerts);
    safeRender("месячный отчёт",renderMonthlyReport);
    safeRender("отчёт",renderReportRange);
    safeRender("заработок машины за месяц",renderVehicleMonthlyEarnings);
  }
  window.updateFleetMileageFromGps = function(records){
    if(ownerMode||!Array.isArray(records)||!records.length)return 0;
    let changed=0;
    for(const item of records){
      const number=String(item.vehicleNumber||"");
      if(!VEHICLES.includes(number))continue;
      const vehicle=db.vehicles.find(v=>v.number===number);
      if(!vehicle)continue;
      const km=item.mileageKm==null?null:Number(item.mileageKm);
      const fuel=item.fuelLevel==null?null:Number(item.fuelLevel);
      if(km!=null&&Number.isFinite(km)&&km>0){vehicle.mileage=km;vehicle.mileageUpdatedAt=new Date().toISOString();changed++;}
      if(fuel!=null&&Number.isFinite(fuel)&&fuel>=0){vehicle.fuelLevel=fuel;vehicle.fuelUnit=item.fuelUnit||"";vehicle.fuelUpdatedAt=new Date().toISOString();changed++;}
      if(item.fuelConsumption!=null&&Number.isFinite(Number(item.fuelConsumption))&&Number(item.fuelConsumption)>=0){vehicle.fuelConsumption=Number(item.fuelConsumption);vehicle.fuelConsumptionUnit=item.fuelConsumptionUnit||"";vehicle.fuelConsumptionUpdatedAt=new Date().toISOString();changed++;}
      if(typeof item.ignitionOn==="boolean"){vehicle.ignitionOn=item.ignitionOn;vehicle.ignitionUpdatedAt=new Date().toISOString();changed++;}
      if(item.available){
        const speed=item.speed==null?NaN:Number(item.speed);
        vehicle.status=Number.isFinite(speed)?(speed>3?"Движется":"Стоит"):"Нет данных о скорости";
        vehicle.gpsStatusUpdatedAt=new Date().toISOString();
        vehicle.gpsSpeed=Number.isFinite(speed)?speed:null;
        changed++;
      }else{
        vehicle.status="Нет связи GPS";
        vehicle.gpsStatusUpdatedAt=new Date().toISOString();
        changed++;
      }
    }
    if(changed&&!ownerMode){renderFleet();renderTables();renderFleetAlerts();}
    return changed;
  };
  function renderWheelsAllocationPreview(){
    const preview=$("wheelsAllocationPreview");if(!preview)return;
    const amount=parseNum($("wheelsTotalAmount")?.value),count=WHEEL_VEHICLES.length;
    if(amount<=0){preview.textContent="Введите сумму чека, чтобы увидеть распределение.";return;}
    const cents=Math.round(amount*100),base=Math.floor(cents/count),remainder=cents-base*count;
    preview.innerHTML='<b>Предварительное распределение · '+money(cents/100)+'</b><div class="wheels-allocation-grid">'+WHEEL_VEHICLES.map((vehicle,i)=>'<div><span>'+esc(vehicle)+'</span><b>'+money((base+(i<remainder?1:0))/100)+'</b></div>').join("")+'</div>';
  }
  function navigate(page){if(ownerMode&&["dashboard","reports"].includes(page))page="fuel";document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+page));document.querySelectorAll(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.page===page));const names={dashboard:"Главная",fleet:"Автопарк",fuel:"Топливо",fines:"Штрафы и комиссии",finance:"Финансы",leasing:"Лизинг","vehicle-costs":"Документы и амортизация",drivers:"Водители",repairs:"Ремонты",gps:"GPS-мониторинг",trips:"Рейсы",reports:"Отчёты"};if(ownerMode)Object.assign(names,{fleet:"Машины и выплаты",gps:"Нормы топлива",finance:"Расходы",repairs:"Ремонты и ТО"});
    $("pageTitle").textContent=names[page]||"Мой автопарк";$("sidebar").classList.remove("open");}
  $("navigation").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(b)navigate(b.dataset.page);});
  document.addEventListener("change",e=>{const input=e.target.closest("input[data-edit-trip-date]");if(!input)return;const id=String(input.dataset.editTripDate||""),date=String(input.value||"");if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){toast("Укажите корректную дату рейса.");return;}const trip=db.trips.find(x=>String(x.id)===id);if(!trip){toast("Рейс не найден. Обновите список.");return;}trip.date=date;save();toast("Дата рейса изменена на "+dateRu(date)+".");});
  document.addEventListener("click",e=>{const g=e.target.closest("[data-goto]");if(g)navigate(g.dataset.goto);const v=e.target.closest("[data-vehicle]");if(v&&!ownerMode&&v.closest("#vehicleGrid"))toggleVehicle(v.dataset.vehicle);if(!ownerMode)return;const m=e.target.closest("[data-delete-maintenance]");if(m){db.maintenancePlans.splice(Number(m.dataset.deleteMaintenance),1);save();}const d=e.target.closest("[data-delete-driver]");if(d){const removed=db.drivers[Number(d.dataset.deleteDriver)];if(removed){const v=db.vehicles.find(x=>x.number===removed.vehicle);if(v&&v.assignedDriver===removed.name)delete v.assignedDriver;}db.drivers.splice(Number(d.dataset.deleteDriver),1);save();}const rec=e.target.closest("[data-delete-record]");if(rec){const kind=rec.dataset.deleteRecord,index=Number(rec.dataset.recordIndex);if(["fuel","fines","finance","repairs","leasing","vehicleCosts"].includes(kind)&&Number.isInteger(index)&&index>=0&&index<db[kind].length){if(window.confirm("Удалить эту запись?")){db[kind].splice(index,1);save();toast("Запись удалена.");}}}const clearTrips=e.target.closest("#deleteAllTrips");if(clearTrips){const count=db.trips.length;if(!count){toast("Список рейсов уже пуст.");return;}if(window.confirm("Удалить все "+count+" рейсов? Сохранённые итоги по городам останутся без изменений. Отменить удаление будет нельзя.")){db.trips=[];save();toast("Удалены все рейсы: "+count+". Итоги по городам сохранены.");}}const t=e.target.closest("[data-delete-trip]");if(t){db.trips=db.trips.filter(x=>String(x.id)!==String(t.dataset.deleteTrip));save();}});
  document.addEventListener("click",e=>{const button=e.target.closest("button[data-delete-trip-total]");if(!button)return;e.preventDefault();e.stopImmediatePropagation();const period=button.dataset.deleteTripTotal;if(!period)return;if(!window.confirm("Удалить ручные итоги рейсов за "+period+"? Загруженные рейсы останутся без изменений."))return;const before=db.tripTotals.length;db.tripTotals=db.tripTotals.filter(x=>String(x.period)!==String(period));if(db.tripTotals.length===before){toast("За этот месяц нет сохранённых ручных итогов.");return;}save();toast("Итоги за "+period+" удалены. Загруженные рейсы сохранены.");},true);

  function bulkDeleteMatches(record, vehicle, period, dateValue){
    if(record.vehicle!==vehicle)return false;
    if(period==="all")return true;
    const date=String(record.date||"");
    return period==="day"?date===dateValue:date.slice(0,7)===dateValue;
  }
  function updateBulkDeletePeriod(){
    const period=$("bulkDeletePeriod").value;
    $("bulkDeleteMonthWrap").hidden=period!=="month";
    $("bulkDeleteDayWrap").hidden=period!=="day";
  }
  $("bulkDeletePeriod").addEventListener("change",updateBulkDeletePeriod);
  $("bulkDeleteRecords").addEventListener("click",()=>{
    const vehicle=$("bulkDeleteVehicle").value||selectedVehicle;
    const period=$("bulkDeletePeriod").value;
    const scope=$("bulkDeleteScope").value;
    const dateValue=period==="month"?$("bulkDeleteMonth").value:period==="day"?$("bulkDeleteDay").value:"";
    if(period!=="all"&&!dateValue){toast(period==="month"?"Выберите месяц.":"Выберите день.");return;}
    const allKinds=["fuel","fines","finance","repairs","trips","leasing","vehicleCosts"];
    const kinds=scope==="fuel"?["fuel"]:scope==="fine"||scope==="commission"?["fines"]:scope==="income"?["finance","trips"]:allKinds;
    const matches=(kind,x)=>bulkDeleteMatches(x,vehicle,period,dateValue)&&
      (scope!=="fine"||kind!=="fines"||x.type==="fine")&&
      (scope!=="commission"||kind!=="fines"||x.type==="commission")&&
      (scope!=="income"||(kind==="trips"||(kind==="finance"&&x.type==="income")));
    const counts={fuel:0,fine:0,commission:0,finance:0,repairs:0,trips:0,leasing:0,vehicleCosts:0};
    for(const kind of kinds){
      for(const x of db[kind]){
        if(!matches(kind,x))continue;
        if(kind==="fines")counts[x.type==="commission"?"commission":"fine"]++;
        else counts[kind]++;
      }
    }
    const totalCount=Object.values(counts).reduce((sum,n)=>sum+n,0);
    if(!totalCount){$("bulkDeleteMessage").textContent="За выбранный период записей для этой машины в выбранной категории нет.";return;}
    const periodLabel=period==="all"?"за всё время":period==="month"?"за "+dateValue:"за "+dateRu(dateValue);
    const labels={fuel:"Топливо",fine:"Штрафы",commission:"Комиссии",finance:scope==="income"?"Финансовые поступления":"Финансы",repairs:"Ремонты",trips:"Рейсы",leasing:"Лизинг",vehicleCosts:"Страховка, тахограф и прочие расходы"};
    const activeKeys=scope==="all"?Object.keys(counts):scope==="fuel"?["fuel"]:scope==="fine"?["fine"]:scope==="commission"?["commission"]:["trips","finance"];
    const breakdown=activeKeys.map(key=>labels[key]+": "+counts[key]).join("\n");
    if(!window.confirm("Удалить "+totalCount+" записей машины "+vehicle+" "+periodLabel+"?\n\n"+breakdown+"\n\nПосле синхронизации отменить удаление будет нельзя."))return;
    for(const kind of kinds)db[kind]=db[kind].filter(x=>!matches(kind,x));
    save();
    $("bulkDeleteMessage").textContent="Удалено записей: "+totalCount+" ("+breakdown.replace(/\n/g," · ")+").";
    toast("Выбранные записи машины удалены.");
  });

  $("menuToggle").onclick=()=>$("sidebar").classList.toggle("open");

  $("tripTotalsMonth").addEventListener("change",renderTripTotals);
  $("saveTripTotals").onclick=()=>{
    const period=$("tripTotalsMonth").value;
    if(!/^\d{4}-\d{2}$/.test(period)){toast("Выберите месяц.");return;}
    const entries=[["zainsk","tripTotalZainsk"],["almetyevsk","tripTotalAlmetyevsk"],["bugulma","tripTotalBugulma"],["aznakaevo","tripTotalAznakaevo"]];
    const values=[];
    for(const [city,id] of entries){const raw=$(id).value.trim();if(raw==="")continue;const amount=parseNum(raw);if(!Number.isFinite(amount)||amount<0){toast("Проверь суммы: отрицательные значения недопустимы.");return;}values.push({id:crypto.randomUUID(),period,city,amount});}
    db.tripTotals=(db.tripTotals||[]).filter(x=>x.period!==period||x.city==="all").concat(values);
    save();
    if(values.length){$("tripTotalsMessage").textContent="Сохранено. Контрольные суммы не меняют доход.";toast("Итоги рейсов сохранены.");}
    else{$("tripTotalsMessage").textContent="Городские итоги за "+period+" удалены. Импортированные рейсы снова учитываются по своим записям.";toast("Городские итоги удалены; импортированные рейсы сохранены.");}
  };
  $("addTrip").onclick=()=>{
    const fromDate=$("tripDate").value||todayISO(),toDate=$("tripDateTo").value||fromDate,vehicle=$("tripVehicle").value,driver=$("tripDriver").value,place=$("tripFrom").value.trim(),unit=$("tripQuantityUnit").value,count=Math.max(1,Math.min(500,Math.floor(Number($("tripCount").value)||1))),quantity=Number($("tripQuantity").value||0),amount=Number($("tripAmount").value||0);
    if(!vehicle||!place){$("tripMessage").textContent="Укажите машину и место проведения / пункт.";return;}
    if(fromDate>toDate){$("tripMessage").textContent="Дата начала не может быть позже даты окончания.";return;}
    if(!Number.isFinite(quantity)||quantity<0||!Number.isFinite(amount)||amount<0){$("tripMessage").textContent="Проверьте количество и общий доход.";return;}
    const start=new Date(fromDate+"T00:00:00"),end=new Date(toDate+"T00:00:00"),days=Math.max(1,Math.round((end-start)/86400000)+1);
    for(let i=0;i<count;i++){const day=new Date(start);day.setDate(start.getDate()+Math.min(days-1,Math.floor(i*days/count)));const trip={id:crypto.randomUUID(),date:day.toISOString().slice(0,10),vehicle,driver,from:place,quantityUnit:unit,amount:count>1?amount/count:amount};if(unit==="hours")trip.hours=count>1?quantity/count:quantity;else trip.mileage=count>1?quantity/count:quantity;db.trips.push(trip);}
    save();$("tripMessage").textContent=count===1?"Рейс сохранён.":"Добавлено рейсов: "+count;toast(count===1?"Рейс добавлен.":"Добавлено рейсов: "+count);
  };
  $("driverVehicle").addEventListener("change",()=>{});
  $("wheelsReceiptDate").value=todayISO();
  renderWheelsAllocationPreview();
  $("maintenanceVehicle").value=selectedVehicle;
  $("maintenanceLastKm").placeholder="Текущий GPS-пробег: "+(db.vehicles.find(v=>v.number===selectedVehicle)?.mileage||"нет данных");
  $("fuelControlMonth").addEventListener("change",renderFuelControl);
  
  
  $("fuelControlTable").addEventListener("click",e=>{const b=e.target.closest("[data-save-fuel-control]");if(b)saveFuelControl(b.dataset.saveFuelControl);});
  $("addVehicle").onclick=()=>{
    const number=prompt("Номер техники (госномер или внутренний номер):");
    if(!number||!number.trim())return;
    const key=number.trim();
    if(VEHICLES.some(v=>v.toLocaleLowerCase("ru-RU")===key.toLocaleLowerCase("ru-RU"))){toast("Техника с таким номером уже есть в автопарке.");return;}
    const name=prompt("Название техники (введите любое название):");
    if(!name||!name.trim())return;
    const type=prompt("Тип техники (можно указать свой вариант):","Бульдозер");
    if(!type||!type.trim())return;
    const normalizedType=type.trim();
    const brand=prompt("Марка и модель (необязательно):","")||"";
    const serialNumber=prompt("Заводской / инвентарный номер (необязательно):","")||"";
    const vehicle={number:key,name:name.trim(),brand:brand.trim(),serialNumber:serialNumber.trim(),type:normalizedType,status:"Нет данных GPS",mileage:0,custom:true};
    db.vehicles.push(vehicle);VEHICLES.push(key);selectedVehicle=key;
    options("fuelVehicle");options("fineVehicle");options("tripVehicle");options("driverVehicle");options("maintenanceVehicle");
    save();renderAll();toast("Техника добавлена в автопарк.");
  };
  function parseNum(x){
    if(typeof x==="number")return Number.isFinite(x)?x:0;
    let s=String(x??"").trim().replace(/[\s\u00a0\u202f]/g,"").replace(/[^0-9,.-]/g,"");
    if(!s||s==="-"||s==="."||s===",")return 0;
    const comma=s.lastIndexOf(","),dot=s.lastIndexOf(".");
    if(comma>=0&&dot>=0){
      if(comma>dot)s=s.replace(/\./g,"").replace(",",".");
      else s=s.replace(/,/g,"");
    }else if(comma>=0){
      const parts=s.split(",");
      s=parts.length>2?parts.slice(0,-1).join("")+"."+parts.at(-1):s.replace(",",".");
    }else if(dot>=0){
      const parts=s.split(".");
      if(parts.length>2)s=parts.slice(0,-1).join("")+"."+parts.at(-1);
      else if(parts.length===2&&parts[1].length===3)s=parts.join("");
    }
    const n=Number(s);
    return Number.isFinite(n)?n:0;
  }
  let pendingFuelImport=null,pendingFineImport=null,pendingTripExcel=null;
  function normalizeCell(v){return String(v??"").toLowerCase().replace(/ё/g,"е").replace(/\u00a0/g," ").replace(/\s+/g," ").trim();}
  function normalizeHeader(v){return normalizeCell(v).replace(/[№#]/g," ").replace(/[^a-zа-я0-9]+/g," ").replace(/\s+/g," ").trim();}
  function importVehicle(row,selectorId){const norm=v=>String(v??"").toUpperCase().replace(/[\s-]/g,"");for(const cell of row){const t=norm(cell),found=VEHICLES.find(v=>t===norm(v)||t.includes(norm(v)));if(found)return found;}return $(selectorId)?.value||VEHICLES[0];}
  function parseDateCell(v,allowSerial=true){
    const valid=(y,m,d)=>{const dt=new Date(Date.UTC(y,m-1,d));return y>=1900&&y<=2100&&dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d;};
    const iso=(y,m,d)=>valid(Number(y),Number(m),Number(d))?String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0"):"";
    if(v instanceof Date&&!isNaN(v.getTime()))return iso(v.getUTCFullYear(),v.getUTCMonth()+1,v.getUTCDate());
    if(typeof v==="number"){if(!allowSerial||v<1||v>100000||!window.XLSX)return "";const d=XLSX.SSF.parse_date_code(v);return d?iso(d.y,d.m,d.d):"";}
    const s=String(v??"").trim();let m=s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[T\s].*)?$/);
    if(m)return iso(m[1],m[2],m[3]);
    m=s.match(/(?:^|\D)(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:\D|$)/);
    if(!m)return "";
    let year=m[3];if(year.length===2)year=Number(year)<=30?"20"+year:"19"+year;
    return iso(year,m[2],m[1]);
  }
  function parseDelimitedLine(line,delimiter){const out=[];let cell="",quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(ch===delimiter&&!quoted){out.push(cell);cell="";}else cell+=ch;}out.push(cell);return out;}
  async function readRows(file,kind=""){
    if(!file)throw new Error("Сначала выберите Excel- или CSV-файл.");
    const buffer=await file.arrayBuffer(),name=String(file.name||"").toLowerCase();
    if(name.endsWith(".csv")||name.endsWith(".txt")){
      let text;try{text=new TextDecoder("utf-8",{fatal:true}).decode(buffer);}catch{text=new TextDecoder("windows-1251").decode(buffer);}
      if(text.charCodeAt(0)===0xFEFF)text=text.slice(1);
      const lines=text.split(/\r?\n/).filter(x=>x.trim());if(!lines.length)return [];
      const delimiters=[";","\t",","],sample=lines.slice(0,20);
      const scores=delimiters.map(d=>{const lens=sample.map(x=>parseDelimitedLine(x,d).length),max=Math.max(...lens);return {d,score:lens.filter(n=>n>1).length*100+lens.filter(n=>n===max).length*10+max};}).sort((a,b)=>b.score-a.score);
      return lines.map(line=>parseDelimitedLine(line,scores[0].d));
    }
    if(!window.XLSX)throw new Error("Не загрузилась библиотека Excel. Обновите страницу и проверьте интернет.");
    const wb=XLSX.read(buffer,{type:"array",cellDates:true});
    if(!wb.SheetNames.length)throw new Error("В файле нет листов с данными.");
    const sheets=wb.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:"",raw:true})}));
    if(kind==="fines"&&sheets.length>1){
      const score=rows=>{
        let best=0;
        for(const row of rows.slice(0,100)){
          const h=row.map(normalizeHeader);
          const hasDate=h.some(x=>/дата|date/.test(x));
          const hasFine=h.some(x=>/штраф/.test(x));
          const hasCommission=h.some(x=>/комисс/.test(x));
          const hasAmount=h.some(x=>/сумм|размер|начислен|к оплат|amount|руб/.test(x));
          best=Math.max(best,(hasDate?5:0)+(hasFine?4:0)+(hasCommission?4:0)+(hasAmount?1:0));
        }
        const dataRows=rows.filter(row=>row.some(x=>String(x??"").trim())).length;
        return best+Math.min(dataRows,100)/1000;
      };
      sheets.sort((a,b)=>score(b.rows)-score(a.rows));
    }
    const selected=sheets[0];
    if(!selected||!selected.rows.length)throw new Error("На листах Excel нет строк с данными.");
    return selected.rows;
  }
  function tripExcelId(key){
    let h=2166136261;for(let i=0;i<key.length;i++){h^=key.charCodeAt(i);h=Math.imul(h,16777619);}
    return "excel-trip-"+(h>>>0).toString(36);
  }
  async function analyseTripExcel(file){
    if(!file)throw new Error("Сначала выберите Excel-файл реестра.");
    if(!window.XLSX)throw new Error("Не загрузилась библиотека Excel. Обновите страницу и попробуйте ещё раз.");
    const wb=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true});
    const expected=["Заинск","Альметьевск","Бугульма","Азнакаево"];
    const missing=expected.filter(name=>!wb.SheetNames.includes(name));
    if(missing.length)throw new Error("В файле не найдены вкладки: "+missing.join(", ")+". Нужен реестр с четырьмя городами.");
    const records=[],issues=[],cityTotals={},cityRegisterTotals={};
    for(const city of expected){
      const rows=XLSX.utils.sheet_to_json(wb.Sheets[city],{header:1,defval:"",raw:true});
      const reportTitle=String(rows[1]?.[0]||rows[0]?.[0]||"").trim();
      // Доход берём только из явно подписанного столбца «Стоимость с НДС».
      // Не угадываем индекс и не рассчитываем НДС из других колонок.
      const amountHeaderRow=rows.slice(0,10).find(row=>(row||[]).some(cell=>{
        const h=String(cell??"").toLowerCase().replace(/ё/g,"е").replace(/\\u00a0/g," ").replace(/\\s+/g," ").trim();
        return /стоимост.*с ндс|с ндс.*стоимост/.test(h);
      }));
      const grossIndex=amountHeaderRow?(amountHeaderRow||[]).findIndex(cell=>{
        const h=String(cell??"").toLowerCase().replace(/ё/g,"е").replace(/\\u00a0/g," ").replace(/\\s+/g," ").trim();
        return /стоимост.*с ндс|с ндс.*стоимост/.test(h);
      }):-1;
      if(grossIndex<0)throw new Error("На вкладке «"+city+"» не найден столбец «Стоимость с НДС». Импорт остановлен, данные не изменены.");
      // Итоговая строка может находиться ниже/выше ожидаемой области,
      // а подпись и сумма могут быть разнесены по разным ячейкам.
      let registerTotalRow=-1;
      for(let i=0;i<rows.length;i++){
        const row=rows[i]||[];
        const label=row.map(x=>String(x??"").toLowerCase().replace(/ё/g,"е").replace(/\\s+/g," ").trim()).filter(Boolean).join(" ");
        if(/итого/.test(label)&&/ндс/.test(label)){registerTotalRow=i;break;}
      }
      if(registerTotalRow>=0){
        const totalRow=rows[registerTotalRow]||[];
        let totalGross=parseNum(totalRow[grossIndex]);
        if(!(totalGross>0)){
          for(let j=totalRow.length-1;j>=0;j--){
            const candidate=parseNum(totalRow[j]);
            if(candidate>0){totalGross=candidate;break;}
          }
        }
        if(totalGross>0)cityRegisterTotals[city]=totalGross;
      }
      let lastDate="",lastPlate="";
      for(let i=5;i<rows.length;i++){
        const row=rows[i]||[];
        const first=String(row[0]??"").trim();
        if(i===registerTotalRow||(row||[]).some(cell=>/итого/i.test(String(cell??""))))continue;
        if(!row[4]||!row[3])continue;
        const plateRaw=String(row[4]||"").trim();
        if(plateRaw)lastPlate=plateRaw;
        const plateKey=plateRaw.toUpperCase().replace(/[^А-ЯA-Z0-9]/g,"").replace(/716$/,"");
        const vehicle=reportVehicles().find(v=>v.toUpperCase().replace(/[^А-ЯA-Z0-9]/g,"").replace(/716$/,"")===plateKey);
        const rowDate=parseDateCell(row[3])||lastDate;
        if(rowDate)lastDate=rowDate;
        const tonnes=parseNum(row[16]),distance=parseNum(row[17]),rate=parseNum(row[19]);
        const net=parseNum(row[grossIndex]);
        if(!(tonnes>0)||!(distance>0)||!(net>0))continue;
        if(!vehicle){issues.push({city,row:i+1,reason:"Не удалось сопоставить госномер: "+(plateRaw||"пусто")});continue;}
        if(!rowDate){issues.push({city,row:i+1,reason:"Не указана дата и её нельзя взять из предыдущей строки"});continue;}
        const orderCell=String(row[1]??"").trim(),ttnCell=String(row[13]??"").trim();const orderNo=orderCell||(ttnCell&&ttnCell!=="0"?ttnCell:"");
        const sourceKey=city+"|"+reportTitle+"|row:"+(i+1)+"|"+plateKey;
        const loading=String(row[11]||"").trim(),unloading=String(row[12]||"").trim();
        const driver=String(row[23]||"").trim();
        const record={id:tripExcelId(sourceKey),sourceKey,source:"excel-register",city,date:rowDate,vehicle,driver,from:[loading,unloading].filter(Boolean).join(" → ")||"—",mileage:distance,amount:net,amountNet:net,tonnes,distance,rate,objectCode:String(row[14]||""),cargo:String(row[15]||""),orderNo,loading,unloading};
        records.push({rowNumber:i+1,record});
        cityTotals[city]=(cityTotals[city]||0)+net;
      }
    }
    if(!records.length)throw new Error("Не найдено ни одной строки с количеством, расстоянием и суммой. Проверьте, что загружен исходный реестр.");
    const totalChecks=expected.map(city=>({city,imported:cityTotals[city]||0,register:cityRegisterTotals[city]??null,delta:cityRegisterTotals[city]==null?null:(cityTotals[city]||0)-cityRegisterTotals[city]}));
    return {records,issues,cityTotals,cityRegisterTotals,totalChecks,sheets:expected.length};
  }

  async function analyseHourlyExcel(file){
    if(!file)throw new Error("Сначала выберите Excel-файл часового реестра.");
    if(!window.XLSX)throw new Error("Не загрузилась библиотека Excel. Обновите страницу и попробуйте ещё раз.");
    const wb=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true});
    const expected=["Азнакаево","Альметьевск"];
    const missing=expected.filter(name=>!wb.SheetNames.includes(name));
    if(missing.length)throw new Error("В часовом реестре не найдены вкладки: "+missing.join(", ")+". База не изменена.");
    const records=[],issues=[],cityTotals={},cityCounts={},cityRegisterTotals={};
    for(const city of expected){
      const rows=XLSX.utils.sheet_to_json(wb.Sheets[city],{header:1,defval:"",raw:true});
      const reportTitle=String(rows[1]?.[0]||rows[0]?.[0]||"").trim();
      // Ищем строку итога по всему листу: подпись может быть в объединённых ячейках.
      let registerTotalRow=-1;
      for(let i=0;i<rows.length;i++){
        const label=(rows[i]||[]).map(x=>String(x??"").toLowerCase().replace(/ё/g,"е").replace(/\u00a0/g," ").trim()).filter(Boolean).join(" ");
        if(/итого/.test(label)&&/ндс/.test(label)){registerTotalRow=i;break;}
      }
      if(registerTotalRow>=0){
        const totalRow=rows[registerTotalRow]||[];
        let totalGross=parseNum(totalRow[22]);
        if(!(totalGross>0)){
          for(let j=totalRow.length-1;j>=0;j--){
            const candidate=parseNum(totalRow[j]);
            if(candidate>0){totalGross=candidate;break;}
          }
        }
        if(totalGross>0)cityRegisterTotals[city]=totalGross;
      }
      let lastDate="",lastPlate="";
      for(let i=7;i<rows.length;i++){
        const row=rows[i]||[],first=String(row[0]??"").trim();
        if(i===registerTotalRow||(row||[]).some(cell=>/итого/i.test(String(cell??""))))continue;
        if(!row[5]||!row[3])continue;
        const plateRaw=String(row[5]||"").trim();
        if(plateRaw)lastPlate=plateRaw;
        const plateKey=plateRaw.toUpperCase().replace(/[^А-ЯA-Z0-9]/g,"").replace(/716$/,"");
        const vehicle=reportVehicles().find(v=>v.toUpperCase().replace(/[^А-ЯA-Z0-9]/g,"").replace(/716$/,"")===plateKey);
        const rowDate=parseDateCell(row[3])||lastDate;if(rowDate)lastDate=rowDate;
        const workHours=parseNum(row[14]),workRate=parseNum(row[15]),workAmount=parseNum(row[16]);
        const waitingHours=parseNum(row[17]),waitingRate=parseNum(row[18]),waitingAmount=parseNum(row[19]),gpsHours=parseNum(row[20]);
        let net=parseNum(row[21]);
        if(!(net>0))net=workAmount+waitingAmount;
        const gross=parseNum(row[22]);
        const hours=gpsHours>0?gpsHours:workHours+waitingHours;
        if(!(gross>0)||!(hours>0))continue;
        if(!vehicle){issues.push({city,row:i+1,reason:"Не удалось сопоставить госномер: "+(plateRaw||"пусто")});continue;}
        if(!rowDate){issues.push({city,row:i+1,reason:"Нет даты в строке и предыдущей записи"});continue;}
        const driver=String(row[25]||"").trim(),loading=String(row[12]||"").trim(),unloading=String(row[13]||"").trim();
        const sourceKey="hourly|"+city+"|"+reportTitle+"|"+(i+1)+"|"+plateKey;
        const record={id:tripExcelId(sourceKey),sourceKey,source:"excel-hourly-register",quantityUnit:"hours",city,date:rowDate,vehicle,driver,from:[loading,unloading].filter(Boolean).join(" → ")||"—",mileage:0,hours,workHours,workRate,workAmount,waitingHours,waitingRate,waitingAmount,gpsHours,amount:gross,amountNet:net,objectCode:String(row[23]||""),shift:String(row[24]||""),orderNo:String(row[1]||"")};
        records.push({rowNumber:i+1,record});cityTotals[city]=(cityTotals[city]||0)+gross;cityCounts[city]=(cityCounts[city]||0)+1;
      }
    }
    if(!records.length)throw new Error("Не найдены строки с датой, машиной, часами и положительной стоимостью. Итоговые строки не импортируются. База не изменена.");
    const totalChecks=expected.map(city=>({city,imported:cityTotals[city]||0,register:cityRegisterTotals[city]??null,delta:cityRegisterTotals[city]==null?null:(cityTotals[city]||0)-cityRegisterTotals[city]}));
    return {records,issues,cityTotals,cityCounts,cityRegisterTotals,totalChecks};
  }
  let pendingHourlyExcel=null;
  function renderHourlyExcelPreview(analysis){
    const existing=new Map(db.trips.filter(x=>x.sourceKey).map(x=>[x.sourceKey,x])),additions=[],updates=[];
    for(const item of analysis.records){const old=existing.get(item.record.sourceKey);if(!old)additions.push(item);else if(["date","vehicle","driver","from","hours","workHours","workRate","workAmount","waitingHours","waitingRate","waitingAmount","gpsHours","amount","amountNet","objectCode","shift"].some(k=>String(old[k]??"")!==String(item.record[k]??"")))updates.push(item);}
    let html='<div class="import-preview-summary"><b>Предпросмотр часового реестра. Данные пока не сохранены.</b><p>Распознано записей: '+analysis.records.length+'. Новых: '+additions.length+'. Обновятся: '+updates.length+'. Пропущено с замечаниями: '+analysis.issues.length+'.</p><p>Доход берётся из «Стоимость с НДС». Количество — часы по GPS (если нет, часы работы + ожидания). Итоговые строки и записи с нулевой стоимостью не импортируются.</p><p>'+Object.entries(analysis.cityTotals).map(([city,sum])=>esc(city)+': <b>'+money(sum)+'</b> ('+(analysis.cityCounts[city]||0)+' записей)').join(" · ")+'</p></div><div class="table-wrap"><table><thead><tr><th>Город</th><th>Дата</th><th>Машина</th><th>Водитель</th><th>Часы</th><th>Доход с НДС</th></tr></thead><tbody>';
    html+=analysis.records.slice(0,15).map(x=>'<tr><td>'+esc(x.record.city)+'</td><td>'+dateRu(x.record.date)+'</td><td>'+esc(x.record.vehicle)+'</td><td>'+esc(x.record.driver||"—")+'</td><td>'+qty(x.record.hours)+'</td><td>'+money(x.record.amount)+'</td></tr>').join("")+'</tbody></table></div>';
    if(analysis.records.length>15)html+='<p class="help">Показаны первые 15 строк из '+analysis.records.length+'.</p>';
    if(analysis.issues.length)html+='<p class="help">Замечания: '+analysis.issues.slice(0,8).map(x=>esc(x.city)+', строка '+x.row+": "+esc(x.reason)).join("; ")+'</p>';
    const totalMismatch=analysis.totalChecks?.some(x=>x.register==null||Math.abs(x.delta)>0.02);
    html+='<p class="help"><b>Сверка с «Итого с НДС»:</b> '+analysis.totalChecks.map(x=>esc(x.city)+': '+(x.register==null?'итог не распознан':money(x.imported)+' / '+money(x.register)+' ('+(x.delta>0?'+':'')+money(x.delta)+')')).join(' · ')+'</p>';
    $("hourlyExcelPreview").innerHTML=html;$("commitHourlyExcel").disabled=additions.length===0&&updates.length===0;
    $("hourlyExcelMessage").className=totalMismatch?"message error":"message";$("hourlyExcelMessage").textContent=totalMismatch?"Автоматическая сверка не пройдена или итог не распознан. Записи распознаны; перед импортом вручную сравните суммы выше с итогами реестра.":"Сверка итогов пройдена. Импорт начнётся только после подтверждения.";
    pendingHourlyExcel={additions,updates};
  }
  $("previewHourlyExcel").onclick=async()=>{const msg=$("hourlyExcelMessage");try{pendingHourlyExcel=null;$("commitHourlyExcel").disabled=true;$("hourlyExcelPreview").innerHTML="";msg.className="message";msg.textContent="Читаю два листа часового реестра…";renderHourlyExcelPreview(await analyseHourlyExcel($("hourlyExcelFile").files[0]));}catch(error){msg.className="message error";msg.textContent=error.message;$("hourlyExcelPreview").innerHTML="";$("commitHourlyExcel").disabled=true;}};
  $("commitHourlyExcel").onclick=()=>{if(!pendingHourlyExcel)return;const {additions,updates}=pendingHourlyExcel,updateMap=new Map(updates.map(x=>[x.record.sourceKey,x.record]));if(updateMap.size)db.trips=db.trips.map(x=>updateMap.get(x.sourceKey)||x);for(const item of additions)db.trips.push(item.record);const added=additions.length,updated=updates.length;save();pendingHourlyExcel=null;$("commitHourlyExcel").disabled=true;$("hourlyExcelPreview").innerHTML="";$("hourlyExcelMessage").textContent="Готово: добавлено "+added+" часовых записей, обновлено "+updated+".";};
  $("hourlyExcelFile").addEventListener("change",()=>{pendingHourlyExcel=null;$("hourlyExcelPreview").innerHTML="";$("commitHourlyExcel").disabled=true;$("hourlyExcelMessage").textContent="Файл выбран. Нажмите «Проверить часовой Excel»."});

  function renderTripExcelPreview(analysis){
    const existing=new Map(db.trips.filter(x=>x.sourceKey).map(x=>[x.sourceKey,x]));
    const additions=[],updates=[];
    for(const item of analysis.records){
      const old=existing.get(item.record.sourceKey);
      if(!old)additions.push(item);
      else if(["date","vehicle","driver","from","mileage","amount","amountNet","tonnes","objectCode","cargo"].some(k=>String(old[k]??"")!==String(item.record[k]??"")))updates.push(item);
    }
    const root=$("tripExcelPreview");
    let html='<div class="import-preview-summary"><b>Предпросмотр реестра. Данные пока не сохранены.</b><p>Распознано рейсов: '+analysis.records.length+'. Новых: '+additions.length+'. Обновятся по тому же заказу: '+updates.length+'. Пропущено с замечаниями: '+analysis.issues.length+'.</p><p>Сумма рейса берётся из значения реестра без повторного начисления НДС.</p>';
    html+='<p>'+Object.entries(analysis.cityTotals).map(([city,sum])=>esc(city)+': <b>'+money(sum)+'</b>').join(" · ")+'</p>';
    const mismatches=analysis.totalChecks.filter(x=>x.register!=null&&Math.abs(x.delta)>0.02);
    const missingTotals=analysis.totalChecks.filter(x=>x.register==null);
    if(mismatches.length)html+='<p class="message error"><b>Импорт заблокирован: суммы рейсов не совпадают с нижней строкой «Итого с НДС».</b><br>'+mismatches.map(x=>esc(x.city)+': по рейсам '+money(x.imported)+', в реестре '+money(x.register)+', разница '+money(x.delta)).join('<br>')+'</p>';
    if(missingTotals.length)html+='<p class="help">Не удалось автоматически прочитать строку «Итого с НДС» на листах: '+missingTotals.map(x=>esc(x.city)).join(', ')+'. Сверка для этих городов не выполнена.</p>';
    if(!mismatches.length&&!missingTotals.length)html+='<p>Сверка с нижней строкой «Итого с НДС» пройдена по всем четырём городам.</p>';
    html+='</div><div class="table-wrap"><table><thead><tr><th>Город</th><th>Дата</th><th>Машина</th><th>Тонн</th><th>Км</th><th>Доход с НДС</th><th>Заказ</th></tr></thead><tbody>';
    html+=analysis.records.slice(0,15).map(x=>'<tr><td>'+esc(x.record.city)+'</td><td>'+dateRu(x.record.date)+'</td><td>'+esc(x.record.vehicle)+'</td><td>'+qty(x.record.tonnes)+'</td><td>'+qty(x.record.distance)+'</td><td>'+money(x.record.amount)+'</td><td>'+esc(x.record.orderNo||"—")+'</td></tr>').join("");
    html+='</tbody></table></div>';
    if(analysis.records.length>15)html+='<p class="help">Показаны первые 15 строк из '+analysis.records.length+'.</p>';
    if(analysis.issues.length)html+='<p class="help">Замечания: '+analysis.issues.slice(0,8).map(x=>esc(x.city)+', строка '+x.row+": "+esc(x.reason)).join("; ")+'</p>';
    root.innerHTML=html;
    const totalsMismatch=analysis.totalChecks?.some(x=>x.register==null||Math.abs(x.delta)>0.02);
    $("commitTripExcel").disabled=(additions.length===0&&updates.length===0);
    $("tripExcelMessage").className=totalsMismatch?"message error":"message";
    $("tripExcelMessage").textContent=totalsMismatch?"Сверка с «Итого с НДС» не пройдена или итог не распознан. Рейсы распознаны; импорт доступен после вашей ручной проверки сумм выше.":"Проверка итогов пройдена. Импорт начнётся после нажатия кнопки подтверждения.";
    pendingTripExcel={additions,updates,analysis};
  }
  $("previewTripExcel").onclick=async()=>{
    const msg=$("tripExcelMessage");
    try{pendingTripExcel=null;$("commitTripExcel").disabled=true;$("tripExcelPreview").innerHTML="";msg.className="message";msg.textContent="Читаю четыре вкладки Excel…";renderTripExcelPreview(await analyseTripExcel($("tripExcelFile").files[0]));}
    catch(error){msg.className="message error";msg.textContent=error.message;$("tripExcelPreview").innerHTML="";$("commitTripExcel").disabled=true;}
  };
  $("commitTripExcel").onclick=()=>{
    if(!pendingTripExcel)return;
    const {additions,updates}=pendingTripExcel,updateMap=new Map(updates.map(x=>[x.record.sourceKey,x.record]));
    if(updateMap.size)db.trips=db.trips.map(x=>updateMap.get(x.sourceKey)||x);
    for(const item of additions)db.trips.push(item.record);
    const added=additions.length,updated=updates.length;
    save();pendingTripExcel=null;$("commitTripExcel").disabled=true;$("tripExcelPreview").innerHTML="";
    $("tripExcelMessage").textContent="Готово: добавлено "+added+" рейсов, обновлено "+updated+". Доход по четырём городам пересчитан.";
  };
  $("tripExcelFile").addEventListener("change",()=>{pendingTripExcel=null;$("tripExcelPreview").innerHTML="";$("commitTripExcel").disabled=true;$("tripExcelMessage").textContent="Файл выбран. Нажмите «Проверить Excel»."});
  function headerIndex(h,patterns){for(let i=0;i<h.length;i++)if(patterns.some(p=>p.test(h[i])))return i;return -1;}
  function isFuelProduct(v){const s=normalizeCell(v);return /дизел|\bдт\b|diesel|gasoil|газойл|бензин|аи[- ]?\d{2}|сжиженн|сжат(ый|ого) газ|пропан|метан|lpg|cng|топлив/.test(s);}
  function normalizeFuelVehicleKey(v){return String(v??"").toUpperCase().replace(/Ё/g,"Е").replace(/[ABEKMHOPCTYX]/g,ch=>({A:"А",B:"В",E:"Е",K:"К",M:"М",H:"Н",O:"О",P:"Р",C:"С",T:"Т",Y:"У",X:"Х"}[ch]||ch)).replace(/[^А-Я0-9]/g,"");}
  function extractFuelVehicle(row){
    const cells=(row||[]).map(v=>String(v??"").trim()).filter(Boolean),joined=cells.join(" "),whole=normalizeFuelVehicleKey(joined);
    const fleet=Array.isArray(db.vehicles)?db.vehicles.filter(v=>v&&String(v.number||"").trim()):[];
    const keyOf=v=>normalizeFuelVehicleKey(v.number), uniqueNumbers=items=>[...new Set(items.map(v=>String(v.number||"").trim()).filter(Boolean))];
    let matches=fleet.filter(v=>{const k=keyOf(v);return k.length>=5&&(whole.includes(k)||cells.some(c=>normalizeFuelVehicleKey(c)===k));});
    let unique=uniqueNumbers(matches);if(unique.length===1)return unique[0];if(unique.length>1)return "";
    // If the report contains an unambiguous standard registration, retain it even when this vehicle is not currently in the fleet list.
    const explicit=[...new Set((whole.match(/[А-Я][0-9]{3}[А-Я]{2}[0-9]{2,3}/g)||[]))];
    if(explicit.length===1)return explicit[0];if(explicit.length>1)return "";
    // PPR may reverse the registration's four digits and two-letter series.
    const cardFree=normalizeFuelVehicleKey(joined.replace(/\d{10,}/g," "));
    matches=fleet.filter(v=>{const k=keyOf(v),m=k.match(/^([А-Я]{2})(\d{4})(\d{2,3})?$/);if(!m)return false;return [m[2]+m[1]+(m[3]||""),m[2]+m[1]].some(alias=>alias.length>=6&&cardFree.includes(alias));});
    unique=uniqueNumbers(matches);if(unique.length===1)return unique[0];if(unique.length>1)return "";
    // Explicit vehicle notation such as «а/к313» is stronger than nearby card/index digits (e.g. «824 карта №2»).
    const vehicleTagMatches=[...joined.matchAll(/(?:а\s*\/\s*к|автокран)\s*№?\s*(\d{3,})/ig)].map(m=>m[1]);
    const taggedIds=new Set();for(const n of vehicleTagMatches){for(const v of fleet.filter(v=>keyOf(v).includes(n)))taggedIds.add(String(v.number).trim());}
    if(taggedIds.size===1)return [...taggedIds][0];if(taggedIds.size>1)return "";
    // Short numeric equipment labels are accepted only if they uniquely identify one registered vehicle.
    const residual=joined.replace(/\d{10,}/g," "),nums=[...new Set([...residual.matchAll(/\d{3,}/g)].map(m=>m[0]))];
    const shortIds=new Set();for(const n of nums){for(const v of fleet.filter(v=>keyOf(v).includes(n)))shortIds.add(String(v.number).trim());}
    if(shortIds.size===1)return [...shortIds][0];
    const byName=fleet.filter(v=>{const k=normalizeFuelVehicleKey(v.name);return k.length>=5&&whole.includes(k);});
    unique=uniqueNumbers(byName);return unique.length===1?unique[0]:"";
  }
  function findFuelSchema(rows){
    for(let r=0;r<Math.min(rows.length,120);r++){
      const h=rows[r].map(normalizeHeader);
      const date=headerIndex(h,[/^дата(?:\s|$)/,/date/]);
      const product=headerIndex(h,[/наименован/,/топлив/,/номенклатур/,/продукт/,/товар/]);
      const qty=headerIndex(h,[/колич/,/литр/,/объем/,/обьем/,/quantity/,/volume/]);
      const price=headerIndex(h,[/цена.*литр/,/цена за/,/^цена(?:\s|$)/,/price/]);
      const station=headerIndex(h,[/азс/,/станци/,/заправ/,/station/]);
      const candidates=[];
      for(let i=0;i<h.length;i++){
        const x=h[i];
        if(/без скидк|скидка руб|размер скидк|цена за|цена.*литр/.test(x))continue;
        if(/сумм|стоимост|к оплат|итого|amount/.test(x)){
          const score=/сумм.*со скидк|сумма с учетом скидк|к оплат|итого|фактическ|сумма операции/.test(x)?6:/сумм/.test(x)?4:2;
          candidates.push({index:i,score});
        }
      }
      candidates.sort((a,b)=>b.score-a.score);
      const amount=candidates.length?candidates[0].index:-1;
      const gross=headerIndex(h,[/сумм.*без скидк/,/сумма брутто/,/сумма до скидк/]);
      const discount=headerIndex(h,[/сумм.*скидк/,/размер скидк/,/скидка руб/]);
      if(date>=0&&product>=0&&qty>=0&&(amount>=0||(gross>=0&&discount>=0))){
        return {mode:"По заголовкам Excel",headerIndex:r,dateIndex:date,productIndex:product,quantityIndex:qty,amountIndex:amount,grossIndex:gross,discountIndex:discount,priceIndex:price,stationIndex:station};
      }
    }
    const ppr=rows.slice(0,500).some(row=>String(row[2]??"").trim()&&parseDateCell(row[0])&&parseNum(row[4])>0);
    return ppr?{mode:"Стандартный ППР (A/C/E/G/O; резерв I+M)",headerIndex:-1,dateIndex:0,productIndex:2,quantityIndex:4,priceIndex:6,grossIndex:8,discountIndex:12,amountIndex:14,stationIndex:18}:null;
  }
  function fuelRecord(row,s){
    if(!row||!row.some(x=>String(x??"").trim()))return {reason:"Пустая строка"};
    const product=String(row[s.productIndex]??"").trim();if(!product)return {reason:"Не указано наименование топлива"};
    const date=parseDateCell(row[s.dateIndex]);if(!date)return {reason:"Не распознана дата"};
    const quantity=parseNum(row[s.quantityIndex]);if(!(quantity>0))return {reason:"Не распознано количество литров"};
    let amount=s.amountIndex>=0?parseNum(row[s.amountIndex]):0;
    if(!(amount>0)&&s.grossIndex>=0&&s.discountIndex>=0){
      const gross=parseNum(row[s.grossIndex]),discount=parseNum(row[s.discountIndex]);
      if(gross>0)amount=gross-Math.abs(discount);
    }
    if(!(amount>0))return {reason:"Не распознана сумма заправки"};
    const unitPrice=s.priceIndex>=0?parseNum(row[s.priceIndex]):amount/quantity;
    const station=s.stationIndex>=0?String(row[s.stationIndex]??"").trim():"";
    return {record:{id:crypto.randomUUID(),type:"fuel",date,product,quantity,unitPrice,amount:Math.round(amount*100)/100,station,description:station}};
  }
  async function analyseFuelRows(file){
    if(!file)throw new Error("Сначала выберите Excel-файл транзакций по топливным картам.");
    if(!window.XLSX)throw new Error("Не загрузилась библиотека Excel. Обновите страницу и попробуйте ещё раз.");
    const wb=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true});
    if(!wb.SheetNames.length)throw new Error("В файле нет листов с данными.");
    const sheets=wb.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:"",raw:true})}));
    const schemaScore=rows=>{
      const schema=findFuelSchema(rows);
      return schema?(schema.dateIndex>=0?4:0)+(schema.productIndex>=0?4:0)+(schema.quantityIndex>=0?3:0)+(schema.amountIndex>=0||schema.grossIndex>=0?3:0):0;
    };
    sheets.sort((a,b)=>schemaScore(b.rows)-schemaScore(a.rows));
    const selected=sheets[0],rows=selected.rows;
    if(!rows.length)throw new Error("На листах Excel нет строк с данными.");
    const schema=findFuelSchema(rows);
    if(!schema)throw new Error("Не удалось определить в Excel столбцы даты, наименования топлива, количества и суммы. Проверьте заголовки таблицы.");
    const records=[],issues=[],seenCards=new Set(),unmappedCards=new Set();
    const hasExplicitCards=rows.some(row=>{const t=(row||[]).map(v=>String(v??"")).join(" ");return /(?:карта|ппр)/i.test(t)&&/\d{6,}/.test(t);});
    let activeCard="",activeVehicle="",pendingVehicle="",headerFound=false;
    for(let i=0;i<rows.length;i++){
      const row=rows[i]||[];
      if(!row.some(v=>String(v??"").trim()))continue;
      const rowText=row.map(v=>String(v??"")).join(" ");
      const rowVehicle=extractFuelVehicle(row);
      if(rowVehicle){activeVehicle=rowVehicle;pendingVehicle=rowVehicle;}
      const cardLabel=rowText.match(/номер\s*карты\s*[:№]?\s*(\d{6,})/i)
        ||rowText.match(/топливн(?:ая|ой)\s+карт(?:а|ы)?\s*(?:ппр\s*)?(?:№\s*)?(\d{6,})/i)
        ||rowText.match(/карт[аы]?\s*(?:ппр\s*)?(?:№\s*)?(\d{6,})/i)
        ||rowText.match(/ппр\s*№?\s*(\d{6,})/i);
      if(cardLabel){const nextCard=cardLabel[1].replace(/\D/g,"");if(activeCard&&nextCard!==activeCard)activeVehicle=rowVehicle||pendingVehicle||"";else if(!activeVehicle&&pendingVehicle)activeVehicle=pendingVehicle;activeCard=nextCard;seenCards.add(activeCard);pendingVehicle="";continue;}
      const normalized=row.map(normalizeHeader);
      const looksLikeHeader=normalized.some(x=>/^дата(?:\s|$)/.test(x)||x==="date")
        &&normalized.some(x=>/наименован|номенклатур|топлив|продукт|товар/.test(x))
        &&normalized.some(x=>/колич|литр|объем|обьем|quantity|volume/.test(x));
      if(looksLikeHeader){headerFound=true;if(!activeCard)activeCard="__single__";continue;}
      if(i<=schema.headerIndex)continue;
      if(/итого|всего|общее количество/i.test(rowText))continue;
      const parsed=fuelRecord(row,schema);
      if(!parsed.record){
        // Служебные строки и пустые разделители пропускаем; замечания оставляем только для строк с датой и количеством.
        const date=parseDateCell(row[schema.dateIndex]);
        const qty=parseNum(row[schema.quantityIndex]);
        if(date&&qty>0)issues.push({rowNumber:i+1,reason:parsed.reason});
        continue;
      }
      const vehicle=activeVehicle||(activeCard==="__single__"&&!hasExplicitCards?$("fuelVehicle").value:"");
      if(!vehicle){unmappedCards.add(activeCard||"блок без номера карты");issues.push({rowNumber:i+1,reason:"В строках отчёта не найден номер или название машины."});continue;}
      const rawDate=String(row[schema.dateIndex]??"").trim();
      const sourceKey="ppr-vehicle:"+normalizeFuelVehicleKey(vehicle)+":"+i+":"+rawDate+":"+normalizeCell(parsed.record.product)+":"+parsed.record.quantity+":"+parsed.record.amount;
      let hash=2166136261;for(let j=0;j<sourceKey.length;j++){hash^=sourceKey.charCodeAt(j);hash=Math.imul(hash,16777619);}
      const record={...parsed.record,id:"fuel-row-"+(hash>>>0).toString(36),sourceKey,source:"ppr-card-transactions",vehicle,description:parsed.record.station||"Заправка по ППР"};
      records.push({rowNumber:i+1,record});
    }
    // Схема уже подтверждена findFuelSchema; у стандартного формата ППР отдельная строка заголовков может отсутствовать.
    if(unmappedCards.size){
      throw new Error("Не удалось автоматически определить машину для "+unmappedCards.size+" блоков отчёта. Блоки для диагностики (номера карт не сохраняются): "+Array.from(unmappedCards).join(", ")+". После улучшенной проверки госномеров и названий техники проверьте, есть ли в этих блоках идентификатор машины. Неполный импорт отменён, база не изменена.");
    }
    if(!records.length){
      const issueText=issues.slice(0,8).map(x=>"строка "+x.rowNumber+": "+x.reason).join("; ");
      throw new Error("Не распознано ни одной заправки. Лист: "+selected.name+". Найденная схема: "+schema.mode+". Диагностика: "+(issueText||"строки не похожи на записи топлива")+". База не изменена.");
    }
    const totals={};for(const x of records){const v=x.record.vehicle;totals[v]??={count:0,litres:0,amount:0};totals[v].count++;totals[v].litres+=x.record.quantity;totals[v].amount+=x.record.amount;}
    return {schema:{mode:schema.mode+" · лист "+selected.name},records,issues,vehicleTotals:totals};
  }
  function classifyFineRow(row){const text=row.map(x=>normalizeCell(x)).join(" ");if(/итого|всего за период|общая сумма|итоговая сумма|сумма за период/.test(text))return "";if(/комисс|комиссия банка|банковская комис/.test(text))return "commission";if(/штраф|постановлен|административн/.test(text))return "fine";return "";}
  function findFineSchema(rows){
    const limit=Math.min(rows.length,60);
    for(let r=0;r<limit;r++){
      // Reports often use two header rows: e.g. "Штраф" above "Сумма".
      const raw=rows[r].map(x=>String(x??"").trim());
      const prev=r>0?rows[r-1].map(x=>String(x??"").trim()):[];
      const h=raw.map((x,i)=>normalizeHeader([prev[i],x].filter(Boolean).join(" ")));
      const single=raw.map(normalizeHeader);
      const date=headerIndex(h,[/\bдата\b/,/date/])>=0?headerIndex(h,[/\bдата\b/,/date/]):headerIndex(single,[/^дата(?:\s|$)/,/date/]);
      const fine=[],commission=[],generic=[];
      for(let i=0;i<h.length;i++){
        const x=h[i],xs=single[i];
        // В выгрузках ППР цена за единицу и итоговая сумма обе имеют «руб». Не считать цену отдельным кандидатом суммы.
        if(/цена|price/.test(x)&&!/сумм/.test(x))continue;
        const amountLike=/сумм|размер|начислен|к оплат|amount|руб|итого/.test(x)||/^(штрафы?|комиссия|комиссии)$/.test(xs);
        // Не отбрасываем «сумма постановления/штрафа» как идентификатор:
        // слово «постановление» само по себе исключается только без признака суммы.
        if(/номер|протокол|идентификатор|госномер|регистрац|дата|время|статус|описан|тип наруш|скидк|оплачен|уплачен|остаток|возврат|плательщик|орган/.test(x)&&!amountLike)continue;
        if(!amountLike)continue;
        if(/комисс/.test(x)){commission.push(i);continue;}
        if(/штраф|постановлен|взыскан/.test(x)){fine.push(i);continue;}
        generic.push(i);
      }
      if(fine.length||commission.length){
        return {mode:"По объединённым заголовкам (возможны 2 строки)",headerIndex:r,dateIndex:date,fineAmountIndices:fine,commissionAmountIndices:commission,genericAmountIndices:generic};
      }
      if(date>=0&&generic.length)return {mode:"По заголовкам: дата и сумма; тип строки определяем по содержимому",headerIndex:r,dateIndex:date,fineAmountIndices:[],commissionAmountIndices:[],genericAmountIndices:generic};
    }
    return {mode:"Без заголовков: эвристика по строкам",headerIndex:-1,dateIndex:-1,fineAmountIndices:[],commissionAmountIndices:[],genericAmountIndices:[]};
  }
  function fineDateInfo(row,s){
    if(s.dateIndex>=0){const date=parseDateCell(row[s.dateIndex],true);if(date)return {date,index:s.dateIndex};}
    // Never infer a missing date from amount columns: numeric totals may be
    // interpreted as Excel serial dates and misclassified as transactions.
    const amountColumns=new Set([...(s.fineAmountIndices||[]),...(s.commissionAmountIndices||[]),...(s.genericAmountIndices||[])]);
    for(let i=0;i<row.length;i++){
      if(amountColumns.has(i))continue;
      const c=row[i];
      if(c instanceof Date){const date=parseDateCell(c,false);if(date)return {date,index:i};}
      if(typeof c==="number"&&Number.isInteger(c)&&c>=20000&&c<=80000){const date=parseDateCell(c,true);if(date)return {date,index:i};}
      if(typeof c==="string"){
        const raw=c.trim();
        const isDate=/^\s*(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[-.]\d{1,2}[-.]\d{1,2})(?:\D|$)/.test(raw);
        if(isDate){const date=parseDateCell(raw,false);if(date)return {date,index:i};}
        if(/^\d{5}$/.test(raw)){const date=parseDateCell(Number(raw),true);if(date)return {date,index:i};}
      }
    }
    return {date:"",index:s.dateIndex};
  }
  function isLegacyFineTotalRow(x){
    return x&&x.type==="fine"&&Number(x.amount)>0&&/^20[5-9]\d-/.test(String(x.date||""))&&/^штрафы\s*[·|]\s*\d+$/i.test(normalizeCell(x.description));
  }
  function extractFineVehicle(row){
    const text=row.map(x=>String(x??"")).join(" ");
    const match=text.match(/(?:№\s*машины|номер\s*машины|госномер|государственный\s*номер)\s*[:№]?\s*([АВЕКМНОРСТУХABEKMHOPCTYX]\s*\d{3}\s*[АВЕКМНОРСТУХABEKMHOPCTYX]{2}\s*\d{2,3})/i);
    if(!match)return "";
    return match[1].toUpperCase().replace(/\s+/g,"");
  }
  function fineImportRecord(row,dateInfo,type,amount,amountIndices,vehicle,rowNumber){
    const description=row.filter((x,i)=>String(x??"").trim()&&i!==dateInfo.index&&!amountIndices.includes(i)).map(x=>String(x).trim()).join(" · ");
    const resolvedVehicle=vehicle||importVehicle(row,"fineVehicle");
    return {id:crypto.randomUUID(),sourceKey:"fine-report-row:"+rowNumber+":"+resolvedVehicle+":"+dateInfo.date+":"+type,vehicle:resolvedVehicle,type,date:dateInfo.date,amount:Math.round(amount*100)/100,description:description.slice(0,240)};
  }
  function analyseFineRows(rows){
    const schema=findFineSchema(rows),records=[],issues=[];
    let activeVehicle=$("fineVehicle")?.value||VEHICLES[0];
    const discoveredVehicles=new Set();
    const hasTypedColumns=schema.fineAmountIndices.length>0||schema.commissionAmountIndices.length>0;
    rows.forEach((row,i)=>{
      if(i===schema.headerIndex||!row||!row.some(x=>String(x??"").trim()))return;
      const sectionVehicle=extractFineVehicle(row);
      if(sectionVehicle){activeVehicle=sectionVehicle;discoveredVehicles.add(sectionVehicle);return;}
      if(hasTypedColumns){
        const dateInfo=fineDateInfo(row,schema);
        if(!dateInfo.date){if(row.some((x,j)=>[...schema.fineAmountIndices,...schema.commissionAmountIndices].includes(j)&&parseNum(x)>0))issues.push({rowNumber:i+1,reason:"Не распознана дата"});return;}
        let found=0;
        const commissionRowType=classifyFineRow(row);
        const commissionAlreadyInDedicatedColumn=schema.commissionAmountIndices.some(index=>parseNum(row[index])>0);
        // Explicit row wording is stronger than a mislabeled amount-column header.
        // Route only rows containing commission wording to commission; normal fine rows untouched.
        const commissionFallback=commissionRowType==="commission"&&!commissionAlreadyInDedicatedColumn;
        for(const [baseType,indices,label] of [["fine",schema.fineAmountIndices,"штрафа"],["commission",schema.commissionAmountIndices,"комиссии"]]){
          const type=baseType==="fine"&&commissionFallback?"commission":baseType;
          const values=indices.map(index=>({index,amount:parseNum(row[index])})).filter(x=>x.amount>0);
          if(values.length>1){issues.push({rowNumber:i+1,reason:"Заполнено несколько столбцов суммы "+label+" — строка пропущена"});continue;}
          if(values.length===1){records.push({rowNumber:i+1,record:fineImportRecord(row,dateInfo,type,values[0].amount,indices,activeVehicle,i+1)});found++;}
        }
        // Общая сумма рядом с уже заполненным типизированным столбцом
        // обычно повторяет ту же операцию. Не создаём по ней вторую запись.
        const rowType=classifyFineRow(row);
        if(!found&&rowType&&schema.genericAmountIndices.length){
          const genericValues=schema.genericAmountIndices.map(index=>({index,amount:parseNum(row[index])})).filter(x=>x.amount>0);
          if(genericValues.length===1){
            records.push({rowNumber:i+1,record:fineImportRecord(row,dateInfo,rowType,genericValues[0].amount,[...schema.fineAmountIndices,...schema.commissionAmountIndices,...schema.genericAmountIndices],activeVehicle,i+1)});found++;
          }else if(genericValues.length>1)issues.push({rowNumber:i+1,reason:"Несколько общих суммовых столбцов — неоднозначно"});
        }
        if(!found&&row.some(x=>String(x??"").trim()))issues.push({rowNumber:i+1,reason:"В столбцах суммы штрафа и комиссии нет положительной суммы"});
        return;
      }
      let type=classifyFineRow(row);if(!type&&schema.genericAmountIndices.length){const fineText=row.map(x=>normalizeCell(x)).join(" ");if(/штраф|постановлен|взыскан/.test(fineText))type="fine";else if(/комисс/.test(fineText))type="commission";else return;}if(!type)return;
      const dateInfo=fineDateInfo(row,schema);if(!dateInfo.date){issues.push({rowNumber:i+1,reason:"Не распознана дата"});return;}
      const cols=schema.genericAmountIndices;
      let amount=0;
      if(cols.length){
        const vals=cols.map(index=>parseNum(row[index])).filter(x=>x>0);
        if(vals.length===1)amount=vals[0];
        else if(vals.length>1){issues.push({rowNumber:i+1,reason:"Несколько суммовых столбцов заполнены — неоднозначно"});return;}
      }else{
        const candidates=[];
        for(let j=0;j<row.length;j++){
          if(j===dateInfo.index)continue;
          const raw=String(row[j]??"").trim();
          if(!raw||/^\[.*\]$/.test(raw)||/^\d+\s*\/\s*\d+$/.test(raw))continue;
          const val=parseNum(row[j]),numeric=typeof row[j]==="number"||/[,.]/.test(raw)||/\s/.test(raw)||/[₽р]/i.test(raw);
          if(val>0&&numeric)candidates.push(val);
        }
        if(candidates.length===1)amount=candidates[0];
        else if(candidates.length>1){issues.push({rowNumber:i+1,reason:"Несколько возможных сумм — невозможно выбрать безопасно"});return;}
      }
      if(!(amount>0)){issues.push({rowNumber:i+1,reason:"Сумма не определена"});return;}
      records.push({rowNumber:i+1,record:fineImportRecord(row,dateInfo,type,amount,cols,activeVehicle,i+1)});
    });
    if(!records.length){
      const header=schema.headerIndex>=0?rows[schema.headerIndex].map(x=>String(x??"").trim()).filter(Boolean).join(" | "):"заголовок не определён";
      const hints=issues.slice(0,4).map(x=>"строка "+x.rowNumber+": "+x.reason).join("; ");
      throw new Error("Не найдены строки с распознанной датой и суммой. Заголовки: "+header+". "+(hints?"Причины: "+hints+". ":"")+"Проверяются даты Excel, ДД.ММ.ГГГГ, ДД-ММ-ГГГГ и ГГГГ-ММ-ДД. База не изменена.");
    }
    return {schema,records,issues,discoveredVehicles:[...discoveredVehicles]};
  }
  function fineFingerprint(x){
    if(x&&x.sourceKey)return JSON.stringify(["fine-source",String(x.sourceKey)]);
    // A report imported repeatedly under different selected vehicles duplicates
    // the same operation. The transaction identity is date/type/amount/full
    // normalized description; vehicle is assignment metadata, not identity.
    const amount=Math.round((parseNum(x.amount)||0)*100)/100;
    const description=String(x.description||"").toLowerCase().replace(/\s+/g," ").trim();
    return JSON.stringify([String(x.date||""),String(x.type||""),amount,description]);
  }
  function dedupeFineRecords(records){
    const out=[],seen=new Set();
    for(const x of Array.isArray(records)?records:[]){
      if(!x||typeof x!=="object"){out.push(x);continue;}
      const k=fineFingerprint(x);
      if(seen.has(k))continue;
      seen.add(k);out.push(x);
    }
    return out;
  }
  function fineImportPlan(existing,incoming){
    const existingByKey=new Map(),incomingCounts=new Map(),seen=new Map(),additions=[],removals=[];
    for(const x of existing){const k=fineFingerprint(x),list=existingByKey.get(k)||[];list.push(x);existingByKey.set(k,list);}
    for(const entry of incoming){const k=fineFingerprint(entry.record);incomingCounts.set(k,(incomingCounts.get(k)||0)+1);}
    for(const entry of incoming){const k=fineFingerprint(entry.record),n=(seen.get(k)||0)+1;seen.set(k,n);if(n>(existingByKey.get(k)||[]).length)additions.push(entry);}
    for(const [k,list] of existingByKey){const expected=incomingCounts.get(k);if(expected!=null&&list.length>expected)removals.push(...list.slice(expected));}
    // Earlier importer versions could store a report grand-total row as a
    // transaction with a far-future date. Show it in the removal preview.
    for(const x of existing)if(isLegacyFineTotalRow(x)&&!removals.includes(x))removals.push(x);
    return {additions,removals};
  }
  function renderImportPreview(kind,analysis){
    const isFuel=kind==="fuel",old=isFuel?db.fuel:db.fines,items=[],seen=[];let finePlan=null;
    if(isFuel){for(const entry of analysis.records){if(duplicate(old,entry.record)||duplicate(seen,entry.record))continue;items.push(entry);seen.push(entry.record);}}
    else{finePlan=fineImportPlan(old,analysis.records);items.push(...finePlan.additions);}
    const records=items.map(x=>x.record),removals=isFuel?[]:finePlan.removals,root=$(isFuel?"fuelImportPreview":"fineImportPreview"),button=$(isFuel?"commitFuelImport":"commitFineImport"),message=$(isFuel?"fuelImportMessage":"fineImportMessage");
    const litres=isFuel?total(records,x=>x.quantity):0,amount=total(records,x=>x.amount),fines=records.filter(x=>x.type==="fine"),commissions=records.filter(x=>x.type==="commission"),removedFines=removals.filter(x=>x.type==="fine"),removedCommissions=removals.filter(x=>x.type==="commission");
    let out='<div class="import-preview-summary"><b>Предпросмотр. В базу пока ничего не записано.</b><p>Распознано: '+analysis.records.length+'; новых: '+records.length+'; уже имеющихся совпадений: '+(analysis.records.length-records.length)+'. Формат: '+esc(analysis.schema.mode)+'.</p>';
    out+=isFuel?'<p>Будет добавлено: '+qty(litres)+' л на '+money(amount)+'.</p>'+(analysis.vehicleTotals?'<div class="table-wrap"><table><thead><tr><th>Машина</th><th>Заправок</th><th>Литры</th><th>Сумма</th></tr></thead><tbody>'+Object.entries(analysis.vehicleTotals).map(([v,t])=>'<tr><td>'+esc(v)+'</td><td>'+t.count+'</td><td>'+qty(t.litres)+' л</td><td>'+money(t.amount)+'</td></tr>').join('')+'</tbody></table></div>':''):'<p>Новые штрафы: '+fines.length+' на '+money(total(fines,x=>x.amount))+'. Новые комиссии: '+commissions.length+' на '+money(total(commissions,x=>x.amount))+'.</p><p>Лишние совпадающие записи в базе: '+removals.length+' (штрафы: '+removedFines.length+', комиссии: '+removedCommissions.length+'). При подтверждении они будут удалены, чтобы убрать повторный учёт.</p>';
    out+='<p>Строк с замечаниями: '+analysis.issues.length+'.</p></div><div class="table-wrap"><table><thead><tr><th>Строка</th><th>Дата</th><th>Машина</th><th>'+(isFuel?"Литры":"Тип")+'</th><th>Сумма</th><th>Описание</th></tr></thead><tbody>';
    out+=items.slice(0,12).map(x=>'<tr><td>'+x.rowNumber+'</td><td>'+dateRu(x.record.date)+'</td><td>'+esc(x.record.vehicle)+'</td><td>'+(isFuel?qty(x.record.quantity)+" л":(x.record.type==="fine"?"Штраф":"Комиссия"))+'</td><td>'+money(x.record.amount)+'</td><td>'+esc(isFuel?x.record.station:x.record.description)+'</td></tr>').join("");
    out+='</tbody></table></div>';if(records.length>12)out+='<p class="help">Показаны первые 12 строк. Итог рассчитан по всем новым записям.</p>';
    if(analysis.issues.length)out+='<p class="help">Замечания: '+analysis.issues.slice(0,5).map(x=>"строка "+x.rowNumber+": "+esc(x.reason)).join("; ")+'</p>';
    if(!records.length&&!removals.length)out+='<p class="message error">Новых записей и лишних копий не обнаружено.</p>';
    root.innerHTML=out;button.disabled=records.length===0&&removals.length===0;message.className="message";message.textContent=removals.length?"После подтверждения будут добавлены новые строки и удалены только лишние совпадающие копии из этого отчёта.":"Сверьте суммы и строки. Запись произойдёт только после отдельного подтверждения.";
    if(isFuel)pendingFuelImport={records};else pendingFineImport={records,removals};
  }
    function duplicate(list,x){
    if(x&&x.type==="fuel")return list.some(y=>y&&y.type==="fuel"&&fuelFingerprint(y)===fuelFingerprint(x));
    return list.some(y=>y.vehicle===x.vehicle&&y.date===x.date&&y.amount===x.amount&&y.type===x.type&&(y.quantity||0)===(x.quantity||0)&&(y.product||"")===(x.product||"")&&(y.description||"")===(x.description||""));
  }
  $("importFuel").onclick=async()=>{
    const msg=$("fuelImportMessage");
    try{pendingFuelImport=null;$("commitFuelImport").disabled=true;$("fuelImportPreview").innerHTML="";msg.className="message";msg.textContent="Проверяю файл. Данные не сохраняются…";renderImportPreview("fuel",await analyseFuelRows($("fuelFile").files[0]));}
    catch(error){msg.className="message error";msg.textContent=error.message;$("fuelImportPreview").innerHTML="";$("commitFuelImport").disabled=true;}
  };
  $("commitFuelImport").onclick=()=>{
    if(!pendingFuelImport)return;const added=[];for(const record of pendingFuelImport.records)if(!duplicate(db.fuel,record)){db.fuel.push(record);added.push(record);}
    if(!added.length){toast("Новых записей нет.");return;}save();pendingFuelImport=null;$("commitFuelImport").disabled=true;$("fuelImportPreview").innerHTML="";
    $("fuelImportMessage").textContent="Добавлено: "+added.length+" заправок, "+qty(total(added,x=>x.quantity))+" л, "+money(total(added,x=>x.amount))+".";
  };
  $("importFines").onclick=async()=>{
    const msg=$("fineImportMessage");
    try{pendingFineImport=null;$("commitFineImport").disabled=true;$("fineImportPreview").innerHTML="";msg.className="message";msg.textContent="Проверяю файл. Данные не сохраняются…";renderImportPreview("fine",analyseFineRows(await readRows($("fineFile").files[0],"fines")));}
    catch(error){msg.className="message error";msg.textContent=error.message;$("fineImportPreview").innerHTML="";$("commitFineImport").disabled=true;}
  };
  $("commitFineImport").onclick=()=>{
    if(!pendingFineImport)return;
    const added=pendingFineImport.records.slice(),removals=pendingFineImport.removals||[],removeSet=new Set(removals);
    if(!added.length&&!removeSet.size){toast("Изменений нет.");return;}
    if(removeSet.size)db.fines=db.fines.filter(x=>!removeSet.has(x));
    for(const record of added)db.fines.push(record);
    save();pendingFineImport=null;$("commitFineImport").disabled=true;$("fineImportPreview").innerHTML="";
    const f=added.filter(x=>x.type==="fine"),c=added.filter(x=>x.type==="commission"),rf=removals.filter(x=>x.type==="fine"),rc=removals.filter(x=>x.type==="commission");
    $("fineImportMessage").textContent="Добавлено штрафов: "+f.length+" на "+money(total(f,x=>x.amount))+". Комиссий: "+c.length+" на "+money(total(c,x=>x.amount))+". Удалено лишних копий: "+removals.length+" (штрафы: "+rf.length+", комиссии: "+rc.length+").";
  };
  $("fuelFile").addEventListener("change",()=>{pendingFuelImport=null;$("fuelImportPreview").innerHTML="";$("commitFuelImport").disabled=true;$("fuelImportMessage").textContent="Файл выбран. Нажмите «Проверить файл».";const name=$("fuelFileName");if(name)name.textContent=$("fuelFile").files[0]?.name||"Файл не выбран";});
  $("fineFile").addEventListener("change",()=>{pendingFineImport=null;$("fineImportPreview").innerHTML="";$("commitFineImport").disabled=true;$("fineImportMessage").textContent="Файл выбран. Нажмите «Проверить файл»."});
  $("addFine").onclick=()=>{const amount=parseNum($("manualFineAmount").value),vehicle=$("manualFineVehicle").value;if(amount<=0){toast("Укажите сумму больше нуля.");return;}db.fines.push({id:crypto.randomUUID(),vehicle,type:$("manualFineType").value,date:$("manualFineDate").value||todayISO(),amount,description:([$("manualFineCategory")?.value,$("manualFineDescription").value].filter(Boolean).join(" — "))});$("fineVehicle").value=vehicle;selectedVehicle=vehicle;save();$("manualFineAmount").value="";$("manualFineDescription").value="";toast("Запись добавлена и показана для выбранной машины.");};
  $("addVehicleCost").onclick=()=>{
    const vehicle=$("vehicleCostVehicle").value,category=$("vehicleCostCategory").value,date=$("vehicleCostDate").value||todayISO();
    const amount=parseNum($("vehicleCostAmount").value),validUntil=$("vehicleCostValidUntil").value,description=$("vehicleCostDescription").value.trim();
    if(!vehicle||!category||amount<=0){toast("Выберите машину, категорию и укажите сумму больше нуля.");return;}
    db.vehicleCosts.push({id:crypto.randomUUID(),vehicle,category,date,amount,validUntil,description});
    save();$("vehicleCostAmount").value="";$("vehicleCostValidUntil").value="";$("vehicleCostDescription").value="";
    $("vehicleCostMessage").textContent="Расход сохранён.";toast("Расход по машине добавлен.");
  };
  $("depreciationMonth").addEventListener("change",renderVehicleCostsPage);
  $("depreciationTable").addEventListener("click",e=>{const b=e.target.closest("[data-save-depreciation]");if(b)saveDepreciation(b.dataset.saveDepreciation);});
  $("addLeasingPayment").onclick=()=>{const vehicle=$("leasingVehicle").value,date=$("leasingDate").value||todayISO(),amount=parseNum($("leasingAmount").value),description=$("leasingDescription").value.trim();if(amount<=0){toast("Укажите сумму лизингового платежа больше нуля.");return;}db.leasing.push({id:crypto.randomUUID(),vehicle,date,amount,description});save();$("leasingAmount").value="";$("leasingDescription").value="";$("leasingMessage").textContent="Лизинговый платёж сохранён.";toast("Лизинговый платёж добавлен.");};
  $("addUnexpectedExpense").onclick=()=>{const category=$("unexpectedCategory").value.trim(),amount=parseNum($("unexpectedAmount").value);if(!category||amount<=0){toast("Укажите статью и сумму внезапного расхода.");return;}db.finance.push({id:crypto.randomUUID(),vehicle:$("unexpectedVehicle").value,type:"expense",category:"Внезапный расход: "+category,amount,date:$("unexpectedDate").value||todayISO(),description:$("unexpectedDescription").value.trim()});save();$("unexpectedCategory").value="";$("unexpectedAmount").value="";$("unexpectedDescription").value="";toast("Внезапный расход добавлен в расходы.");};
  $("addDriver").onclick=()=>{const name=$("driverName").value.trim();if(!name){toast("Введите или выберите ФИО водителя.");return;}const period=$("driverPeriod").value||currentMonth(),vehicleNumber=$("driverVehicle").value,amount=parseNum($("driverAmount").value),phone=$("driverPhone").value.trim(),status=$("driverStatus").value;if(amount<0){toast("Сумма выплаты не может быть отрицательной.");return;}db.drivers.push({id:crypto.randomUUID(),name,vehicle:vehicleNumber,phone,period,amount,status});if(amount>0)db.finance.push({id:crypto.randomUUID(),vehicle:vehicleNumber,type:"expense",category:"Зарплата водителя",salaryKind:"paid",amount,date:period+"-01",description:name+" — фактическая выплата за "+period});save();$("driverName").value="";$("driverPhone").value="";$("driverAmount").value="";toast("Водитель добавлен; фактическая выплата за "+period+": "+money(amount));};
  $("addMaintenance").onclick=()=>{const title=$("maintenanceTitle").value.trim(),interval=parseNum($("maintenanceInterval").value),lastKm=parseNum($("maintenanceLastKm").value);if(!title||interval<=0){toast("Укажите работу и интервал ТО.");return;}const vehicle=$("maintenanceVehicle").value;db.maintenancePlans=db.maintenancePlans.filter(p=>!(p.vehicle===vehicle&&p.title.toLowerCase()===title.toLowerCase()));db.maintenancePlans.push({vehicle,title,intervalKm:interval,lastKm});save();$("maintenanceTitle").value="";$("maintenanceInterval").value="";$("maintenanceLastKm").value="";toast("График ТО сохранён.");};
  $("wheelsTotalAmount").addEventListener("input",renderWheelsAllocationPreview);
  $("allocateWheelsReceipt").onclick=()=>{
    const amount=parseNum($("wheelsTotalAmount").value),date=$("wheelsReceiptDate").value||todayISO(),description=$("wheelsReceiptDescription").value.trim()||"Общий чек за колёса";
    if(amount<=0){toast("Укажите сумму общего чека больше нуля.");return;}
    const existing=db.repairs.filter(x=>x.category==="Колёса"&&x.allocationId);
    if(!window.confirm("Распределить "+money(amount)+" поровну на "+WHEEL_VEHICLES.length+" самосвалов и добавить "+WHEEL_VEHICLES.length+" расходов?"+(existing.length?"\nРанее добавленные общие чеки останутся без изменений.":"")))return;
    const cents=Math.round(amount*100),base=Math.floor(cents/WHEEL_VEHICLES.length),remainder=cents-base*WHEEL_VEHICLES.length,allocationId=crypto.randomUUID();
    WHEEL_VEHICLES.forEach((vehicle,i)=>db.repairs.push({id:crypto.randomUUID(),vehicle,date,title:"Колёса",category:"Колёса",type:"wheel",amount:(base+(i<remainder?1:0))/100,description,allocationId,receiptTotal:cents/100}));
    save();$("wheelsReceiptMessage").textContent="Чек распределён строго между семью самосвалами: "+WHEEL_VEHICLES.length+" записей, всего "+money(cents/100)+".";
    toast("Расходы на колёса распределены между семью самосвалами.");
  };
  document.querySelectorAll("[data-repair-tab]").forEach(button=>button.addEventListener("click",()=>{
    const tab=button.dataset.repairTab;
    document.querySelectorAll("[data-repair-tab]").forEach(x=>x.classList.toggle("active",x===button));
    $("repairPanelRepairs").hidden=tab!=="repairs";$("repairPanelWheels").hidden=tab!=="wheels";
  }));
  $("addRepair").onclick=()=>{const title=$("repairTitle").value.trim(),amount=parseNum($("repairAmount").value);if(!title){toast("Укажите вид работ.");return;}db.repairs.push({vehicle:$("repairVehicle").value,date:$("repairDate").value||todayISO(),title,amount,description:$("repairDescription").value});save();$("repairTitle").value="";$("repairAmount").value="";$("repairDescription").value="";toast("Ремонт добавлен.");};
  function downloadCSV(name,rows){const csv=rows.map(r=>r.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(";")).join("\r\n");const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href);}
  function exportRows(type){
    let rows=[];
    if(type==="fuel")rows=[["Дата","Машина","Топливо","Литры","Цена за литр","Сумма","АЗС"],...db.fuel.map(x=>[x.date,x.vehicle,x.product,x.quantity,x.unitPrice,x.amount,x.station])];
    else if(type==="fines")rows=[["Дата","Машина","Тип","Сумма","Описание"],...db.fines.map(x=>[x.date,x.vehicle,x.type==="fine"?"Штраф":"Комиссия",x.amount,x.description])];
    else if(type==="finance")rows=[["Дата","Машина","Тип","Категория","Сумма","Комментарий"],...db.finance.filter(x=>!isDriverSalary(x)).map(x=>[x.date,x.vehicle,x.type,x.category,x.amount,x.description])];
    else if(type==="repairs")rows=[["Дата","Машина","Работы","Стоимость","Комментарий"],...db.repairs.map(x=>[x.date,x.vehicle,x.title,x.amount,x.description])];
    else if(type==="trips")rows=[["Дата","Машина","Водитель","Место проведения / пункт","Количество","Единица","Доход, ₽"],...db.trips.map(x=>{const unit=x.quantityUnit||(x.calculationType==="hours"?"hours":"km");return [x.date,x.vehicle,x.driver,x.from,unit==="hours"?x.hours:x.mileage,unit==="hours"?"Часы":"КМ",x.amount];})];
    else if(type==="vehicleCosts")rows=[["Дата","Машина","Категория","Сумма, ₽","Действует до","Описание"],...db.vehicleCosts.map(x=>[x.date,x.vehicle,x.category,x.amount,x.validUntil,x.description])];
    downloadCSV(type+".csv",rows);
  }
  document.querySelectorAll("[data-export]").forEach(b=>b.onclick=()=>exportRows(b.dataset.export));
  $("exportLeasing").onclick=()=>{const rows=[["Дата","Машина","Сумма, ₽","Описание"],...db.leasing.map(x=>[x.date,x.vehicle,x.amount,x.description])];downloadCSV("leasing.csv",rows);};
  $("exportAll").onclick=()=>{const blob=new Blob([JSON.stringify(db,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="moy-avtopark-backup.json";a.click();URL.revokeObjectURL(a.href);};
  $("exportReport").onclick=()=>{
    const r=reportRange(),pick=(a,v)=>a.filter(x=>(!v||x.vehicle===v)&&inReportRange(x,r));
    const headers=["Машина","Топливо, л","Топливо, ₽","Штрафы, ₽","Комиссии, ₽","Ремонты, ₽","Документы и прочее, ₽","Лизинг, ₽","Амортизация (оценка), ₽","Накладные, ₽","Зарплата, ₽","Прочие расходы, ₽","Доходы, ₽","Расходы, ₽","Результат, ₽"];
    const rows=[headers,...reportVehicles().map(v=>{
      const trips=pick(db.trips,v).filter(x=>!isTripSummaryRow(x)),fuel=pick(db.fuel,v),fines=pick(db.fines,v),fin=pick(db.finance,v),repairs=pick(db.repairs,v),leases=pick(db.leasing,v),costs=pick(db.vehicleCosts,v);
      const income=total(fin.filter(x=>x.type==="income"),x=>x.amount)+tripRevenueForVehicleRange(v,r),overhead=income*OVERHEAD_RATE;
      const fuelCost=total(fuel,x=>x.amount),fine=total(fines.filter(x=>x.type==="fine"),x=>x.amount),commission=total(fines.filter(x=>x.type==="commission"),x=>x.amount),repair=total(repairs,x=>x.amount),lease=total(leases,x=>x.amount),vehicleCosts=total(costs,x=>x.amount),depreciation=total(trips,x=>Math.max(0,Number(x.mileage)||0)*depreciationRate(v));
      const salary=driverSalaryForRange(v,r),other=total(financeExpenseRows(fin),x=>x.amount);
      const expenses=salary+other+fuelCost+fine+commission+repair+vehicleCosts+lease+depreciation+overhead;
      return [v,total(fuel,x=>x.quantity),fuelCost,fine,commission,repair,vehicleCosts,lease,depreciation,overhead,salary,other,income,expenses,income-expenses];
    })];
    downloadCSV("otchet-avtopark-"+r.from+"-"+r.to+".csv",rows);
  };
  ["fuelVehicle","fineVehicle","manualFineVehicle","driverVehicle","repairVehicle","tripVehicle","maintenanceVehicle","unexpectedVehicle","leasingVehicle","vehicleCostVehicle"].forEach(options);
  options("bulkDeleteVehicle"); $("bulkDeleteVehicle").value=selectedVehicle; $("bulkDeleteMonth").value=currentMonth(); $("bulkDeleteDay").value=todayISO(); updateBulkDeletePeriod();
  ["fuelVehicle","fineVehicle","manualFineVehicle","driverVehicle","repairVehicle","tripVehicle","maintenanceVehicle","unexpectedVehicle","leasingVehicle","vehicleCostVehicle"].forEach(id=>{const el=$(id);if(el)el.value=selectedVehicle;});
  $("fineVehicle").addEventListener("change",()=>{selectedVehicle=$("fineVehicle").value;$("manualFineVehicle").value=selectedVehicle;renderAll();});
  $("reportMonth").value=currentMonth();
  $("reportYear").value=currentMonth().slice(0,4);
  $("reportDay").value=$("reportTo").value=todayISO();
  $("reportFrom").value=currentMonth()+"-01";
  for(const id of ["reportPeriodSelect","reportMonth","reportDay","reportYear","reportFrom","reportTo"])$(id).onchange=renderReportRange;
  $("fuelGroupFilter").onchange=()=>{renderTables();renderSummaries();};
  $("leasingDate").value=todayISO();
  $("driverPeriod").value=currentMonth();
  $("vehicleCostDate").value=todayISO();
  $("vehicleEarningsMonth").value=currentMonth();
  $("vehicleEarningsMonth").addEventListener("change",renderVehicleMonthlyEarnings);
  $("vehicleEarningsSelect").addEventListener("change",renderVehicleMonthlyEarnings);

  renderAll();
  function setLocks(locked){
    const panel=$("depreciationMonth").closest(".panel");
    if(locked)panel.style.setProperty("display","none","important");
    else panel.style.removeProperty("display");
    document.querySelectorAll(".manual-panel,.import-panel,.fuel-control-panel,#repairPanelWheels").forEach(panel=>panel.inert=locked);
    document.querySelectorAll("#addVehicle,#deleteAllTrips,#exportAll,#clearGpsEvents").forEach(button=>button.disabled=locked);
  }
  setLocks(true);
  setCloudStatus("Только просмотр");
  let invite=window.takeFleetInvite?.()||"";
  const dialog=$("ownerDialog"),login=$("ownerLogin"),submit=$("enterOwner"),close=$("closeOwner"),message=$("loginStatus");
  $("openOwner").onclick=()=>{if(!ownerMode)dialog.showModal();};
  close.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(submit.disabled)e.preventDefault();};
  dialog.onclose=()=>{login.reset();message.textContent="";};
  login.onsubmit=async e=>{
    e.preventDefault();
    if(ownerMode||submit.disabled)return;
    submit.disabled=close.disabled=true;
    message.textContent="Проверяем доступ…";
    try{
      const username=$("ownerEmail").value.trim();
      const code=username;
      const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code)));
      if(Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")!=="0c9f0fd37063249e2eed7ce5d216a62c7e354934ffb95f2cbd0f804666bc6b9a"){
        message.textContent="Проверьте логин.";return;
      }
      trusted??=deviceClient();
      let {data:{session}}=await trusted.auth.getSession();
      if(session?.user?.id===ownerId)cloud=trusted;
      else{
        if(!invite){
          message.textContent="Откройте личную ссылку для входа на этом устройстве.";
          return;
        }
        cloud=trusted;
        const tokens=await viewer.functions.invoke("fleet-device-login",{body:{login:code,invite}});
        if(tokens.error||!tokens.data?.token_hash){message.textContent="Не удалось активировать вход. Проверьте соединение и срок действия ссылки.";return;}
        invite="";
        const response=await trusted.auth.verifyOtp({type:"email",token_hash:tokens.data.token_hash});
        session=response.data?.session;
      }
      const data={session,user:session?.user},error=!session;
      if(error||data.user?.id!==ownerId){
        if(data?.session)await cloud.auth.signOut({scope:"local"});
        message.textContent="Не удалось подтвердить доступ владельца.";
        return;
      }
      const row=await readSnapshot(true);
      $("lockOwner").hidden=cloud!==trusted;
      enableOwner(row);
      dialog.close();
    }catch{
      if(ownerMode){location.replace(location.pathname);return;}
      message.textContent="Не удалось подключиться. Попробуйте ещё раз.";
      cloud=viewer;
    }finally{

      submit.disabled=close.disabled=false;
    }
  };
  document.documentElement.dataset.ready="1";
  if(invite||new URLSearchParams(location.search).has("admin"))dialog.showModal();
  const gps=document.createElement("script");gps.src="gps.js?v=15";document.body.append(gps);
  setInterval(refreshCloudData,30000);
  window.addEventListener("focus",refreshCloudData);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refreshCloudData();});
})().catch(err=>{console.error(err);document.getElementById("gateStatus").textContent="Ошибка запуска. Обновите страницу.";});