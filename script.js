const cars = [
    "СА-01 — HOWO",
    "СА-02 — HOWO",
    "СА-03 — HOWO",
    "СА-04 — HOWO",
    "СА-05 — HOWO",
    "СА-06 — HOWO",
    "СА-07 — HOWO"
];

function showPage(name) {
    const title = document.getElementById("pageTitle");
    const content = document.getElementById("pageContent");

    title.textContent = name;

    if (name === "Автопарк") {
        content.innerHTML = `
            <h2>Список автомобилей</h2>
            <div id="carList"></div>
        `;

        const list = document.getElementById("carList");

        cars.forEach((car, index) => {
            const button = document.createElement("button");

            button.textContent = car;
            button.className = "car-button";
            button.style.display = "block";
            button.style.width = "100%";
            button.style.padding = "20px";
            button.style.margin = "10px 0";
            button.style.background = "#1b2330";
            button.style.color = "white";
            button.style.border = "1px solid #43a5ff";
            button.style.borderRadius = "10px";
            button.style.cursor = "pointer";

            button.onclick = function() {
                showCar(index);
            };

            list.appendChild(button);
        });

    } else {
        content.innerHTML = `
            <div class="card">
                <h2>${name}</h2>
                <p>Раздел «${name}» будет постепенно настроен.</p>
            </div>
        `;
    }
}

function showCar(index) {
    const car = cars[index];

    document.getElementById("pageTitle").textContent = car;

    document.getElementById("pageContent").innerHTML = `
        <div class="card">
            <h2>${car}</h2>
            <p>Модель: HOWO</p>
            <p>Водитель: Не назначен</p>
            <p>Пробег: Нет данных</p>
            <p>Статус: Не указан</p>

            <button onclick="showPage('Автопарк')">
                Назад к списку автомобилей
            </button>
        </div>
    `;
}

showPage("Главная");