
"use strict";

// Подключение Supabase
const SUPABASE_URL = "https://tmojdzjbjdjsltpbbpbn.supabase.co";
const SUPABASE_KEY = "sb_publishable_38HFD0PHkhVhTvSiYxMY4Q_AIi7ZNos";

const client = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const $ = id => document.getElementById(id);

let currentRole = null;
let vehicleData = [];
let pprData = [];

const titles = {
  dashboard: "Обзор",
  vehicles: "Транспорт",
  gps: "GPS-мониторинг",
  fuel: "Топливо",
  drivers: "Водители",
  repairs: "Ремонты",
  trips: "Рейсы",
  finance: "Финансы",
  reports: "Отчёты",
  settings: "Настройки"
};

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

// Переключение страниц
function showPage(id) {
  if (!titles[id]) return;

  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  $(id).classList.add("active");
  $("pageTitle").textContent = titles[id];

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === id);
  });

  window.scrollTo(0, 0);
}

document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});

document.querySelectorAll("[data-go]").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.go);
  });
});

// Вход
async function login(email, password) {
  $("loginMessage").textContent = "Проверяю данные...";
  $("loginButton").disabled = true;

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    await loadApp(data.user);
  } catch (error) {
    await client.auth.signOut();
    $("loginMessage").textContent = "Ошибка входа: " + error.message;
  } finally {
    $("loginButton").disabled = false;
  }
}

$("loginForm").addEventListener("submit", event => {
  event.preventDefault();

  login(
    $("email").value.trim(),
    $("password").value
  );
});

// Проверка роли и открытие сайта
async function loadApp(user) {
  $("loginMessage").textContent = "Загружаю профиль...";

  const { data: roleRow, error } = await client
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) throw error;

  if (!roleRow || !["admin", "director"].includes(roleRow.role)) {
    await client.auth.signOut();
    throw new Error("Для этого аккаунта не назначена роль.");
  }

  currentRole = roleRow.role;

  $("userName").textContent = user.email;
  $("userRole").textContent =
    currentRole === "admin"
      ? "Администратор"
      : "Директор · просмотр";

  $("settingsEmail").textContent = user.email;
  $("settingsRole").textContent =
    currentRole === "admin"
      ? "Администратор"
      : "Директор";

  $("loginScreen").classList.add("hidden");
  $("app").classList.remove("hidden");

  await loadVehicles();
}

// Загрузка транспорта
async function loadVehicles() {
  $("vehicleMessage").textContent = "Загружаю транспорт...";

  const { data, error } = await client
    .from("vehicles")
    .select("vehicle_number,brand,vehicle_type,mileage,status")
    .order("vehicle_number");

  if (error) {
    $("vehicleMessage").textContent =
      "Не удалось загрузить транспорт: " + error.message;
    return;
  }

  vehicleData = data || [];

  $("totalVehicles").textContent = vehicleData.length;

  renderVehicles(vehicleData);
}

function renderVehicles(list) {
  $("vehicleRows").innerHTML = list.map(vehicle => `
    <tr>
      <td><strong>${safe(vehicle.vehicle_number)}</strong></td>
      <td>${safe(vehicle.brand || "—")}</td>
      <td>${safe(vehicle.vehicle_type || "—")}</td>
      <td>${vehicle.mileage == null ? "—" : safe(vehicle.mileage)}</td>
      <td><span class="status">${safe(vehicle.status || "Не указан")}</span></td>
    </tr>
  `).join("") || '<tr><td colspan="5">Машин пока нет</td></tr>';

  $("recentRows").innerHTML = list.slice(0, 5).map(vehicle => `
    <tr>
      <td>${safe(vehicle.vehicle_number)}</td>
      <td>${safe(vehicle.brand || "—")}</td>
      <td>${safe(vehicle.vehicle_type || "—")}</td>
      <td>${safe(vehicle.status || "—")}</td>
    </tr>
  `).join("");
}

$("vehicleSearch").addEventListener("input", event => {
  const query = event.target.value.toLowerCase();

  renderVehicles(
    vehicleData.filter(vehicle =>
      String(vehicle.vehicle_number || "")
        .toLowerCase()
        .includes(query)
    )
  );
});

