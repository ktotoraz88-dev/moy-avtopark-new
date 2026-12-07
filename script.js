(() => {
  "use strict";
  const KEY = "my_fleet_full_v2";
  const SUPABASE_URL = "https://tmojdzjbjdjsltpbbpbn.supabase.co";
  const SUPABASE_KEY = "sb_publishable_38HFD0PHkhVhTvSiYxMY4Q_AIi7ZNos";
  const cloud = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY);
  const SHARED_FLEET_ID = "00000000-0000-4000-8000-000000000001";
  let cloudTimer = null, cloudBusy = false, cloudReady = false;
  const VEHICLES = ["М232ОТ716","М243ОТ716","М852ОХ716","М874ОХ716","М903ОХ716","Х033ТЕ716","Х561ТВ716"];
  const $ = id => document.getElementById(id);
  const money = n => new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2}).format(Number(n)||0) + " ₽";
  const qty = n => new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2}).format(Number(n)||0);
  const todayISO = () => new Date().toISOString().slice(0,10);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const blank = () => ({vehicles:VEHICLES.map(number=>({number,brand:"HOWO",type:"Самосвал",status:"Нет данных GPS",mileage:0})),fuel:[],fines:[],finance:[],drivers:[],repairs:[],trips:[],leasing:[],vehicleCosts:[],maintenancePlans:[],fuelNorms:{},monthlyMileage:{},depreciationRates:{}});
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY) || "null") || blank(); } catch { db = blank(); }
  const LEGACY_VEHICLE_NAMES = {"СА-01":"М232ОТ716","СА-02":"М243ОТ716","СА-03":"М852ОХ716","СА-04":"М874ОХ716","СА-05":"М903ОХ716","СА-06":"Х033ТЕ716","СА-07":"Х561ТВ716"};
  function migrateVehicleNames(value){
    if(Array.isArray(value)){value.forEach(migrateVehicleNames);return value;}
    if(!value||typeof value!=="object")return value;
    for(const key of Object.keys(value)){
      const next=LEGACY_VEHICLE_NAMES[key]||key;
      if(next!==key){value[next]=value[key];delete value[key];}
      const item=value[next];
      if(typeof item==="string"&&LEGACY_VEHICLE_NAMES[item])value[next]=LEGACY_VEHICLE_NAMES[item];
      else migrateVehicleNames(item);
    }
    return value;
  }
  migrateVehicleNames(db);
  for (const k of ["vehicles","fuel","fines","finance","drivers","repairs","trips","leasing","vehicleCosts","maintenancePlans"]) if (!Array.isArray(db[k])) db[k]=[];
  if (!db.fuelNorms || typeof db.fuelNorms !== "object") db.fuelNorms={};
  if (!db.monthlyMileage || typeof db.monthlyMileage !== "object") db.monthlyMileage={};
  if (!db.depreciationRates || typeof db.depreciationRates !== "object") db.depreciationRates={};
  if (!Array.isArray(db.maintenancePlans)) db.maintenancePlans=[];
  if (!Array.isArray(db.trips)) db.trips=[];
  if (!Array.isArray(db.leasing)) db.leasing=[];
  delete db.engineHours; db.vehicles.forEach(v=>{if(v&&typeof v==="object")delete v.engineHours;});
  VEHICLES.forEach(number=>{if(!db.vehicles.some(v=>v.number===number))db.vehicles.push({number,brand:"HOWO",type:"Самосвал",status:"Нет данных GPS",mileage:0});});
  let selectedVehicle = VEHICLES[0];

  function save(){
    localStorage.setItem(KEY,JSON.stringify(db)); renderAll();
    if (cloudReady) {
      clearTimeout(cloudTimer);
      cloudTimer=setTimeout(()=>syncToCloud(),700);
    }
  }
  async function syncToCloud(){
    if(!cloudReady || cloudBusy || !cloud) return;
    cloudBusy=true;
    try{
      const {error}=await cloud.from("fleet_app_data").upsert(
        {user_id:SHARED_FLEET_ID,data:db,updated_at:new Date().toISOString()},
        {onConflict:"user_id"}
      );
      if(error) throw error;
      setCloudStatus("Синхронизировано");
    }catch(e){setCloudStatus("Ошибка синхронизации: "+e.message);}
    finally{cloudBusy=false;}
  }
  function setCloudStatus(s){const el=$("cloudStatus");if(el)el.textContent=s;}
  async function initCloud(){
    if(!cloud){setCloudStatus("Не удалось загрузить облачную библиотеку");return;}
    setCloudStatus("Подключаюсь к облаку…");
    try{
      const {data,error}=await cloud.from("fleet_app_data").select("data").eq("user_id",SHARED_FLEET_ID).maybeSingle();
      if(error) throw error;
      if(data?.data && typeof data.data==="object"){
        db=data.data;
        migrateVehicleNames(db);
        for(const k of ["vehicles","fuel","fines","finance","drivers","repairs","trips","leasing","vehicleCosts","maintenancePlans"])if(!Array.isArray(db[k]))db[k]=[];
        if(!db.fuelNorms||typeof db.fuelNorms!=="object")db.fuelNorms={};
        if(!db.monthlyMileage||typeof db.monthlyMileage!=="object")db.monthlyMileage={};
        if(!db.depreciationRates||typeof db.depreciationRates!=="object")db.depreciationRates={};
        if(!Array.isArray(db.maintenancePlans))db.maintenancePlans=[];
        if(!Array.isArray(db.trips))db.trips=[];
        if(!Array.isArray(db.leasing))db.leasing=[];
        delete db.engineHours; db.vehicles.forEach(v=>{if(v&&typeof v==="object")delete v.engineHours;});
        VEHICLES.forEach(number=>{if(!db.vehicles.some(v=>v.number===number))db.vehicles.push({number,brand:"HOWO",type:"Самосвал",status:"Нет данных GPS",mileage:0});});
        localStorage.setItem(KEY,JSON.stringify(db));
        renderAll();
        cloudReady=true;
        setCloudStatus("Облачные данные загружены");
      }else{
        cloudReady=true;
        await syncToCloud();
        setCloudStatus("Данные этого устройства загружены в облако");
      }
    }catch(e){setCloudStatus("Ошибка облака: "+e.message);}
  }
  function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600);}
  function total(list,fn){return list.reduce((s,x)=>s+(Number(fn(x))||0),0);}
  function vFuel(v){return db.fuel.filter(x=>x.vehicle===v);}
  function vFines(v,type){return db.fines.filter(x=>x.vehicle===v&&(!type||x.type===type));}
  function vRepairs(v){return db.repairs.filter(x=>x.vehicle===v);}
  function vFinance(v,type){return db.finance.filter(x=>x.vehicle===v&&(!type||x.type===type));}
  function sumFuel(v){return total(vFuel(v),x=>x.amount);}
  function sumFine(v,type){return total(vFines(v,type),x=>x.amount);}
  function sumRepair(v){return total(vRepairs(v),x=>x.amount);}
  function sumFin(v,type){return total(vFinance(v,type),x=>x.amount);}
  const OVERHEAD_RATE=0.15;
  function revenueTotal(){return total(db.finance.filter(x=>x.type==='income'),x=>x.amount)+total(db.trips,x=>x.amount);}
  function overheadTotal(){return revenueTotal()*OVERHEAD_RATE;}
  function sumLeasing(v){return total(db.leasing.filter(x=>x.vehicle===v),x=>x.amount);}
  function sumVehicleCosts(v){return total(db.vehicleCosts.filter(x=>x.vehicle===v),x=>x.amount);}
  function depreciationRate(v){return Math.max(0,Number(db.depreciationRates?.[v])||0);}
  function depreciationForMonth(v,month){return Math.max(0,Number(db.monthlyMileage?.[month]?.[v])||0)*depreciationRate(v);}
  function depreciationForAll(v){let km=0;for(const entry of Object.values(db.monthlyMileage||{}))if(entry&&typeof entry==="object")km+=Math.max(0,Number(entry[v])||0);return km*depreciationRate(v);}
  function totalDepreciationForMonth(month){return total(VEHICLES,v=>depreciationForMonth(v,month));}
  function totalDepreciationAll(){return total(VEHICLES,v=>depreciationForAll(v));}
  function vehicleCostsForMonth(month){return db.vehicleCosts.filter(x=>String(x.date||"").slice(0,7)===month);}
  function options(id){const el=$(id);if(!el||el.tagName!=="SELECT")return;const previous=el.value;el.innerHTML=VEHICLES.map(v=>`<option value="${v}">${v}</option>`).join("");if(VEHICLES.includes(previous))el.value=previous;}
  function dateRu(d){if(!d)return "—";const x=new Date(d+"T00:00:00");return isNaN(x) ? d : x.toLocaleDateString("ru-RU");}
  function cardStat(label,value,note,icon){return `<div class="stat-card"><span class="stat-icon">${icon}</span><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></div>`;}
  function renderDashboard(){
    const fuel=total(db.fuel,x=>x.amount), fines=total(db.fines.filter(x=>x.type==="fine"),x=>x.amount), comm=total(db.fines.filter(x=>x.type==="commission"),x=>x.amount);
    const income=revenueTotal(), overhead=overheadTotal(), expenses=total(db.finance.filter(x=>x.type==="expense"),x=>x.amount)+fuel+fines+comm+total(db.repairs,x=>x.amount)+total(db.leasing,x=>x.amount)+total(db.vehicleCosts,x=>x.amount)+totalDepreciationAll()+overhead;
    $("dashboardStats").innerHTML=[
      cardStat("Машин в автопарке",db.vehicles.length,"Самосвалы HOWO","▤"),
      cardStat("Топливо всего",money(fuel),qty(total(db.fuel,x=>x.quantity))+" л","⛽"),
      cardStat("Штрафы и комиссии",money(fines+comm),"Штрафы: "+money(fines)+" · комиссии: "+money(comm),"₽"),
      cardStat("Финансовый результат",money(income-expenses),"Включены лизинг, документы, амортизация и накладные 15%","↗")
    ].join("");
    $("dashboardFleet").innerHTML=VEHICLES.map(v=>`<div class="mini-row"><div class="mini-left"><div class="truck-icon">🚛</div><div><b>${v}</b><small>HOWO · ${db.vehicles.find(x=>x.number===v)?.status||"Нет данных GPS"}${db.vehicles.find(x=>x.number===v)?.ignitionOn===true?" · зажигание включено":db.vehicles.find(x=>x.number===v)?.ignitionOn===false?" · зажигание выключено":""}</small></div></div><span class="amount">${money(sumFuel(v)+sumFine(v)+sumRepair(v)+sumLeasing(v)+sumVehicleCosts(v)+depreciationForAll(v))}</span></div>`).join("");
    const recent=[...db.fuel.map(x=>({...x,label:"Топливо"})),...db.fines.map(x=>({...x,label:x.type==="fine"?"Штраф":"Комиссия"})),...db.finance.map(x=>({...x,label:x.type==="income"?"Доход":"Расход"})),...db.repairs.map(x=>({...x,label:"Ремонт"})),...db.leasing.map(x=>({...x,label:"Лизинг"})),...db.vehicleCosts.map(x=>({...x,label:x.category||"Расход по машине"}))].sort((a,b)=>(b.date||"").localeCompare(a.date||"")).slice(0,6);
    $("recentOperations").innerHTML=recent.length?recent.map(x=>`<div class="recent-item"><div><b>${esc(x.label)} · ${esc(x.vehicle)}</b><small>${dateRu(x.date)} · ${esc(x.description||x.category||x.title||"")}</small></div><span class="amount">${money(x.amount)}</span></div>`).join(""):'<div class="empty-state">Операций пока нет.</div>';
  }
  function renderFleet(){
    $("vehicleGrid").innerHTML=VEHICLES.map(v=>`<button class="vehicle-card ${selectedVehicle===v?"selected":""}" data-vehicle="${v}"><div class="truck-icon">🚛</div><strong>${v}</strong><small>HOWO · Самосвал</small><div class="card-total">${money(sumFuel(v)+sumFine(v)+sumRepair(v)+sumLeasing(v)+sumVehicleCosts(v)+depreciationForAll(v))}</div><small>Учтённые расходы</small></button>`).join("");
    $("vehicleDetail").innerHTML=`<div class="vehicle-detail-head"><div><div class="eyebrow">КАРТОЧКА МАШИНЫ</div><h3>${selectedVehicle} · HOWO</h3></div><span class="pill">Выбрана</span></div><div class="detail-metrics">
      <div class="detail-metric"><small>Топливо</small><b>${money(sumFuel(selectedVehicle))}</b></div>
      <div class="detail-metric"><small>Штрафы</small><b>${money(sumFine(selectedVehicle,"fine"))}</b></div>
      <div class="detail-metric"><small>Комиссии</small><b>${money(sumFine(selectedVehicle,"commission"))}</b></div>
      <div class="detail-metric"><small>Ремонты</small><b>${money(sumRepair(selectedVehicle))}</b></div>\n      <div class="detail-metric"><small>Пробег по GPS</small><b>${(db.vehicles.find(x=>x.number===selectedVehicle)?.mileage>0)?qty(db.vehicles.find(x=>x.number===selectedVehicle).mileage)+" км":"—"}</b></div><div class="detail-metric"><small>Уровень топлива по GPS</small><b>${db.vehicles.find(x=>x.number===selectedVehicle)?.fuelLevel!=null?qty(db.vehicles.find(x=>x.number===selectedVehicle).fuelLevel)+(db.vehicles.find(x=>x.number===selectedVehicle).fuelUnit==="%"?" %":db.vehicles.find(x=>x.number===selectedVehicle).fuelUnit==="л"?" л":""):"—"}</b></div>
      <div class="detail-metric"><small>Расход по датчику</small><b>${db.vehicles.find(x=>x.number===selectedVehicle)?.fuelConsumption!=null?qty(db.vehicles.find(x=>x.number===selectedVehicle).fuelConsumption)+" "+(db.vehicles.find(x=>x.number===selectedVehicle).fuelConsumptionUnit||"л"):"Нет данных"}</b></div>
      <div class="detail-metric"><small>Зажигание</small><b>${typeof db.vehicles.find(x=>x.number===selectedVehicle)?.ignitionOn==="boolean"?(db.vehicles.find(x=>x.number===selectedVehicle).ignitionOn?"Включено":"Выключено"):"Нет данных датчика"}</b></div>
    </div><div class="section-toolbar" style="margin:18px 0 0"><p>Загрузить отчёт именно для ${selectedVehicle}</p><div><button class="btn btn-ghost" id="vehicleFuelGo">Загрузить топливо</button> <button class="btn btn-ghost" id="vehicleFineGo">Загрузить штрафы</button></div></div>`;
    $("vehicleFuelGo").onclick=()=>{navigate("fuel");$("fuelVehicle").value=selectedVehicle;};
    $("vehicleFineGo").onclick=()=>{navigate("fines");$("fineVehicle").value=selectedVehicle;};
  }
  function renderTables(){
    const selectedFuelVehicle=$("fuelVehicle")?.value||VEHICLES[0]; $("fuelTable").innerHTML=db.fuel.filter(x=>x.vehicle===selectedFuelVehicle).slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr><td>${dateRu(x.date)}</td><td>${esc(x.vehicle)}</td><td>${esc(x.product||"ДТ")}</td><td>${qty(x.quantity)} л</td><td>${money(x.amount)}</td><td>${esc(x.station||"—")}</td><td><button class="text-btn" data-delete-record="fuel" data-record-index="${db.fuel.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="7">Пока нет записей</td></tr>';
    const selectedFineVehicle=$("fineVehicle")?.value||VEHICLES[0]; $("fineTable").innerHTML=db.fines.filter(x=>x.vehicle===selectedFineVehicle).slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr><td>${dateRu(x.date)}</td><td>${esc(x.vehicle)}</td><td>${x.type==="fine"?"Штраф":"Комиссия"}</td><td>${money(x.amount)}</td><td>${esc(x.description||"—")}</td><td><button class="text-btn" data-delete-record="fines" data-record-index="${db.fines.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="6">Пока нет записей</td></tr>';
    $("financeTable").innerHTML=db.finance.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr><td>${dateRu(x.date)}</td><td>${esc(x.vehicle)}</td><td>${x.type==="income"?"Доход":"Расход"}</td><td>${esc(x.category)}</td><td>${money(x.amount)}</td><td>${esc(x.description||"—")}</td><td><button class="text-btn" data-delete-record="finance" data-record-index="${db.finance.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="7">Пока нет операций</td></tr>';
    $("leasingTable").innerHTML=db.leasing.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>"<tr><td>"+dateRu(x.date)+"</td><td>"+esc(x.vehicle)+"</td><td>"+money(x.amount)+"</td><td>"+esc(x.description||"—")+"</td><td><button class=\"text-btn\" data-delete-record=\"leasing\" data-record-index=\""+db.leasing.indexOf(x)+"\">Удалить</button></td></tr>").join("")||"<tr><td colspan=\"5\">Лизинговых платежей пока нет</td></tr>";
    $("repairTable").innerHTML=db.repairs.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr><td>${dateRu(x.date)}</td><td>${esc(x.vehicle)}</td><td>${esc(x.title)}</td><td>${money(x.amount)}</td><td>${esc(x.description||"—")}</td><td><button class="text-btn" data-delete-record="repairs" data-record-index="${db.repairs.indexOf(x)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="6">Пока нет ремонтов</td></tr>';
    $("driverTable").innerHTML=db.drivers.map((x,i)=>`<tr><td>${esc(x.name)}</td><td>${esc(x.vehicle)}</td><td>${esc(x.phone||"—")}</td><td>${money(x.salary||0)}</td><td>${esc(x.status)}</td><td><button class="text-btn" data-pay-driver="${i}">Выплатить</button> <button class="text-btn" data-delete-driver="${i}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="6">Водители ещё не добавлены</td></tr>';
    $("maintenanceTable").innerHTML=db.maintenancePlans.map((p,i)=>{const mileage=Number(db.vehicles.find(v=>v.number===p.vehicle)?.mileage)||0,due=Number(p.lastKm)+Number(p.intervalKm),left=due-mileage,state=mileage<=0?"Нет пробега":left<=0?"Просрочено":left<=500?"Скоро":"В норме";return '<tr><td>'+esc(p.vehicle)+'</td><td>'+esc(p.title)+'</td><td>'+qty(due)+'</td><td>'+ (mileage>0?qty(left):"—")+'</td><td>'+state+'</td><td><button class="text-btn" data-delete-maintenance="'+i+'">Удалить</button></td></tr>';}).join("")||'<tr><td colspan="6">График ТО ещё не задан</td></tr>';
    $("tripTable").innerHTML=db.trips.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(x=>`<tr><td>${dateRu(x.date)}</td><td><b>${esc(x.vehicle)}</b></td><td>${esc(x.driver||"—")}</td><td>${esc(x.cargo||"—")}</td><td>${esc(x.from||"—")}</td><td>${esc(x.to||"—")}</td><td>${x.mileage?qty(x.mileage):"—"}</td><td>${x.amount?money(x.amount):"—"}</td><td><button class="text-btn" data-delete-trip="${esc(x.id)}">Удалить</button></td></tr>`).join("")||'<tr><td colspan="9">Рейсов пока нет. Добавьте первый рейс выше.</td></tr>';
    $("tripStats").innerHTML=[cardStat("Всего рейсов",db.trips.length,"Все внесённые поездки","⇄"),cardStat("Пробег по рейсам",qty(total(db.trips,x=>x.mileage))+" км","Сумма указанного пробега","↗"),cardStat("Оплата за рейсы",money(total(db.trips,x=>x.amount)),"Сумма указанной оплаты","₽")].join("");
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
      return `<tr><td><b>${v}</b></td><td><input class="compact-input" type="number" min="0" step="0.1" placeholder="Например, 38" data-fuel-norm="${v}" value="${norm||""}"></td><td><input class="compact-input" type="number" min="0" step="1" placeholder="Пробег, км" data-month-mileage="${v}" value="${km||""}"></td><td>${qty(liters)} л</td><td>${avg?qty(avg)+" л / 100 км":"—"}</td><td>${status}</td><td><button class="btn btn-ghost btn-small" data-save-fuel-control="${v}">Сохранить</button></td></tr>`;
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
      const rate=depreciationRate(v),km=Math.max(0,Number(db.monthlyMileage?.[month]?.[v])||0);
      return `<tr><td><b>${v}</b></td><td><input class="compact-input" type="number" min="0" step="0.01" data-depreciation-rate="${v}" value="${rate||""}" placeholder="₽ за 1 км"></td><td><input class="compact-input" type="number" min="0" step="1" data-depreciation-km="${v}" value="${km||""}" placeholder="Пробег за месяц"></td><td>${money(rate*km)}</td><td><button class="btn btn-ghost btn-small" data-save-depreciation="${v}">Сохранить</button></td></tr>`;
    }).join("");
  }
  function saveDepreciation(vehicle){
    const month=$("depreciationMonth").value||currentMonth();
    const rateInput=document.querySelector(`[data-depreciation-rate="${vehicle}"]`);
    const kmInput=document.querySelector(`[data-depreciation-km="${vehicle}"]`);
    const rate=Number(rateInput?.value||0),km=Number(kmInput?.value||0);
    if(!Number.isFinite(rate)||!Number.isFinite(km)||rate<0||km<0){toast("Ставка и пробег не могут быть отрицательными.");return;}
    if(rate>0)db.depreciationRates[vehicle]=rate;else delete db.depreciationRates[vehicle];
    if(!db.monthlyMileage[month])db.monthlyMileage[month]={};
    if(km>0)db.monthlyMileage[month][vehicle]=km;else delete db.monthlyMileage[month][vehicle];
    save();
    $("depreciationMessage").textContent=`Сохранено: ${vehicle}. Амортизация за ${month}: ${money(rate*km)}.`;
  }
  function renderSummaries(){
    const selectedFuelVehicle=$("fuelVehicle")?.value||VEHICLES[0], selectedFineVehicle=$("fineVehicle")?.value||VEHICLES[0];
    const vehicleFuel=db.fuel.filter(x=>x.vehicle===selectedFuelVehicle), vehicleFines=db.fines.filter(x=>x.vehicle===selectedFineVehicle);
    const liters=total(vehicleFuel,x=>x.quantity),fuel=total(vehicleFuel,x=>x.amount);
    const fines=total(vehicleFines.filter(x=>x.type==="fine"),x=>x.amount),comm=total(vehicleFines.filter(x=>x.type==="commission"),x=>x.amount);
    $("fuelStats").innerHTML=[cardStat("Топливо · "+selectedFuelVehicle,qty(liters)+" л","По выбранной машине","⛽"),cardStat("Сумма топлива",money(fuel),"Выбранная машина · с учётом скидок","₽"),cardStat("Количество операций",vehicleFuel.length,"Записи выбранной машины","▤")].join("");
    $("fineStats").innerHTML=[cardStat("Штрафы · "+selectedFineVehicle,money(fines),"Выбранная машина · без комиссий","!"),cardStat("Комиссии",money(comm),"Выбранная машина","₽"),cardStat("Всего записей",vehicleFines.length,"Штрафы + комиссии выбранной машины","▤")].join("");
    const income=revenueTotal();
    const expenses=total(db.finance.filter(x=>x.type==="expense"),x=>x.amount)+overheadTotal()+total(db.leasing,x=>x.amount)+total(db.fuel,x=>x.amount)+total(db.fines,x=>x.amount)+total(db.repairs,x=>x.amount)+total(db.vehicleCosts,x=>x.amount)+totalDepreciationAll();
    $("financeStats").innerHTML=[cardStat("Доходы",money(income),"Поступления и оплата рейсов","↗"),cardStat("Расходы",money(expenses),"Включая документы и расчётную амортизацию","↘"),cardStat("Баланс",money(income-expenses),"Доходы минус учтённые расходы","=")].join("");
    renderFuelControl();
    renderVehicleCostsPage();
    $("reportTable").innerHTML=VEHICLES.map(v=>{
      const trips=db.trips.filter(x=>x.vehicle===v),inc=sumFin(v,"income")+total(trips,x=>x.amount);
      const exp=sumFin(v,"expense"),fuelCost=sumFuel(v),fine=sumFine(v,"fine"),commission=sumFine(v,"commission");
      const repair=sumRepair(v),leasing=sumLeasing(v),vehicleCosts=sumVehicleCosts(v),depreciation=depreciationForAll(v);
      const overhead=inc*OVERHEAD_RATE,allExp=exp+fuelCost+fine+commission+repair+leasing+vehicleCosts+depreciation+overhead;
      return `<tr><td><b>${v}</b></td><td>${qty(total(vFuel(v),x=>x.quantity))}</td><td>${money(fuelCost)}</td><td>${money(fine)}</td><td>${money(commission)}</td><td>${money(repair)}</td><td>${money(vehicleCosts)}</td><td>${money(leasing)}</td><td>${money(depreciation)}</td><td>${money(overhead)}</td><td>${money(inc)}</td><td>${money(allExp)}</td><td class="${inc-allExp>=0?"positive":"negative"}">${money(inc-allExp)}</td></tr>`;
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
  function renderDailyReport(){
    const date=$("dailyReportDate")?.value||todayISO();
    const trips=db.trips.filter(x=>x.date===date),fuel=db.fuel.filter(x=>x.date===date),fines=db.fines.filter(x=>x.date===date);
    const finance=db.finance.filter(x=>x.date===date),repairs=db.repairs.filter(x=>x.date===date),leasing=db.leasing.filter(x=>x.date===date);
    const vehicleCosts=db.vehicleCosts.filter(x=>x.date===date);
    const income=total(finance.filter(x=>x.type==="income"),x=>x.amount)+total(trips,x=>x.amount);
    const dailyDepreciation=total(trips,x=>Math.max(0,Number(x.mileage)||0)*depreciationRate(x.vehicle));
    const expense=total(finance.filter(x=>x.type==="expense"),x=>x.amount)+total(fuel,x=>x.amount)+total(fines,x=>x.amount)+total(repairs,x=>x.amount)+total(leasing,x=>x.amount)+total(vehicleCosts,x=>x.amount)+dailyDepreciation+income*OVERHEAD_RATE;
    const stats=$("dailyReportStats");
    if(stats)stats.innerHTML=bigFinanceCards(income,expense,"За "+dateRu(date))+[cardStat("Рейсы",trips.length,"За выбранный день","⇄"),cardStat("Пробег по рейсам",qty(total(trips,x=>x.mileage))+" км","Внесённый пробег","↗"),cardStat("Топливо",money(total(fuel,x=>x.amount)),qty(total(fuel,x=>x.quantity))+" л","⛽")].join("");
    const details=$("dailyReportDetails");
    if(details)details.innerHTML='<div class="recent-item"><div><b>Операции за '+dateRu(date)+'</b><small>Штрафы и комиссии: '+fines.length+' · ремонты: '+repairs.length+' · страховки/тахограф/прочее: '+vehicleCosts.length+' · амортизация по пробегу рейсов: '+money(dailyDepreciation)+'</small></div></div>';
  }
  function bigFinanceCards(income,expense,note){return '<div class="finance-big-grid"><div class="finance-big-card"><span>Доход</span><strong>'+money(income)+'</strong><small>'+note+'</small></div><div class="finance-big-card"><span>Расход</span><strong>'+money(expense)+'</strong><small>Все учтённые затраты и расчётная амортизация</small></div><div class="finance-big-card profit"><span>Чистая прибыль</span><strong>'+money(income-expense)+'</strong><small>Доход минус расход</small></div></div>';}
  function reportPeriod(month){
    const leasing=db.leasing.filter(x=>String(x.date||"").slice(0,7)===month),trips=db.trips.filter(x=>String(x.date||"").slice(0,7)===month);
    const fuel=db.fuel.filter(x=>String(x.date||"").slice(0,7)===month),fines=db.fines.filter(x=>String(x.date||"").slice(0,7)===month);
    const finance=db.finance.filter(x=>String(x.date||"").slice(0,7)===month),repairs=db.repairs.filter(x=>String(x.date||"").slice(0,7)===month),vehicleCosts=vehicleCostsForMonth(month);
    const income=total(finance.filter(x=>x.type==="income"),x=>x.amount)+total(trips,x=>x.amount),overhead=income*OVERHEAD_RATE,depreciation=totalDepreciationForMonth(month);
    const expense=total(finance.filter(x=>x.type==="expense"),x=>x.amount)+total(fuel,x=>x.amount)+total(fines,x=>x.amount)+total(repairs,x=>x.amount)+total(leasing,x=>x.amount)+total(vehicleCosts,x=>x.amount)+depreciation+overhead;
    return {income,expense,overhead,depreciation,leasing,trips,fuel,fines,finance,repairs,vehicleCosts};
  }
  function renderMonthlyReport(){
    const month=$("monthlyReportMonth")?.value||currentMonth(),r=reportPeriod(month),el=$("monthlyReportStats");if(!el)return;
    const profit=r.income-r.expense,fmt=money;
    el.innerHTML='<div class="monthly-kpis"><div class="monthly-kpi income"><span>ОБЩИЙ ДОХОД</span><strong>'+fmt(r.income)+'</strong><small>Поступления и оплаченные рейсы</small></div><div class="monthly-kpi expense"><span>ОБЩИЙ РАСХОД</span><strong>'+fmt(r.expense)+'</strong><small>Документы и расчётная амортизация включены</small></div><div class="monthly-kpi profit"><span>ФИНАНСОВЫЙ РЕЗУЛЬТАТ</span><strong>'+fmt(profit)+'</strong><small>'+(profit>=0?'Положительный итог месяца':'Расходы выше доходов')+'</small></div></div>';
    const cats=[{name:"Топливо",v:total(r.fuel,x=>x.amount)},{name:"Штрафы и комиссии",v:total(r.fines,x=>x.amount)},{name:"Ремонт",v:total(r.repairs,x=>x.amount)},{name:"Лизинг",v:total(r.leasing,x=>x.amount)},{name:"Страховка, тахограф и документы",v:total(r.vehicleCosts,x=>x.amount)},{name:"Амортизация (оценка)",v:r.depreciation},{name:"Накладные расходы 15%",v:r.overhead},{name:"Прочие расходы",v:total(r.finance.filter(x=>x.type==="expense"),x=>x.amount)}].filter(x=>x.v>0);
    const chart=$("monthlyExpenseChart");if(chart){const max=Math.max(1,...cats.map(x=>x.v));chart.innerHTML=cats.length?cats.map(x=>'<div class="expense-row"><div class="expense-label"><span>'+x.name+'</span><b>'+fmt(x.v)+'</b></div><div class="expense-track"><i style="width:'+Math.max(3,x.v/max*100)+'%"></i></div></div>').join(""):'<p class="monthly-empty">Расходов за выбранный месяц пока нет.</p>';}
    const body=$("monthlyVehicleRows");if(body)body.innerHTML=VEHICLES.map(n=>{
      const trips=r.trips.filter(x=>x.vehicle===n),fin=r.finance.filter(x=>x.vehicle===n),fuel=r.fuel.filter(x=>x.vehicle===n),fines=r.fines.filter(x=>x.vehicle===n),repairs=r.repairs.filter(x=>x.vehicle===n),costs=r.vehicleCosts.filter(x=>x.vehicle===n);
      const inc=total(fin.filter(x=>x.type==="income"),x=>x.amount)+total(trips,x=>x.amount);
      const exp=total(fin.filter(x=>x.type==="expense"),x=>x.amount)+total(fuel,x=>x.amount)+total(fines,x=>x.amount)+total(repairs,x=>x.amount)+total(costs,x=>x.amount)+total(r.leasing.filter(x=>x.vehicle===n),x=>x.amount)+depreciationForMonth(n,month)+inc*OVERHEAD_RATE;
      return '<tr><td><strong>'+n+'</strong></td><td>'+fmt(inc)+'</td><td>'+fmt(exp)+'</td><td class="'+(inc-exp>=0?"positive":"negative")+'">'+fmt(inc-exp)+'</td></tr>';
    }).join("");
  }
  function exportMonthlyReport(){
    const month=$("monthlyReportMonth")?.value||currentMonth(),r=reportPeriod(month),rows=[["Раздел","Машина","Описание","Количество","Сумма, ₽"]];
    for(const x of r.trips)rows.push(["Рейс",x.vehicle,(x.from||"")+" — "+(x.to||""),x.mileage,x.amount]);
    for(const x of r.fuel)rows.push(["Топливо",x.vehicle,x.product,x.quantity,x.amount]);
    for(const x of r.fines)rows.push([x.type==="fine"?"Штраф":"Комиссия",x.vehicle,x.description,"",x.amount]);
    for(const x of r.finance)rows.push([x.type==="income"?"Доход":"Расход",x.vehicle,x.category,"",x.amount]);
    for(const x of r.repairs)rows.push(["Ремонт",x.vehicle,x.title,"",x.amount]);
    for(const x of r.vehicleCosts)rows.push([x.category,x.vehicle,x.description,x.validUntil||"",x.amount]);
    for(const x of r.leasing)rows.push(["Лизинг",x.vehicle,x.description,"",x.amount]);
    for(const v of VEHICLES){const km=Math.max(0,Number(db.monthlyMileage?.[month]?.[v])||0),amount=depreciationForMonth(v,month);if(amount>0)rows.push(["Амортизация (оценка)",v,qty(km)+" км × "+money(depreciationRate(v))+"/км",km,amount]);}
    rows.push(["Накладные расходы 15%","Все машины","15% от доходов","",r.overhead]);downloadCSV("otchet-"+month+".csv",rows);
  }
  function exportDailyReport(){
    const date=$("dailyReportDate").value||todayISO(),rows=[["Раздел","Машина","Описание","Количество","Сумма, ₽"]];
    const trips=db.trips.filter(x=>x.date===date),dayIncome=total(db.finance.filter(x=>x.date===date&&x.type==="income"),x=>x.amount)+total(trips,x=>x.amount);
    for(const x of trips)rows.push(["Рейс",x.vehicle,(x.from||"")+" — "+(x.to||""),x.mileage,x.amount]);
    for(const x of db.fuel.filter(x=>x.date===date))rows.push(["Топливо",x.vehicle,x.product,x.quantity,x.amount]);
    for(const x of db.fines.filter(x=>x.date===date))rows.push([x.type==="fine"?"Штраф":"Комиссия",x.vehicle,x.description,"",x.amount]);
    for(const x of db.finance.filter(x=>x.date===date))rows.push([x.type==="income"?"Доход":"Расход",x.vehicle,x.category,"",x.amount]);
    for(const x of db.repairs.filter(x=>x.date===date))rows.push(["Ремонт",x.vehicle,x.title,"",x.amount]);
    for(const x of db.leasing.filter(x=>x.date===date))rows.push(["Лизинг",x.vehicle,x.description,"",x.amount]);
    for(const x of db.vehicleCosts.filter(x=>x.date===date))rows.push([x.category,x.vehicle,x.description||"",x.validUntil||"",x.amount]);
    for(const v of VEHICLES){const km=total(trips.filter(x=>x.vehicle===v),x=>Math.max(0,Number(x.mileage)||0)),amount=km*depreciationRate(v);if(amount>0)rows.push(["Амортизация (оценка)",v,qty(km)+" км × "+money(depreciationRate(v))+"/км",km,amount]);}
    rows.push(["Накладные расходы 15%","Все машины","15% от доходов за день","",dayIncome*OVERHEAD_RATE]);downloadCSV("otchet-"+date+".csv",rows);
  }
  function renderAll(){renderDashboard();renderFleet();renderTables();renderSummaries();renderFleetAlerts();renderMonthlyReport();}
  window.updateFleetMileageFromGps = function(records){
    if(!Array.isArray(records)||!records.length)return 0;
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
    if(changed)save();
    return changed;
  };
  function navigate(page){document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+page));document.querySelectorAll(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.page===page));const names={dashboard:"Главная",fleet:"Автопарк",fuel:"Топливо",fines:"Штрафы и комиссии",finance:"Финансы",leasing:"Лизинг","vehicle-costs":"Документы и амортизация",drivers:"Водители",repairs:"Ремонты",gps:"GPS-мониторинг",trips:"Рейсы",reports:"Отчёты"};$("pageTitle").textContent=names[page]||"Мой автопарк";$("sidebar").classList.remove("open");}
  $("navigation").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(b)navigate(b.dataset.page);});
  document.addEventListener("click",e=>{const g=e.target.closest("[data-goto]");if(g)navigate(g.dataset.goto);const v=e.target.closest("[data-vehicle]");if(v){selectedVehicle=v.dataset.vehicle;renderFleet();}const m=e.target.closest("[data-delete-maintenance]");if(m){db.maintenancePlans.splice(Number(m.dataset.deleteMaintenance),1);save();}const pay=e.target.closest("[data-pay-driver]");if(pay){const driver=db.drivers[Number(pay.dataset.payDriver)];if(driver){const amount=Number(driver.salary)||0;if(amount<=0){toast("Сначала укажите оклад водителя.");return;}db.finance.push({id:crypto.randomUUID(),vehicle:driver.vehicle,type:"expense",category:"Зарплата водителя",amount,date:$("driverPayDate").value||todayISO(),description:driver.name});save();toast("Зарплата добавлена в расходы.");}}const d=e.target.closest("[data-delete-driver]");if(d){const removed=db.drivers[Number(d.dataset.deleteDriver)];if(removed){const v=db.vehicles.find(x=>x.number===removed.vehicle);if(v&&v.assignedDriver===removed.name)delete v.assignedDriver;}db.drivers.splice(Number(d.dataset.deleteDriver),1);save();}const rec=e.target.closest("[data-delete-record]");if(rec){const kind=rec.dataset.deleteRecord,index=Number(rec.dataset.recordIndex);if(["fuel","fines","finance","repairs","leasing","vehicleCosts"].includes(kind)&&Number.isInteger(index)&&index>=0&&index<db[kind].length){if(window.confirm("Удалить эту запись?")){db[kind].splice(index,1);save();toast("Запись удалена.");}}}const t=e.target.closest("[data-delete-trip]");if(t){db.trips=db.trips.filter(x=>String(x.id)!==String(t.dataset.deleteTrip));save();}});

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
    const kinds=scope==="fuel"?["fuel"]:scope==="fine"||scope==="commission"?["fines"]:allKinds;
    const matches=(kind,x)=>bulkDeleteMatches(x,vehicle,period,dateValue)&&
      (scope!=="fine"||kind!=="fines"||x.type==="fine")&&
      (scope!=="commission"||kind!=="fines"||x.type==="commission");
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
    const labels={fuel:"Топливо",fine:"Штрафы",commission:"Комиссии",finance:"Финансы",repairs:"Ремонты",trips:"Рейсы",leasing:"Лизинг",vehicleCosts:"Страховка, тахограф и прочие расходы"};
    const activeKeys=scope==="all"?Object.keys(counts):scope==="fuel"?["fuel"]:scope==="fine"?["fine"]:["commission"];
    const breakdown=activeKeys.map(key=>labels[key]+": "+counts[key]).join("\n");
    if(!window.confirm("Удалить "+totalCount+" записей машины "+vehicle+" "+periodLabel+"?\n\n"+breakdown+"\n\nПосле синхронизации отменить удаление будет нельзя."))return;
    for(const kind of kinds)db[kind]=db[kind].filter(x=>!matches(kind,x));
    save();
    $("bulkDeleteMessage").textContent="Удалено записей: "+totalCount+" ("+breakdown.replace(/\n/g," · ")+").";
    toast("Выбранные записи машины удалены.");
  });

  $("menuToggle").onclick=()=>$("sidebar").classList.toggle("open");
  $("addTrip").onclick=()=>{
    const trip={id:crypto.randomUUID(),date:$("tripDate").value||todayISO(),vehicle:$("tripVehicle").value,driver:$("tripDriver").value.trim(),cargo:$("tripCargo").value.trim(),from:$("tripFrom").value.trim(),to:$("tripTo").value.trim(),mileage:Number($("tripMileage").value||0),amount:Number($("tripAmount").value||0),note:$("tripNote").value.trim()};
    if(!trip.vehicle||(!trip.from&&!trip.to&&!trip.cargo)){$("tripMessage").textContent="Укажите хотя бы груз или пункт отправления/назначения.";return;}
    if(trip.mileage<0||trip.amount<0||!Number.isFinite(trip.mileage)||!Number.isFinite(trip.amount)){$("tripMessage").textContent="Проверьте пробег и оплату.";return;}
    db.trips.push(trip);save();
    ["tripDriver","tripCargo","tripFrom","tripTo","tripMileage","tripAmount","tripNote"].forEach(id=>$(id).value="");
    $("tripDate").value=todayISO();
    $("tripMessage").textContent="Рейс сохранён.";toast("Рейс добавлен.");
  };
  $("tripVehicle").addEventListener("change",()=>{const d=db.drivers.find(x=>x.vehicle===$("tripVehicle").value&&x.status==="Работает");$("tripDriver").value=d?.name||"";});
  $("driverVehicle").addEventListener("change",()=>{const d=db.drivers.find(x=>x.vehicle===$("driverVehicle").value);if(d){$("driverName").value=d.name;$("driverPhone").value=d.phone||"";$("driverSalary").value=d.salary||"";$("driverStatus").value=d.status||"Работает";}});
  $("maintenanceVehicle").value=selectedVehicle;
  $("maintenanceLastKm").placeholder="Текущий GPS-пробег: "+(db.vehicles.find(v=>v.number===selectedVehicle)?.mileage||"нет данных");
  $("fuelControlMonth").addEventListener("change",renderFuelControl);
  
  
  $("fuelControlTable").addEventListener("click",e=>{const b=e.target.closest("[data-save-fuel-control]");if(b)saveFuelControl(b.dataset.saveFuelControl);});
  $("addVehicle").onclick=()=>toast("В этой версии предусмотрены семь машин Государственные номера. Дополнительные карточки можно добавить в следующем обновлении.");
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
  function importVehicle(row,selectorId){
    const norm=value=>String(value??"").toUpperCase().replace(/[\\s-]/g,"");
    for(const cell of row){const text=norm(cell);const found=VEHICLES.find(v=>text===norm(v)||text.includes(norm(v)));if(found)return found;}
    return $(selectorId)?.value||VEHICLES[0];
  }
  function parseDateCell(v){if(v instanceof Date&&!isNaN(v))return v.toISOString().slice(0,10);if(typeof v==="number"&&v>20000&&window.XLSX){const d=XLSX.SSF.parse_date_code(v);if(d)return `${d.y}-${String(d.m).padStart(2,"0")}-${String(d.d).padStart(2,"0")}`;}const s=String(v??"");let m=s.match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);if(m){let y=m[3].length===2?"20"+m[3]:m[3];return `${y}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`;}return "";}
  function parseDelimitedLine(line,delimiter){const out=[];let cell="",quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(ch===delimiter&&!quoted){out.push(cell);cell="";}else cell+=ch;}out.push(cell);return out;}
  async function readRows(file){if(!file)throw new Error("Сначала выберите Excel-файл.");const buf=await file.arrayBuffer();if(file.name.toLowerCase().endsWith(".csv")){let txt=new TextDecoder("utf-8").decode(buf);if(txt.charCodeAt(0)===0xFEFF)txt=txt.slice(1);const lines=txt.split(/\r?\n/).filter(line=>line.trim());if(!lines.length)return [];const sample=lines.slice(0,5);const delimiters=[";","\t",","];const score=d=>sample.reduce((n,line)=>n+parseDelimitedLine(line,d).length-1,0);const delimiter=delimiters.sort((a,b)=>score(b)-score(a))[0];return lines.map(line=>parseDelimitedLine(line,delimiter));}if(!window.XLSX)throw new Error("Не загрузилась библиотека чтения Excel. Проверьте подключение к интернету и обновите страницу.");const wb=XLSX.read(buf,{type:"array",cellDates:true});const ws=wb.Sheets[wb.SheetNames[0]];return XLSX.utils.sheet_to_json(ws,{header:1,defval:"",raw:true});}
    function fuelRow(row){
    // Формат отчёта ППР: A — дата, C — топливо, E — литры,
    // F — цена, G — цена со скидкой, I — сумма без скидки,
    // M — скидка (обычно отрицательная), O — сумма со скидкой, S — АЗС.
    const productIndex=row.findIndex(c=>["ДТ","ДТ2","ДИЗЕЛЬНОЕ ТОПЛИВО"].includes(String(c??"").trim().toUpperCase()));
    if(productIndex<0)return null;
    const date=parseDateCell(row[0])||row.map(cell=>{if(cell instanceof Date)return parseDateCell(cell);if(typeof cell==="string"&&/^\s*(?:\d{1,2}[./]\d{1,2}[./]\d{2,4}|\d{4}[-.]\d{1,2}[-.]\d{1,2})/.test(cell))return parseDateCell(cell);return "";}).find(Boolean)||"";
    if(!date)return null;
    const q=parseNum(row[4]);
    const unit=parseNum(row[6])||parseNum(row[5]);
    let amount=parseNum(row[14]);
    if(amount<=0){
      const gross=parseNum(row[8]);
      const discount=parseNum(row[12]);
      amount=gross>0?gross+discount:0;
    }
    if(q<=0||amount<=0)return null;
    const station=String(row[18]??row.slice(18).find(c=>String(c??"").trim())??"").trim();
    return {id:crypto.randomUUID(),vehicle:importVehicle(row,"fuelVehicle"),type:"fuel",date,product:String(row[productIndex]).trim(),quantity:q,unitPrice:unit,amount:Math.round(amount*100)/100,station,description:station};
  }
  function fineHeaderText(value){
    return String(value??"").toLowerCase().replace(/ё/g,"е").replace(/[№#]/g," ").replace(/\s+/g," ").trim();
  }
  function findFineHeader(rows){
    let best={index:-1,headers:[],score:0};
    for(let i=0;i<Math.min(rows.length,30);i++){
      const headers=rows[i].map(fineHeaderText);
      const hasDate=headers.some(h=>/дат/.test(h));
      const hasMoney=headers.some(h=>/(сумм|штраф|комисс|начислен|к оплате|amount|руб)/.test(h));
      const score=(hasDate?2:0)+(hasMoney?2:0)+headers.filter(h=>/штраф|комисс|сумм/.test(h)).length;
      if(hasDate&&hasMoney&&score>best.score)best={index:i,headers,score};
    }
    return best;
  }
  function parseFineDate(value,allowExcelSerial=false){
    if(value instanceof Date&&!isNaN(value))return value.toISOString().slice(0,10);
    if(typeof value==="number")return allowExcelSerial?parseDateCell(value):"";
    const text=String(value??"").trim();
    const iso=text.match(/^(\d{4})[-.](\d{1,2})[-.](\d{1,2})(?:\D|$)/);
    if(iso)return iso[1]+"-"+String(iso[2]).padStart(2,"0")+"-"+String(iso[3]).padStart(2,"0");
    return parseDateCell(text);
  }
  function fineRow(row,headers=[]){
    const joined=row.map(c=>String(c??"")).join(" ").toLowerCase();
    if(!joined.trim()||/(итого|всего за период|общая сумма|итоговая сумма|сумма за период)/i.test(joined))return null;
    const isCommission=/комисс|комиссия/.test(joined),isFine=/штраф/.test(joined);
    if(!isCommission&&!isFine)return null;

    const headerTexts=headers.map(fineHeaderText);
    let dateIndex=headerTexts.findIndex(h=>/дат/.test(h));
    let date=dateIndex>=0?parseFineDate(row[dateIndex],true):"";
    if(!date){
      dateIndex=-1;
      for(let i=0;i<row.length;i++){
        const cell=row[i];
        if(cell instanceof Date || (typeof cell==="string"&&/\d{1,2}[./]\d{1,2}[./]\d{2,4}/.test(cell)) || (typeof cell==="string"&&/^\d{4}[-.]\d{1,2}[-.]\d{1,2}/.test(cell))){
          date=parseFineDate(cell,false);dateIndex=i;if(date)break;
        }
      }
    }
    if(!date&&typeof row[0]==="number"){date=parseFineDate(row[0],true);if(date)dateIndex=0;}
    if(!date)return null;

    const moneyValue=value=>{
      if(value==null||value instanceof Date)return 0;
      const raw=String(value).trim();
      if(!raw||/^\[.*\]$/.test(raw)||/^\d+\s*\/\s*\d+$/.test(raw)||/^\d{1,2}[./]\d{1,2}[./]\d{2,4}$/.test(raw))return 0;
      if(VEHICLES.some(v=>raw.toUpperCase().replace(/[\s-]/g,"")===v.toUpperCase()))return 0;
      const cleaned=raw.replace(/[\s\u00a0\u202f]/g,"").replace(/[₽]/g,"").replace(/руб(?:лей|ля)?/ig,"");
      if(typeof value!=="number"&&!/^[+-]?\d+(?:[.,]\d+)?$/.test(cleaned))return 0;
      if(typeof value!=="number"&&/^\d{7,}$/.test(cleaned))return 0;
      const number=parseNum(value);
      return number>0?number:0;
    };

    let amount=0;
    if(headers.length){
      const preferred=[];
      for(let i=0;i<headerTexts.length;i++){
        const h=headerTexts[i];
        if(dateIndex===i||/(номер|протокол|постановлен|идентификатор|госномер|тип|описан|статус|дата|время|оплачен|уплачен|остаток|скидк|возврат)/.test(h))continue;
        if(isCommission&&/комисс/.test(h))preferred.push(i);
        else if(!isCommission&&/(сумм.{0,20}штраф|штраф.{0,20}(сумм|размер|начислен)|размер.{0,20}штраф)/.test(h))preferred.unshift(i);
      }
      if(!preferred.length){
        for(let i=0;i<headerTexts.length;i++){
          const h=headerTexts[i];
          if(dateIndex===i||/(номер|протокол|постановлен|идентификатор|госномер|тип|описан|статус|дата|время|оплачен|уплачен|остаток|скидк|возврат|комисс)/.test(h))continue;
          if(/сумм|начислен|к оплате|размер|amount|руб|итого/.test(h))preferred.push(i);
        }
      }
      for(const index of preferred){amount=moneyValue(row[index]);if(amount>0)break;}
    }
    if(amount<=0){
      const candidates=[];
      for(let i=0;i<row.length;i++){
        if(i===dateIndex)continue;
        const n=moneyValue(row[i]);
        if(n>0)candidates.push(n);
      }
      if(candidates.length)amount=Math.max(...candidates);
    }
    if(amount<=0)return null;
    const desc=row.map((c,i)=>({c,i})).filter(x=>String(x.c??"").trim()&&x.i!==dateIndex).map(x=>String(x.c).trim()).join(" · ");
    // The selected vehicle is the default for this import; a plate explicitly found in the row is retained.
    const vehicle=importVehicle(row,"fineVehicle");
    return {id:crypto.randomUUID(),vehicle,type:isCommission?"commission":"fine",date,amount:Math.round(amount*100)/100,description:desc.slice(0,240)};
  }
    function duplicate(list,x){return list.some(y=>y.vehicle===x.vehicle&&y.date===x.date&&y.amount===x.amount&&y.type===x.type&&(y.quantity||0)===(x.quantity||0)&&(y.product||"")===(x.product||"")&&(y.description||"")===(x.description||""));}
  $("importFuel").onclick=async()=>{
    const msg=$("fuelImportMessage");msg.className="message";msg.textContent="Читаю файл…";
    try{
      const rows=await readRows($("fuelFile").files[0]),parsed=rows.map(fuelRow).filter(Boolean),added=[];
      for(const x of parsed)if(!duplicate(db.fuel,x)){db.fuel.push(x);added.push(x);}
      save();
      msg.textContent=`Распознано строк: ${parsed.length}; добавлено новых: ${added.length}; дублей: ${parsed.length-added.length}. Новые записи: ${qty(total(added,x=>x.quantity))} л на ${money(total(added,x=>x.amount))}. Машина: ${$("fuelVehicle").value}. Сравните итог с отчётом ППР.`;
      if(!parsed.length){msg.className="message error";msg.textContent="Не найдены строки ДТ/ДТ2. Проверьте формат ППР и расположение столбцов.";}
    }catch(e){msg.className="message error";msg.textContent=e.message;}
  };
  $("importFines").onclick=async()=>{
    const msg=$("fineImportMessage");msg.className="message";msg.textContent="Читаю файл…";
    try{
      const rows=await readRows($("fineFile").files[0]);
      const header=findFineHeader(rows);
      const parsed=rows.map((row,index)=>index===header.index?null:fineRow(row,header.headers)).filter(Boolean);
      const added=[];
      for(const x of parsed)if(!duplicate(db.fines,x)){db.fines.push(x);added.push(x);}
      save();
      const fineRows=added.filter(x=>x.type==="fine"),commissionRows=added.filter(x=>x.type==="commission");
      const fineSum=total(fineRows,x=>x.amount),commissionSum=total(commissionRows,x=>x.amount);
      msg.textContent=`Распознано: ${parsed.length}; добавлено: ${added.length}; дублей пропущено: ${parsed.length-added.length}. Штрафы: ${fineRows.length} на ${money(fineSum)}. Комиссии: ${commissionRows.length} на ${money(commissionSum)}. Машина: ${$("fineVehicle").value}. Проверьте итоговые суммы с отчётом.`;
      if(!parsed.length){msg.className="message error";msg.textContent="Не удалось распознать строки штрафов. Нужен исходный Excel/CSV для точной настройки структуры столбцов."}
    }catch(e){msg.className="message error";msg.textContent=e.message;}
  };
  $("addFine").onclick=()=>{const amount=parseNum($("manualFineAmount").value);if(amount<=0){toast("Укажите сумму больше нуля.");return;}db.fines.push({id:crypto.randomUUID(),vehicle:$("manualFineVehicle").value,type:$("manualFineType").value,date:$("manualFineDate").value||todayISO(),amount,description:$("manualFineDescription").value});save();$("manualFineAmount").value="";$("manualFineDescription").value="";toast("Запись добавлена.");};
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
  $("addDriver").onclick=()=>{const name=$("driverName").value.trim();if(!name){toast("Введите ФИО водителя.");return;}const vehicleNumber=$("driverVehicle").value;db.drivers=db.drivers.filter(d=>d.vehicle!==vehicleNumber);db.drivers.push({name,vehicle:vehicleNumber,phone:$("driverPhone").value,salary:parseNum($("driverSalary").value),status:$("driverStatus").value});const assigned=db.vehicles.find(v=>v.number===vehicleNumber);if(assigned)assigned.assignedDriver=name;save();$("driverName").value="";$("driverPhone").value="";$("driverSalary").value="";toast("Водитель добавлен.");};
  $("addMaintenance").onclick=()=>{const title=$("maintenanceTitle").value.trim(),interval=parseNum($("maintenanceInterval").value),lastKm=parseNum($("maintenanceLastKm").value);if(!title||interval<=0){toast("Укажите работу и интервал ТО.");return;}const vehicle=$("maintenanceVehicle").value;db.maintenancePlans=db.maintenancePlans.filter(p=>!(p.vehicle===vehicle&&p.title.toLowerCase()===title.toLowerCase()));db.maintenancePlans.push({vehicle,title,intervalKm:interval,lastKm});save();$("maintenanceTitle").value="";$("maintenanceInterval").value="";$("maintenanceLastKm").value="";toast("График ТО сохранён.");};
  $("addRepair").onclick=()=>{const title=$("repairTitle").value.trim(),amount=parseNum($("repairAmount").value);if(!title){toast("Укажите вид работ.");return;}db.repairs.push({vehicle:$("repairVehicle").value,date:$("repairDate").value||todayISO(),title,amount,description:$("repairDescription").value});save();$("repairTitle").value="";$("repairAmount").value="";$("repairDescription").value="";toast("Ремонт добавлен.");};
  function downloadCSV(name,rows){const csv=rows.map(r=>r.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(";")).join("\r\n");const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href);}
  function exportRows(type){
    let rows=[];
    if(type==="fuel")rows=[["Дата","Машина","Топливо","Литры","Цена за литр","Сумма","АЗС"],...db.fuel.map(x=>[x.date,x.vehicle,x.product,x.quantity,x.unitPrice,x.amount,x.station])];
    else if(type==="fines")rows=[["Дата","Машина","Тип","Сумма","Описание"],...db.fines.map(x=>[x.date,x.vehicle,x.type==="fine"?"Штраф":"Комиссия",x.amount,x.description])];
    else if(type==="finance")rows=[["Дата","Машина","Тип","Категория","Сумма","Комментарий"],...db.finance.map(x=>[x.date,x.vehicle,x.type,x.category,x.amount,x.description])];
    else if(type==="repairs")rows=[["Дата","Машина","Работы","Стоимость","Комментарий"],...db.repairs.map(x=>[x.date,x.vehicle,x.title,x.amount,x.description])];
    else if(type==="trips")rows=[["Дата","Машина","Водитель","Груз","Откуда","Куда","Пробег, км","Оплата, ₽","Комментарий"],...db.trips.map(x=>[x.date,x.vehicle,x.driver,x.cargo,x.from,x.to,x.mileage,x.amount,x.note])];
    else if(type==="vehicleCosts")rows=[["Дата","Машина","Категория","Сумма, ₽","Действует до","Описание"],...db.vehicleCosts.map(x=>[x.date,x.vehicle,x.category,x.amount,x.validUntil,x.description])];
    downloadCSV(type+".csv",rows);
  }
  document.querySelectorAll("[data-export]").forEach(b=>b.onclick=()=>exportRows(b.dataset.export));
  $("exportLeasing").onclick=()=>{const rows=[["Дата","Машина","Сумма, ₽","Описание"],...db.leasing.map(x=>[x.date,x.vehicle,x.amount,x.description])];downloadCSV("leasing.csv",rows);};
  $("exportAll").onclick=()=>{const blob=new Blob([JSON.stringify(db,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="moy-avtopark-backup.json";a.click();URL.revokeObjectURL(a.href);};
  $("exportReport").onclick=()=>{
    const headers=["Машина","Топливо, л","Топливо, ₽","Штрафы, ₽","Комиссии, ₽","Ремонты, ₽","Документы и прочее, ₽","Лизинг, ₽","Амортизация (оценка), ₽","Накладные, ₽","Доходы, ₽","Расходы, ₽","Результат, ₽"];
    const rows=[headers,...VEHICLES.map(v=>{
      const income=sumFin(v,"income")+total(db.trips.filter(x=>x.vehicle===v),x=>x.amount),overhead=income*OVERHEAD_RATE;
      const vehicleCosts=sumVehicleCosts(v),leasing=sumLeasing(v),depreciation=depreciationForAll(v);
      const expenses=sumFin(v,"expense")+sumFuel(v)+sumFine(v)+sumRepair(v)+vehicleCosts+leasing+depreciation+overhead;
      return [v,total(vFuel(v),x=>x.quantity),sumFuel(v),sumFine(v,"fine"),sumFine(v,"commission"),sumRepair(v),vehicleCosts,leasing,depreciation,overhead,income,expenses,income-expenses];
    })];
    downloadCSV("otchet-avtopark.csv",rows);
  };
  // Selectors and defaults
  ["fuelVehicle","fineVehicle","manualFineVehicle","driverVehicle","repairVehicle","tripVehicle","maintenanceVehicle","unexpectedVehicle","leasingVehicle","vehicleCostVehicle"].forEach(options);
  options("bulkDeleteVehicle"); $("bulkDeleteVehicle").value=selectedVehicle; $("bulkDeleteMonth").value=currentMonth(); $("bulkDeleteDay").value=todayISO(); updateBulkDeletePeriod();
  ["fuelVehicle","fineVehicle","manualFineVehicle","driverVehicle","repairVehicle","tripVehicle","maintenanceVehicle","unexpectedVehicle","leasingVehicle","vehicleCostVehicle"].forEach(id=>{const el=$(id);if(el)el.value=selectedVehicle;});
  // Refresh all vehicle-dependent views whenever the selected plate changes.
  $("fuelVehicle").addEventListener("change",()=>{selectedVehicle=$("fuelVehicle").value;renderAll();});
  $("fineVehicle").addEventListener("change",()=>{selectedVehicle=$("fineVehicle").value;renderAll();});
  
  
  $("leasingDate").value=todayISO();
  $("vehicleCostDate").value=todayISO();
  $("depreciationMonth").value=currentMonth();
  ["manualFineDate","financeDate","repairDate","dailyReportDate","driverPayDate","unexpectedDate"].forEach(id=>$(id).value=todayISO());
  $("dailyReportDate").addEventListener("change",renderDailyReport);
  renderDailyReport();
  const monthlyReportMonth=$("monthlyReportMonth");
  if(monthlyReportMonth){monthlyReportMonth.value=currentMonth();monthlyReportMonth.addEventListener("change",renderMonthlyReport);}
  const monthlyExportButton=$("exportMonthlyReport");if(monthlyExportButton)monthlyExportButton.onclick=exportMonthlyReport;
  const dailyExportButton=$("exportDailyReport");if(dailyExportButton)dailyExportButton.onclick=exportDailyReport;
  $("tripDate").value=todayISO();
  $("today").textContent=new Date().toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"});
  $("footerYear").textContent=new Date().getFullYear();
  renderAll();
  initCloud();
})();
