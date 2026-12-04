
// Публичный просмотр сайта «Мой автопарк»
// Здесь используются только демонстрационные данные.
// Реальная база Supabase и GPS не открываются публично.

const demoVehicles = [
  { number: "СА-01", brand: "HOWO", type: "Самосвал", mileage: "—", status: "Пример" },
  { number: "СА-02", brand: "HOWO", type: "Самосвал", mileage: "—", status: "Пример" },
  { number: "СА-03", brand: "HOWO", type: "Самосвал", mileage: "—", status: "Пример" },
  { number: "СА-04", brand: "HOWO", type: "Самосвал", mileage: "—", status: "Пример" },
  { number: "СА-05", brand: "HOWO", type: "Самосвал", mileage: "—", status: "Пример" },
  { number: "СА-06", brand: "HOWO", type: "Самосвал", mileage: "—", status: "Пример" },
  { number: "СА-07", brand: "HOWO", type: "Самосвал", mileage: "—", status: "Пример" }
];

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

function showPage(name) {
  if (!titles[name]) return;

  document.querySelectorAll(".page").forEach(page => {
    page.classList.toggle("active", page.id === name);
  });

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === name);
  });

  const title = document.getElementById("pageTitle");
  if (title) title.textContent = titles[name];

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderVehicles(list) {
  const vehicleRows = document.getElementById("vehicleRows");
  const recentRows = document.getElementById("recentRows");

  const rows = list.map(vehicle => `
    <tr>
      <td><strong>${vehicle.number}</strong></td>
      <td>${vehicle.brand}</td>
      <td>${vehicle.type}</td>
      <td>${vehicle.mileage}</td>
      <td>${vehicle.status}</td>
    </tr>
  `).join("");

  if (vehicleRows) vehicleRows.innerHTML = rows;

  if (recentRows) {
    recentRows.innerHTML = list.slice(0, 5).map(vehicle => `
      <tr>
        <td><strong>${vehicle.number}</strong></td>
        <td>${vehicle.brand}</td>
        <td>${vehicle.type}</td>
        <td>${vehicle.status}</td>
      </tr>
    `).join("");
  }
}

function startPublicView() {
  const loginScreen = document.getElementById("loginScreen");
  const app = document.getElementById("app");

  if (loginScreen) loginScreen.style.display = "none";
  if (app) app.classList.remove("hidden");

  const name = document.getElementById("userName");
  const role = document.getElementById("userRole");
  const logout = document.getElementById("logoutButton");

  if (name) name.textContent = "Мой автопарк";
  if (role) role.textContent = "Публичный просмотр";
  if (logout) logout.style.display = "none";

  const email = document.getElementById("settingsEmail");
  const settingsRole = document.getElementById("settingsRole");

  if (email) email.textContent = "Публичный просмотр";
  if (settingsRole) settingsRole.textContent = "Без входа";

  const total = document.getElementById("totalVehicles");
  if (total) total.textContent = demoVehicles.length;

  renderVehicles(demoVehicles);

  const message = document.getElementById("vehicleMessage");
  if (message) {
    message.textContent = "Показаны примеры. Реальные данные не подключены.";
  }
}

// Переключение страниц в боковом и мобильном меню
document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});

// Кнопки быстрого перехода
document.querySelectorAll("[data-go]").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.go);
  });
});

// Поиск по демонстрационному списку транспорта
const vehicleSearch = document.getElementById("vehicleSearch");

if (vehicleSearch) {
  vehicleSearch.addEventListener("input", () => {
    const query = vehicleSearch.value.trim().toLowerCase();

    const filtered = demoVehicles.filter(vehicle =>
      vehicle.number.toLowerCase().includes(query) ||
      vehicle.brand.toLowerCase().includes(query)
    );

    renderVehicles(filtered);
  });
}

// Загрузка Excel/CSV: только предварительный просмотр в браузере
const pprFile = document.getElementById("pprFile");
const uploadButton = document.getElementById("pprUploadButton");
const clearButton = document.getElementById("clearPprButton");
const pprPreview = document.getElementById("pprPreview");
const pprMessage = document.getElementById("pprMessage");

if (uploadButton && pprFile) {
  uploadButton.addEventListener("click", () => {
    pprFile.click();
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

if (pprFile) {
  pprFile.addEventListener("change", async () => {
    const file = pprFile.files[0];
    if (!file) return;

    if (!window.XLSX) {
      if (pprMessage) pprMessage.textContent = "Не удалось загрузить библиотеку Excel. Проверь интернет.";
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: ""
      });

      if (!rows.length) {
        if (pprMessage) pprMessage.textContent = "Файл пустой.";
        return;
      }

      const headers = rows[0].map((value, index) =>
        String(value || `Столбец ${index + 1}`)
      );

      const dataRows = rows.slice(1).filter(row =>
        row.some(value => String(value).trim() !== "")
      );

      const previewRows = dataRows.slice(0, 30);

      if (pprPreview) {
        pprPreview.innerHTML = `
          <div class="table-scroll">
            <table>
              <thead>
                <tr>${headers.map(header =>
                  `<th>${escapeHtml(header)}</th>`
                ).join("")}</tr>
              </thead>
              <tbody>
                ${previewRows.map(row => `
                  <tr>${headers.map((_, index) =>
                    `<td>${escapeHtml(row[index])}</td>`
                  ).join("")}</tr>
                `).join("")}
              </tbody>
            </table>
          </div>
          <p class="muted small">Показано строк: ${previewRows.length} из ${dataRows.length}</p>
        `;
      }

      const count = document.getElementById("fuelCount");
      const rowsCount = document.getElementById("fuelRowsCount");

      if (count) count.textContent = dataRows.length;
      if (rowsCount) rowsCount.textContent = dataRows.length;

      const litres = document.getElementById("fuelLitres");
      const amount = document.getElementById("fuelAmount");

      if (litres) litres.textContent = "—";
      if (amount) amount.textContent = "—";

      const summary = document.getElementById("pprSummary");
      if (summary) {
        summary.textContent = `Файл: ${file.name}. Операций: ${dataRows.length}.`;
      }

      if (pprMessage) {
        pprMessage.textContent =
          "Файл открыт для просмотра. В базу данные не записываются.";
      }
    } catch (error) {
      if (pprMessage) {
        pprMessage.textContent = "Не удалось прочитать файл. Проверь формат.";
      }
    }
  });
}

if (clearButton) {
  clearButton.addEventListener("click", () => {
    if (pprFile) pprFile.value = "";
    if (pprPreview) pprPreview.innerHTML = "";
    if (pprMessage) pprMessage.textContent = "";

    const summary = document.getElementById("pprSummary");
    if (summary) summary.textContent = "";

    ["fuelCount", "fuelRowsCount", "fuelLitres", "fuelAmount"].forEach(id => {
      const element = document.getElementById(id);
      if (element) element.textContent = "—";
    });
  });
}

// Запуск сайта без формы входа
startPublicView();
showPage("dashboard");