// Выход
$("logoutButton").addEventListener("click", async () => {
  const { error } = await client.auth.signOut();

  if (error) {
    $("loginMessage").textContent = "Ошибка выхода: " + error.message;
    return;
  }

  currentRole = null;
  vehicleData = [];

  $("app").classList.add("hidden");
  $("loginScreen").classList.remove("hidden");
  $("password").value = "";
  $("loginMessage").textContent = "Вы вышли из системы.";
});

// Выбор Excel-файла
$("pprUploadButton").addEventListener("click", () => {
  if (currentRole !== "admin") {
    $("pprMessage").textContent =
      "Загружать отчёты может только администратор.";
    return;
  }

  $("pprFile").click();
});

// Чтение Excel и предварительный просмотр
$("pprFile").addEventListener("change", async () => {
  const file = $("pprFile").files[0];

  if (!file) return;

  $("pprMessage").textContent = "Читаю файл...";
  $("pprPreview").innerHTML = "";
  $("pprSummary").innerHTML = "";
  pprData = [];

  try {
    if (!window.XLSX) {
      throw new Error("Библиотека Excel не загрузилась.");
    }

    const buffer = await file.arrayBuffer();

    const workbook = XLSX.read(buffer, {
      type: "array",
      cellDates: true
    });

    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      raw: false
    });

    if (rows.length < 2) {
      throw new Error("В файле нет строк с данными.");
    }

    const headers = rows[0].map((value, index) =>
      String(value || `Столбец ${index + 1}`).trim()
    );

    const records = rows.slice(1).filter(row =>
      row.some(value => String(value).trim() !== "")
    );

    if (!records.length) {
      throw new Error("Не найдено ни одной операции.");
    }

    pprData = records;

    $("fuelRowsCount").textContent = records.length;
    $("fuelCount").textContent = "—";
    $("fuelLitres").textContent = "—";
    $("fuelAmount").textContent = "—";

    $("pprSummary").innerHTML = `
      <div class="info-item">
        <span>Файл</span>
        <strong>${safe(file.name)}</strong>
      </div>
      <div class="info-item">
        <span>Строк с данными</span>
        <strong>${records.length}</strong>
      </div>
      <div class="info-item">
        <span>Лист Excel</span>
        <strong>${safe(workbook.SheetNames[0])}</strong>
      </div>
      <div class="info-item">
        <span>Статус</span>
        <strong>Только просмотр</strong>
      </div>
    `;

    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");

    headers.forEach(header => {
      const th = document.createElement("th");
      th.textContent = header;
      headerRow.appendChild(th);
    });

    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    records.slice(0, 30).forEach(record => {
      const tr = document.createElement("tr");

      headers.forEach((_, index) => {
        const td = document.createElement("td");
        td.textContent = String(record[index] ?? "");
        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);

    $("pprPreview").appendChild(table);

    $("pprMessage").textContent =
      `Файл прочитан. Показаны первые ${Math.min(records.length, 30)} строк. Данные пока не сохранены в базу.`;

  } catch (error) {
    $("pprMessage").textContent =
      "Ошибка чтения файла: " + error.message;
  } finally {
    $("pprFile").value = "";
  }
});

// Очистка предварительного просмотра
$("clearPprButton").addEventListener("click", () => {
  pprData = [];

  $("pprPreview").innerHTML = "";
  $("pprSummary").innerHTML = "";
  $("pprMessage").textContent = "Предварительный просмотр очищен.";

  $("fuelCount").textContent = "—";
  $("fuelLitres").textContent = "—";
  $("fuelAmount").textContent = "—";
  $("fuelRowsCount").textContent = "—";
});

// Проверка активной сессии
async function start() {
  try {
    const { data, error } = await client.auth.getSession();

    if (error) throw error;

    if (data.session?.user) {
      await loadApp(data.session.user);
    }
  } catch (error) {
    $("app").classList.add("hidden");
    $("loginScreen").classList.remove("hidden");
    $("loginMessage").textContent =
      "Ошибка загрузки профиля: " + error.message;
  }
}

start();
