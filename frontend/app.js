const SUPABASE_URL = "https://rjrrmlqockhbfggnxzju.supabase.co";
const SUPABASE_KEY = "sb_publishable_CVN_7haq9RKa3eOqhQ5UyQ_SpzqwPD-";

let chartInstance = null;

let netMeteringChartInstance = null;

async function carregarDados() {
  const url = `${SUPABASE_URL}/rest/v1/leituras_energia?select=*&order=created_at.desc&limit=60`;

  try {
    const res = await fetch(url, {
      headers: {
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${SUPABASE_KEY}`
      }
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const dados = await res.json();

    if (!dados || dados.length === 0) {
      document.getElementById("ultima-atualizacao").textContent = "Sem leituras registadas";
      return;
    }

    const atual = dados[0];
    atualizarCartoes(atual);

    const historico = dados.reverse();
    atualizarGrafico(historico);
    atualizarGraficoNetMetering(historico);
  } catch (err) {
    console.error("Erro ao carregar dados:", err);
    document.getElementById("ultima-atualizacao").textContent = "Erro ao ligar à base de dados";
  }
}

function atualizarCartoes(atual) {
  document.getElementById("val-solar").textContent = `${Math.round(atual.producao_w)} W`;
  document.getElementById("val-casa").textContent = `${Math.round(atual.consumo_casa_w)} W`;

  const cardRede = document.getElementById("card-rede");
  const tituloRede = document.getElementById("titulo-rede");
  const valRede = document.getElementById("val-rede");

  cardRede.classList.remove("consumir", "injetar");
  if (atual.rede_w >= 0) {
    tituloRede.textContent = "A Consumir da Rede";
    valRede.textContent = `${Math.round(atual.rede_w)} W`;
    cardRede.classList.add("consumir");
  } else {
    tituloRede.textContent = "A Injetar na Rede";
    valRede.textContent = `${Math.abs(Math.round(atual.rede_w))} W`;
    cardRede.classList.add("injetar");
  }

  const dataHora = new Date(atual.created_at).toLocaleTimeString("pt-PT");
  document.getElementById("ultima-atualizacao").textContent = `Atualizado às ${dataHora}`;
}

function atualizarGrafico(historico) {
  const labels = historico.map(d =>
    new Date(d.created_at).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })
  );
  const solar = historico.map(d => d.producao_w);
  const casa = historico.map(d => d.consumo_casa_w);
  const rede = historico.map(d => d.rede_w);

  const ctx = document.getElementById("energiaChart").getContext("2d");

  if (chartInstance) {
    chartInstance.data.labels = labels;
    chartInstance.data.datasets[0].data = solar;
    chartInstance.data.datasets[1].data = casa;
    chartInstance.data.datasets[2].data = rede;
    chartInstance.update();
    return;
  }

  chartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Produção Solar (W)",
          data: solar,
          borderColor: "#eab308",
          backgroundColor: "rgba(234, 179, 8, 0.1)",
          fill: true,
          tension: 0.3
        },
        {
          label: "Consumo Casa (W)",
          data: casa,
          borderColor: "#3b82f6",
          tension: 0.3
        },
        {
          label: "Rede (W)",
          data: rede,
          borderColor: "#94a3b8",
          borderDash: [5, 5],
          tension: 0.3
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { color: "#94a3b8" },
          grid: { color: "rgba(255,255,255,0.05)" }
        },
        y: {
          ticks: { color: "#94a3b8" },
          grid: { color: "rgba(255,255,255,0.05)" }
        }
      },
      plugins: {
        legend: { labels: { color: "#f8fafc" } }
      }
    }
  });
}

function atualizarGraficoNetMetering(historico) {
  // Agrupar leituras em blocos fixos de 15 minutos (:00, :15, :30, :45)
  const blocos = {};

  historico.forEach(d => {
    const data = new Date(d.created_at);
    const minutosBloco = Math.floor(data.getMinutes() / 15) * 15;
    data.setMinutes(minutosBloco, 0, 0);

    const chave = data.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
    if (!blocos[chave]) {
      blocos[chave] = [];
    }
    blocos[chave].push(d.rede_w);
  });

  const labels = Object.keys(blocos);
  // Calcular a média da potência da rede em cada bloco de 15 minutos
  const saldos = labels.map(chave => {
    const valores = blocos[chave];
    const soma = valores.reduce((acc, val) => acc + val, 0);
    return Math.round(soma / valores.length);
  });

  // Vermelho se saldo > 0 (consumo líquido), Verde se saldo <= 0 (injeção líquida)
  const cores = saldos.map(v => (v > 0 ? "rgba(239, 68, 68, 0.8)" : "rgba(34, 197, 94, 0.8)"));

  const ctx = document.getElementById("netMeteringChart").getContext("2d");

  if (netMeteringChartInstance) {
    netMeteringChartInstance.data.labels = labels;
    netMeteringChartInstance.data.datasets[0].data = saldos;
    netMeteringChartInstance.data.datasets[0].backgroundColor = cores;
    netMeteringChartInstance.update();
    return;
  }

  netMeteringChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Saldo Líquido 15 min (W)",
          data: saldos,
          backgroundColor: cores,
          borderRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { color: "#94a3b8" },
          grid: { color: "rgba(255,255,255,0.05)" }
        },
        y: {
          ticks: { color: "#94a3b8" },
          grid: { color: "rgba(255,255,255,0.05)" }
        }
      },
      plugins: {
        legend: { labels: { color: "#f8fafc" } },
        tooltip: {
          callbacks: {
            label: ctx => {
              const val = ctx.raw;
              return val >= 0
                ? `Consumo Líquido: ${val} W`
                : `Injeção Líquida: ${Math.abs(val)} W`;
            }
          }
        }
      }
    }
  });
}

carregarDados();
setInterval(carregarDados, 30000);